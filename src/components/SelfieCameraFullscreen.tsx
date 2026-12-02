import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  SwitchCamera,
  Music,
  Sparkles,
  Sun,
  Type,
  UploadCloud,
  Check,
  Loader2
} from 'lucide-react';
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { CapCutMusicDrawer, SelectedStudioMusic } from './CapCutMusicDrawer';

interface SelfieCameraFullscreenProps {
  initialMusic: SelectedStudioMusic | null;
  initialOverlayText?: string;
  initialStream?: MediaStream | null;
  initialCameraError?: string | null;
  onClose: () => void;
  onPickGallery: () => void;
  onRecordedComplete: (result: {
    file: File;
    music: SelectedStudioMusic | null;
    overlayText?: string;
  }) => void;
}

type Connection = { start: number; end: number };

function buildOrderedLoop(connections: Connection[] | undefined): number[] {
  if (!connections || connections.length === 0) return [];
  const nextMap = new Map<number, number>();
  for (const c of connections) {
    nextMap.set(c.start, c.end);
  }
  const startNode = connections[0].start;
  const loop: number[] = [startNode];
  let curr = nextMap.get(startNode);
  let guard = 0;
  while (curr !== undefined && curr !== startNode && guard < connections.length + 5) {
    loop.push(curr);
    curr = nextMap.get(curr);
    guard++;
  }
  return loop;
}

const FACE_OVAL_LOOP = buildOrderedLoop(FaceLandmarker.FACE_LANDMARKS_FACE_OVAL as Connection[]);
const LEFT_EYE_LOOP = buildOrderedLoop(FaceLandmarker.FACE_LANDMARKS_LEFT_EYE as Connection[]);
const RIGHT_EYE_LOOP = buildOrderedLoop(FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE as Connection[]);
const LIPS_LOOP = buildOrderedLoop(FaceLandmarker.FACE_LANDMARKS_LIPS as Connection[]);

