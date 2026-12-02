import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import { LiveCommentItem, ServiceItem } from '../types';
import { formatLiveCompactCount } from '../services/liveService';

export interface LiveCompositeSnapshot {
  hostName: string;
  title: string;
  likeCount: number;
  viewerCount: number;
  isPaused: boolean;
  pinnedProduct?: ServiceItem | null;
  comments: LiveCommentItem[];
  mirrorVideo?: boolean;
}

let sharedLiveFFmpeg: FFmpeg | null = null;
let sharedLiveFFmpegLoadPromise: Promise<FFmpeg> | null = null;

async function getLiveFFmpeg(): Promise<FFmpeg> {
  if (sharedLiveFFmpeg && sharedLiveFFmpeg.loaded) {
    return sharedLiveFFmpeg;
  }
  if (!sharedLiveFFmpegLoadPromise) {
    sharedLiveFFmpegLoadPromise = (async () => {
      const ffmpeg = new FFmpeg();
      const coreURL = await toBlobURL('/ffmpeg/ffmpeg-core.js', 'text/javascript');
      const wasmURL = await toBlobURL('/ffmpeg/ffmpeg-core.wasm', 'application/wasm');
      await ffmpeg.load({ coreURL, wasmURL });
      sharedLiveFFmpeg = ffmpeg;
      return ffmpeg;
    })().catch((err) => {
      sharedLiveFFmpegLoadPromise = null;
      throw err;
    });
  }
  return sharedLiveFFmpegLoadPromise;
}

function getPreferredRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported
    }
  }
  return '';
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

export class LiveCompositeRecorder {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private videoEl: HTMLVideoElement | null = null;
  private audioTrack: MediaStreamTrack | null = null;
  private getSnapshot: () => LiveCompositeSnapshot;

  private audioCtx: AudioContext | null = null;
  private audioDest: MediaStreamAudioDestinationNode | null = null;
  private audioSource: MediaStreamAudioSourceNode | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private mimeType: string = '';
  private drawTimer: ReturnType<typeof setInterval> | null = null;
  private canvasStream: MediaStream | null = null;
  private started = false;
  private stoppingPromise: Promise<Blob | null> | null = null;

