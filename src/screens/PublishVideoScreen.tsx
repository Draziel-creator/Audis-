import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  Camera,
  UploadCloud,
  Play,
  Pause,
  Scissors,
  Type,
  Music,
  Sparkles,
  FastForward,
  Tag,
  ShoppingBag,
  Globe,
  Lock,
  Check,
  X,
  Layers,
  AlertCircle,
  FileText,
  Image as ImageIcon,
  Wand2,
  Plus,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Volume2,
  VolumeX,
  Star
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { uploadVideoToR2 } from '../services/videoStorageService';
import { resolveOwnerIdentity, resolveUserLocation, extractR2Key, uploadMediaToWorker } from '../services/r2StorageService';
import { ServiceItem, LinkedProductInfo, StudioTimelineClip, StudioOverlayClip } from '../types';
import { db, collection, query, where, getDocs, addDoc, serverTimestamp } from '../firebase/firebase';
import { getUserSubscription, hasActiveAccountBoost } from '../services/subscriptionService';
import { boostMedia } from '../services/workerService';
import { resolveAmbassadorBadgeLabel, syncUserCreatorStats, trackFilleulAmbassadorActivity } from '../services/ambassadorService';
import { CapCutMusicDrawer, SelectedStudioMusic } from '../components/CapCutMusicDrawer';
import { PixabayPickerDrawer, StudioLibraryInsertMode, StudioLibrarySelection } from '../components/PixabayPickerDrawer';
import { SelfieCameraFullscreen } from '../components/SelfieCameraFullscreen';
import { saveVideoStudioMetadata } from '../services/musicService';
import { AUDIS_GROQ_WORKER_URL } from '../config/mediaApis';
import { HashtagAutocompleteInput } from '../components/HashtagAutocompleteInput';
import { WorldRegionSelector } from '../components/WorldRegionSelector';
import { incrementHashtagCounts, incrementRegionCount } from '../services/discoveryMetadataService';
import { formatExactPrice } from '../utils/currency';
import { notifyFollowersOnVideoPublish } from '../services/notificationService';

interface PublishVideoScreenProps {
  onBack: () => void;
  onPublishedSuccess: () => void;
}

const COMMERCIAL_FILTERS = [
  { id: 'none', label: 'Naturel', filterStyle: 'none' },
  { id: 'studio', label: 'Studio Pro', filterStyle: 'contrast(1.15) brightness(1.05) saturate(1.1)' },
  { id: 'gold', label: 'Gold Luxury', filterStyle: 'sepia(0.2) contrast(1.1) brightness(1.08)' },
  { id: 'dark', label: 'High Contrast', filterStyle: 'contrast(1.3) brightness(0.95)' },
  { id: 'warm', label: 'Marché Chaleureux', filterStyle: 'hue-rotate(-10deg) saturate(1.2)' },
  { id: 'cool', label: 'Tech Épuré', filterStyle: 'hue-rotate(15deg) contrast(1.1)' }
];

const COMMERCIAL_BADGES = [
  'PROMO -20%',
  'NOUVEAU',
  'STOCK LIMITÉ',
  'LIVRAISON RAPIDE',
  'CERTIFIÉ AUDIS'
];

const SUBTITLE_LANGUAGES = [
  'Français',
  'English',
  'Kiswahili',
  'Lingala',
  'Español'
];

