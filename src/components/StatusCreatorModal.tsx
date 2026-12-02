import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Upload,
  Type,
  Image as ImageIcon,
  Sparkles,
  Send,
  Palette,
  Clock,
  AlertCircle,
  Check,
  Plus,
  Trash2,
  Edit3,
  Mic,
  Square
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  uploadMediaToWorker,
  resolveOwnerIdentity,
  resolveUserLocation,
  getSupportedAudioMimeType,
  getAudioExtensionForMime,
  extractR2Key,
  getWorkerMediaUrl
} from '../services/r2StorageService';
import { getStatusList, deleteWorkerMedia } from '../services/workerService';
import { StatusItem, StatusSlideItem } from '../types';

export interface StatusCreatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStatusPublished?: () => void;
  existingStatus?: StatusItem | null;
}

const GRADIENT_PRESETS = [
  'linear-gradient(135deg, #1e3a8a, #9333ea)', // Blue - Purple
  'linear-gradient(135deg, #dc2626, #f97316)', // Red - Orange
  'linear-gradient(135deg, #059669, #0284c7)', // Emerald - Ocean
  'linear-gradient(135deg, #7c3aed, #db2777)', // Purple - Pink
  'linear-gradient(135deg, #0f172a, #1e293b)', // Dark Slate
  'linear-gradient(135deg, #d97706, #b45309)', // Amber Gold
  'linear-gradient(135deg, #047857, #10b981)', // Forest Mint
  'linear-gradient(135deg, #4f46e5, #06b6d4)'  // Indigo - Cyan
];

const GRADIENT_COLORS: Record<string, [string, string]> = {
  'linear-gradient(135deg, #1e3a8a, #9333ea)': ['#1e3a8a', '#9333ea'],
  'linear-gradient(135deg, #dc2626, #f97316)': ['#dc2626', '#f97316'],
  'linear-gradient(135deg, #059669, #0284c7)': ['#059669', '#0284c7'],
  'linear-gradient(135deg, #7c3aed, #db2777)': ['#7c3aed', '#db2777'],
  'linear-gradient(135deg, #0f172a, #1e293b)': ['#0f172a', '#1e293b'],
  'linear-gradient(135deg, #d97706, #b45309)': ['#d97706', '#b45309'],
  'linear-gradient(135deg, #047857, #10b981)': ['#047857', '#10b981'],
  'linear-gradient(135deg, #4f46e5, #06b6d4)': ['#4f46e5', '#06b6d4']
};

const EMOJI_LIST = ['🔥', '✨', '💎', '🚀', '❤️', '👏', '🎯', '💯', '🙏', '🎓', '⚡', '🌟'];

/**
 * Render a text status onto a vertical 720x1280 JPEG Blob so 100% of statuses
 * flow through the Official Worker (/api/media/upload -> R2 + Firestore "media").
 */
async function renderTextStatusToBlob(text: string, gradientCss: string): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1280;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponible');

  const [c1, c2] = GRADIENT_COLORS[gradientCss] || ['#1e3a8a', '#9333ea'];
  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 46px sans-serif';

  const maxWidth = 600;
  const lineHeight = 64;
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const p of paragraphs) {
    const words = p.split(/\s+/);
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
  }

  const totalHeight = lines.length * lineHeight;
  let startY = (canvas.height - totalHeight) / 2 + lineHeight / 2;
  for (const line of lines) {
    ctx.fillText(line, canvas.width / 2, startY);
    startY += lineHeight;
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Impossible de générer l’image du statut texte.'));
      },
      'image/jpeg',
      0.9
    );
  });
}

