import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Search,
  Video,
  Square,
  RotateCcw,
  Send,
  RefreshCw,
  ArrowLeft,
  AlertCircle
} from 'lucide-react';
import {
  VIDEO_SHAPES,
  ShapeCategory,
  VideoShapeDef,
  getShapeMaskStyle
} from './VideoShapesData';

export interface ShapeVideoRecorderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSendShapedVideo: (result: {
    blob: Blob;
    mimeType: string;
    duration: number;
    shapeId: string;
    fileName: string;
  }) => void;
}

const CATEGORIES: Array<{ id: ShapeCategory; label: string }> = [
  { id: 'all', label: 'Toutes (100)' },
  { id: 'love', label: 'Cœurs & Amour' },
  { id: 'geo', label: 'Géométrie' },
  { id: 'stars', label: 'Étoiles & Fleurs' },
  { id: 'nature', label: 'Nature' },
  { id: 'fun', label: 'Symboles & Fun' }
];

function getSupportedVideoMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  // Prefer mp4 when supported so recorded videos match normal phone gallery videos seamlessly
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9,opus',
    'video/webm'
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {}
  }
  return '';
}

function getCleanVideoBaseMime(rawMime?: string): string {
  const base = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (base.includes('mp4')) return 'video/mp4';
  if (base.includes('quicktime')) return 'video/quicktime';
  return 'video/webm';
}