  constructor(getSnapshot: () => LiveCompositeSnapshot) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 720;
    this.canvas.height = 1280;
    this.ctx = this.canvas.getContext('2d');
    this.getSnapshot = getSnapshot;
  }

  public setVideoElement(el: HTMLVideoElement | null) {
    this.videoEl = el;
  }

  public setAudioTrack(track: MediaStreamTrack | null) {
    if (this.audioTrack === track) return;
    this.audioTrack = track;

    if (this.audioCtx && this.audioDest && track && track.readyState === 'live') {
      try {
        if (this.audioSource) {
          this.audioSource.disconnect();
          this.audioSource = null;
        }
        const stream = new MediaStream([track]);
        this.audioSource = this.audioCtx.createMediaStreamSource(stream);
        this.audioSource.connect(this.audioDest);
      } catch {
        // ignore audio re-bind failures
      }
    }
  }

  public start() {
    if (this.started || typeof MediaRecorder === 'undefined') return;
    this.started = true;
    this.chunks = [];

    this.drawFrame();
    this.drawTimer = setInterval(() => this.drawFrame(), 50); // 20 fps

    try {
      this.canvasStream = this.canvas.captureStream(20);
      const tracks: MediaStreamTrack[] = [...this.canvasStream.getVideoTracks()];

      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          this.audioCtx = new AudioCtx();
          this.audioDest = this.audioCtx.createMediaStreamDestination();
          if (this.audioTrack && this.audioTrack.readyState === 'live') {
            this.audioSource = this.audioCtx.createMediaStreamSource(new MediaStream([this.audioTrack]));
            this.audioSource.connect(this.audioDest);
          }
          const mixedAudio = this.audioDest.stream.getAudioTracks()[0];
          if (mixedAudio) tracks.push(mixedAudio);
        } catch {
          // record video-only if AudioContext fails
        }
      }

      const combinedStream = new MediaStream(tracks);
      this.mimeType = getPreferredRecorderMime();
      this.recorder = this.mimeType
        ? new MediaRecorder(combinedStream, {
            mimeType: this.mimeType,
            videoBitsPerSecond: 2_200_000,
          })
        : new MediaRecorder(combinedStream);

      this.recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          this.chunks.push(ev.data);
        }
      };
      this.recorder.start(1000);
    } catch {
      this.started = false;
    }
  }

  private drawFrame() {
    const ctx = this.ctx;
    if (!ctx) return;

    const W = this.canvas.width;
    const H = this.canvas.height;
    const snap = this.getSnapshot();

    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, W, H);

    // 1. Draw live video cover-scaled
    const v = this.videoEl;
    if (v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0 && !snap.isPaused) {
      const vw = v.videoWidth;
      const vh = v.videoHeight;
      const scale = Math.max(W / vw, H / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      const dx = (W - dw) / 2;
      const dy = (H - dh) / 2;

      ctx.save();
      if (snap.mirrorVideo !== false) {
        ctx.translate(W, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(v, dx, dy, dw, dh);
      ctx.restore();
    } else if (snap.isPaused) {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Live en pause', W / 2, H / 2);
      ctx.textAlign = 'left';
    }

    // 2. Top & bottom vignette gradients
    const topGrad = ctx.createLinearGradient(0, 0, 0, 200);
    topGrad.addColorStop(0, 'rgba(0,0,0,0.72)');
    topGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, 200);

    const botGrad = ctx.createLinearGradient(0, H - 460, 0, H);
    botGrad.addColorStop(0, 'rgba(0,0,0,0)');
    botGrad.addColorStop(1, 'rgba(0,0,0,0.82)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, H - 460, W, 460);

    // 3. Top-left host + likes pill
    const pillX = 24;
    const pillY = 28;
    const likesText = `${formatLiveCompactCount(snap.likeCount)} j'aime`;
    const hostLabel = (snap.hostName || 'AUDIS Live').slice(0, 20);
    ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
    const textW = Math.max(ctx.measureText(hostLabel).width, ctx.measureText(likesText).width);
    const pillW = Math.min(W - 180, textW + 100);

    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    drawRoundedRect(ctx, pillX, pillY, pillW, 74, 37);
    ctx.fill();

    // Avatar circle
    ctx.fillStyle = '#e11d48';
    ctx.beginPath();
    ctx.arc(pillX + 37, pillY + 37, 25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(hostLabel.charAt(0).toUpperCase(), pillX + 37, pillY + 45);
    ctx.textAlign = 'left';

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(hostLabel, pillX + 76, pillY + 34);

    ctx.fillStyle = '#fda4af';
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(`♥ ${likesText}`, pillX + 76, pillY + 59);

    // Viewers pill top-right
    const viewersLabel = `${formatLiveCompactCount(snap.viewerCount)} spect.`;
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    const vwW = ctx.measureText(viewersLabel).width + 38;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    drawRoundedRect(ctx, W - vwW - 24, 38, vwW, 48, 24);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(viewersLabel, W - vwW - 5, 69);

    // 4. Bottom live chat messages (last 4)
    const recentComments = (snap.comments || []).slice(-4);
    let cursorY = H - 38;

    if (snap.pinnedProduct) {
      const cardH = 74;
      const cardY = cursorY - cardH;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
      drawRoundedRect(ctx, 24, cardY, W - 48, cardH, 20);
      ctx.fill();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#22d3ee';
      ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
      ctx.fillText('PRODUIT ÉPINGLÉ', 42, cardY + 25);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 21px system-ui, -apple-system, sans-serif';
      const pLine = `${snap.pinnedProduct.title} • ${snap.pinnedProduct.price} ${snap.pinnedProduct.currency || '$'}`;
      ctx.fillText(pLine.slice(0, 46), 42, cardY + 54);
      cursorY = cardY - 16;
    }

    for (let i = recentComments.length - 1; i >= 0; i--) {
      const c = recentComments[i];
      const fullText = c.isSystem ? c.text : `${c.userName} : ${c.text}`;
      ctx.font = '600 20px system-ui, -apple-system, sans-serif';
      const lines = wrapTextLines(ctx, fullText, W - 120);
      const boxH = lines.length * 26 + 20;
      const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const boxW = Math.min(W - 60, maxLineW + 32);
      const boxY = cursorY - boxH;

      ctx.fillStyle = c.isSystem ? 'rgba(225, 29, 72, 0.45)' : 'rgba(0, 0, 0, 0.55)';
      drawRoundedRect(ctx, 24, boxY, boxW, boxH, 18);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      lines.forEach((line, li) => {
        ctx.fillText(line, 40, boxY + 28 + li * 26);
      });
      cursorY = boxY - 10;
    }
  }

  public async stopAndBuildMp4(): Promise<Blob | null> {
    if (this.stoppingPromise) return this.stoppingPromise;

    this.stoppingPromise = (async () => {
      if (this.drawTimer) {
        clearInterval(this.drawTimer);
        this.drawTimer = null;
      }

      const rawBlob: Blob | null = await new Promise((resolve) => {
        const rec = this.recorder;
        if (!rec || rec.state === 'inactive') {
          resolve(
            this.chunks.length > 0
              ? new Blob(this.chunks, { type: this.mimeType || 'video/webm' })
              : null
          );
          return;
        }
        rec.onstop = () => {
          resolve(
            this.chunks.length > 0
              ? new Blob(this.chunks, { type: rec.mimeType || this.mimeType || 'video/webm' })
              : null
          );
        };
        try {
          rec.stop();
        } catch {
          resolve(
            this.chunks.length > 0
              ? new Blob(this.chunks, { type: this.mimeType || 'video/webm' })
              : null
          );
        }
      });

      this.cleanupStreams();

      if (!rawBlob || rawBlob.size === 0) return null;
      if ((rawBlob.type || '').toLowerCase().includes('mp4')) {
        return rawBlob;
      }

      // Convert WebM recording to real .mp4 via local FFmpeg WASM
      try {
        const ffmpeg = await getLiveFFmpeg();
        const inName = `live_in_${Date.now()}.webm`;
        const outName = `live_out_${Date.now()}.mp4`;
        await ffmpeg.writeFile(inName, await fetchFile(rawBlob));
        const exitCode = await ffmpeg.exec([
          '-y',
          '-i',
          inName,
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-movflags',
          '+faststart',
          outName,
        ]);
        if (exitCode === 0) {
          const outData = await ffmpeg.readFile(outName);
          const bytes = outData instanceof Uint8Array ? outData : new TextEncoder().encode(String(outData));
          const mp4Blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'video/mp4' });
          await Promise.allSettled([ffmpeg.deleteFile(inName), ffmpeg.deleteFile(outName)]);
          if (mp4Blob.size > 0) return mp4Blob;
        }
        await Promise.allSettled([ffmpeg.deleteFile(inName), ffmpeg.deleteFile(outName)]);
      } catch (err) {
        console.warn('[LiveCompositeRecorder] FFmpeg MP4 remux fallback:', err);
      }

      return rawBlob;
    })();

    return this.stoppingPromise;
  }

  private cleanupStreams() {
    if (this.canvasStream) {
      this.canvasStream.getTracks().forEach((t) => t.stop());
      this.canvasStream = null;
    }
    if (this.audioSource) {
      try {
        this.audioSource.disconnect();
      } catch {}
      this.audioSource = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.recorder = null;
    this.started = false;
  }
}
