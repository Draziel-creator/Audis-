/**
 * Client-side AUDIS Video Download & Signature Outro Generator
 * - Uses FFmpeg WASM (@ffmpeg/ffmpeg v0.12) + local /assets/videos/outro_audis.mp4
 *   composited with a dynamic Canvas PNG containing @username + AUDIS branding.
 * - Falls back cleanly to Canvas + MediaRecorder if FFmpeg WASM fails in a constrained browser.
 * - ZERO in-app watermark; signature is ONLY appended on download when includeSignature === true.
 */

import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import {
  getNativeAudisDownloadPlugin,
  saveBlobNativelyOrBrowser
} from './mediaDownload';

export interface JokaDownloadOptions {
  videoUrl: string;
  ownerUsername?: string;
  ownerDisplayName?: string;
  includeSignature: boolean;
  onProgress?: (percent: number, label: string) => void;
}

let sharedFFmpeg: FFmpeg | null = null;
let sharedFFmpegLoadPromise: Promise<FFmpeg> | null = null;

async function getFFmpegInstance(onLogLine?: (line: string) => void): Promise<FFmpeg> {
  if (sharedFFmpeg && sharedFFmpeg.loaded) {
    if (onLogLine) {
      sharedFFmpeg.on('log', ({ message }) => onLogLine(message));
    }
    return sharedFFmpeg;
  }

  if (!sharedFFmpegLoadPromise) {
    sharedFFmpegLoadPromise = (async () => {
      const ffmpeg = new FFmpeg();
      const coreURL = await toBlobURL('/ffmpeg/ffmpeg-core.js', 'text/javascript');
      const wasmURL = await toBlobURL('/ffmpeg/ffmpeg-core.wasm', 'application/wasm');
      await ffmpeg.load({ coreURL, wasmURL });
      sharedFFmpeg = ffmpeg;
      return ffmpeg;
    })().catch((err) => {
      sharedFFmpegLoadPromise = null;
      throw err;
    });
  }

  const instance = await sharedFFmpegLoadPromise;
  if (onLogLine) {
    instance.on('log', ({ message }) => onLogLine(message));
  }
  return instance;
}

function getPreferredVideoRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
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

function getVideoExtForMime(mime: string): string {
  const m = (mime || '').toLowerCase();
  if (m.includes('mp4')) return 'mp4';
  return 'webm';
}

async function triggerBlobSave(blob: Blob, filename: string, fallbackRemoteUrl?: string): Promise<void> {
  await saveBlobNativelyOrBrowser(blob, filename, 'video', fallbackRemoteUrl);
}

async function readVideoDurationSec(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const v = document.createElement('video');
    v.preload = 'metadata';
    const timer = setTimeout(() => {
      URL.revokeObjectURL(url);
      resolve(5);
    }, 5000);
    v.onloadedmetadata = () => {
      clearTimeout(timer);
      const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 5;
      URL.revokeObjectURL(url);
      resolve(dur);
    };
    v.onerror = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(5);
    };
    v.src = url;
  });
}

/**
 * Create a 720x1280 transparent PNG overlay containing @username + AUDIS signature
 * positioned cleanly in the lower band so it never obstructs the central animated logo.
 */
async function createHandleOverlayPng(ownerHandle: string): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1280;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8Array();

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const cx = canvas.width / 2;
  const baseY = canvas.height * 0.77;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (ownerHandle) {
    ctx.font = '800 34px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`@${ownerHandle}`, cx, baseY);
  }

  ctx.font = '900 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.shadowColor = 'rgba(56, 189, 248, 0.55)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#93c5fd';
  ctx.fillText('A U D I S', cx, ownerHandle ? baseY + 46 : baseY + 10);
  ctx.restore();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return new Uint8Array();
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Compose main video + /assets/videos/outro_audis.mp4 + @username overlay PNG via FFmpeg WASM
 */