export const PublishVideoScreen: React.FC<PublishVideoScreenProps> = ({
  onBack,
  onPublishedSuccess
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();

  // Workflow: 'select' -> 'editor' (STUDIO) -> 'publish'
  const [step, setStep] = useState<'select' | 'editor' | 'publish'>('select');

  // Video source
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string>('');
  const [isCameraOpen, setIsCameraOpen] = useState<boolean>(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraInitError, setCameraInitError] = useState<string | null>(null);
  const [videoDuration, setVideoDuration] = useState<number>(30);
  const [currentPlayTime, setCurrentPlayTime] = useState<number>(0);

  // Video Player & Music Preview Refs
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoPlayerRef = useRef<HTMLVideoElement | null>(null);
  const seqVideoRef = useRef<HTMLVideoElement | null>(null);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);

  // STUDIO Editor Tools
  const [selectedTool, setSelectedTool] = useState<'trim' | 'text' | 'subtitles' | 'filter' | 'speed' | 'badges' | 'timeline' | null>(null);
  const [showMusicDrawer, setShowMusicDrawer] = useState<boolean>(false);
  const [showLibraryDrawer, setShowLibraryDrawer] = useState<boolean>(false);
  const [libraryDefaultMode, setLibraryDefaultMode] = useState<StudioLibraryInsertMode>('sequence');
  const [studioCoverUrl, setStudioCoverUrl] = useState<string>('');
  const [trimStart, setTrimStart] = useState<number>(0);
  const [trimEnd, setTrimEnd] = useState<number>(30);
  const [videoSpeed, setVideoSpeed] = useState<number>(1);
  const [activeFilter, setActiveFilter] = useState<string>('none');

  // Draggable Text Overlay
  const [overlayText, setOverlayText] = useState<string>('');
  const [overlayTextColor, setOverlayTextColor] = useState<string>('#ffffff');
  const [overlayTextPos, setOverlayTextPos] = useState<'top' | 'middle' | 'bottom'>('top');
  const [overlayTextX, setOverlayTextX] = useState<number>(50);
  const [overlayTextY, setOverlayTextY] = useState<number>(18);
  const draggingTextRef = useRef<boolean>(false);
  const draggingOverlayIdRef = useRef<string | null>(null);

  // AI Subtitles
  const [subtitles, setSubtitles] = useState<string>('');
  const [subtitleLanguage, setSubtitleLanguage] = useState<string>('Français');
  const [generatingSubtitles, setGeneratingSubtitles] = useState<boolean>(false);

  // Music & Volume Mixing
  const [selectedMusic, setSelectedMusic] = useState<SelectedStudioMusic | null>(null);
  const [muteOriginalAudio, setMuteOriginalAudio] = useState<boolean>(false);
  const [originalVolume, setOriginalVolume] = useState<number>(0.65);
  const [musicVolume, setMusicVolume] = useState<number>(0.9);

  // Multi-clip Sequence + Overlay Layers
  const [timelineClips, setTimelineClips] = useState<StudioTimelineClip[]>([]);
  const [overlayClips, setOverlayClips] = useState<StudioOverlayClip[]>([]);
  const [activeSequenceIndex, setActiveSequenceIndex] = useState<number>(-1); // -1 = main video, >= 0 = timelineClips[i]
  const [deviceMediaTargetMode, setDeviceMediaTargetMode] = useState<'sequence' | 'overlay'>('sequence');
  const [uploadingStudioClip, setUploadingStudioClip] = useState<boolean>(false);

  const [selectedBadges, setSelectedBadges] = useState<string[]>([]);

  // Final Publish Form (Step 3)
  const [composerMode, setComposerMode] = useState<'creator' | 'vendeur'>('vendeur');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [countryName, setCountryName] = useState(userProfile?.country || '');
  const [countryCode, setCountryCode] = useState('');
  const [regionName, setRegionName] = useState(userProfile?.city || '');
  const [visibility, setVisibility] = useState<'public' | 'followers'>('public');

  // Seller Multi-Product Pinning & Signature Toggle
  const [sellerCatalog, setSellerCatalog] = useState<ServiceItem[]>([]);
  const [pinnedProducts, setPinnedProducts] = useState<LinkedProductInfo[]>([]);
  const [manualProductName, setManualProductName] = useState('');
  const [manualProductPrice, setManualProductPrice] = useState('');
  const [includeSignature, setIncludeSignature] = useState(true);

  const [isPublishing, setIsPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishNotice, setPublishNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const timelineMediaInputRef = useRef<HTMLInputElement | null>(null);
  const prevPreviewUrlRef = useRef<string>('');

  // Load user catalog for product pinning
  useEffect(() => {
    if (!currentUser) return;
    const q = query(collection(db, 'services'), where('ownerId', '==', currentUser.uid));
    getDocs(q)
      .then((snap) => {
        const items: ServiceItem[] = [];
        snap.forEach((d) => items.push({ id: d.id, ...d.data() } as ServiceItem));
        setSellerCatalog(items);
      })
      .catch(console.warn);
  }, [currentUser]);

  // Safely revoke stale blob preview URLs
  useEffect(() => {
    const previous = prevPreviewUrlRef.current;
    if (previous && previous !== videoPreviewUrl && previous.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(previous);
      } catch {}
    }
    prevPreviewUrlRef.current = videoPreviewUrl;
  }, [videoPreviewUrl]);

  useEffect(() => {
    return () => {
      if (prevPreviewUrlRef.current && prevPreviewUrlRef.current.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(prevPreviewUrlRef.current);
        } catch {}
      }
    };
  }, []);

  // Ensure main video mounts & plays immediately when entering editor (fixes Camera -> Editor black screen)
  useEffect(() => {
    if (step !== 'editor' || !videoPreviewUrl || activeSequenceIndex !== -1) return;
    const vid = videoPlayerRef.current;
    if (!vid) return;
    try {
      vid.load();
      vid.playbackRate = videoSpeed;
      vid.muted = muteOriginalAudio;
      vid.volume = muteOriginalAudio ? 0 : Math.max(0, Math.min(1, originalVolume));
      if (isPlaying) {
        vid.play().catch(() => {});
      }
    } catch {}
  }, [step, videoPreviewUrl, activeSequenceIndex]);

  // Apply live mute & volume settings without reloading video
  useEffect(() => {
    const vid = videoPlayerRef.current;
    if (vid) {
      vid.muted = muteOriginalAudio;
      vid.volume = muteOriginalAudio ? 0 : Math.max(0, Math.min(1, originalVolume));
      vid.playbackRate = videoSpeed;
    }
    if (seqVideoRef.current) {
      seqVideoRef.current.muted = muteOriginalAudio;
      seqVideoRef.current.volume = muteOriginalAudio ? 0 : Math.max(0, Math.min(1, originalVolume));
      seqVideoRef.current.playbackRate = videoSpeed;
    }
    if (musicAudioRef.current) {
      musicAudioRef.current.volume = Math.max(0, Math.min(1, musicVolume));
    }
  }, [muteOriginalAudio, originalVolume, musicVolume, videoSpeed]);

  // Synchronize selected streaming music playback with editor preview play/pause
  useEffect(() => {
    const audio = musicAudioRef.current;
    if (!audio) return;
    if (step === 'editor' && selectedMusic?.audioUrl && isPlaying && !showMusicDrawer) {
      if (audio.src !== selectedMusic.audioUrl) {
        audio.src = selectedMusic.audioUrl;
      }
      audio.volume = Math.max(0, Math.min(1, musicVolume));
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [step, selectedMusic?.audioUrl, isPlaying, showMusicDrawer, musicVolume]);

  // Advance timed image clips cleanly inside Studio preview
  useEffect(() => {
    if (step !== 'editor' || !isPlaying || activeSequenceIndex < 0) return;
    const clip = timelineClips[activeSequenceIndex];
    if (!clip) {
      setActiveSequenceIndex(-1);
      return;
    }
    if (clip.kind === 'image') {
      const ms = Math.max(1500, (clip.durationSec || 4) * 1000);
      const timer = setTimeout(() => {
        if (activeSequenceIndex + 1 < timelineClips.length) {
          setActiveSequenceIndex(activeSequenceIndex + 1);
        } else {
          setActiveSequenceIndex(-1);
        }
      }, ms);
      return () => clearTimeout(timer);
    }
  }, [step, isPlaying, activeSequenceIndex, timelineClips]);

  // Handle Video file selection from device gallery
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      setVideoFile(file);
      setVideoPreviewUrl(url);
      setActiveSequenceIndex(-1);
      setIsCameraOpen(false);
      setIsPlaying(true);
      setStep('editor');
    }
  };

  // Add image or video from device gallery into Timeline sequence or Overlay layer
  const handleAddDeviceStudioClip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      setPublishError('Veuillez sélectionner une image ou une vidéo valide.');
      return;
    }

    let finalUrl = URL.createObjectURL(file);
    if (currentUser) {
      setUploadingStudioClip(true);
      try {
        const res = await uploadMediaToWorker({
          file,
          userId: currentUser.uid,
          kind: isVideo ? 'feed-video' : 'product-image',
          caption: file.name,
        });
        if (res.fileUrl) {
          URL.revokeObjectURL(finalUrl);
          finalUrl = res.fileUrl;
        }
      } catch {
        // Keep local object URL for preview if upload unavailable offline
      } finally {
        setUploadingStudioClip(false);
      }
    }

    const id = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (deviceMediaTargetMode === 'overlay') {
      setOverlayClips((prev) => [
        ...prev,
        {
          id,
          kind: isVideo ? 'video' : 'image',
          url: finalUrl,
          label: file.name.replace(/\.[^/.]+$/, ''),
          xPct: 72,
          yPct: 68,
          scale: 1
        }
      ]);
    } else {
      setTimelineClips((prev) => [
        ...prev,
        {
          id,
          kind: isVideo ? 'video' : 'image',
          url: finalUrl,
          durationSec: isImage ? 4 : undefined,
          label: file.name.replace(/\.[^/.]+$/, ''),
          source: 'gallery'
        }
      ]);
    }
  };

  const handleLibrarySelection = (selection: StudioLibrarySelection) => {
    const id = `lib_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (selection.mode === 'thumbnail') {
      setStudioCoverUrl(selection.url);
    } else if (selection.mode === 'overlay') {
      setOverlayClips((prev) => [
        ...prev,
        {
          id,
          kind: selection.kind,
          url: selection.url,
          label: selection.label || 'Overlay AUDIS',
          xPct: 72,
          yPct: 68,
          scale: 1
        }
      ]);
    } else {
      setTimelineClips((prev) => [
        ...prev,
        {
          id,
          kind: selection.kind,
          url: selection.url,
          durationSec: selection.kind === 'image' ? 4 : undefined,
          label: selection.label || 'Clip AUDIS',
          source: 'library'
        }
      ]);
    }
  };

  const handleMoveTimelineClip = (idx: number, dir: -1 | 1) => {
    setTimelineClips((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleRemoveTimelineClip = (id: string) => {
    setTimelineClips((prev) => prev.filter((c) => c.id !== id));
    setActiveSequenceIndex(-1);
  };

  const handleRemoveOverlayClip = (id: string) => {
    setOverlayClips((prev) => prev.filter((c) => c.id !== id));
  };

  // Drag handlers for text & overlay elements inside Video Stage
  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const xPct = Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(8, Math.min(90, ((e.clientY - rect.top) / rect.height) * 100));

    if (draggingTextRef.current) {
      setOverlayTextX(Math.round(xPct * 10) / 10);
      setOverlayTextY(Math.round(yPct * 10) / 10);
      setOverlayTextPos(yPct < 35 ? 'top' : yPct > 65 ? 'bottom' : 'middle');
    } else if (draggingOverlayIdRef.current) {
      const targetId = draggingOverlayIdRef.current;
      setOverlayClips((prev) =>
        prev.map((ov) =>
          ov.id === targetId ? { ...ov, xPct: Math.round(xPct * 10) / 10, yPct: Math.round(yPct * 10) / 10 } : ov
        )
      );
    }
  };

  const handleStagePointerUp = () => {
    draggingTextRef.current = false;
    draggingOverlayIdRef.current = null;
  };

  // Start fullscreen camera recording (permission requested strictly inside this user click)
  const handleStartCamera = async () => {
    setCameraInitError(null);
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      setCameraStream(null);
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraInitError('Caméra indisponible sur cet appareil.');
      setIsCameraOpen(true);
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'user' },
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
      setCameraStream(stream);
      setCameraInitError(null);
      setIsCameraOpen(true);
    } catch {
      setCameraStream(null);
      setCameraInitError('Permission refusée, clique à nouveau pour autoriser');
      setIsCameraOpen(true);
    }
  };

  // Auto-generate timed subtitles in chosen language via Groq Worker (zero intro chatter)
  const handleAutoGenerateSubtitles = async () => {
    setGeneratingSubtitles(true);
    try {
      const contextHints = [
        overlayText ? `Texte affiché: "${overlayText}".` : '',
        title ? `Titre: "${title}".` : '',
        selectedMusic ? `Musique: "${selectedMusic.title}".` : '',
        pinnedProducts[0] ? `Produit présenté: "${pinnedProducts[0].title}".` : '',
        `Durée: ${Math.max(3, Math.round(trimEnd - trimStart))} secondes.`
      ]
        .filter(Boolean)
        .join(' ');

      const exactInstruction = `Génère uniquement les sous-titres de cette vidéo, en ${subtitleLanguage}, avec les timecodes, sans phrase d'introduction, sans dire Bonjour, sans dire je suis l'assistant. Juste les sous-titres. Contexte: ${contextHints || 'Présentation produit AUDIS.'}`;

      const res = await fetch(AUDIS_GROQ_WORKER_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendeurId: currentUser?.uid || 'studio',
          message: exactInstruction,
          historique: [],
          isFirstMessage: false
        })
      });
      if (res.ok) {
        const data = await res.json();
        const raw = String(data?.reponse || '')
          .replace(/^(bonjour|salut|bienvenue|voici|je suis[^.\n]*)[!:,.\s-]*/i, '')
          .replace(/^["']|["']$/g, '')
          .trim();
        if (raw) {
          setSubtitles(raw.slice(0, 600));
          return;
        }
      }
      setSubtitles(`00:00 - 00:04 : ${overlayText || 'Découvrez cette nouveauté sur AUDIS !'}`);
    } catch {
      setSubtitles(`00:00 - 00:04 : ${overlayText || 'Disponible maintenant sur AUDIS !'}`);
    } finally {
      setGeneratingSubtitles(false);
    }
  };

  const handleToggleBadge = (b: string) => {
    setSelectedBadges((prev) =>
      prev.includes(b) ? prev.filter((item) => item !== b) : [...prev, b]
    );
  };

  const handleToggleCatalogProduct = (item: ServiceItem) => {
    setPinnedProducts((prev) => {
      const exists = prev.some((p) => p.id === item.id);
      if (exists) {
        return prev.filter((p) => p.id !== item.id);
      }
      return [
        ...prev,
        {
          id: item.id,
          title: item.title,
          price: item.price,
          currency: item.currency || 'USD',
          imageUrl: item.imageUrl,
          imageKey: item.imageKeys?.[0] || item.r2Key || extractR2Key(item.imageUrl),
          type: item.type,
          category: item.category
        }
      ];
    });
  };

  // Final Publish Handler
  const handleFinalPublish = async () => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour publier cette vidéo');
      return;
    }
    if (!title.trim()) {
      setPublishError('Veuillez renseigner un titre pour votre vidéo.');
      return;
    }

    setPublishError(null);
    setPublishNotice(null);
    setIsPublishing(true);

    try {
      if (!videoFile) {
        setPublishError('Veuillez sélectionner ou filmer une vidéo avant de publier.');
        setIsPublishing(false);
        return;
      }

      const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
      const { region: fallbackRegion, country: fallbackCountry } = resolveUserLocation(userProfile);
      const finalRegion = regionName.trim() || fallbackRegion;
      const finalCountry = countryName.trim() || fallbackCountry;
      const ownerAvatarKey = extractR2Key(
        userProfile?.profileImageKey || userProfile?.photoKey || userProfile?.photoURL || ''
      );

      const parsedHashtags = hashtags
        .split(/[\s,]+/)
        .map((h) => h.trim())
        .filter(Boolean)
        .map((h) => (h.startsWith('#') ? h : `#${h}`));

      // Persist multi-product pinning strictly when in Vendeur mode
      let finalPinnedProducts: LinkedProductInfo[] =
        composerMode === 'vendeur' ? [...pinnedProducts] : [];

      if (composerMode === 'vendeur' && manualProductName.trim()) {
        const manualPrice = parseFloat(manualProductPrice) || 0;
        const createdServiceRef = await addDoc(collection(db, 'services'), {
          ownerId: currentUser.uid,
          ownerName: ownerDisplayName || ownerUsername,
          ownerUsername,
          ownerDisplayName,
          ownerPhoto: userProfile?.photoURL || currentUser.photoURL || '',
          ownerIsAmbassador: Boolean(userProfile?.isAmbassador || resolveAmbassadorBadgeLabel(userProfile)),
          ownerAmbassadorBadge: resolveAmbassadorBadgeLabel(userProfile) || '',
          title: manualProductName.trim(),
          description: description.trim() || title.trim(),
          imageUrl: userProfile?.photoURL || '',
          type: 'Produit',
          category: 'Produits',
          price: manualPrice,
          currency: 'USD',
          status: 'actif',
          likes: 0,
          city: regionName.trim() || '',
          region: finalRegion,
          country: finalCountry,
          createdAt: serverTimestamp()
        });
        finalPinnedProducts.push({
          id: createdServiceRef.id,
          title: manualProductName.trim(),
          price: manualPrice,
          currency: 'USD',
          imageUrl: userProfile?.photoURL || undefined,
          imageKey: ownerAvatarKey || undefined,
          type: 'Produit'
        });
      }

      const primaryProduct = finalPinnedProducts[0];
      const attachedProductId = primaryProduct?.id || undefined;
      const attachedProductTitle = primaryProduct?.title || undefined;
      const attachedProductPrice = primaryProduct ? primaryProduct.price : undefined;
      const attachedProductImageKey = primaryProduct
        ? extractR2Key(primaryProduct.imageKey || primaryProduct.imageUrl || '') || undefined
        : undefined;

      const captionPayload = [title.trim(), description.trim(), ...parsedHashtags]
        .filter(Boolean)
        .join(' ');

      // Upload video via Worker -> R2
      const uploadRes = await uploadVideoToR2(videoFile, {
        userId: currentUser.uid,
        kind: 'feed-video',
        caption: captionPayload,
        title: title.trim(),
        price: 0,
        region: finalRegion,
        country: countryCode || finalCountry,
        watermark: includeSignature ? '1' : '0',
        visibility,
        ownerUsername,
        ownerDisplayName,
        ownerAvatarKey,
        hashtags: parsedHashtags,
        attachedProductId,
        attachedProductTitle,
        attachedProductPrice,
        attachedProductImageKey
      });

      // Persist Studio metadata (music, audio mix, clips, overlays, draggable text, visibility, multi-products, location, hashtags)
      if (uploadRes.mediaId) {
        const posterPhoto = userProfile?.photoURL || currentUser.photoURL || '';
        const fallbackOriginalMusic = {
          title: 'Son original AUDIS',
          artist: ownerDisplayName || ownerUsername || 'Créateur AUDIS',
          artistId: currentUser.uid,
          artistPhoto: posterPhoto,
          source: 'original' as const
        };

        const persistedTimeline = timelineClips.filter((c) => !c.url.startsWith('blob:'));
        const persistedOverlays = overlayClips.filter((c) => !c.url.startsWith('blob:'));

        await saveVideoStudioMetadata(uploadRes.mediaId, {
          ownerId: currentUser.uid,
          composerMode,
          visibility,
          musicTrack: selectedMusic
            ? {
                id: selectedMusic.id,
                musicId: selectedMusic.musicId,
                title: selectedMusic.title,
                artist: selectedMusic.artist,
                audioUrl: selectedMusic.audioUrl,
                audioKey: selectedMusic.audioKey,
                coverUrl: selectedMusic.coverUrl,
                artistId: selectedMusic.artistId,
                artistPhoto: selectedMusic.artistPhoto || selectedMusic.coverUrl || posterPhoto,
                source: selectedMusic.source || 'audis'
              }
            : fallbackOriginalMusic,
          muteOriginalAudio: Boolean(muteOriginalAudio),
          originalVolume: muteOriginalAudio ? 0 : originalVolume,
          musicVolume,
          thumbnailUrl: studioCoverUrl || undefined,
          subtitles: subtitles.trim() || undefined,
          subtitleLanguage: subtitles.trim() ? subtitleLanguage : undefined,
          videoFilters: activeFilter !== 'none' ? activeFilter : undefined,
          speed: videoSpeed !== 1 ? videoSpeed : undefined,
          trimStart,
          trimEnd,
          timelineClips: persistedTimeline.length > 0 ? persistedTimeline : undefined,
          overlayClips: persistedOverlays.length > 0 ? persistedOverlays : undefined,
          pinnedProducts: finalPinnedProducts.length > 0 ? finalPinnedProducts : undefined,
          hashtags: parsedHashtags.length > 0 ? parsedHashtags : undefined,
          region: regionName.trim() || undefined,
          country: finalCountry || undefined,
          commercialBadges: selectedBadges.length > 0 ? selectedBadges : undefined,
          textOverlays: overlayText.trim()
            ? [
                {
                  text: overlayText.trim(),
                  color: overlayTextColor,
                  position: overlayTextPos,
                  xPct: overlayTextX,
                  yPct: overlayTextY
                }
              ]
            : undefined
        });
      }

      // Increment Firestore autocomplete counters in background
      if (parsedHashtags.length > 0) {
        incrementHashtagCounts(parsedHashtags).catch(() => {});
      }
      if (regionName.trim()) {
        incrementRegionCount({
          countryCode: countryCode || undefined,
          countryName: countryName.trim() || undefined,
          regionName: regionName.trim()
        }).catch(() => {});
      }

      // Inherit active whole-account boost if enabled
      try {
        const sub = await getUserSubscription(currentUser.uid);
        const accBoost = hasActiveAccountBoost(sub, userProfile);
        if (accBoost.active && uploadRes.mediaId) {
          await boostMedia({
            userId: currentUser.uid,
            mediaId: uploadRes.mediaId,
            mode: 'single',
            days: Math.max(1, accBoost.daysLeft)
          });
        }
      } catch {}

      trackFilleulAmbassadorActivity(currentUser.uid, 'publish', 'video', userProfile).catch(() => {});
      if (userProfile) {
        syncUserCreatorStats(userProfile).catch(() => {});
      }

      if (uploadRes.mediaId) {
        notifyFollowersOnVideoPublish({
          creatorId: currentUser.uid,
          creatorName: ownerDisplayName || ownerUsername || 'Créateur AUDIS',
          creatorPhoto: userProfile?.photoURL || currentUser.photoURL || '',
          videoId: uploadRes.mediaId,
          videoTitle: title.trim() || 'Nouveau Réel AUDIS',
          thumbnailUrl: studioCoverUrl || userProfile?.photoURL || ''
        }).catch(() => {});
      }

      onPublishedSuccess();
    } catch (e: any) {
      console.error('Publish video error:', e);
      setPublishError(e?.message || 'Erreur lors de la publication.');
    } finally {
      setIsPublishing(false);
    }
  };

  const activeSequenceClip = activeSequenceIndex >= 0 ? timelineClips[activeSequenceIndex] : null;
  const activeFilterStyle = COMMERCIAL_FILTERS.find((f) => f.id === activeFilter)?.filterStyle || 'none';

  return (
    <div className="fixed inset-0 md:left-20 lg:left-60 z-30 bg-zinc-950 text-white flex flex-col overflow-hidden select-none">
      {/* Top Header */}
      <header
        className={`min-h-14 px-4 py-2 flex items-center justify-between shrink-0 z-30 ${
          step === 'select'
            ? 'absolute top-0 inset-x-0 bg-transparent border-transparent'
            : 'border-b border-zinc-800 bg-zinc-900/80 backdrop-blur-md'
        }`}
        style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 10px)' }}
      >
        <button
          type="button"
          onClick={() => {
            if (step === 'publish') setStep('editor');
            else if (step === 'editor') setStep('select');
            else onBack();
          }}
          className="p-2 -ml-2 text-white/90 hover:text-white cursor-pointer drop-shadow"
        >
          <ArrowLeft size={20} />
        </button>

        <h2 className="text-xs font-black uppercase tracking-widest text-white drop-shadow">
          {step === 'select' && 'STUDIO'}
          {step === 'editor' && 'STUDIO'}
          {step === 'publish' && 'Publication & Vente'}
        </h2>

        {step === 'editor' && (
          <button
            type="button"
            onClick={() => setStep('publish')}
            className="px-3.5 py-1.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md cursor-pointer transition-all"
          >
            Suivant
          </button>
        )}

        {step === 'publish' && (
          <button
            type="button"
            disabled={isPublishing}
            onClick={handleFinalPublish}
            className="px-4 py-1.5 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 text-white font-black text-xs shadow-lg cursor-pointer"
          >
            {isPublishing ? 'Publication...' : 'Publier'}
          </button>
        )}

        {step === 'select' && <div className="w-8" />}
      </header>

      {/* Hidden audio player syncing music in STUDIO Editor */}
      <audio ref={musicAudioRef} loop className="hidden" />

      {/* =========================================================================
          STEP 1: SELECT VIDEO (Local Fullscreen Background Video + Transparent Buttons)
         ========================================================================= */}
      {step === 'select' && (
        <div
          className="relative flex-1 w-full h-full flex flex-col items-center justify-end pb-16 px-6 overflow-hidden"
          style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 64px)' }}
        >
          <video
            src="/assets/videos/fond_publication.mp4"
            autoPlay
            loop
            muted
            playsInline
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/40 pointer-events-none" />

          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="relative z-10 w-full max-w-sm space-y-6 text-center">
            <div className="space-y-1.5">
              <h3 className="text-xl font-black tracking-tight text-white drop-shadow-lg">
                AUDIS STUDIO
              </h3>
              <p className="text-xs text-white/85 font-medium drop-shadow">
                Importez depuis votre galerie ou filmez en direct pour créer votre vidéo.
              </p>
            </div>

            <div className="w-full space-y-3.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-4 px-5 rounded-2xl bg-transparent hover:bg-white/10 border border-white/65 text-white font-bold text-sm tracking-wide backdrop-blur-[2px] flex items-center justify-center gap-3 transition-all active:scale-[0.99] cursor-pointer shadow-[0_0_24px_rgba(0,0,0,0.28)]"
              >
                <UploadCloud size={19} className="text-white" />
                <span>Choisir depuis la galerie</span>
              </button>

              <button
                type="button"
                onClick={handleStartCamera}
                className="w-full py-4 px-5 rounded-2xl bg-transparent hover:bg-white/10 border border-white/65 text-white font-bold text-sm tracking-wide backdrop-blur-[2px] flex items-center justify-center gap-3 transition-all active:scale-[0.99] cursor-pointer shadow-[0_0_24px_rgba(0,0,0,0.28)]"
              >
                <Camera size={19} className="text-white" />
                <span>Filmer avec la caméra</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          STEP 2: STUDIO VIDEO EDITOR (Multi-Clip Timeline, Overlays, Music Mix, Subtitles)
         ========================================================================= */}
      {step === 'editor' && (
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden relative bg-black">
          <input
            ref={timelineMediaInputRef}
            type="file"
            accept="image/*,video/*"
            onChange={handleAddDeviceStudioClip}
            className="hidden"
          />

          {/* Main Fullscreen STUDIO Video Stage */}
          <div
            ref={stageRef}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerCancel={handleStagePointerUp}
            className="flex-1 relative flex items-center justify-center bg-black overflow-hidden"
          >
            {studioCoverUrl && (
              <img
                src={studioCoverUrl}
                alt="Fond Studio"
                className="absolute inset-0 w-full h-full object-cover opacity-35 blur-md pointer-events-none"
              />
            )}

            {activeSequenceClip ? (
              activeSequenceClip.kind === 'image' ? (
                <img
                  src={activeSequenceClip.url}
                  alt={activeSequenceClip.label || 'Clip image'}
                  style={{ filter: activeFilterStyle }}
                  className="relative z-10 w-full h-full object-contain"
                />
              ) : (
                <video
                  key={activeSequenceClip.id}
                  ref={seqVideoRef}
                  src={activeSequenceClip.url}
                  autoPlay={isPlaying}
                  playsInline
                  muted={muteOriginalAudio}
                  onEnded={() => {
                    if (activeSequenceIndex + 1 < timelineClips.length) {
                      setActiveSequenceIndex(activeSequenceIndex + 1);
                    } else {
                      setActiveSequenceIndex(-1);
                    }
                  }}
                  style={{ filter: activeFilterStyle }}
                  className="relative z-10 w-full h-full object-contain"
                />
              )
            ) : (
              <video
                key={videoPreviewUrl}
                ref={videoPlayerRef}
                src={videoPreviewUrl}
                autoPlay
                loop={timelineClips.length === 0}
                playsInline
                muted={muteOriginalAudio}
                onLoadedMetadata={(e) => {
                  const rawDur = e.currentTarget.duration;
                  const dur = Number.isFinite(rawDur) && rawDur > 0 ? Math.max(1, Math.round(rawDur)) : 30;
                  setVideoDuration(dur);
                  setTrimStart(0);
                  setTrimEnd(dur);
                }}
                onLoadedData={(e) => {
                  if (isPlaying) {
                    e.currentTarget.play().catch(() => {});
                  }
                }}
                onTimeUpdate={(e) => {
                  const v = e.currentTarget;
                  setCurrentPlayTime(v.currentTime);
                  if (trimEnd > trimStart && v.currentTime >= trimEnd) {
                    if (timelineClips.length > 0) {
                      v.pause();
                      setActiveSequenceIndex(0);
                    } else {
                      v.currentTime = trimStart;
                    }
                  }
                }}
                onEnded={() => {
                  if (timelineClips.length > 0) {
                    setActiveSequenceIndex(0);
                  }
                }}
                style={{ filter: activeFilterStyle }}
                className="relative z-10 w-full h-full object-contain bg-black"
              />
            )}

            {/* Overlay Clips Layer (Draggable Images / Videos on top of Main Video) */}
            {overlayClips.map((ov) => (
              <div
                key={ov.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  draggingOverlayIdRef.current = ov.id;
                }}
                style={{
                  left: `${ov.xPct ?? 72}%`,
                  top: `${ov.yPct ?? 68}%`,
                  transform: `translate(-50%, -50%) scale(${ov.scale ?? 1})`,
                  touchAction: 'none'
                }}
                className="absolute z-20 w-24 h-28 rounded-2xl overflow-hidden border-2 border-white/75 shadow-2xl cursor-grab active:cursor-grabbing bg-black"
              >
                {ov.kind === 'video' ? (
                  <video
                    src={ov.url}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="w-full h-full object-cover pointer-events-none"
                  />
                ) : (
                  <img
                    src={ov.url}
                    alt={ov.label || 'Overlay'}
                    className="w-full h-full object-cover pointer-events-none"
                  />
                )}
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemoveOverlayClip(ov.id);
                  }}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer"
                  title="Retirer cet overlay"
                >
                  <X size={11} />
                </button>
              </div>
            ))}

            {/* Right-Side Floating Quick Actions */}
            <div className="absolute right-3 top-4 z-30 flex flex-col items-center gap-3 pointer-events-auto">
              <button
                type="button"
                onClick={() => setShowMusicDrawer(true)}
                className="flex flex-col items-center gap-1 cursor-pointer group"
                title="Ajouter une musique AUDIS"
              >
                <div
                  className={`w-11 h-11 rounded-full backdrop-blur-md border flex items-center justify-center shadow-xl transition-all ${
                    selectedMusic
                      ? 'bg-cyan-500 text-black border-cyan-300'
                      : 'bg-black/55 hover:bg-black/75 text-white border-white/25'
                  }`}
                >
                  <Music size={19} />
                </div>
                <span className="text-[10px] font-extrabold text-white drop-shadow">Musique</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLibraryDefaultMode('sequence');
                  setShowLibraryDrawer(true);
                }}
                className="flex flex-col items-center gap-1 cursor-pointer"
                title="Bibliothèque AUDIS (Images & Vidéos)"
              >
                <div
                  className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center shadow-xl ${
                    studioCoverUrl || timelineClips.length > 0 || overlayClips.length > 0
                      ? 'bg-emerald-500 text-black border-emerald-300'
                      : 'bg-black/55 hover:bg-black/75 text-white border-white/25'
                  }`}
                >
                  <ImageIcon size={17} />
                </div>
                <span className="text-[10px] font-bold text-white drop-shadow">Médias AUDIS</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedTool(selectedTool === 'text' ? null : 'text')}
                className="flex flex-col items-center gap-1 cursor-pointer"
              >
                <div
                  className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center shadow-xl ${
                    overlayText ? 'bg-blue-600 text-white border-blue-400' : 'bg-black/55 text-white border-white/25'
                  }`}
                >
                  <Type size={17} />
                </div>
                <span className="text-[10px] font-bold text-white drop-shadow">Texte</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedTool(selectedTool === 'trim' ? null : 'trim')}
                className="flex flex-col items-center gap-1 cursor-pointer"
              >
                <div
                  className={`w-10 h-10 rounded-full backdrop-blur-md border flex items-center justify-center shadow-xl ${
                    selectedTool === 'trim' ? 'bg-blue-600 text-white border-blue-400' : 'bg-black/55 text-white border-white/25'
                  }`}
                >
                  <Scissors size={17} />
                </div>
                <span className="text-[10px] font-bold text-white drop-shadow">Couper</span>
              </button>
            </div>

            {/* Top-left Active Sound Chip */}
            <button
              type="button"
              onClick={() => setShowMusicDrawer(true)}
              className="absolute top-4 left-3 z-30 px-3 py-1.5 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/20 text-[11px] font-bold text-white flex items-center gap-1.5 max-w-[60%] cursor-pointer shadow-lg"
            >
              <Music size={13} className="text-cyan-400 shrink-0" />
              <span className="truncate">
                {selectedMusic ? `${selectedMusic.title} - ${selectedMusic.artist}` : 'Ajouter une musique'}
              </span>
            </button>

            {/* Freely Draggable Text Overlay Preview */}
            {overlayText && (
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  draggingTextRef.current = true;
                }}
                style={{
                  left: `${overlayTextX}%`,
                  top: `${overlayTextY}%`,
                  transform: 'translate(-50%, -50%)',
                  touchAction: 'none'
                }}
                className="absolute z-25 max-w-[78%] cursor-grab active:cursor-grabbing"
              >
                <span
                  style={{ color: overlayTextColor }}
                  className="inline-block px-3.5 py-1.5 rounded-xl bg-black/60 backdrop-blur-md font-black text-sm tracking-wide shadow-2xl text-center border border-white/25"
                >
                  {overlayText}
                </span>
              </div>
            )}

            {/* Commercial Badges Overlay Preview */}
            {selectedBadges.length > 0 && (
              <div className="absolute top-14 left-3 z-20 flex flex-col gap-1.5 pointer-events-none">
                {selectedBadges.map((b) => (
                  <span
                    key={b}
                    className="px-2.5 py-1 rounded-full bg-rose-600 text-white font-black text-[10px] tracking-wider shadow-lg"
                  >
                    {b}
                  </span>
                ))}
              </div>
            )}

            {/* Subtitles Overlay Preview */}
            {subtitles && (
              <div className="absolute bottom-5 left-4 right-16 z-20 flex justify-center pointer-events-none">
                <span className="px-3 py-1.5 rounded-lg bg-black/75 text-yellow-300 font-bold text-[11px] leading-snug text-center shadow-lg whitespace-pre-line max-h-24 overflow-hidden">
                  {subtitles}
                </span>
              </div>
            )}

            {/* Center Play/Pause Toggle */}
            <button
              type="button"
              onClick={() => {
                if (activeSequenceClip) {
                  if (seqVideoRef.current) {
                    if (isPlaying) seqVideoRef.current.pause();
                    else seqVideoRef.current.play().catch(() => {});
                  }
                  setIsPlaying(!isPlaying);
                } else if (videoPlayerRef.current) {
                  if (isPlaying) videoPlayerRef.current.pause();
                  else videoPlayerRef.current.play().catch(() => {});
                  setIsPlaying(!isPlaying);
                }
              }}
              className="absolute z-20 w-12 h-12 rounded-full bg-black/40 backdrop-blur-md border border-white/20 flex items-center justify-center text-white cursor-pointer"
            >
              {isPlaying ? <Pause size={18} /> : <Play size={18} className="translate-x-0.5" />}
            </button>
          </div>

          {/* =====================================================================
              STUDIO RIGHT / BOTTOM CONTROLS PANEL
             ===================================================================== */}
          <div className="md:w-80 lg:w-96 md:border-l md:border-zinc-800 bg-zinc-950 flex flex-col justify-between shrink-0 md:overflow-y-auto">
          {/* =====================================================================
              STUDIO BOTTOM MULTI-TRACK TIMELINE (Clips + Overlays + Audio Mix)
             ===================================================================== */}
          <div className="px-3 py-2 bg-zinc-950/95 border-t md:border-t-0 md:border-b border-zinc-800/90 space-y-2 shrink-0">
            {/* Progress / Trim Scrubber */}
            <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-400">
              <span>{currentPlayTime.toFixed(1)}s</span>
              <div className="flex-1 h-1.5 rounded-full bg-zinc-900 border border-zinc-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-500 to-cyan-400"
                  style={{
                    width: `${Math.min(100, Math.max(2, (currentPlayTime / Math.max(1, videoDuration)) * 100))}%`
                  }}
                />
              </div>
              <span>{trimEnd}s</span>
            </div>

            {/* Track 1: Main Video + Sequence Clips + Add Suite / Overlay */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {/* Main video clip block */}
              <button
                type="button"
                onClick={() => setActiveSequenceIndex(-1)}
                className={`px-2.5 py-1.5 rounded-xl border text-[10px] font-bold shrink-0 flex items-center gap-1.5 cursor-pointer ${
                  activeSequenceIndex === -1
                    ? 'bg-blue-600/25 border-blue-400 text-white'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-blue-400" />
                <span>Vidéo ({Math.max(1, trimEnd - trimStart)}s)</span>
              </button>

              {/* Sequence clips (Images / Videos appended after main video) */}
              {timelineClips.map((clip, idx) => (
                <div
                  key={clip.id}
                  onClick={() => setActiveSequenceIndex(idx)}
                  className={`px-2 py-1 rounded-xl border text-[10px] font-bold shrink-0 flex items-center gap-1 cursor-pointer ${
                    activeSequenceIndex === idx
                      ? 'bg-emerald-500/25 border-emerald-400 text-white'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                  }`}
                >
                  {clip.kind === 'image' ? (
                    <img src={clip.url} alt="" className="w-5 h-5 rounded object-cover" />
                  ) : (
                    <span className="w-5 h-5 rounded bg-zinc-800 flex items-center justify-center text-[9px]">🎬</span>
                  )}
                  <span className="max-w-[60px] truncate">{clip.label || `Clip ${idx + 1}`}</span>
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMoveTimelineClip(idx, -1);
                      }}
                      className="p-0.5 hover:text-cyan-300"
                      title="Déplacer avant"
                    >
                      <ChevronLeft size={11} />
                    </button>
                  )}
                  {idx < timelineClips.length - 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMoveTimelineClip(idx, 1);
                      }}
                      className="p-0.5 hover:text-cyan-300"
                      title="Déplacer après"
                    >
                      <ChevronRight size={11} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveTimelineClip(clip.id);
                    }}
                    className="p-0.5 text-zinc-400 hover:text-rose-400"
                    title="Supprimer ce clip"
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}

              {/* Add Sequence Clip / Overlay Quick Buttons */}
              <button
                type="button"
                disabled={uploadingStudioClip}
                onClick={() => {
                  setDeviceMediaTargetMode('sequence');
                  timelineMediaInputRef.current?.click();
                }}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-dashed border-cyan-500/60 text-cyan-300 text-[10px] font-extrabold shrink-0 flex items-center gap-1 cursor-pointer"
              >
                <Plus size={12} />
                <span>Galerie (Suite)</span>
              </button>

              <button
                type="button"
                disabled={uploadingStudioClip}
                onClick={() => {
                  setDeviceMediaTargetMode('overlay');
                  timelineMediaInputRef.current?.click();
                }}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-dashed border-purple-500/60 text-purple-300 text-[10px] font-extrabold shrink-0 flex items-center gap-1 cursor-pointer"
              >
                <Layers size={12} />
                <span>Galerie (Overlay)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setLibraryDefaultMode('sequence');
                  setShowLibraryDrawer(true);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-dashed border-emerald-500/60 text-emerald-300 text-[10px] font-extrabold shrink-0 flex items-center gap-1 cursor-pointer"
              >
                <ImageIcon size={12} />
                <span>Bibliothèque AUDIS</span>
              </button>
            </div>

            {/* Track 2: Audio & Original Sound Mix */}
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800">
              <button
                type="button"
                onClick={() => setShowMusicDrawer(true)}
                className="flex items-center gap-2 text-[11px] font-bold text-cyan-300 min-w-0 cursor-pointer flex-1 text-left"
              >
                <Music size={13} className="shrink-0" />
                <span className="truncate">
                  {selectedMusic
                    ? `♪ ${selectedMusic.title} — ${selectedMusic.artist}`
                    : '+ Ajouter une musique (Musiques AUDIS / Approuvées)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMuteOriginalAudio((prev) => !prev)}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer border ${
                  muteOriginalAudio
                    ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                    : 'bg-zinc-800 border-zinc-700 text-zinc-300'
                }`}
                title="Couper le son original"
              >
                {muteOriginalAudio ? <VolumeX size={11} /> : <Volume2 size={11} />}
                <span>{muteOriginalAudio ? 'Son original coupé' : 'Son original actif'}</span>
              </button>

              {selectedMusic && (
                <button
                  type="button"
                  onClick={() => setSelectedMusic(null)}
                  className="text-zinc-400 hover:text-rose-400 p-0.5 cursor-pointer"
                  title="Supprimer la musique"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          {/* Sub-tool parameters drawer */}
          {selectedTool && (
            <div className="p-3 bg-zinc-900 border-t border-zinc-800 animate-in slide-in-from-bottom text-xs space-y-2 shrink-0">
              <div className="flex items-center justify-between pb-1">
                <span className="font-bold text-white uppercase text-[10px] tracking-wider">
                  {selectedTool === 'trim' && 'Découper la vidéo'}
                  {selectedTool === 'text' && 'Texte déplaçable sur la vidéo'}
                  {selectedTool === 'filter' && 'Filtre Studio'}
                  {selectedTool === 'speed' && 'Vitesse de lecture'}
                  {selectedTool === 'badges' && 'Stickers Commerciaux'}
                  {selectedTool === 'subtitles' && 'Sous-titres IA'}
                  {selectedTool === 'timeline' && 'Gestion des médias & overlays'}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedTool(null)}
                  className="text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              {selectedTool === 'trim' && (
                <div className="space-y-2">
                  <div className="flex justify-between text-[11px] text-zinc-400">
                    <span>Début: {trimStart}s</span>
                    <span>
                      Fin: {trimEnd}s / {videoDuration}s
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, trimEnd - 1)}
                      value={trimStart}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        setTrimStart(val);
                        if (videoPlayerRef.current) videoPlayerRef.current.currentTime = val;
                      }}
                      className="w-full accent-cyan-400"
                    />
                    <input
                      type="range"
                      min={Math.min(videoDuration, trimStart + 1)}
                      max={Math.max(2, videoDuration)}
                      value={trimEnd}
                      onChange={(e) => setTrimEnd(parseInt(e.target.value, 10))}
                      className="w-full accent-blue-500"
                    />
                  </div>
                </div>
              )}

              {selectedTool === 'text' && (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={overlayText}
                    onChange={(e) => setOverlayText(e.target.value)}
                    placeholder="Écrivez un texte et glissez-le librement sur la vidéo..."
                    className="w-full px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                  />
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[10px] text-cyan-300 font-semibold">
                      Glissez le texte directement avec le doigt sur l&apos;écran
                    </span>
                    <div className="flex items-center gap-1.5">
                      {['#ffffff', '#facc15', '#38bdf8', '#fb7185', '#34d399'].map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setOverlayTextColor(col)}
                          style={{ backgroundColor: col }}
                          className={`w-5 h-5 rounded-full border cursor-pointer ${
                            overlayTextColor === col ? 'border-white scale-110' : 'border-zinc-700'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {selectedTool === 'filter' && (
                <div className="flex items-center gap-2 overflow-x-auto py-1 no-scrollbar">
                  {COMMERCIAL_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setActiveFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl shrink-0 text-xs font-bold cursor-pointer ${
                        activeFilter === f.id ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}

              {selectedTool === 'speed' && (
                <div className="flex items-center justify-around py-1">
                  {[0.5, 1, 1.5, 2].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        setVideoSpeed(s);
                        if (videoPlayerRef.current) videoPlayerRef.current.playbackRate = s;
                      }}
                      className={`px-4 py-1.5 rounded-xl font-mono text-xs font-bold cursor-pointer ${
                        videoSpeed === s ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-300'
                      }`}
                    >
                      {s}x
                    </button>
                  ))}
                </div>
              )}

              {selectedTool === 'badges' && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {COMMERCIAL_BADGES.map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => handleToggleBadge(b)}
                      className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                        selectedBadges.includes(b)
                          ? 'bg-rose-600 text-white'
                          : 'bg-zinc-800 text-zinc-300 hover:text-white'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              )}

              {selectedTool === 'timeline' && (
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setLibraryDefaultMode('sequence');
                        setShowLibraryDrawer(true);
                      }}
                      className="py-2 px-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-bold text-[11px] cursor-pointer"
                    >
                      + Bibliothèque à la suite
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLibraryDefaultMode('overlay');
                        setShowLibraryDrawer(true);
                      }}
                      className="py-2 px-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-purple-300 font-bold text-[11px] cursor-pointer"
                    >
                      + Bibliothèque en overlay
                    </button>
                  </div>

                  {overlayClips.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-zinc-400 block">
                        Overlays actifs (glisser sur la vidéo) :
                      </span>
                      {overlayClips.map((ov) => (
                        <div
                          key={ov.id}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800"
                        >
                          <span className="truncate max-w-[140px] text-[11px] font-semibold text-white">
                            {ov.label || 'Overlay'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setOverlayClips((prev) =>
                                  prev.map((x) =>
                                    x.id === ov.id
                                      ? { ...x, scale: Math.max(0.6, Math.round(((x.scale ?? 1) - 0.15) * 100) / 100) }
                                      : x
                                  )
                                )
                              }
                              className="px-2 py-0.5 rounded bg-zinc-800 text-[10px] font-bold cursor-pointer"
                            >
                              -
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setOverlayClips((prev) =>
                                  prev.map((x) =>
                                    x.id === ov.id
                                      ? { ...x, scale: Math.min(1.8, Math.round(((x.scale ?? 1) + 0.15) * 100) / 100) }
                                      : x
                                  )
                                )
                              }
                              className="px-2 py-0.5 rounded bg-zinc-800 text-[10px] font-bold cursor-pointer"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveOverlayClip(ov.id)}
                              className="p-1 text-rose-400 cursor-pointer"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {selectedTool === 'subtitles' && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <select
                      value={subtitleLanguage}
                      onChange={(e) => setSubtitleLanguage(e.target.value)}
                      className="px-2.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-[11px] font-bold text-white"
                    >
                      {SUBTITLE_LANGUAGES.map((lang) => (
                        <option key={lang} value={lang}>
                          {lang}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={generatingSubtitles}
                      onClick={handleAutoGenerateSubtitles}
                      className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Wand2 size={12} />
                      <span>{generatingSubtitles ? 'Génération...' : 'Générer sous-titres'}</span>
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={subtitles}
                    onChange={(e) => setSubtitles(e.target.value)}
                    placeholder="00:00 - 00:03 : Sous-titres de la vidéo..."
                    className="w-full px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                  />
                </div>
              )}
            </div>
          )}

          {/* Bottom STUDIO Toolbar */}
          <div className="h-18 md:h-auto md:py-3 px-3 bg-zinc-950 border-t border-zinc-800 flex md:grid md:grid-cols-3 items-center justify-around md:gap-1.5 shrink-0 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedTool(selectedTool === 'trim' ? null : 'trim')}
              className={`flex flex-col items-center gap-1 p-2 rounded-xl text-xs font-semibold cursor-pointer ${
                selectedTool === 'trim' ? 'text-blue-400' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Scissors size={18} />
              <span className="text-[10px]">Couper</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedTool(selectedTool === 'timeline' ? null : 'timeline')}
              className={`flex flex-col items-center gap-1 p-2 rounded-xl text-xs font-semibold cursor-pointer ${
                selectedTool === 'timeline' || timelineClips.length > 0 || overlayClips.length > 0
                  ? 'text-purple-400'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Layers size={18} />
              <span className="text-[10px]">Clips / Overlay</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedTool(selectedTool === 'text' ? null : 'text')}
              className={`flex flex-col items-center gap-1 p-2 rounded-xl text-xs font-semibold cursor-pointer ${
                selectedTool === 'text' ? 'text-blue-400' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Type size={18} />
              <span className="text-[10px]">Texte</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedTool(selectedTool === 'filter' ? null : 'filter')}
              className={`flex flex-col items-center gap-1 p-2 rounded-xl text-xs font-semibold cursor-pointer ${
                selectedTool === 'filter' ? 'text-blue-400' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sparkles size={18} />
              <span className="text-[10px]">Filtres</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedTool(selectedTool === 'speed' ? null : 'speed')}
              className={`flex flex-col items-center gap-1 p-2 rounded-xl text-xs font-semibold cursor-pointer ${
                selectedTool === 'speed' ? 'text-blue-400' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FastForward size={18} />
              <span className="text-[10px]">Vitesse</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedTool(selectedTool === 'badges' ? null : 'badges')}
              className={`flex flex-col items-center gap-1 p-2 rounded-xl text-xs font-semibold cursor-pointer ${
                selectedTool === 'badges' ? 'text-blue-400' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Tag size={18} />
              <span className="text-[10px]">Stickers</span>
            </button>

            <button
              type="button"
              onClick={() => setShowMusicDrawer(true)}
              className={`flex flex-col items-center gap-1 p-2 rounded-xl text-xs font-semibold cursor-pointer ${
                selectedMusic ? 'text-cyan-400' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Music size={18} />
              <span className="text-[10px]">Musique</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedTool(selectedTool === 'subtitles' ? null : 'subtitles')}
              className={`flex flex-col items-center gap-1 p-2 rounded-xl text-xs font-semibold cursor-pointer ${
                selectedTool === 'subtitles' ? 'text-blue-400' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <FileText size={18} />
              <span className="text-[10px]">Sous-titres</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setLibraryDefaultMode('thumbnail');
                setShowLibraryDrawer(true);
              }}
              className={`flex flex-col items-center gap-1 p-2 rounded-xl text-xs font-semibold cursor-pointer ${
                studioCoverUrl ? 'text-emerald-400' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ImageIcon size={18} />
              <span className="text-[10px]">Images AUDIS</span>
            </button>
          </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          STEP 3: FINAL PUBLISH (Creator vs Vendeur Compartments + World Regions + Autocomplete #)
         ========================================================================= */}
      {step === 'publish' && (
        <div className="flex-1 overflow-y-auto p-4 pb-16 max-w-md md:max-w-4xl lg:max-w-5xl mx-auto w-full">
          <div className="space-y-5 md:space-y-0 md:grid md:grid-cols-12 md:gap-6 items-start">
          <div className="md:col-span-6 space-y-5">
          {publishError && (
            <div className="p-3.5 rounded-2xl bg-rose-950/90 border border-rose-500/60 shadow-xl flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-rose-200">Publication refusée</p>
                <p className="text-[11px] text-rose-300/90 mt-0.5 leading-snug">{publishError}</p>
              </div>
            </div>
          )}

          {publishNotice && (
            <div className="p-3.5 rounded-2xl bg-amber-950/80 border border-amber-500/50 shadow-xl flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-amber-200">Contrôle en cours</p>
                <p className="text-[11px] text-amber-300/90 mt-0.5 leading-snug">{publishNotice}</p>
              </div>
            </div>
          )}

          {/* 2 Compartments: Je suis Creator vs Je suis Vendeur */}
          <div className="p-1 bg-zinc-900 border border-zinc-800 rounded-2xl grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setComposerMode('creator')}
              className={`py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                composerMode === 'creator'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-black shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Star size={14} />
              <span>Je suis Creator</span>
            </button>
            <button
              type="button"
              onClick={() => setComposerMode('vendeur')}
              className={`py-2.5 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                composerMode === 'vendeur'
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <ShoppingBag size={14} />
              <span>Je suis Vendeur</span>
            </button>
          </div>

          {composerMode === 'creator' && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
              <Star size={16} className="text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-white">Mode Creator Stars</p>
                <p className="text-[11px] text-zinc-300 mt-0.5">
                  Publiez vos vidéos créatives pour votre communauté sans panier produit lié.
                </p>
              </div>
            </div>
          )}

          {/* Title, Description & Autocomplete Hashtags */}
          <div className="space-y-3">
            <div>
              <label className="text-xs font-bold text-zinc-300 block mb-1">
                Titre de la vidéo *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Présentation produit ou vidéo créative..."
                className="w-full px-4 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-300 block mb-1">
                Description
              </label>
              <textarea
                value={description}
                rows={3}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Décrivez votre vidéo..."
                className="w-full px-4 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 resize-none"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-300 block mb-1">
                Hashtags (saisissez # pour voir les suggestions)
              </label>
              <HashtagAutocompleteInput
                value={hashtags}
                onChange={setHashtags}
                placeholder="#promo #nouveaute #audis"
              />
            </div>
          </div>
          </div>

          <div className="md:col-span-6 space-y-5">
          {/* Vendeur Multi-Product Pinning */}
          {composerMode === 'vendeur' && (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-950/40 via-zinc-900 to-zinc-900 border border-blue-500/30 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShoppingBag size={18} className="text-amber-400" />
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-white">
                    Épingler vos produits (Panier direct)
                  </h4>
                </div>
                {pinnedProducts.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[10px] font-black">
                    {pinnedProducts.length} sélectionné(s)
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-400">
                Un icône panier s&apos;affichera au-dessus de votre nom sur la vidéo pour commander en 1 clic.
              </p>

              {sellerCatalog.length > 0 && (
                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-0.5">
                  {sellerCatalog.map((item) => {
                    const checked = pinnedProducts.some((p) => p.id === item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleToggleCatalogProduct(item)}
                        className={`w-full p-2.5 rounded-xl border text-left flex items-center gap-2.5 cursor-pointer transition-all ${
                          checked
                            ? 'bg-blue-600/20 border-blue-400 text-white'
                            : 'bg-zinc-950/80 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            checked ? 'bg-blue-500 border-blue-400 text-white' : 'border-zinc-700'
                          }`}
                        >
                          {checked && <Check size={12} strokeWidth={3} />}
                        </div>
                        {item.imageUrl && (
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            className="w-9 h-9 rounded-lg object-cover shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold truncate">{item.title}</p>
                          <p className="text-[10px] font-mono text-emerald-400">
                            {formatExactPrice(item.price, item.currency)}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Quick manual product addition */}
              <div className="space-y-2 pt-1 border-t border-zinc-800/80">
                <span className="text-[10px] font-bold text-zinc-400 block uppercase">
                  + Ajouter un nouveau produit rapide (optionnel) :
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={manualProductName}
                    onChange={(e) => setManualProductName(e.target.value)}
                    placeholder="Nom du produit"
                    className="col-span-2 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                  />
                  <input
                    type="number"
                    value={manualProductPrice}
                    onChange={(e) => setManualProductPrice(e.target.value)}
                    placeholder="Prix"
                    className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {/* World Countries & Regions Selector + Feed Format & Visibility */}
          <div className="space-y-4">
            <WorldRegionSelector
              country={countryName}
              region={regionName}
              onChangeCountry={(name, iso) => {
                setCountryName(name);
                setCountryCode(iso);
              }}
              onChangeRegion={setRegionName}
              variant="dark"
              optionalLabel="Optionnel"
            />

            <div>
              <label className="text-xs font-bold text-zinc-300 block mb-1">
                Format de diffusion
              </label>
              <div className="p-2.5 rounded-xl text-xs font-bold border bg-blue-600/20 border-blue-500 text-blue-300 flex items-center justify-between">
                <span>Vidéo Pour Toi (Feed)</span>
                <Check size={14} />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-300 block mb-1">
                Qui peut voir cette vidéo ?
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setVisibility('public')}
                  className={`p-3 rounded-xl flex items-center justify-center gap-2 text-xs font-bold cursor-pointer border ${
                    visibility === 'public'
                      ? 'bg-blue-600/20 border-blue-500 text-blue-400'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                  }`}
                >
                  <Globe size={15} />
                  <span>Tout le monde</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility('followers')}
                  className={`p-3 rounded-xl flex items-center justify-center gap-2 text-xs font-bold cursor-pointer border ${
                    visibility === 'followers'
                      ? 'bg-blue-600/20 border-blue-500 text-blue-400'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                  }`}
                >
                  <Lock size={15} />
                  <span>Mes abonnés</span>
                </button>
              </div>
            </div>

            {/* Signature AUDIS à la fin si téléchargement */}
            <div className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-2.5">
              <div>
                <span className="text-xs font-bold text-white block">
                  Signature AUDIS à la fin si on télécharge ma vidéo
                </span>
                <span className="text-[11px] text-zinc-400">
                  La vidéo joue propre dans l&apos;application. Si activé, l&apos;outro animé AUDIS + votre @ est ajouté uniquement au téléchargement.
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIncludeSignature(true)}
                  className={`py-2 rounded-xl text-xs font-black border cursor-pointer transition-all ${
                    includeSignature
                      ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  OUI (Signature activée)
                </button>
                <button
                  type="button"
                  onClick={() => setIncludeSignature(false)}
                  className={`py-2 rounded-xl text-xs font-black border cursor-pointer transition-all ${
                    !includeSignature
                      ? 'bg-zinc-800 border-zinc-600 text-white'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                  }`}
                >
                  NON (Sans signature)
                </button>
              </div>
            </div>
          </div>
          </div>
          </div>
        </div>
      )}

      {/* Fullscreen Selfie Camera */}
      {isCameraOpen && (
        <SelfieCameraFullscreen
          initialMusic={selectedMusic}
          initialOverlayText={overlayText}
          initialStream={cameraStream}
          initialCameraError={cameraInitError}
          onClose={() => {
            setIsCameraOpen(false);
            setCameraStream(null);
            setCameraInitError(null);
          }}
          onPickGallery={() => {
            setIsCameraOpen(false);
            setCameraStream(null);
            setCameraInitError(null);
            fileInputRef.current?.click();
          }}
          onRecordedComplete={({ file, music, overlayText: camText }) => {
            setIsCameraOpen(false);
            setCameraStream(null);
            setCameraInitError(null);
            const url = URL.createObjectURL(file);
            setVideoFile(file);
            setVideoPreviewUrl(url);
            setActiveSequenceIndex(-1);
            if (music) setSelectedMusic(music);
            if (camText !== undefined) setOverlayText(camText);
            setIsPlaying(true);
            setStep('editor');
          }}
        />
      )}

      {/* STUDIO Bottom Music Drawer (Musiques AUDIS + Musiques approuvées + Audio Mix) */}
      <CapCutMusicDrawer
        isOpen={showMusicDrawer}
        selectedMusic={selectedMusic}
        onSelectMusic={(m) => setSelectedMusic(m)}
        onClose={() => setShowMusicDrawer(false)}
        muteOriginalAudio={muteOriginalAudio}
        onChangeMuteOriginal={setMuteOriginalAudio}
        originalVolume={originalVolume}
        onChangeOriginalVolume={setOriginalVolume}
        musicVolume={musicVolume}
        onChangeMusicVolume={setMusicVolume}
      />

      {/* Bibliothèque AUDIS Drawer (Images & Vidéos for Timeline, Overlay, or Cover) */}
      <PixabayPickerDrawer
        isOpen={showLibraryDrawer}
        selectedImageUrl={studioCoverUrl}
        defaultMode={libraryDefaultMode}
        onSelectImage={(url) => setStudioCoverUrl(url)}
        onSelectMedia={handleLibrarySelection}
        onClose={() => setShowLibraryDrawer(false)}
      />
    </div>
  );
};