export const SelfieCameraFullscreen: React.FC<SelfieCameraFullscreenProps> = ({
  initialMusic,
  initialOverlayText = '',
  initialStream = null,
  initialCameraError = null,
  onClose,
  onPickGallery,
  onRecordedComplete
}) => {
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [beautyLevel, setBeautyLevel] = useState<number>(40); // Default 40 (0 - 100)
  const [showBeautySlider, setShowBeautySlider] = useState<boolean>(false);
  const [autoLightEnabled, setAutoLightEnabled] = useState<boolean>(true);
  const [autoLightBoost, setAutoLightBoost] = useState<number>(1);
  const [selectedMusic, setSelectedMusic] = useState<SelectedStudioMusic | null>(initialMusic);
  const [showMusicDrawer, setShowMusicDrawer] = useState<boolean>(false);
  const [overlayText, setOverlayText] = useState<string>(initialOverlayText);
  const [showTextPrompt, setShowTextPrompt] = useState<boolean>(false);

  const [cameraReady, setCameraReady] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [meshActive, setMeshActive] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordSeconds, setRecordSeconds] = useState<number>(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lumaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const faceLandmarkerRef = useRef<FaceLandmarker | null>(null);
  const lastLandmarksRef = useRef<Array<{ x: number; y: number; z?: number }> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number>(0);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);

  const beautyRef = useRef<number>(beautyLevel);
  const autoLightRef = useRef<boolean>(autoLightEnabled);
  const autoBoostValRef = useRef<number>(1);
  const facingRef = useRef<'user' | 'environment'>(facingMode);
  const overlayTextRef = useRef<string>(overlayText);

  useEffect(() => {
    beautyRef.current = beautyLevel;
  }, [beautyLevel]);

  useEffect(() => {
    autoLightRef.current = autoLightEnabled;
  }, [autoLightEnabled]);

  useEffect(() => {
    facingRef.current = facingMode;
  }, [facingMode]);

  useEffect(() => {
    overlayTextRef.current = overlayText;
  }, [overlayText]);

  // Initialize Google MediaPipe FaceLandmarker (478 real-time points)
  useEffect(() => {
    let cancelled = false;
    let instance: FaceLandmarker | null = null;

    const initFaceMesh = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
        instance = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
            delegate: 'GPU'
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45
        });
        if (!cancelled) {
          faceLandmarkerRef.current = instance;
          setMeshActive(true);
        } else {
          instance.close();
        }
      } catch (err) {
        console.warn('MediaPipe FaceLandmarker fallback active:', err);
        if (!cancelled) {
          setMeshActive(false);
        }
      }
    };

    initFaceMesh();
    return () => {
      cancelled = true;
      if (instance) {
        try {
          instance.close();
        } catch {}
      }
      faceLandmarkerRef.current = null;
    };
  }, []);

  // Start camera stream (strictly triggered from user click handlers)
  const startCameraStream = useCallback(async (mode: 'user' | 'environment') => {
    setCameraReady(false);
    setCameraError(null);

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Caméra indisponible sur cet appareil.');
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
          audio: { echoCancellation: true, noiseSuppression: true }
        });
      } catch (constraintErr: any) {
        if (
          constraintErr?.name === 'NotAllowedError' ||
          constraintErr?.name === 'PermissionDeniedError' ||
          constraintErr?.name === 'SecurityError'
        ) {
          throw constraintErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      }

      streamRef.current = stream;
      const vid = videoRef.current;
      if (vid) {
        vid.srcObject = stream;
        await vid.play().catch(() => {});
        setCameraReady(true);
      }
    } catch (err: any) {
      console.warn('Fullscreen camera permission/init error:', err);
      const errName = String(err?.name || '');
      const errMsg = String(err?.message || '').toLowerCase();
      if (
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError' ||
        errMsg.includes('permission') ||
        errMsg.includes('denied')
      ) {
        setCameraError('Permission refusée, clique à nouveau pour autoriser');
      } else {
        setCameraError('Permission refusée, clique à nouveau pour autoriser');
      }
    }
  }, []);

  // Attach pre-acquired stream from the user click that opened the camera (NEVER auto-call getUserMedia on mount)
  useEffect(() => {
    if (initialStream) {
      streamRef.current = initialStream;
      const vid = videoRef.current;
      if (vid) {
        vid.srcObject = initialStream;
        vid.play().catch(() => {});
      }
      setCameraReady(true);
      setCameraError(null);
    } else if (initialCameraError) {
      setCameraReady(false);
      setCameraError(initialCameraError);
    } else {
      setCameraReady(false);
      setCameraError('Permission refusée, clique à nouveau pour autoriser');
    }

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [initialStream, initialCameraError]);

  // Sync music preview playback while recording or previewing
  useEffect(() => {
    const audio = musicAudioRef.current;
    if (!audio) return;
    if (selectedMusic?.audioUrl && isRecording) {
      if (audio.src !== selectedMusic.audioUrl) {
        audio.src = selectedMusic.audioUrl;
      }
      audio.currentTime = 0;
      audio.play().catch(() => {});
    } else if (!isRecording) {
      audio.pause();
    }
  }, [isRecording, selectedMusic?.audioUrl]);

  // Recording duration counter
  useEffect(() => {
    if (!isRecording) {
      setRecordSeconds(0);
      return;
    }
    const timer = setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  // Real-time Fullscreen Canvas Render Pipeline (Mirror + Auto-Light + 478-pt Face Mesh Beauty)
  useEffect(() => {
    let frameCount = 0;

    const renderFrame = (nowMs: number) => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const targetW = Math.max(360, Math.round(window.innerWidth * dpr));
        const targetH = Math.max(640, Math.round(window.innerHeight * dpr));

        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          const vw = video.videoWidth;
          const vh = video.videoHeight;
          const cw = canvas.width;
          const ch = canvas.height;

          // Edge-to-edge full cover crop (no black bars!)
          const scale = Math.max(cw / vw, ch / vh);
          const drawW = vw * scale;
          const drawH = vh * scale;
          const drawX = (cw - drawW) / 2;
          const drawY = (ch - drawH) / 2;
          const isMirrored = facingRef.current === 'user';

          // 1. Sample brightness every 15 frames for Auto-Light
          frameCount++;
          if (autoLightRef.current && frameCount % 15 === 0) {
            if (!lumaCanvasRef.current) {
              lumaCanvasRef.current = document.createElement('canvas');
              lumaCanvasRef.current.width = 48;
              lumaCanvasRef.current.height = 48;
            }
            const lCtx = lumaCanvasRef.current.getContext('2d', { willReadFrequently: true });
            if (lCtx) {
              lCtx.drawImage(video, 0, 0, 48, 48);
              const px = lCtx.getImageData(0, 0, 48, 48).data;
              let lumaSum = 0;
              for (let i = 0; i < px.length; i += 4) {
                lumaSum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
              }
              const avgLuma = lumaSum / (px.length / 4);
              const targetBoost =
                avgLuma < 105 ? Math.min(1.42, 1 + ((105 - avgLuma) / 105) * 0.42) : 1.0;
              autoBoostValRef.current = autoBoostValRef.current * 0.75 + targetBoost * 0.25;
              if (Math.abs(autoBoostValRef.current - autoLightBoost) > 0.04) {
                setAutoLightBoost(Number(autoBoostValRef.current.toFixed(2)));
              }
            }
          } else if (!autoLightRef.current) {
            autoBoostValRef.current = 1.0;
          }

          // 2. Detect 478 MediaPipe FaceLandmarker points every 2nd frame
          if (faceLandmarkerRef.current && frameCount % 2 === 0) {
            try {
              const result = faceLandmarkerRef.current.detectForVideo(video, nowMs);
              if (result.faceLandmarks && result.faceLandmarks.length > 0) {
                lastLandmarksRef.current = result.faceLandmarks[0];
              } else {
                lastLandmarksRef.current = null;
              }
            } catch {
              // ignore transient frame error
            }
          }

          const beauty = beautyRef.current;
          const lightBoost = autoLightRef.current ? autoBoostValRef.current : 1.0;
          const contrastBoost = lightBoost > 1.08 ? 1.04 : 1.0;

          // 3. Draw sharp base camera frame (mirrored on selfie front cam)
          ctx.save();
          ctx.filter =
            lightBoost > 1.01
              ? `brightness(${lightBoost.toFixed(2)}) contrast(${contrastBoost.toFixed(2)}) saturate(1.04)`
              : 'none';
          if (isMirrored) {
            ctx.translate(cw, 0);
            ctx.scale(-1, 1);
          }
          ctx.drawImage(video, drawX, drawY, drawW, drawH);
          ctx.restore();

          // 4. Apply Soft Skin Beauty Smoothing (0-100) using detected 478 Face Mesh (zero deformation!)
          if (beauty > 0) {
            if (!smoothCanvasRef.current) {
              smoothCanvasRef.current = document.createElement('canvas');
            }
            const sCanvas = smoothCanvasRef.current;
            const sW = Math.round(cw * 0.5);
            const sH = Math.round(ch * 0.5);
            if (sCanvas.width !== sW || sCanvas.height !== sH) {
              sCanvas.width = sW;
              sCanvas.height = sH;
            }
            const sCtx = sCanvas.getContext('2d');
            if (sCtx) {
              const blurPx = 1.5 + (beauty / 100) * 6.5;
              sCtx.save();
              sCtx.clearRect(0, 0, sW, sH);
              sCtx.filter = `blur(${blurPx.toFixed(1)}px) brightness(${(1 + (beauty / 100) * 0.08).toFixed(2)})`;
              sCtx.drawImage(canvas, 0, 0, sW, sH);
              sCtx.restore();

              const landmarks = lastLandmarksRef.current;
              const toCanvasPt = (lm: { x: number; y: number }) => {
                const rawX = drawX + lm.x * drawW;
                return {
                  x: isMirrored ? cw - rawX : rawX,
                  y: drawY + lm.y * drawH
                };
              };

              ctx.save();
              if (landmarks && landmarks.length >= 468 && FACE_OVAL_LOOP.length > 5) {
                // Clip strictly inside face oval skin polygon EXCLUDING crisp eyes & lips!
                ctx.beginPath();
                FACE_OVAL_LOOP.forEach((idx, i) => {
                  const pt = toCanvasPt(landmarks[idx]);
                  if (i === 0) ctx.moveTo(pt.x, pt.y);
                  else ctx.lineTo(pt.x, pt.y);
                });
                ctx.closePath();

                const traceHole = (loop: number[]) => {
                  if (loop.length < 3) return;
                  loop.forEach((idx, i) => {
                    const pt = toCanvasPt(landmarks[idx]);
                    if (i === 0) ctx.moveTo(pt.x, pt.y);
                    else ctx.lineTo(pt.x, pt.y);
                  });
                  ctx.closePath();
                };
                traceHole(LEFT_EYE_LOOP);
                traceHole(RIGHT_EYE_LOOP);
                traceHole(LIPS_LOOP);

                ctx.clip('evenodd');
                ctx.globalAlpha = Math.min(0.68, (beauty / 100) * 0.68);
                ctx.drawImage(sCanvas, 0, 0, cw, ch);
              } else {
                // Smooth portrait fallback if face not detected yet
                ctx.globalAlpha = Math.min(0.32, (beauty / 100) * 0.32);
                ctx.drawImage(sCanvas, 0, 0, cw, ch);
              }
              ctx.restore();
            }
          }

          // 5. Render optional live text overlay directly onto canvas frame
          if (overlayTextRef.current.trim()) {
            ctx.save();
            const fontSize = Math.round(cw * 0.044);
            ctx.font = `800 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const textY = ch * 0.19;
            const metrics = ctx.measureText(overlayTextRef.current.trim());
            const padX = 24;
            const boxW = Math.min(cw - 48, metrics.width + padX * 2);
            const boxH = fontSize * 1.9;
            ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
            ctx.beginPath();
            ctx.roundRect((cw - boxW) / 2, textY - boxH / 2, boxW, boxH, 16);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.fillText(overlayTextRef.current.trim(), cw / 2, textY, cw - 64);
            ctx.restore();
          }
        }
      }

      rafRef.current = requestAnimationFrame(renderFrame);
    };

    rafRef.current = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafRef.current);
  }, [autoLightBoost]);

  const handleToggleRecord = () => {
    if (isRecording) {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setIsRecording(false);
      return;
    }

    const canvas = canvasRef.current;
    const sourceVideo = videoRef.current;
    if (!canvas || !sourceVideo || sourceVideo.readyState < 2 || canvas.width <= 0 || canvas.height <= 0) {
      setCameraError('La caméra n’est pas encore prête. Patientez une seconde et réessayez.');
      return;
    }

    // Ensure at least one visible frame is painted on canvas before captureStream starts
    const preCtx = canvas.getContext('2d');
    if (preCtx && sourceVideo.videoWidth > 0) {
      preCtx.drawImage(sourceVideo, 0, 0, canvas.width, canvas.height);
    }

    const canvasStream = canvas.captureStream(30);
    const micTracks = streamRef.current ? streamRef.current.getAudioTracks() : [];
    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...micTracks
    ]);

    const mimeCandidates = [
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp9,opus',
      'video/webm',
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4'
    ];
    let chosenMime = '';
    for (const m of mimeCandidates) {
      try {
        if (MediaRecorder.isTypeSupported(m)) {
          chosenMime = m;
          break;
        }
      } catch {}
    }

    const recorder = chosenMime
      ? new MediaRecorder(combinedStream, { mimeType: chosenMime, videoBitsPerSecond: 3_500_000 })
      : new MediaRecorder(combinedStream);

    mediaRecorderRef.current = recorder;
    recordedChunksRef.current = [];

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
    };

    recorder.onstop = () => {
      const finalMime = recorder.mimeType || chosenMime || 'video/webm';
      const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(recordedChunksRef.current, { type: finalMime });
      if (musicAudioRef.current) {
        musicAudioRef.current.pause();
      }
      if (blob.size <= 0) {
        setCameraError('La vidéo enregistrée est vide. Veuillez réessayer.');
        return;
      }
      const recordedFile = new File([blob], `audis_cam_${Date.now()}.${ext}`, { type: finalMime });
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      onRecordedComplete({
        file: recordedFile,
        music: selectedMusic,
        overlayText: overlayText.trim() || undefined
      });
    };

    recorder.start(250);
    setIsRecording(true);
  };

  return (
    <div className="fixed inset-0 z-[75] bg-black text-white overflow-hidden select-none">
      {/* Hidden raw camera source video + live music preview audio */}
      <video ref={videoRef} playsInline muted className="hidden" />
      <audio ref={musicAudioRef} loop className="hidden" />

      {/* 100% EDGE-TO-EDGE FULLSCREEN MIRRORED / PROCESSED CAMERA CANVAS */}
      <canvas ref={canvasRef} className="fixed inset-0 w-full h-full object-cover" />

      {/* Loading / Error State */}
      {!cameraReady && !cameraError && (
        <div className="fixed inset-0 z-20 flex flex-col items-center justify-center bg-black/70 gap-2">
          <Loader2 size={28} className="animate-spin text-cyan-400" />
          <span className="text-xs font-bold text-zinc-200">Activation caméra AUDIS...</span>
        </div>
      )}

      {cameraError && (
        <div className="fixed inset-0 z-30 flex flex-col items-center justify-center bg-black/90 p-6 text-center space-y-4">
          <p className="text-sm font-bold text-rose-300 max-w-xs">{cameraError}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void startCameraStream(facingMode)}
              className="px-4 py-2.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
            >
              Autoriser la caméra
            </button>
            <button
              type="button"
              onClick={onPickGallery}
              className="px-4 py-2.5 rounded-full bg-blue-600 text-white text-xs font-bold cursor-pointer"
            >
              Choisir depuis la galerie
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-full bg-zinc-800 text-zinc-200 text-xs font-bold cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* TOP FLOATING TRANSPARENT CONTROLS */}
      <div className="fixed top-0 inset-x-0 z-30 pt-4 px-4 flex items-center justify-between bg-gradient-to-b from-black/55 via-black/15 to-transparent pointer-events-none">
        <button
          type="button"
          onClick={() => {
            if (isRecording) return;
            onClose();
          }}
          className="pointer-events-auto w-10 h-10 rounded-full bg-black/45 backdrop-blur-md border border-white/20 flex items-center justify-center text-white cursor-pointer"
          title="Fermer la caméra"
        >
          <X size={20} />
        </button>

        {/* Center Music Pill or REC timer */}
        <div className="pointer-events-auto flex flex-col items-center gap-1.5">
          {isRecording ? (
            <div className="px-3.5 py-1 rounded-full bg-rose-600/90 text-white text-xs font-black flex items-center gap-2 shadow-xl">
              <span className="w-2 h-2 rounded-full bg-white animate-ping" />
              <span className="font-mono">
                REC {String(Math.floor(recordSeconds / 60)).padStart(2, '0')}:
                {String(recordSeconds % 60).padStart(2, '0')}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowMusicDrawer(true)}
              className="px-3.5 py-1.5 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-md border border-white/20 text-xs font-bold flex items-center gap-1.5 max-w-[210px] cursor-pointer shadow-lg"
            >
              <Music size={13} className="text-cyan-400 shrink-0" />
              <span className="truncate">
                {selectedMusic ? `${selectedMusic.title} - ${selectedMusic.artist}` : 'Ajouter un son'}
              </span>
            </button>
          )}

          <div className="flex items-center gap-1.5 text-[10px] font-semibold">
            {meshActive && (
              <span className="px-2 py-0.5 rounded-full bg-black/45 backdrop-blur-sm text-cyan-300 border border-cyan-400/30">
                Beauté {beautyLevel}%
              </span>
            )}
            {autoLightEnabled && autoLightBoost > 1.06 && (
              <span className="px-2 py-0.5 rounded-full bg-amber-500/30 backdrop-blur-sm text-amber-200 border border-amber-400/40">
                Auto-Light ON
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            const nextMode = facingMode === 'user' ? 'environment' : 'user';
            setFacingMode(nextMode);
            void startCameraStream(nextMode);
          }}
          className="pointer-events-auto w-10 h-10 rounded-full bg-black/45 backdrop-blur-md border border-white/20 flex items-center justify-center text-white cursor-pointer"
          title="Inverser la caméra"
        >
          <SwitchCamera size={19} />
        </button>
      </div>

      {/* RIGHT FLOATING TRANSPARENT CAPCUT / TIKTOK ICON RAIL */}
      <div className="fixed right-3 top-24 z-30 flex flex-col items-center gap-4 pointer-events-auto">
        <button
          type="button"
          onClick={() => setShowMusicDrawer(true)}
          className="flex flex-col items-center gap-1 cursor-pointer group"
        >
          <div className={`w-11 h-11 rounded-full backdrop-blur-md border flex items-center justify-center transition-all ${
            selectedMusic
              ? 'bg-cyan-500 text-black border-cyan-300 shadow-lg'
              : 'bg-black/45 text-white border-white/20'
          }`}>
            <Music size={20} />
          </div>
          <span className="text-[10px] font-bold drop-shadow">Musique</span>
        </button>

        <button
          type="button"
          onClick={() => setShowBeautySlider((v) => !v)}
          className="flex flex-col items-center gap-1 cursor-pointer"
        >
          <div className={`w-11 h-11 rounded-full backdrop-blur-md border flex items-center justify-center transition-all ${
            showBeautySlider || beautyLevel > 0
              ? 'bg-pink-500/80 text-white border-pink-300/60 shadow-lg'
              : 'bg-black/45 text-white border-white/20'
          }`}>
            <Sparkles size={20} />
          </div>
          <span className="text-[10px] font-bold drop-shadow">Beauté</span>
        </button>

        <button
          type="button"
          onClick={() => setAutoLightEnabled((v) => !v)}
          className="flex flex-col items-center gap-1 cursor-pointer"
        >
          <div className={`w-11 h-11 rounded-full backdrop-blur-md border flex items-center justify-center transition-all ${
            autoLightEnabled
              ? 'bg-amber-400/85 text-black border-amber-200 shadow-lg'
              : 'bg-black/45 text-white border-white/20'
          }`}>
            <Sun size={20} />
          </div>
          <span className="text-[10px] font-bold drop-shadow">Lumière</span>
        </button>

        <button
          type="button"
          onClick={() => setShowTextPrompt((v) => !v)}
          className="flex flex-col items-center gap-1 cursor-pointer"
        >
          <div className={`w-11 h-11 rounded-full backdrop-blur-md border flex items-center justify-center transition-all ${
            overlayText.trim()
              ? 'bg-blue-600 text-white border-blue-400 shadow-lg'
              : 'bg-black/45 text-white border-white/20'
          }`}>
            <Type size={20} />
          </div>
          <span className="text-[10px] font-bold drop-shadow">Texte</span>
        </button>
      </div>

      {/* FLOATING BEAUTY SLIDER OVERLAY (0 - 100, Default 40) */}
      {showBeautySlider && (
        <div className="fixed left-4 right-16 bottom-32 z-30 p-3.5 rounded-2xl bg-black/65 backdrop-blur-md border border-white/15 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="flex items-center gap-1.5 text-pink-300">
              <Sparkles size={14} />
              <span>Beauté lissage peau (Face Mesh)</span>
            </span>
            <span className="font-mono text-white">{beautyLevel}/100</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={beautyLevel}
            onChange={(e) => setBeautyLevel(parseInt(e.target.value, 10))}
            className="w-full accent-pink-500 cursor-pointer"
          />
        </div>
      )}

      {/* FLOATING TEXT INPUT OVERLAY */}
      {showTextPrompt && (
        <div className="fixed left-4 right-16 bottom-32 z-30 p-3 rounded-2xl bg-black/75 backdrop-blur-md border border-white/20 flex items-center gap-2">
          <input
            type="text"
            value={overlayText}
            onChange={(e) => setOverlayText(e.target.value)}
            placeholder="Texte à afficher sur la vidéo..."
            className="flex-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
          />
          <button
            type="button"
            onClick={() => setShowTextPrompt(false)}
            className="p-2 rounded-xl bg-blue-600 text-white cursor-pointer"
          >
            <Check size={15} />
          </button>
        </div>
      )}

      {/* BOTTOM FLOATING RECORD BAR */}
      <div className="fixed bottom-0 inset-x-0 z-30 pb-7 pt-6 px-6 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            if (!isRecording) onPickGallery();
          }}
          className="flex flex-col items-center gap-1 text-white/90 hover:text-white cursor-pointer"
        >
          <div className="w-11 h-11 rounded-2xl bg-black/50 backdrop-blur-md border border-white/25 flex items-center justify-center">
            <UploadCloud size={20} />
          </div>
          <span className="text-[10px] font-bold">Galerie</span>
        </button>

        {/* Big Record / Stop Button */}
        <button
          type="button"
          onClick={handleToggleRecord}
          disabled={!cameraReady}
          className="relative w-20 h-20 rounded-full border-4 border-white flex items-center justify-center cursor-pointer active:scale-95 transition-transform disabled:opacity-40"
          title={isRecording ? "Arrêter et monter la vidéo" : "Démarrer l'enregistrement"}
        >
          <span
            className={`transition-all duration-200 ${
              isRecording
                ? 'w-8 h-8 rounded-lg bg-rose-600'
                : 'w-16 h-16 rounded-full bg-rose-600'
            }`}
          />
        </button>

        <div className="w-11 flex flex-col items-center gap-1 opacity-90">
          <span className="text-[10px] font-black uppercase tracking-wider text-center">
            {isRecording ? 'Stop' : 'Filmer'}
          </span>
        </div>
      </div>

      {/* STUDIO Bottom Music Drawer accessible directly during filming */}
      <CapCutMusicDrawer
        isOpen={showMusicDrawer}
        selectedMusic={selectedMusic}
        onSelectMusic={(m) => setSelectedMusic(m)}
        onClose={() => setShowMusicDrawer(false)}
      />
    </div>
  );
};