async function renderAudisOutroWithFFmpeg(
  videoBlob: Blob,
  cleanHandle: string,
  onProgress?: (percent: number, label: string) => void
): Promise<Blob> {
  onProgress?.(14, 'Initialisation du moteur vidéo AUDIS...');
  const capturedLogs: string[] = [];
  const ffmpeg = await getFFmpegInstance((line) => {
    capturedLogs.push(line);
  });

  const ts = Date.now();
  const inName = `in_${ts}.mp4`;
  const outroName = `outro_${ts}.mp4`;
  const overlayName = `overlay_${ts}.png`;
  const outName = `out_${ts}.mp4`;

  const progressHandler = ({ progress }: { progress: number }) => {
    const pct = Math.min(96, Math.max(28, 28 + Math.round((progress || 0) * 68)));
    onProgress?.(pct, 'Ajout de la signature AUDIS...');
  };
  ffmpeg.on('progress', progressHandler);

  try {
    onProgress?.(20, 'Chargement de la signature AUDIS...');
    const [inputBytes, outroBytes, overlayPngBytes, mainDurSec] = await Promise.all([
      videoBlob.arrayBuffer().then((b) => new Uint8Array(b)),
      fetchFile('/assets/videos/outro_audis.mp4'),
      createHandleOverlayPng(cleanHandle),
      readVideoDurationSec(videoBlob)
    ]);

    await ffmpeg.writeFile(inName, inputBytes);
    await ffmpeg.writeFile(outroName, outroBytes);
    await ffmpeg.writeFile(overlayName, overlayPngBytes);

    // Probe input streams to see whether input video already has an audio track
    capturedLogs.length = 0;
    await ffmpeg.exec(['-i', inName]).catch(() => {});
    const hasAudioStream = capturedLogs.some((l) => /Stream\s+#\d+:\d+.*Audio:/i.test(l));

    onProgress?.(28, 'Assemblage de la vidéo et signature AUDIS...');

    const filterComplex = hasAudioStream
      ? [
          '[0:v]scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,format=yuv420p[v0]',
          '[0:a]aformat=sample_rates=44100:channel_layouts=stereo[a0]',
          '[1:v][2:v]overlay=0:0:format=auto,scale=720:1280,setsar=1,fps=30,format=yuv420p[v1]',
          '[1:a]aformat=sample_rates=44100:channel_layouts=stereo[a1]',
          '[v0][a0][v1][a1]concat=n=2:v=1:a=1[outv][outa]'
        ].join(';')
      : [
          '[0:v]scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,format=yuv420p[v0]',
          `anullsrc=r=44100:cl=stereo:d=${Math.max(0.5, mainDurSec).toFixed(3)}[a0]`,
          '[1:v][2:v]overlay=0:0:format=auto,scale=720:1280,setsar=1,fps=30,format=yuv420p[v1]',
          '[1:a]aformat=sample_rates=44100:channel_layouts=stereo[a1]',
          '[v0][a0][v1][a1]concat=n=2:v=1:a=1[outv][outa]'
        ].join(';');

    const exitCode = await ffmpeg.exec([
      '-y',
      '-i',
      inName,
      '-i',
      outroName,
      '-i',
      overlayName,
      '-filter_complex',
      filterComplex,
      '-map',
      '[outv]',
      '-map',
      '[outa]',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '23',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      outName
    ]);

    if (exitCode !== 0) {
      throw new Error(`FFmpeg exit code ${exitCode}`);
    }

    const data = await ffmpeg.readFile(outName);
    const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array();
    if (bytes.byteLength < 1024) {
      throw new Error('Empty FFmpeg output');
    }
    return new Blob([bytes.buffer], { type: 'video/mp4' });
  } finally {
    ffmpeg.off('progress', progressHandler);
    await Promise.all([
      ffmpeg.deleteFile(inName).catch(() => {}),
      ffmpeg.deleteFile(outroName).catch(() => {}),
      ffmpeg.deleteFile(overlayName).catch(() => {}),
      ffmpeg.deleteFile(outName).catch(() => {})
    ]);
  }
}

/**
 * Fallback ~0.8s pop + crystal ding chime for MediaRecorder canvas fallback
 */
function triggerAudisOutroSound(audioCtx: AudioContext, dest: MediaStreamAudioDestinationNode) {
  const now = audioCtx.currentTime;

  const popOsc = audioCtx.createOscillator();
  const popGain = audioCtx.createGain();
  popOsc.type = 'sine';
  popOsc.frequency.setValueAtTime(280, now + 0.04);
  popOsc.frequency.exponentialRampToValueAtTime(640, now + 0.14);
  popGain.gain.setValueAtTime(0.0001, now + 0.04);
  popGain.gain.exponentialRampToValueAtTime(0.22, now + 0.07);
  popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
  popOsc.connect(popGain);
  popGain.connect(dest);
  popOsc.start(now + 0.04);
  popOsc.stop(now + 0.2);

  const dingTime = now + 0.34;
  const chimeFreqs = [
    { freq: 1174.66, type: 'sine' as OscillatorType, gain: 0.24 },
    { freq: 1760.0, type: 'triangle' as OscillatorType, gain: 0.12 },
    { freq: 2349.32, type: 'sine' as OscillatorType, gain: 0.08 }
  ];

  chimeFreqs.forEach(({ freq, type, gain }) => {
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, dingTime);
    g.gain.setValueAtTime(0.0001, dingTime);
    g.gain.linearRampToValueAtTime(gain, dingTime + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, dingTime + 0.52);
    osc.connect(g);
    g.connect(dest);
    osc.start(dingTime);
    osc.stop(dingTime + 0.55);
  });
}

function drawFallbackOutroFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  elapsedMs: number,
  ownerHandle: string
) {
  const duration = 2000;
  const t = Math.max(0, Math.min(1, elapsedMs / duration));

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  const cx = width / 2;
  const cy = height * 0.44;
  const ambient = ctx.createRadialGradient(cx, cy, 20, cx, cy, 320);
  ambient.addColorStop(0, `rgba(56, 189, 248, ${0.18 * Math.min(1, t * 2.5)})`);
  ambient.addColorStop(0.55, `rgba(37, 99, 235, ${0.08 * Math.min(1, t * 2.5)})`);
  ambient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = ambient;
  ctx.fillRect(0, 0, width, height);

  const alpha = Math.max(0, Math.min(1, t * 2.2));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.font = '900 84px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.shadowColor = 'rgba(56, 189, 248, 0.55)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('AUDIS', cx, cy);

  if (ownerHandle) {
    ctx.font = '800 38px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#93c5fd';
    ctx.fillText(`@${ownerHandle}`, cx, cy + 92);
  }
  ctx.restore();
}

async function renderFallbackCanvasOutro(
  videoBlob: Blob,
  cleanHandle: string,
  onProgress?: (percent: number, label: string) => void
): Promise<Blob> {
  const localVideoUrl = URL.createObjectURL(videoBlob);
  const videoEl = document.createElement('video');
  videoEl.src = localVideoUrl;
  videoEl.playsInline = true;
  videoEl.preload = 'auto';
  videoEl.muted = false;

  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1280;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    URL.revokeObjectURL(localVideoUrl);
    return videoBlob;
  }

  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const audioCtx = AudioCtx ? new AudioCtx() : null;
  const audioDest = audioCtx ? audioCtx.createMediaStreamDestination() : null;

  try {
    if (audioCtx && audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Délai de chargement vidéo dépassé')), 15000);
      videoEl.onloadedmetadata = () => {
        clearTimeout(timer);
        resolve();
      };
      videoEl.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Impossible de lire la vidéo pour signature'));
      };
    });

    if (audioCtx && audioDest) {
      try {
        const sourceNode = audioCtx.createMediaElementSource(videoEl);
        sourceNode.connect(audioDest);
      } catch {
        // ignore single-use / silent audio failures
      }
    }

    const canvasStream = canvas.captureStream(30);
    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...(audioDest ? audioDest.stream.getAudioTracks() : [])
    ]);

    const preferredMime = getPreferredVideoRecorderMime();
    const recorder = preferredMime
      ? new MediaRecorder(combinedStream, { mimeType: preferredMime, videoBitsPerSecond: 3_000_000 })
      : new MediaRecorder(combinedStream);

    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const recordingDone = new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        const mime = recorder.mimeType || preferredMime || 'video/webm';
        resolve(new Blob(chunks, { type: mime }));
      };
    });

    const totalDurationSec = (Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : 10) + 2;
    recorder.start(200);
    onProgress?.(20, 'Ajout de la signature AUDIS...');

    await new Promise<void>((resolve) => {
      let stopped = false;
      const finishVideoPhase = () => {
        if (stopped) return;
        stopped = true;
        resolve();
      };
      videoEl.onended = finishVideoPhase;

      const drawMainFrame = () => {
        if (stopped) return;
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const vw = videoEl.videoWidth || 720;
        const vh = videoEl.videoHeight || 1280;
        const videoRatio = vw / vh;
        const canvasRatio = canvas.width / canvas.height;

        let drawW = canvas.width;
        let drawH = canvas.height;
        let offsetX = 0;
        let offsetY = 0;

        if (videoRatio > canvasRatio) {
          drawW = canvas.width;
          drawH = canvas.width / videoRatio;
          offsetY = (canvas.height - drawH) / 2;
        } else {
          drawH = canvas.height;
          drawW = canvas.height * videoRatio;
          offsetX = (canvas.width - drawW) / 2;
        }

        ctx.drawImage(videoEl, offsetX, offsetY, drawW, drawH);

        const pct = Math.min(75, 20 + Math.round((videoEl.currentTime / totalDurationSec) * 60));
        onProgress?.(pct, 'Préparation de la vidéo...');

        if (!videoEl.ended && !videoEl.paused) {
          requestAnimationFrame(drawMainFrame);
        }
      };

      videoEl
        .play()
        .then(() => {
          requestAnimationFrame(drawMainFrame);
        })
        .catch(() => {
          finishVideoPhase();
        });
    });

    onProgress?.(80, 'Signature AUDIS en cours...');
    if (audioCtx && audioDest) {
      triggerAudisOutroSound(audioCtx, audioDest);
    }

    await new Promise<void>((resolve) => {
      const outroStart = performance.now();
      const outroDuration = 2000;

      const tickOutro = (now: number) => {
        const elapsed = now - outroStart;
        drawFallbackOutroFrame(ctx, canvas.width, canvas.height, elapsed, cleanHandle);
        const pct = Math.min(98, 80 + Math.round((elapsed / outroDuration) * 18));
        onProgress?.(pct, 'Signature AUDIS en cours...');

        if (elapsed < outroDuration) {
          requestAnimationFrame(tickOutro);
        } else {
          resolve();
        }
      };

      requestAnimationFrame(tickOutro);
    });

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }

    return await recordingDone;
  } finally {
    URL.revokeObjectURL(localVideoUrl);
    if (audioCtx && audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
    }
  }
}