export const ShapeVideoRecorderModal: React.FC<ShapeVideoRecorderModalProps> = ({
  isOpen,
  onClose,
  onSendShapedVideo
}) => {
  const [selectedShape, setSelectedShape] = useState<VideoShapeDef | null>(null);
  const [category, setCategory] = useState<ShapeCategory>('all');
  const [search, setSearch] = useState('');

  // Camera & Recording state
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedMime, setRecordedMime] = useState<string>('video/webm');
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);

  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<any>(null);
  const startMsRef = useRef<number>(0);

  const stopCameraStream = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {}
    }
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = null;
    }
  };

  const cleanupRecorded = () => {
    if (recordedUrl) {
      try {
        URL.revokeObjectURL(recordedUrl);
      } catch {}
    }
    setRecordedUrl(null);
    setRecordedBlob(null);
    setSeconds(0);
    setIsRecording(false);
  };

  const startCamera = async (mode: 'user' | 'environment') => {
    stopCameraStream();
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Caméra non disponible sur cet appareil.');
      return;
    }
    try {
      const cap = typeof window !== 'undefined' ? (window as any).Capacitor : null;
      if (cap?.isNativePlatform?.() && cap?.Plugins?.AudisPermissions?.requestCameraAndMic) {
        await cap.Plugins.AudisPermissions.requestCameraAndMic();
      }
    } catch {}
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: mode, width: { ideal: 720 }, height: { ideal: 720 } },
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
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
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        liveVideoRef.current.muted = true;
        liveVideoRef.current.play().catch(() => {});
      }
    } catch {
      setCameraError('Permission refusée, clique à nouveau pour autoriser');
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      cleanupRecorded();
      setSelectedShape(null);
      setCameraError(null);
      setSearch('');
      setCategory('all');
    }
    return () => {
      stopCameraStream();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const filteredShapes = VIDEO_SHAPES.filter((s) => {
    if (category !== 'all' && s.category !== category) return false;
    if (search.trim()) {
      return s.name.toLowerCase().includes(search.trim().toLowerCase());
    }
    return true;
  });

  const handleStartRecording = () => {
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') {
      setCameraError('Enregistrement vidéo non supporté.');
      return;
    }
    chunksRef.current = [];
    const mime = getSupportedVideoMimeType();
    const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    recorderRef.current = rec;

    rec.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };

    rec.onstop = () => {
      const cleanMime = getCleanVideoBaseMime(rec.mimeType || mime);
      const blob = new Blob(chunksRef.current, { type: cleanMime });
      chunksRef.current = [];
      if (blob.size > 0) {
        const url = URL.createObjectURL(blob);
        setRecordedBlob(blob);
        setRecordedMime(cleanMime);
        setRecordedUrl(url);
      } else {
        setCameraError('Vidéo vide. Réessaie en enregistrant au moins 1 seconde.');
      }
      stopCameraStream();
    };

    startMsRef.current = Date.now();
    setSeconds(0);
    setIsRecording(true);
    rec.start(200);
    timerRef.current = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startMsRef.current) / 1000);
      setSeconds(elapsed);
      if (elapsed >= 60 && recorderRef.current && recorderRef.current.state === 'recording') {
        handleStopRecording();
      }
    }, 250);
  };

  const handleStopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {}
    }
  };

  const handleRetake = () => {
    cleanupRecorded();
    void startCamera(facingMode);
  };

  const handleConfirmSend = () => {
    if (!recordedBlob || recordedBlob.size === 0 || !selectedShape) return;
    const cleanMime = getCleanVideoBaseMime(recordedMime || recordedBlob.type);
    const ext = cleanMime === 'video/mp4' ? 'mp4' : 'webm';
    const duration = Math.max(1, seconds || Math.round((Date.now() - startMsRef.current) / 1000));
    // Clone detached blob with clean MIME (zero `;codecs=...` suffix) so Worker upload matches normal file-manager videos
    const payloadBlob = recordedBlob.slice(0, recordedBlob.size, cleanMime);
    const payloadShapeId = selectedShape.id;
    stopCameraStream();
    cleanupRecorded();
    setSelectedShape(null);
    onClose();
    onSendShapedVideo({
      blob: payloadBlob,
      mimeType: cleanMime,
      duration,
      shapeId: payloadShapeId,
      fileName: `AUDIS_forme_${payloadShapeId}_${Date.now()}.${ext}`
    });
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 animate-in fade-in"
      onClick={() => {
        if (!isRecording) {
          stopCameraStream();
          onClose();
        }
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[92vh] rounded-3xl bg-zinc-950 border border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <header className="px-4 py-3.5 border-b border-zinc-800 flex items-center justify-between gap-2 shrink-0 bg-zinc-900/70">
          <div className="flex items-center gap-2 min-w-0">
            {selectedShape && (
              <button
                type="button"
                onClick={() => {
                  if (isRecording) handleStopRecording();
                  stopCameraStream();
                  cleanupRecorded();
                  setSelectedShape(null);
                }}
                className="p-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
                title="Changer de forme"
              >
                <ArrowLeft size={16} />
              </button>
            )}
            <div className="min-w-0">
              <h3 className="text-sm font-black text-white truncate">
                {selectedShape
                  ? `Audio-Vidéo • ${selectedShape.name}`
                  : `Choisir une forme (${VIDEO_SHAPES.length})`}
              </h3>
              <p className="text-[11px] text-zinc-400 truncate">
                {selectedShape
                  ? recordedUrl
                    ? 'Aperçu dans la forme avant envoi'
                    : 'Enregistre ton audio-vidéo directement dans cette forme'
                  : 'Sélectionne une forme géométrique pour filmer ton message'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isRecording) handleStopRecording();
              stopCameraStream();
              cleanupRecorded();
              onClose();
            }}
            className="p-2 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white cursor-pointer shrink-0"
            title="Fermer"
          >
            <X size={16} />
          </button>
        </header>

        {!selectedShape ? (
          /* STAGE 1: Spacious 100 Geometric Shapes Picker */
          <div className="flex-1 flex flex-col min-h-0">
            <div className="p-3 sm:p-4 border-b border-zinc-800/80 space-y-3 shrink-0 bg-zinc-950">
              <div className="relative">
                <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher une forme (cœur, cercle, étoile, triangle, goutte...)"
                  className="w-full pl-9 pr-3 py-2 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                      category === c.id
                        ? 'bg-blue-600 text-white shadow-md'
                        : 'bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              {filteredShapes.length === 0 ? (
                <div className="py-12 text-center text-xs text-zinc-500">
                  Aucune forme trouvée pour « {search} »
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-4 sm:gap-5">
                  {filteredShapes.map((shape) => (
                    <button
                      key={shape.id}
                      type="button"
                      onClick={() => {
                        setSelectedShape(shape);
                        void startCamera(facingMode);
                      }}
                      className="group flex flex-col items-center justify-center gap-2.5 p-3.5 sm:p-4 rounded-2xl bg-zinc-900/75 hover:bg-zinc-800/90 border border-zinc-800 hover:border-blue-500/60 transition-all active:scale-95 cursor-pointer"
                    >
                      <div className="w-14 h-14 sm:w-16 sm:h-16 flex items-center justify-center">
                        <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-md">
                          <defs>
                            <linearGradient id={`grad_${shape.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#3b82f6" />
                              <stop offset="100%" stopColor="#a855f7" />
                            </linearGradient>
                          </defs>
                          <path
                            d={shape.path}
                            fill={`url(#grad_${shape.id})`}
                            fillOpacity="0.28"
                            stroke="#60a5fa"
                            strokeWidth="2.5"
                            className="group-hover:fill-opacity-45 transition-all"
                          />
                        </svg>
                      </div>
                      <span className="text-[11px] font-semibold text-zinc-200 group-hover:text-white text-center leading-tight line-clamp-1">
                        {shape.name}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* STAGE 2: Shaped Camera Recorder & Preview */
          <div className="flex-1 flex flex-col items-center justify-between p-4 sm:p-6 gap-5 overflow-y-auto">
            {cameraError && (
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
                className="w-full p-3 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <AlertCircle size={16} className="shrink-0" />
                <span>{cameraError}</span>
              </button>
            )}

            {/* Shaped Video Viewport */}
            <div className="relative w-64 h-64 sm:w-76 sm:h-76 flex items-center justify-center my-auto">
              <div
                className="w-full h-full bg-zinc-900 overflow-hidden relative"
                style={getShapeMaskStyle(selectedShape.id)}
              >
                {recordedUrl ? (
                  <video
                    src={recordedUrl}
                    autoPlay
                    loop
                    playsInline
                    controls={false}
                    className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                  />
                ) : (
                  <video
                    ref={liveVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                  />
                )}
              </div>

              {/* Crisp Outline Overlay matching exact chosen shape */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 w-full h-full"
              >
                <path
                  d={selectedShape.path}
                  fill="none"
                  stroke={isRecording ? '#f43f5e' : '#60a5fa'}
                  strokeWidth="2.5"
                />
              </svg>

              {/* Recording Timer Badge */}
              {(isRecording || recordedUrl) && (
                <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-zinc-900 border border-zinc-700 text-xs font-mono font-bold text-white flex items-center gap-1.5 shadow-lg">
                  {isRecording && <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />}
                  <span>
                    {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
                  </span>
                </div>
              )}
            </div>

            {/* Recorder / Preview Controls */}
            <div className="w-full flex items-center justify-center gap-4 pt-2">
              {!recordedUrl ? (
                <>
                  <button
                    type="button"
                    disabled={isRecording}
                    onClick={() => {
                      const nextMode = facingMode === 'user' ? 'environment' : 'user';
                      setFacingMode(nextMode);
                      void startCamera(nextMode);
                    }}
                    className="p-3 rounded-2xl bg-zinc-900 border border-zinc-800 text-zinc-200 hover:bg-zinc-800 disabled:opacity-40 cursor-pointer"
                    title="Changer de caméra"
                  >
                    <RefreshCw size={20} />
                  </button>

                  {!isRecording ? (
                    <button
                      type="button"
                      disabled={Boolean(cameraError)}
                      onClick={handleStartRecording}
                      className="px-6 py-3.5 rounded-full bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-bold text-xs flex items-center gap-2 shadow-xl active:scale-95 transition-all cursor-pointer"
                    >
                      <Video size={18} />
                      <span>Démarrer la vidéo</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStopRecording}
                      className="px-6 py-3.5 rounded-full bg-zinc-800 border-2 border-rose-500 text-white font-bold text-xs flex items-center gap-2 shadow-xl animate-pulse cursor-pointer"
                    >
                      <Square size={16} className="fill-rose-500 text-rose-500" />
                      <span>Arrêter</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleRetake}
                    className="px-4 py-3 rounded-2xl bg-zinc-900 border border-zinc-700 text-zinc-200 hover:bg-zinc-800 text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw size={16} />
                    <span>Refaire</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleConfirmSend}
                    className="px-6 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-2 shadow-xl cursor-pointer"
                  >
                    <Send size={16} />
                    <span>Envoyer</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