export const StatusCreatorModal: React.FC<StatusCreatorModalProps> = ({
  isOpen,
  onClose,
  onStatusPublished,
  existingStatus: propExistingStatus = null
}) => {
  const { currentUser, userProfile } = useAuth();
  const [activeTab, setActiveTab] = useState<'media' | 'audio' | 'text'>('media');
  const [mode, setMode] = useState<'add_slide' | 'edit_last'>('add_slide');

  // Existing user status items from Worker /api/status/list
  const [currentStatus, setCurrentStatus] = useState<StatusItem | null>(propExistingStatus);

  // Media Tab state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [fileType, setFileType] = useState<'image' | 'video'>('image');
  const [caption, setCaption] = useState('');

  // Audio Status state
  const [audioBlobOrFile, setAudioBlobOrFile] = useState<Blob | File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [audioSeconds, setAudioSeconds] = useState(0);
  const audioRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioTimerRef = useRef<any>(null);
  const recordingStartMsRef = useRef<number>(0);
  const recordingMimeRef = useRef<string>('');

  // Text Tab state
  const [textContent, setTextContent] = useState('');
  const [selectedGradient, setSelectedGradient] = useState(GRADIENT_PRESETS[0]);

  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  // Fetch user's existing status strictly from Worker /api/status/list
  useEffect(() => {
    if (!isOpen || !currentUser) return;
    let isMounted = true;
    async function loadUserStatus() {
      try {
        const list = await getStatusList(currentUser!.uid, [currentUser!.uid]);
        const mine = list.filter((s) => (s.ownerId || s.userId) === currentUser!.uid);
        if (!isMounted) return;
        if (mine.length === 0) {
          setCurrentStatus(null);
          return;
        }
        const slides: StatusSlideItem[] = mine.map((s) => ({
          id: s.mediaId || s.id,
          type: s.type,
          mediaUrl: s.url || s.mediaUrl || getWorkerMediaUrl(s.r2Key || s.mediaKey, currentUser!.uid),
          mediaKey: s.mediaKey || s.r2Key,
          r2Key: s.r2Key || s.mediaKey,
          mediaId: s.mediaId || s.id,
          caption: s.caption,
          createdAt: s.createdAt
        }));
        const latest = mine[0];
        setCurrentStatus({
          ...latest,
          slides
        });
      } catch (err) {
        console.warn('Load user Worker status note:', err);
      }
    }
    loadUserStatus();
    return () => {
      isMounted = false;
    };
  }, [isOpen, currentUser?.uid]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 50 * 1024 * 1024) {
      setError('Fichier trop lourd (maximum 50 Mo).');
      return;
    }

    setSelectedFile(file);
    setError(null);

    const isVid = file.type.startsWith('video/');
    setFileType(isVid ? 'video' : 'image');

    const previewUrl = URL.createObjectURL(file);
    setFilePreview(previewUrl);
  };

  // Delete entire user status via Worker
  const handleDeleteStatus = async () => {
    if (!currentUser || !currentStatus) return;
    if (!window.confirm('Voulez-vous vraiment supprimer votre statut ?')) return;

    setDeleting(true);
    try {
      const targetIds = currentStatus.slides && currentStatus.slides.length > 0
        ? currentStatus.slides.map((s) => s.mediaId || s.id).filter(Boolean)
        : [currentStatus.mediaId || currentStatus.id].filter(Boolean);

      await Promise.all(targetIds.map((id) => deleteWorkerMedia(id, currentUser.uid)));
      setCurrentStatus(null);
      setDeleting(false);
      if (onStatusPublished) onStatusPublished();
      onClose();
    } catch (err: any) {
      console.error('Delete Worker status error:', err);
      setError('Erreur lors de la suppression.');
      setDeleting(false);
    }
  };

  const startAudioRec = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone indisponible sur cet appareil.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      audioChunksRef.current = [];
      const chosenMime = getSupportedAudioMimeType();
      recordingMimeRef.current = chosenMime;
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
      audioRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const finalMime = recorder.mimeType || recordingMimeRef.current || audioChunksRef.current[0]?.type || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: finalMime });
        if (blob.size <= 0) {
          setError('Enregistrement vide. Veuillez maintenir plus longtemps.');
          return;
        }
        if (audioPreviewUrl?.startsWith('blob:')) URL.revokeObjectURL(audioPreviewUrl);
        setAudioBlobOrFile(blob);
        setAudioPreviewUrl(URL.createObjectURL(blob));
      };

      recordingStartMsRef.current = Date.now();
      recorder.start(200);
      setIsRecordingAudio(true);
      setAudioSeconds(0);
      setError(null);
      if (audioTimerRef.current) clearInterval(audioTimerRef.current);
      audioTimerRef.current = setInterval(() => setAudioSeconds((s) => s + 1), 1000);
    } catch {
      setError('Permission refusée, clique à nouveau pour autoriser');
    }
  };

  const stopAudioRec = () => {
    if (audioTimerRef.current) clearInterval(audioTimerRef.current);
    if (audioRecorderRef.current && isRecordingAudio) {
      if (audioRecorderRef.current.state !== 'inactive') {
        audioRecorderRef.current.stop();
      }
      audioRecorderRef.current.stream.getTracks().forEach((t) => t.stop());
    }
    setIsRecordingAudio(false);
  };

  const handleAudioFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setError('Audio trop lourd (max 20 Mo).');
      return;
    }
    if (audioPreviewUrl?.startsWith('blob:')) URL.revokeObjectURL(audioPreviewUrl);
    setAudioBlobOrFile(file);
    setAudioPreviewUrl(URL.createObjectURL(file));
    setError(null);
  };

  const handlePublish = async () => {
    if (!currentUser) return;
    setError(null);
    setLoading(true);

    try {
      const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
      const { region, country } = resolveUserLocation(userProfile);
      const ownerAvatarKey = extractR2Key(userProfile?.profileImageKey || userProfile?.photoKey || userProfile?.photoURL || '');

      if (mode === 'edit_last' && currentStatus) {
        const lastSlide = currentStatus.slides && currentStatus.slides.length > 0
          ? currentStatus.slides[currentStatus.slides.length - 1]
          : null;
        const lastId = lastSlide?.mediaId || lastSlide?.id || currentStatus.mediaId || currentStatus.id;
        if (lastId) {
          await deleteWorkerMedia(lastId, currentUser.uid);
        }
      }

      if (activeTab === 'media') {
        if (!selectedFile) {
          setError('Veuillez sélectionner une image ou une vidéo.');
          setLoading(false);
          return;
        }
        await uploadMediaToWorker({
          file: selectedFile,
          userId: currentUser.uid,
          kind: fileType === 'video' ? 'status-video' : 'status-image',
          caption: caption.trim(),
          region,
          country,
          ownerUsername,
          ownerDisplayName,
          ownerAvatarKey
        });
      } else if (activeTab === 'audio') {
        if (!audioBlobOrFile) {
          setError('Veuillez enregistrer ou importer un audio.');
          setLoading(false);
          return;
        }
        const ext = getAudioExtensionForMime(audioBlobOrFile.type);
        await uploadMediaToWorker({
          file: audioBlobOrFile,
          userId: currentUser.uid,
          kind: 'status-audio',
          caption: caption.trim(),
          region,
          country,
          ownerUsername,
          ownerDisplayName,
          ownerAvatarKey,
          fileName: audioBlobOrFile instanceof File ? audioBlobOrFile.name : `status_audio_${Date.now()}.${ext}`
        });
      } else {
        if (!textContent.trim()) {
          setError('Veuillez écrire un texte pour votre statut.');
          setLoading(false);
          return;
        }
        const textImageBlob = await renderTextStatusToBlob(textContent.trim(), selectedGradient);
        await uploadMediaToWorker({
          file: textImageBlob,
          userId: currentUser.uid,
          kind: 'status-image',
          caption: textContent.trim(),
          region,
          country,
          ownerUsername,
          ownerDisplayName,
          ownerAvatarKey,
          fileName: `status_text_${Date.now()}.jpg`
        });
      }

      setLoading(false);
      if (onStatusPublished) onStatusPublished();
      onClose();
    } catch (err: any) {
      console.error('Status publish error:', err);
      setError(err.message || 'Erreur lors de la publication du statut.');
      setLoading(false);
    }
  };

  const slidesCount = currentStatus?.slides?.length || (currentStatus ? 1 : 0);

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-2 sm:p-4 backdrop-blur-md select-none">
      <div className="relative w-full max-w-lg bg-zinc-950 border border-zinc-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[94vh]">
        {/* Header */}
        <header className="p-3.5 sm:p-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/70">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles size={14} className="text-blue-400" />
              <span>{currentStatus ? 'Gérer Mon Statut' : 'Nouveau Statut AUDIS'}</span>
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20 font-medium">
              24h éphémère
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X size={16} />
          </button>
        </header>

        {/* Status Mode Banner if status already exists */}
        {currentStatus && (
          <div className="px-4 py-2.5 bg-blue-600/10 border-b border-blue-500/20 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs text-blue-300">
              <Clock size={13} />
              <span>Statut actif : <strong>{slidesCount} élément(s)</strong></span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMode('add_slide')}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                  mode === 'add_slide' ? 'bg-blue-600 text-white shadow-sm' : 'bg-zinc-800 text-zinc-300'
                }`}
              >
                <Plus size={11} />
                <span>Ajouter dedans</span>
              </button>

              <button
                type="button"
                onClick={() => setMode('edit_last')}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
                  mode === 'edit_last' ? 'bg-blue-600 text-white shadow-sm' : 'bg-zinc-800 text-zinc-300'
                }`}
              >
                <Edit3 size={11} />
                <span>Remplacer</span>
              </button>

              <button
                type="button"
                onClick={handleDeleteStatus}
                disabled={deleting}
                className="p-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white transition-colors cursor-pointer text-[11px]"
                title="Supprimer mon statut"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        )}

        {/* Tab switcher: Media vs Audio vs Text */}
        <div className="grid grid-cols-3 p-1.5 mx-4 mt-3 bg-zinc-900 rounded-2xl border border-zinc-800 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('media')}
            className={`py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'media' ? 'bg-blue-600 text-white shadow-md' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <ImageIcon size={14} />
            <span>Photo / Vidéo</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('audio')}
            className={`py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'audio' ? 'bg-emerald-600 text-white shadow-md' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Mic size={14} />
            <span>Vocal</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('text')}
            className={`py-2 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'text' ? 'bg-blue-600 text-white shadow-md' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Type size={14} />
            <span>Texte</span>
          </button>
        </div>

        {/* Main Body */}
        <main className="p-4 flex-1 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          {activeTab === 'media' ? (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                onChange={handleFileChange}
                className="hidden"
              />

              {!filePreview ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full aspect-[9/12] max-h-72 rounded-2xl border-2 border-dashed border-zinc-700 hover:border-blue-500 bg-zinc-900/50 hover:bg-zinc-900 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all"
                >
                  <div className="w-12 h-12 rounded-2xl bg-blue-500/10 text-blue-400 flex items-center justify-center">
                    <Upload size={22} />
                  </div>
                  <span className="text-xs font-bold text-white">Choisir une image ou vidéo</span>
                  <span className="text-[11px] text-zinc-400">Stockage direct haute qualité (24h)</span>
                </div>
              ) : (
                <div className="relative w-full aspect-[9/12] max-h-72 rounded-2xl overflow-hidden bg-black border border-zinc-800">
                  {fileType === 'video' ? (
                    <video src={filePreview} controls className="w-full h-full object-contain" />
                  ) : (
                    <img src={filePreview} alt="Aperçu" className="w-full h-full object-contain" />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      setFilePreview(null);
                    }}
                    className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black cursor-pointer"
                  >
                    <X size={15} />
                  </button>
                </div>
              )}

              {/* Caption */}
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Légende (facultative)</label>
                <input
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Ajouter une légende à cet élément..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          ) : activeTab === 'audio' ? (
            <div className="space-y-4">
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*"
                onChange={handleAudioFileChange}
                className="hidden"
              />

              <div
                className="w-full aspect-[9/12] max-h-72 rounded-2xl p-6 flex flex-col items-center justify-center gap-4 text-center shadow-inner relative overflow-hidden"
                style={{ background: selectedGradient }}
              >
                {audioPreviewUrl ? (
                  <div className="w-full max-w-xs space-y-3 bg-black/40 backdrop-blur-md p-4 rounded-2xl border border-white/15">
                    <span className="text-xs font-bold text-white block">Statut Vocal prêt</span>
                    <audio src={audioPreviewUrl} controls className="w-full h-9" />
                    <button
                      type="button"
                      onClick={() => {
                        if (audioPreviewUrl.startsWith('blob:')) URL.revokeObjectURL(audioPreviewUrl);
                        setAudioBlobOrFile(null);
                        setAudioPreviewUrl(null);
                      }}
                      className="text-xs text-rose-300 font-bold hover:text-rose-200 cursor-pointer"
                    >
                      Supprimer et réenregistrer
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={isRecordingAudio ? stopAudioRec : startAudioRec}
                      className={`w-20 h-20 rounded-full flex items-center justify-center shadow-2xl transition-all cursor-pointer ${
                        isRecordingAudio
                          ? 'bg-rose-600 text-white animate-pulse scale-105'
                          : 'bg-white text-zinc-950 hover:scale-105'
                      }`}
                    >
                      {isRecordingAudio ? <Square size={28} /> : <Mic size={30} />}
                    </button>
                    <p className="text-xs font-bold text-white drop-shadow">
                      {isRecordingAudio
                        ? `Enregistrement en cours (${audioSeconds}s)... Cliquez pour arrêter`
                        : 'Appuyez pour enregistrer un statut vocal'}
                    </p>
                    {!isRecordingAudio && (
                      <button
                        type="button"
                        onClick={() => audioInputRef.current?.click()}
                        className="px-3.5 py-1.5 rounded-full bg-black/35 border border-white/25 text-white text-[11px] font-semibold hover:bg-black/50 cursor-pointer"
                      >
                        Ou importer un fichier audio
                      </button>
                    )}
                  </>
                )}
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Légende (facultative)</label>
                <input
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Titre ou légende de votre vocal..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Text Canvas Preview */}
              <div
                className="w-full aspect-[9/12] max-h-72 rounded-2xl p-6 flex flex-col items-center justify-center text-center shadow-inner transition-all relative overflow-hidden"
                style={{ background: selectedGradient }}
              >
                <textarea
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  placeholder="Tapez votre statut ici..."
                  rows={4}
                  className="w-full bg-transparent text-white text-xl sm:text-2xl font-black text-center resize-none placeholder-white/60 focus:outline-none drop-shadow-md"
                />

                {/* Quick Emoji bar */}
                <div className="absolute bottom-3 inset-x-3 flex items-center justify-center gap-1.5 overflow-x-auto py-1">
                  {EMOJI_LIST.map((emo) => (
                    <button
                      key={emo}
                      type="button"
                      onClick={() => setTextContent((prev) => prev + emo)}
                      className="text-base p-1 hover:scale-125 transition-transform cursor-pointer"
                    >
                      {emo}
                    </button>
                  ))}
                </div>
              </div>

              {/* Gradient selector */}
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1.5 flex items-center gap-1">
                  <Palette size={12} className="text-purple-400" />
                  <span>Couleur d&apos;arrière-plan</span>
                </label>
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                  {GRADIENT_PRESETS.map((grad, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setSelectedGradient(grad)}
                      className="h-9 rounded-xl border border-white/20 shadow-md relative overflow-hidden cursor-pointer"
                      style={{ background: grad }}
                    >
                      {selectedGradient === grad && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                          <Check size={14} className="text-white" />
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>

        {/* Footer */}
        <footer className="p-3.5 sm:p-4 border-t border-zinc-800 bg-zinc-900/60 flex items-center justify-between gap-3">
          {currentStatus ? (
            <button
              type="button"
              onClick={handleDeleteStatus}
              disabled={deleting}
              className="px-3.5 py-2.5 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Trash2 size={13} />
              <span>Supprimer statut</span>
            </button>
          ) : <div />}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold cursor-pointer"
            >
              Annuler
            </button>

            <button
              type="button"
              onClick={handlePublish}
              disabled={
                loading ||
                (activeTab === 'media' && !selectedFile) ||
                (activeTab === 'audio' && !audioBlobOrFile) ||
                (activeTab === 'text' && !textContent.trim())
              }
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold shadow-lg transition-all flex items-center gap-2 cursor-pointer"
            >
              {loading ? (
                <span>Envoi...</span>
              ) : (
                <>
                  <Send size={14} />
                  <span>{currentStatus ? (mode === 'edit_last' ? 'Modifier mon statut' : 'Ajouter dans mon statut') : 'Publier mon statut'}</span>
                </>
              )}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