/**
 * Downloads the video cleanly:
 * - If includeSignature === false: downloads the raw video without outro.
 * - If includeSignature === true: composes main video + /assets/videos/outro_audis.mp4 + @ownerUsername.
 */
export async function downloadVideoWithOptionalOutro(options: JokaDownloadOptions): Promise<void> {
  const { videoUrl, ownerUsername, ownerDisplayName, includeSignature, onProgress } = options;
  const cleanHandle = (ownerUsername || ownerDisplayName || '')
    .trim()
    .replace(/^@+/, '');
  const safeFileBase = (cleanHandle || 'audis_video').replace(/[^a-zA-Z0-9_-]/g, '_');

  onProgress?.(5, 'Téléchargement de la vidéo...');

  const nativeDl = getNativeAudisDownloadPlugin();

  // On Android APK without outro signature, stream straight from URL into MediaStore (Movies/AUDIS)
  if (nativeDl && !includeSignature && /^https?:\/\//i.test(videoUrl)) {
    onProgress?.(35, 'Enregistrement dans la galerie...');
    await nativeDl.downloadMedia({
      url: videoUrl,
      fileName: `${safeFileBase}_audis.mp4`,
      mimeType: 'video/mp4',
      kind: 'video'
    });
    onProgress?.(100, 'Vidéo enregistrée dans la galerie !');
    return;
  }

  let videoBlob: Blob | null = null;
  try {
    const resp = await fetch(videoUrl, { mode: 'cors' });
    if (resp.ok) {
      videoBlob = await resp.blob();
    }
  } catch {
    videoBlob = null;
  }

  // Case 1: User chose NO signature -> direct download without outro
  if (!includeSignature) {
    if (videoBlob) {
      const ext = videoBlob.type.includes('webm') ? 'webm' : 'mp4';
      onProgress?.(100, 'Téléchargement prêt !');
      await triggerBlobSave(videoBlob, `${safeFileBase}_audis.${ext}`, videoUrl);
      return;
    }
    if (nativeDl && /^https?:\/\//i.test(videoUrl)) {
      await nativeDl.downloadMedia({
        url: videoUrl,
        fileName: `${safeFileBase}_audis.mp4`,
        mimeType: 'video/mp4',
        kind: 'video'
      });
      onProgress?.(100, 'Vidéo enregistrée dans la galerie !');
      return;
    }
    const a = document.createElement('a');
    a.href = videoUrl;
    a.download = `${safeFileBase}_audis.mp4`;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onProgress?.(100, 'Téléchargement lancé');
    return;
  }

  if (!videoBlob) {
    if (nativeDl && /^https?:\/\//i.test(videoUrl)) {
      onProgress?.(50, 'Enregistrement dans la galerie...');
      await nativeDl.downloadMedia({
        url: videoUrl,
        fileName: `${safeFileBase}_audis.mp4`,
        mimeType: 'video/mp4',
        kind: 'video'
      });
      onProgress?.(100, 'Vidéo enregistrée dans la galerie !');
      return;
    }
    const a = document.createElement('a');
    a.href = videoUrl;
    a.download = `${safeFileBase}_audis.mp4`;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onProgress?.(100, 'Téléchargement lancé');
    return;
  }

  // Case 2: Try FFmpeg WASM + local /assets/videos/outro_audis.mp4 first
  try {
    const signedMp4 = await renderAudisOutroWithFFmpeg(videoBlob, cleanHandle, onProgress);
    onProgress?.(95, nativeDl ? 'Enregistrement dans la galerie...' : 'Vidéo signée AUDIS prête !');
    await triggerBlobSave(signedMp4, `${safeFileBase}_audis.mp4`, videoUrl);
    onProgress?.(100, nativeDl ? 'Vidéo enregistrée dans la galerie !' : 'Vidéo signée AUDIS prête !');
    return;
  } catch (ffmpegErr) {
    console.warn('[AUDIS Outro] FFmpeg WASM fallback to Canvas/MediaRecorder:', ffmpegErr);
  }

  // Case 3: Canvas + MediaRecorder fallback if FFmpeg WASM cannot initialize on device
  if (typeof MediaRecorder !== 'undefined') {
    try {
      const fallbackBlob = await renderFallbackCanvasOutro(videoBlob, cleanHandle, onProgress);
      const ext = getVideoExtForMime(fallbackBlob.type);
      onProgress?.(95, nativeDl ? 'Enregistrement dans la galerie...' : 'Vidéo signée AUDIS prête !');
      await triggerBlobSave(fallbackBlob, `${safeFileBase}_audis.${ext}`, videoUrl);
      onProgress?.(100, nativeDl ? 'Vidéo enregistrée dans la galerie !' : 'Vidéo signée AUDIS prête !');
      return;
    } catch (recErr) {
      console.warn('[AUDIS Outro] Fallback direct download:', recErr);
    }
  }

  const ext = videoBlob.type.includes('webm') ? 'webm' : 'mp4';
  onProgress?.(95, nativeDl ? 'Enregistrement dans la galerie...' : 'Téléchargement prêt');
  await triggerBlobSave(videoBlob, `${safeFileBase}_audis.${ext}`, videoUrl);
  onProgress?.(100, nativeDl ? 'Vidéo enregistrée dans la galerie !' : 'Téléchargement prêt');
}
