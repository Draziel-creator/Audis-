import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Radio,
  Camera,
  ShoppingBag,
  Check,
  Send,
  Heart,
  Share2,
  Users,
  Pause,
  Play,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Gift,
  Shield,
  Pin,
  Download,
  Crop,
  ImagePlus,
  Crown,
  VolumeX,
  Ban,
  UserMinus,
  AlertTriangle,
  RefreshCw
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { uploadMediaToWorker, resolveOwnerIdentity, resolveUserLocation } from '../services/r2StorageService';
import { LiveCommentItem, LiveStreamItem, ServiceItem, SubscriptionRecord } from '../types';
import { db, collection, query, where, getDocs } from '../firebase/firebase';
import {
  startFirestoreLive,
  reserveFirestoreLiveId,
  deleteFirestoreLive,
  checkExistingHostLive,
  pauseHostLiveOnUnload,
  buildDailyRoomName,
  buildDailyRoomUrl,
  ensureSellerDailyRoom,
  setFirestoreLivePause,
  checkRecoverableHostLive,
  touchHostRecoveryHeartbeat,
  clearHostRecoverySession,
  subscribeToLiveDocument,
  subscribeToLiveViewers,
  subscribeToLiveComments,
  subscribeToLiveGifts,
  subscribeToLiveSpeakerRequests,
  approveSpeakerRequest,
  denySpeakerRequest,
  revokeSpeakerMic,
  subscribeToFollowerCount,
  subscribeToFollowRelation,
  toggleLiveFollow,
  sendLiveComment,
  pinLiveComment,
  pinLiveProduct,
  muteLiveViewer,
  blockLiveViewer,
  removeLiveViewer,
  incrementLiveShareCount,
  fetchProductsByIds,
  formatLiveCompactCount,
  formatLiveDurationSeconds,
  LiveSessionInfo,
  LiveViewerItem,
  LiveGiftRecord,
  LiveSpeakerRequest,
  HostRecoverySession
} from '../services/liveService';
import { CoffeePauseOverlay } from '../components/CoffeePauseOverlay';
import { DailyLiveView } from '../components/DailyLiveView';
import { SubscriptionModalContext } from '../components/SubscriptionModal';
import {
  subscribeToUserSubscription,
  checkLiveAllowance,
  hasActiveLivePro,
  recordLiveStartedUsage,
  recordLiveEndedDurationUsage,
  LiveAllowanceStatus,
  FREE_LIVE_MAX_SECONDS,
  FREE_LIVE_WARN_SECONDS,
  PRO_LIVE_MONTHLY_WARN_SECONDS,
  PRO_LIVE_MONTHLY_LIMIT_SECONDS
} from '../services/subscriptionService';
import { LiveCompositeRecorder, LiveCompositeSnapshot } from '../utils/liveCompositeRecorder';

interface LiveBroadcastModalProps {
  isOpen: boolean;
  isSubscriptionModalOpen?: boolean;
  onClose: () => void;
  onLiveCreated: () => void;
  onOpenSellerProfile?: (sellerId: string) => void;
  onOpenSubscription?: (ctx?: SubscriptionModalContext) => void;
}

const formatCountdownMs = (ms: number): string => {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

export const LiveBroadcastModal: React.FC<LiveBroadcastModalProps> = ({
  isOpen,
  isSubscriptionModalOpen = false,
  onClose,
  onLiveCreated,
  onOpenSellerProfile,
  onOpenSubscription
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();

  const [step, setStep] = useState<'setup' | 'broadcasting' | 'finished'>('setup');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [liveType, setLiveType] = useState<'normal' | 'vente'>('normal');
  const [sellerCatalog, setSellerCatalog] = useState<ServiceItem[]>([]);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);

  // Thumbnail picking + cropping + camera capture
  const [thumbPreviewUrl, setThumbPreviewUrl] = useState<string>('');
  const [thumbBlob, setThumbBlob] = useState<Blob | null>(null);
  const [cropSourceUrl, setCropSourceUrl] = useState<string | null>(null);
  const [cropZoom, setCropZoom] = useState<number>(1);
  const [showThumbCamera, setShowThumbCamera] = useState(false);
  const thumbFileInputRef = useRef<HTMLInputElement | null>(null);
  const thumbCameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const thumbCameraStreamRef = useRef<MediaStream | null>(null);

  // Camera & Mic tester
  const [showTesterModal, setShowTesterModal] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const testerVideoRef = useRef<HTMLVideoElement | null>(null);
  const testerStreamRef = useRef<MediaStream | null>(null);
  const testerAudioCtxRef = useRef<AudioContext | null>(null);

  // Broadcast state
  const [isLaunching, setIsLaunching] = useState(false);
  const [liveCreds, setLiveCreds] = useState<LiveSessionInfo | null>(null);
  const [liveDoc, setLiveDoc] = useState<LiveStreamItem | null>(null);
  const [viewers, setViewers] = useState<LiveViewerItem[]>([]);
  const [comments, setComments] = useState<LiveCommentItem[]>([]);
  const [gifts, setGifts] = useState<LiveGiftRecord[]>([]);
  const [speakerRequests, setSpeakerRequests] = useState<LiveSpeakerRequest[]>([]);
  const [guestSpeakerRequests, setGuestSpeakerRequests] = useState<LiveSpeakerRequest[]>([]);
  const [dailyRemoteCount, setDailyRemoteCount] = useState(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [followerCount, setFollowerCount] = useState(0);

  // Host controls
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isCamOff, setIsCamOff] = useState(false);
  const [flipCameraTick, setFlipCameraTick] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [warned50Min, setWarned50Min] = useState(false);
  const [warned55hMonthly, setWarned55hMonthly] = useState(false);
  const [warned3h50, setWarned3h50] = useState(false);
  const [pausedForProUpgrade, setPausedForProUpgrade] = useState(false);
  const [endedByTimeLimit, setEndedByTimeLimit] = useState(false);
  const [userSubscription, setUserSubscription] = useState<SubscriptionRecord | null>(null);
  const [liveAllowance, setLiveAllowance] = useState<LiveAllowanceStatus | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [liveMaxEndMs, setLiveMaxEndMs] = useState<number>(0);

  // Modals in live room
  const [showViewersModal, setShowViewersModal] = useState(false);
  const [showGiftsReceivedModal, setShowGiftsReceivedModal] = useState(false);
  const [showShopModal, setShowShopModal] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [selectedCommentMod, setSelectedCommentMod] = useState<LiveCommentItem | null>(null);
  const [hostProducts, setHostProducts] = useState<ServiceItem[]>([]);
  const [commentInput, setCommentInput] = useState('');
  const [isCommentExpanded, setIsCommentExpanded] = useState(false);

  // Recovery / single active live lock
  const [recoverableSession, setRecoverableSession] = useState<HostRecoverySession | null>(null);
  const [existingActiveLive, setExistingActiveLive] = useState<LiveStreamItem | null>(null);

  // After-live local download only + final snapshot before Firestore delete
  const [downloadingMp4, setDownloadingMp4] = useState(false);
  const [preparingMp4, setPreparingMp4] = useState(false);
  const [hasRecordedBlob, setHasRecordedBlob] = useState(false);
  const [finalSummary, setFinalSummary] = useState<{
    title: string;
    durationSeconds: number;
    maxViewerCount: number;
    likeCount: number;
    commentCount: number;
    giftCount: number;
  } | null>(null);

  const liveStartedAtMsRef = useRef<number>(0);
  const liveMaxEndMsRef = useRef<number>(0);
  const recordedReplayBlobRef = useRef<Blob | null>(null);
  const dailySendAppMsgRef = useRef<((data: any, to?: string) => void) | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const compositeRecorderRef = useRef<LiveCompositeRecorder | null>(null);
  const liveVideoElRef = useRef<HTMLVideoElement | null>(null);
  const localAudioTrackRef = useRef<MediaStreamTrack | null>(null);
  const compositeSnapshotRef = useRef<LiveCompositeSnapshot>({
    hostName: 'AUDIS Live',
    title: '',
    likeCount: 0,
    viewerCount: 0,
    isPaused: false,
    pinnedProduct: null,
    comments: [],
    mirrorVideo: true,
  });

  const showToast = (msg: string) => {
    if (!msg) return;
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 3500);
  };

  // Load seller products from Firebase, check active live lock & 60s recoverable session
  useEffect(() => {
    if (!isOpen || !currentUser) return;
    const q = query(collection(db, 'services'), where('ownerId', '==', currentUser.uid));
    getDocs(q)
      .then((snap) => {
        const items: ServiceItem[] = [];
        snap.forEach((d) => items.push({ id: d.id, ...d.data() } as ServiceItem));
        setSellerCatalog(items);
      })
      .catch(console.warn);

    checkExistingHostLive(currentUser.uid).then((activeLive) => {
      if (activeLive) {
        setExistingActiveLive(activeLive);
        setRecoverableSession(null);
      } else {
        setExistingActiveLive(null);
        checkRecoverableHostLive(currentUser.uid).then((rec) => {
          if (rec) setRecoverableSession(rec);
        });
      }
    });
  }, [isOpen, currentUser]);

  // Real-time Firestore subscriptions while broadcasting or finished
  useEffect(() => {
    if (!liveCreds?.liveId) return;
    const unsubLive = subscribeToLiveDocument(liveCreds.liveId, (d) => {
      setLiveDoc(d);
    });
    const unsubViewers = subscribeToLiveViewers(liveCreds.liveId, setViewers);
    const unsubComments = subscribeToLiveComments(liveCreds.liveId, setComments);
    const unsubGifts = subscribeToLiveGifts(liveCreds.liveId, setGifts);
    const unsubSpeakers = subscribeToLiveSpeakerRequests(liveCreds.liveId, setSpeakerRequests);
    const unsubFollowers = currentUser
      ? subscribeToFollowerCount(currentUser.uid, setFollowerCount)
      : () => {};

    return () => {
      unsubLive();
      unsubViewers();
      unsubComments();
      unsubGifts();
      unsubSpeakers();
      unsubFollowers();
    };
  }, [liveCreds?.liveId, currentUser]);

  // Fetch selected products details in Live Vente
  useEffect(() => {
    const ids = liveDoc?.productIds || selectedProductIds;
    if (!ids || ids.length === 0) {
      setHostProducts([]);
      return;
    }
    fetchProductsByIds(ids).then(setHostProducts);
  }, [liveDoc?.productIds?.join(','), selectedProductIds.join(',')]);

  // Subscribe to user subscription & live monthly allowance
  useEffect(() => {
    if (!isOpen || !currentUser?.uid) {
      setUserSubscription(null);
      setLiveAllowance(null);
      return;
    }
    const unsub = subscribeToUserSubscription(currentUser.uid, (sub) => {
      setUserSubscription(sub);
    });
    checkLiveAllowance(currentUser.uid, userProfile).then(setLiveAllowance).catch(() => {});
    return () => unsub();
  }, [isOpen, currentUser?.uid, userProfile?.isPro, userProfile?.liveProActive]);

  const isLiveProNow = hasActiveLivePro(userSubscription, userProfile);

  // Cache Firebase Auth ID token + auto-pause live if host abruptly closes tab/app
  useEffect(() => {
    if (step !== 'broadcasting' || !liveCreds?.liveId || !currentUser) return;
    let active = true;
    currentUser.getIdToken().then((t) => {
      if (active) authTokenRef.current = t;
    }).catch(() => {});

    const handleAbruptUnload = () => {
      pauseHostLiveOnUnload(liveCreds.liveId, authTokenRef.current);
    };

    window.addEventListener('pagehide', handleAbruptUnload);
    window.addEventListener('beforeunload', handleAbruptUnload);
    return () => {
      active = false;
      window.removeEventListener('pagehide', handleAbruptUnload);
      window.removeEventListener('beforeunload', handleAbruptUnload);
    };
  }, [step, liveCreds?.liveId, currentUser]);

  // Keep composite snapshot fresh for MP4 canvas recording
  useEffect(() => {
    const pinnedProd = hostProducts.find((p) => p.id === liveDoc?.pinnedProductId) || null;
    compositeSnapshotRef.current = {
      hostName: userProfile?.displayName || currentUser?.displayName || 'Hôte AUDIS',
      title: liveDoc?.title || title.trim(),
      likeCount: liveDoc?.likeCount ?? 0,
      viewerCount: Math.max(viewers.length, dailyRemoteCount, liveDoc?.viewerCount || 0),
      isPaused: Boolean(liveDoc?.isPaused),
      pinnedProduct: pinnedProd,
      comments,
      mirrorVideo: true,
    };
  }, [
    userProfile?.displayName,
    currentUser?.displayName,
    liveDoc?.title,
    liveDoc?.likeCount,
    liveDoc?.viewerCount,
    liveDoc?.isPaused,
    liveDoc?.pinnedProductId,
    title,
    viewers.length,
    dailyRemoteCount,
    hostProducts,
    comments,
  ]);

  // Start / cleanup LiveCompositeRecorder while broadcasting
  useEffect(() => {
    if (step !== 'broadcasting') return;
    const rec = new LiveCompositeRecorder(() => compositeSnapshotRef.current);
    compositeRecorderRef.current = rec;
    if (liveVideoElRef.current) rec.setVideoElement(liveVideoElRef.current);
    if (localAudioTrackRef.current) rec.setAudioTrack(localAudioTrackRef.current);
    rec.start();
    return () => {
      // Stopped explicitly on end live
    };
  }, [step]);

  // Auto-resume & extend liveMaxEndMs if admin activates Live Pro during session
  useEffect(() => {
    if (!pausedForProUpgrade || !isLiveProNow || !liveCreds || !currentUser) return;
    const extendedEnd = Date.now() + 3 * 3600 * 1000;
    liveMaxEndMsRef.current = extendedEnd;
    setLiveMaxEndMs(extendedEnd);
    setPausedForProUpgrade(false);
    setFirestoreLivePause(liveCreds.liveId, false).catch(() => {});
    showToast('Live Pro activé ! Reprise de ton live sans coupure.');
  }, [pausedForProUpgrade, isLiveProNow, liveCreds?.liveId, currentUser?.uid]);

  // If user closes SubscriptionModal after time expired without activating Pro -> terminate live
  const wasSubModalOpenRef = useRef(false);
  useEffect(() => {
    if (
      wasSubModalOpenRef.current &&
      !isSubscriptionModalOpen &&
      pausedForProUpgrade &&
      !isLiveProNow &&
      step === 'broadcasting'
    ) {
      handleEndLiveInternal(true);
    }
    wasSubModalOpenRef.current = Boolean(isSubscriptionModalOpen);
  }, [isSubscriptionModalOpen, pausedForProUpgrade, isLiveProNow, step]);

  // Live Clock: real-time countdown (continues ticking even during pause) + quota guard + heartbeat
  useEffect(() => {
    if (step !== 'broadcasting') return;
    if (!liveStartedAtMsRef.current) {
      liveStartedAtMsRef.current = Date.now();
    }
    if (!liveMaxEndMsRef.current) {
      const fromDoc = Number(liveDoc?.liveMaxEndMs) || 0;
      const fallbackEnd =
        fromDoc > 0
          ? fromDoc
          : Date.now() + (isLiveProNow ? 3 * 3600 : FREE_LIVE_MAX_SECONDS) * 1000;
      liveMaxEndMsRef.current = fallbackEnd;
      setLiveMaxEndMs(fallbackEnd);
    }

    const clock = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      const wallElapsed = Math.max(0, Math.floor((now - liveStartedAtMsRef.current) / 1000));
      setElapsedSec(wallElapsed);

      const activeEndMs =
        Number(liveDoc?.liveMaxEndMs) > 0 ? Number(liveDoc?.liveMaxEndMs) : liveMaxEndMsRef.current;
      const remainingMs = Math.max(0, activeEndMs - now);

      if (!isLiveProNow) {
        if (!warned50Min && remainingMs <= (FREE_LIVE_MAX_SECONDS - FREE_LIVE_WARN_SECONDS) * 1000 && remainingMs > 0) {
          setWarned50Min(true);
          showToast('Il vous reste 10 minutes gratuites');
        }
        if (remainingMs <= 0 && !pausedForProUpgrade && liveCreds?.liveId) {
          setPausedForProUpgrade(true);
          setFirestoreLivePause(liveCreds.liveId, true).catch(() => {});
          onOpenSubscription?.({
            initialPack: 'live',
            contextBanner:
              'Votre heure de live gratuite est terminée. Activez Live Pro pour continuer sans coupure !',
            onCloseActionLabel: 'Terminer le live',
            onSecondaryAction: () => {
              handleEndLiveInternal(true, wallElapsed);
            },
          });
        }
      } else {
        if (!warned3h50 && remainingMs <= 10 * 60 * 1000 && remainingMs > 0) {
          setWarned3h50(true);
          showToast('Live Pro : 10 minutes restantes pour cette session.');
        }
        const baseHoursUsed = Number(userSubscription?.liveHoursUsedThisMonth ?? userProfile?.liveHoursUsedThisMonth ?? 0);
        const totalUsedSec = baseHoursUsed * 3600 + wallElapsed;
        if (!warned55hMonthly && totalUsedSec >= PRO_LIVE_MONTHLY_WARN_SECONDS) {
          setWarned55hMonthly(true);
          showToast('Il vous reste 5h ce mois-ci');
        }
        if (remainingMs <= 0 || totalUsedSec >= PRO_LIVE_MONTHLY_LIMIT_SECONDS) {
          handleEndLiveInternal(true, wallElapsed);
        }
      }
    }, 1000);

    const hb = setInterval(() => {
      touchHostRecoveryHeartbeat();
    }, 10000);

    return () => {
      clearInterval(clock);
      clearInterval(hb);
    };
  }, [
    step,
    warned50Min,
    warned3h50,
    warned55hMonthly,
    pausedForProUpgrade,
    isLiveProNow,
    liveCreds?.liveId,
    liveDoc?.liveMaxEndMs,
    currentUser?.uid
  ]);

  const mergedSpeakerRequests: LiveSpeakerRequest[] = React.useMemo(() => {
    const map = new Map<string, LiveSpeakerRequest>();
    guestSpeakerRequests.forEach((r) => map.set(r.userId, r));
    speakerRequests.forEach((r) => map.set(r.userId, r));
    return Array.from(map.values());
  }, [guestSpeakerRequests, speakerRequests]);

  const handleApproveSpeaker = (req: LiveSpeakerRequest) => {
    const approvedUntilMs = Date.now() + 60_000;
    dailySendAppMsgRef.current?.({
      type: 'speaker_approved',
      targetId: req.userId,
      approvedUntilMs,
    });
    setGuestSpeakerRequests((prev) =>
      prev.map((r) =>
        r.userId === req.userId ? { ...r, status: 'approved', approvedUntilMs } : r
      )
    );
    if (liveCreds?.liveId && !req.userId.startsWith('guest_')) {
      approveSpeakerRequest(liveCreds.liveId, req.userId, 60).catch(() => {});
    }
  };

  const handleDenySpeaker = (req: LiveSpeakerRequest) => {
    dailySendAppMsgRef.current?.({
      type: 'speaker_denied',
      targetId: req.userId,
    });
    setGuestSpeakerRequests((prev) =>
      prev.filter((r) => r.userId !== req.userId)
    );
    if (liveCreds?.liveId && !req.userId.startsWith('guest_')) {
      denySpeakerRequest(liveCreds.liveId, req.userId).catch(() => {});
    }
  };

  const handleRevokeSpeaker = (req: LiveSpeakerRequest) => {
    dailySendAppMsgRef.current?.({
      type: 'speaker_revoked',
      targetId: req.userId,
    });
    setGuestSpeakerRequests((prev) =>
      prev.filter((r) => r.userId !== req.userId)
    );
    if (liveCreds?.liveId && !req.userId.startsWith('guest_')) {
      revokeSpeakerMic(liveCreds.liveId, req.userId).catch(() => {});
    }
  };

  // Safety net: automatically revoke approved speaker mic if 60s elapsed
  useEffect(() => {
    if (step !== 'broadcasting' || !liveCreds?.liveId) return;
    mergedSpeakerRequests.forEach((req) => {
      if (req.status === 'approved' && req.approvedUntilMs && req.approvedUntilMs <= nowMs) {
        handleRevokeSpeaker(req);
      }
    });
  }, [step, liveCreds?.liveId, mergedSpeakerRequests, nowMs]);

  // Cleanup local tester/thumbnail streams on unmount/close
  const stopAllStreams = () => {
    if (testerStreamRef.current) {
      testerStreamRef.current.getTracks().forEach((t) => t.stop());
      testerStreamRef.current = null;
    }
    if (thumbCameraStreamRef.current) {
      thumbCameraStreamRef.current.getTracks().forEach((t) => t.stop());
      thumbCameraStreamRef.current = null;
    }
    if (testerAudioCtxRef.current) {
      testerAudioCtxRef.current.close().catch(() => {});
      testerAudioCtxRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopAllStreams();
  }, []);

  // Thumbnail file selection -> opens cropper modal
  const handleThumbFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCropSourceUrl(String(reader.result || ''));
      setCropZoom(1);
    };
    reader.readAsDataURL(file);
  };

  const applyCroppedThumbnail = () => {
    if (!cropSourceUrl) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 1280;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const targetRatio = canvas.width / canvas.height;
      const srcRatio = img.width / img.height;
      let drawW = img.width;
      let drawH = img.height;
      if (srcRatio > targetRatio) {
        drawW = img.height * targetRatio;
      } else {
        drawH = img.width / targetRatio;
      }
      drawW = drawW / cropZoom;
      drawH = drawH / cropZoom;
      const sx = (img.width - drawW) / 2;
      const sy = (img.height - drawH) / 2;
      ctx.drawImage(img, sx, sy, drawW, drawH, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (blob) {
            setThumbBlob(blob);
            setThumbPreviewUrl(URL.createObjectURL(blob));
          }
          setCropSourceUrl(null);
        },
        'image/jpeg',
        0.9
      );
    };
    img.src = cropSourceUrl;
  };

  // Capture thumbnail from camera
  const openThumbCamera = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      thumbCameraStreamRef.current = s;
      setShowThumbCamera(true);
      setTimeout(() => {
        if (thumbCameraVideoRef.current) thumbCameraVideoRef.current.srcObject = s;
      }, 80);
    } catch {
      showToast('Permission refusée, clique à nouveau pour autoriser');
    }
  };

  const captureThumbFromCamera = () => {
    const vid = thumbCameraVideoRef.current;
    if (!vid) return;
    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth || 720;
    canvas.height = vid.videoHeight || 1280;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (blob) {
            setCropSourceUrl(URL.createObjectURL(blob));
            setCropZoom(1);
          }
          if (thumbCameraStreamRef.current) {
            thumbCameraStreamRef.current.getTracks().forEach((t) => t.stop());
            thumbCameraStreamRef.current = null;
          }
          setShowThumbCamera(false);
        },
        'image/jpeg',
        0.9
      );
    }
  };

  // Camera + Mic Tester
  const openCamMicTester = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true });
      testerStreamRef.current = s;
      setShowTesterModal(true);
      setTimeout(() => {
        if (testerVideoRef.current) testerVideoRef.current.srcObject = s;
      }, 80);

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        testerAudioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(s);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!testerStreamRef.current) return;
          analyser.getByteFrequencyData(buf);
          const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
          setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }
    } catch {
      showToast('Permission refusée, clique à nouveau pour autoriser');
    }
  };

  const closeCamMicTester = () => {
    if (testerStreamRef.current) {
      testerStreamRef.current.getTracks().forEach((t) => t.stop());
      testerStreamRef.current = null;
    }
    if (testerAudioCtxRef.current) {
      testerAudioCtxRef.current.close().catch(() => {});
      testerAudioCtxRef.current = null;
    }
    setShowTesterModal(false);
  };

  // Launch Live: vérifications -> vérifie aucun autre live actif -> crée document Firestore -> DailyLiveView plein écran
  const handleLaunchLive = async () => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour lancer un live');
      return;
    }
    if (!title.trim()) {
      showToast('Le nom du live est obligatoire.');
      return;
    }
    if (liveType === 'vente' && selectedProductIds.length === 0) {
      showToast('Cochez au moins un produit pour votre Live Vente.');
      return;
    }

    stopAllStreams();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      showToast('Permission refusée, clique à nouveau pour autoriser');
      return;
    }
    setIsLaunching(true);

    try {
      const existing = await checkExistingHostLive(currentUser.uid);
      if (existing) {
        setExistingActiveLive(existing);
        setIsLaunching(false);
        return;
      }

      const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
      const { region, country } = resolveUserLocation(userProfile);

      const allowance = await checkLiveAllowance(currentUser.uid, userProfile);
      setLiveAllowance(allowance);
      if (!allowance.canStartLive) {
        showToast(allowance.blockReason || 'Limite mensuelle de live atteinte.');
        onOpenSubscription?.({
          initialPack: 'live',
          contextBanner: allowance.blockReason
        });
        setIsLaunching(false);
        return;
      }

      let uploadedThumbUrl = '';
      if (thumbBlob) {
        const thumbRes = await uploadMediaToWorker({
          file: thumbBlob,
          userId: currentUser.uid,
          kind: 'live-thumbnail',
          title: title.trim(),
          caption: title.trim(),
          region,
          country,
          ownerUsername,
          ownerDisplayName,
          fileName: `live_thumb_${Date.now()}.jpg`
        });
        uploadedThumbUrl = thumbRes.fileUrl;
      }

      const dailyRoom = await ensureSellerDailyRoom(
        currentUser.uid,
        ownerDisplayName || 'Vendeur'
      );

      const reservedLiveId = reserveFirestoreLiveId();
      const firstSelectedProd =
        liveType === 'vente'
          ? sellerCatalog.find((p) => selectedProductIds.includes(p.id))
          : undefined;
      const maxEndMs = Date.now() + allowance.maxDurationSeconds * 1000;

      const created = await startFirestoreLive({
        liveId: reservedLiveId,
        vendeurId: currentUser.uid,
        vendeurNom: ownerDisplayName || 'Vendeur',
        ownerUsername,
        sellerPhoto:
          userProfile?.profileImageKey ||
          userProfile?.photoKey ||
          userProfile?.photoURL ||
          currentUser.photoURL ||
          '',
        isVerified: Boolean(userProfile?.isVerified),
        title: title.trim(),
        description: description.trim(),
        thumbnailUrl: uploadedThumbUrl,
        type: liveType,
        productIds: liveType === 'vente' ? selectedProductIds : [],
        produit: firstSelectedProd?.title || title.trim(),
        prix: Number(firstSelectedProd?.price) || 0,
        roomName: dailyRoom.roomName,
        roomUrl: dailyRoom.roomUrl,
        liveMaxEndMs: maxEndMs,
      });

      recordLiveStartedUsage(currentUser.uid, allowance.isPro).catch(() => {});

      liveStartedAtMsRef.current = Date.now();
      liveMaxEndMsRef.current = maxEndMs;
      recordedReplayBlobRef.current = null;
      setHasRecordedBlob(false);
      setFinalSummary(null);
      setLiveMaxEndMs(maxEndMs);
      setLiveCreds({ ...created, token: dailyRoom.token });
      setGuestSpeakerRequests([]);
      setDailyRemoteCount(0);
      setElapsedSec(0);
      setWarned50Min(false);
      setWarned55hMonthly(false);
      setWarned3h50(false);
      setPausedForProUpgrade(false);
      setEndedByTimeLimit(false);
      setIsMicMuted(false);
      setIsCamOff(false);
      setStep('broadcasting');
    } catch (err) {
      console.warn('[LiveBroadcastModal] Launch live fallback:', err);
      showToast('Impossible de démarrer le live pour le moment.');
    } finally {
      setIsLaunching(false);
    }
  };

  // Resume existing live (from active single-live lock or 60s window)
  const handleResumeExistingOrRecoveredLive = async (target: {
    liveId: string;
    vendeurId: string;
    roomName?: string;
    roomUrl?: string;
    liveMaxEndMs?: number;
    title?: string;
  }) => {
    stopAllStreams();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      showToast('Permission refusée, clique à nouveau pour autoriser');
      return;
    }
    setExistingActiveLive(null);
    setRecoverableSession(null);
    liveStartedAtMsRef.current = Date.now();
    const fallbackEnd =
      Number(target.liveMaxEndMs) > 0
        ? Number(target.liveMaxEndMs)
        : Date.now() + (isLiveProNow ? 3 * 3600 : FREE_LIVE_MAX_SECONDS) * 1000;
    liveMaxEndMsRef.current = fallbackEnd;
    setLiveMaxEndMs(fallbackEnd);
    if (target.title && !title.trim()) setTitle(target.title);

    const sellerId = target.vendeurId || currentUser?.uid || '';
    const displayName = userProfile?.displayName || currentUser?.displayName || 'Vendeur';
    const roomInfo = sellerId
      ? await ensureSellerDailyRoom(sellerId, displayName).catch(() => null)
      : null;

    const creds: LiveSessionInfo = {
      liveId: target.liveId,
      vendeurId: sellerId,
      roomName: roomInfo?.roomName || target.roomName || buildDailyRoomName(sellerId),
      roomUrl: roomInfo?.roomUrl || target.roomUrl || buildDailyRoomUrl(sellerId),
      token: roomInfo?.token,
    };
    setFirestoreLivePause(target.liveId, false).catch(() => {});
    recordedReplayBlobRef.current = null;
    setHasRecordedBlob(false);
    setFinalSummary(null);
    setLiveCreds(creds);
    setGuestSpeakerRequests([]);
    setDailyRemoteCount(0);
    setEndedByTimeLimit(false);
    setPausedForProUpgrade(false);
    setIsMicMuted(false);
    setIsCamOff(false);
    setStep('broadcasting');
  };

  // Toggle Pause (cuts BOTH host mic & camera)
  const handleTogglePause = async () => {
    if (!currentUser || !liveCreds) return;
    const nextPaused = !(liveDoc?.isPaused);
    try {
      await setFirestoreLivePause(liveCreds.liveId, nextPaused);
    } catch {
      // silent retry
    }
  };

  const handleToggleMic = () => {
    setIsMicMuted((prev) => !prev);
  };

  const handleToggleCamera = () => {
    setIsCamOff((prev) => !prev);
  };

  const handleEndLiveInternal = async (byLimit = false, overrideDurationSec?: number) => {
    setShowEndConfirm(false);
    const finalSec =
      typeof overrideDurationSec === 'number'
        ? overrideDurationSec
        : liveStartedAtMsRef.current > 0
        ? Math.max(elapsedSec, Math.floor((Date.now() - liveStartedAtMsRef.current) / 1000))
        : elapsedSec;

    // Snapshot metrics BEFORE permanent Firestore deletion
    setFinalSummary({
      title: liveDoc?.title || title.trim() || 'Live AUDIS',
      durationSeconds: finalSec,
      maxViewerCount: Math.max(liveDoc?.maxViewerCount ?? 0, viewers.length, dailyRemoteCount),
      likeCount: liveDoc?.likeCount ?? 0,
      commentCount: liveDoc?.commentCount ?? comments.length,
      giftCount: liveDoc?.giftCount ?? gifts.length,
    });

    setPreparingMp4(true);
    setStep('finished');

    if (compositeRecorderRef.current) {
      const mp4Blob = await compositeRecorderRef.current.stopAndBuildMp4().catch(() => null);
      compositeRecorderRef.current = null;
      recordedReplayBlobRef.current = mp4Blob;
      setHasRecordedBlob(Boolean(mp4Blob && mp4Blob.size > 0));
    }
    setPreparingMp4(false);

    if (currentUser && liveCreds) {
      await recordLiveEndedDurationUsage(currentUser.uid, finalSec, isLiveProNow).catch(() => {});
      await deleteFirestoreLive(liveCreds.liveId).catch(() => {});
    }

    stopAllStreams();
    setGuestSpeakerRequests([]);
    setDailyRemoteCount(0);
    setPausedForProUpgrade(false);
    setEndedByTimeLimit(byLimit);
  };

  const handleConfirmEndLive = async () => {
    await handleEndLiveInternal(false);
  };

  const handleSendHostComment = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentUser || !liveCreds || !commentInput.trim()) return;
    const text = commentInput.trim();
    setCommentInput('');
    const { ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
    try {
      await sendLiveComment(liveCreds.liveId, {
        userId: currentUser.uid,
        userName: ownerDisplayName || 'Hôte',
        userPhoto: userProfile?.photoURL || currentUser.photoURL || '',
        text
      });
    } catch (err: any) {
      showToast(err?.message || 'Commentaire bloqué');
    }
  };

  // After-live Download local composite MP4 (no server save)
  const handleDownloadReplay = async () => {
    const blob = recordedReplayBlobRef.current;
    if (!blob) {
      showToast('Aucun enregistrement local disponible.');
      return;
    }
    setDownloadingMp4(true);
    try {
      const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `audis_live_${liveCreds?.liveId || Date.now()}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      showToast('Erreur téléchargement.');
    } finally {
      setDownloadingMp4(false);
    }
  };

  if (!isOpen) return null;

  const activeCountdownMs =
    liveMaxEndMs > 0
      ? Math.max(0, liveMaxEndMs - nowMs)
      : liveDoc?.liveMaxEndMs && liveDoc.liveMaxEndMs > 0
      ? Math.max(0, liveDoc.liveMaxEndMs - nowMs)
      : Math.max(0, (FREE_LIVE_MAX_SECONDS - elapsedSec) * 1000);

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950 text-white flex flex-col overflow-hidden select-none">
      {toastMsg && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 rounded-full bg-zinc-900/95 border border-white/15 text-xs font-bold text-white shadow-2xl">
          {toastMsg}
        </div>
      )}

      {/* Single Active Live Lock / 60s Recovery Dialog */}
      {(existingActiveLive || recoverableSession) && step === 'setup' && (
        <div className="fixed inset-0 z-[90] bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-zinc-900 border border-white/15 p-5 space-y-4 text-center">
            <Radio size={32} className="text-rose-500 mx-auto animate-pulse" />
            <h3 className="text-base font-black">
              {existingActiveLive ? 'Un live est déjà actif' : 'Voulez-vous reprendre votre live ?'}
            </h3>
            <p className="text-xs text-zinc-400">
              {existingActiveLive
                ? 'Vous avez déjà une diffusion en cours. Reprenez-la ou fermez-la définitivement avant d’en lancer une nouvelle.'
                : 'Une diffusion interrompue récemment est encore ouverte.'}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  const targetId =
                    existingActiveLive?.liveId ||
                    existingActiveLive?.id ||
                    recoverableSession?.liveId;
                  if (existingActiveLive && targetId) {
                    await deleteFirestoreLive(targetId).catch(() => {});
                    setExistingActiveLive(null);
                  } else {
                    clearHostRecoverySession();
                    setRecoverableSession(null);
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-zinc-800 text-xs font-bold text-zinc-300 cursor-pointer"
              >
                {existingActiveLive ? 'Fermer définitivement' : 'Non'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (existingActiveLive) {
                    handleResumeExistingOrRecoveredLive({
                      liveId: existingActiveLive.liveId || existingActiveLive.id,
                      vendeurId: existingActiveLive.vendeurId || currentUser?.uid || '',
                      roomName: existingActiveLive.roomName,
                      roomUrl: existingActiveLive.roomUrl,
                      liveMaxEndMs: existingActiveLive.liveMaxEndMs,
                      title: existingActiveLive.title,
                    });
                  } else if (recoverableSession) {
                    handleResumeExistingOrRecoveredLive(recoverableSession);
                  }
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 text-xs font-black text-white cursor-pointer"
              >
                Reprendre
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          ÉTAPE 1 : PAGE DE PRÉPARATION DU LIVE
         ============================================================ */}
      {step === 'setup' && (
        <>
          <header
            className="min-h-14 px-4 pb-3 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/80 backdrop-blur-md shrink-0"
            style={{ paddingTop: 'max(var(--safe-top, 0px), 12px)' }}
          >
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
              <h2 className="text-xs font-black uppercase tracking-wider">Préparer mon Live</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                stopAllStreams();
                onClose();
              }}
              className="p-2 rounded-full text-zinc-400 hover:text-white cursor-pointer"
            >
              <X size={18} />
            </button>
          </header>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5 max-w-lg mx-auto w-full space-y-4">
            {/* Miniature + Nom du live + Description */}
            <div className="flex gap-3.5 items-start">
              <div className="shrink-0 space-y-1.5">
                <div className="w-24 h-36 rounded-2xl bg-zinc-900 border border-zinc-800 overflow-hidden relative flex flex-col items-center justify-center">
                  {thumbPreviewUrl ? (
                    <img src={thumbPreviewUrl} alt="Miniature" className="w-full h-full object-cover" />
                  ) : (
                    <div className="text-center p-2 text-zinc-500">
                      <ImagePlus size={22} className="mx-auto mb-1" />
                      <span className="text-[10px] font-bold block">Miniature</span>
                    </div>
                  )}
                </div>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => thumbFileInputRef.current?.click()}
                    className="flex-1 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[10px] font-bold cursor-pointer"
                  >
                    Galerie
                  </button>
                  <button
                    type="button"
                    onClick={openThumbCamera}
                    className="flex-1 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[10px] font-bold cursor-pointer"
                  >
                    Caméra
                  </button>
                </div>
                <input
                  ref={thumbFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleThumbFileSelected}
                />
              </div>

              <div className="flex-1 space-y-2.5">
                <div>
                  <label className="text-[11px] font-bold text-zinc-300 block mb-1">
                    Nom du live *
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex: Vente flash smartphones & accessoires"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-zinc-300 block mb-1">
                    Description
                  </label>
                  <textarea
                    value={description}
                    rows={3}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Décrivez votre live..."
                    className="w-full px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-rose-500 resize-none"
                  />
                </div>
              </div>
            </div>

            {/* 2 Grandes Cartes : Live Normal / Live Vente */}
            <div>
              <label className="text-xs font-black text-zinc-300 block mb-2">Type de Live</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setLiveType('normal')}
                  className={`p-4 rounded-2xl text-left border-2 transition-all cursor-pointer ${
                    liveType === 'normal'
                      ? 'bg-rose-600/15 border-rose-500 shadow-lg'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                  }`}
                >
                  <Radio size={22} className={liveType === 'normal' ? 'text-rose-500 mb-2' : 'mb-2'} />
                  <span className="block text-sm font-black text-white">Live Normal</span>
                  <span className="block text-[11px] text-zinc-400 mt-0.5">
                    Échanges, questions &amp; communauté
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setLiveType('vente')}
                  className={`p-4 rounded-2xl text-left border-2 transition-all cursor-pointer ${
                    liveType === 'vente'
                      ? 'bg-cyan-500/15 border-cyan-400 shadow-lg'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                  }`}
                >
                  <ShoppingBag size={22} className={liveType === 'vente' ? 'text-cyan-400 mb-2' : 'mb-2'} />
                  <span className="block text-sm font-black text-white">Live Vente</span>
                  <span className="block text-[11px] text-zinc-400 mt-0.5">
                    Live Shopping / Commercial
                  </span>
                </button>
              </div>
            </div>

            {/* Si Live Vente : liste réelle des produits Firebase à cocher */}
            {liveType === 'vente' && (
              <div className="space-y-2">
                <label className="text-xs font-bold text-zinc-300 block">
                  Cochez les produits à afficher ({selectedProductIds.length} sélectionné(s))
                </label>
                {sellerCatalog.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-400">
                    Aucun produit trouvé dans votre boutique Firebase.
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                    {sellerCatalog.map((prod) => {
                      const checked = selectedProductIds.includes(prod.id);
                      return (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() =>
                            setSelectedProductIds((prev) =>
                              prev.includes(prod.id)
                                ? prev.filter((id) => id !== prod.id)
                                : [...prev, prod.id]
                            )
                          }
                          className={`w-full flex items-center gap-3 p-2.5 rounded-xl border text-left cursor-pointer ${
                            checked
                              ? 'bg-cyan-500/10 border-cyan-400'
                              : 'bg-zinc-900 border-zinc-800'
                          }`}
                        >
                          <img
                            src={prod.imageUrl}
                            alt={prod.title}
                            className="w-11 h-11 rounded-lg object-cover bg-zinc-800 shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <span className="text-xs font-bold text-white block truncate">{prod.title}</span>
                            <span className="text-[11px] text-cyan-400 font-bold">
                              {prod.price} {prod.currency || '$'} • Stock : {(prod as any).stock ?? 1}
                            </span>
                          </div>
                          <div
                            className={`w-5 h-5 rounded-md flex items-center justify-center border ${
                              checked ? 'bg-cyan-500 border-cyan-400 text-black' : 'border-zinc-600'
                            }`}
                          >
                            {checked && <Check size={13} strokeWidth={3} />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Bouton Tester ma caméra / mon micro */}
            <button
              type="button"
              onClick={openCamMicTester}
              className="w-full py-3 rounded-2xl bg-zinc-900 border border-zinc-700 hover:bg-zinc-800 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Camera size={16} />
              <span>Tester ma caméra / mon micro</span>
            </button>

            {/* Quota / Plan Info */}
            <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1.5 text-xs">
              <p className="font-bold text-white flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                Ton live sera enregistré automatiquement.
              </p>
              {isLiveProNow ? (
                <p className="text-emerald-300 text-[11px] font-semibold">
                  Live Pro actif • {liveAllowance ? `${(liveAllowance.proSecondsUsedThisMonth / 3600).toFixed(1)}h / 60h utilisées ce mois-ci` : 'Jusqu’à 3h / live et 60h / mois'}
                </p>
              ) : (
                <p className="text-zinc-300 text-[11px]">
                  1 heure gratuite pour tous les lives ({liveAllowance ? `${liveAllowance.freeLivesUsedThisMonth} / 3 lives utilisés ce mois-ci` : '3 lives gratuits / mois'}). Après 60 min, passe à Pro pour continuer.
                </p>
              )}
              {liveAllowance && !liveAllowance.canStartLive && (
                <p className="text-rose-400 text-[11px] font-bold">
                  {liveAllowance.blockReason}
                </p>
              )}
            </div>

            {/* Bouton Lancer le live */}
            <button
              type="button"
              disabled={isLaunching}
              onClick={handleLaunchLive}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 disabled:opacity-60 text-white font-black text-sm shadow-2xl flex items-center justify-center gap-2 cursor-pointer"
            >
              <Radio size={18} />
              <span>
                {isLaunching ? 'Lancement du live...' : 'Lancer le live'}
              </span>
            </button>

            {/* Bouton Devenir Pro */}
            {!isLiveProNow && (
              <button
                type="button"
                onClick={() => onOpenSubscription?.({ initialPack: 'live' })}
                className="w-full py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Crown size={15} />
                <span>Passer à Live Pro (10$/mois)</span>
              </button>
            )}
          </div>
        </>
      )}

      {/* ============================================================
          ÉTAPE 2 : ÉCRAN DU LIVE HÔTE (Daily.js 100% intégré dans AUDIS)
         ============================================================ */}
      {step === 'broadcasting' && liveCreds && (
        <div className="relative flex-1 bg-black overflow-hidden">
          <div className="absolute inset-0 bg-black">
            <DailyLiveView
              roomUrl={liveCreds.roomUrl}
              token={liveCreds.token}
              role="host"
              displayName={userProfile?.displayName || currentUser?.displayName || 'Vendeur AUDIS'}
              hostUserId={currentUser?.uid}
              isCameraEnabled={!isCamOff && !liveDoc?.isPaused}
              isHostMicEnabled={!isMicMuted && !liveDoc?.isPaused}
              flipCameraTick={flipCameraTick}
              onCameraError={(msg) => {
                if (msg) showToast(msg);
              }}
              onRoomError={(msg) => {
                if (msg) showToast(msg);
              }}
              onVideoElementReady={(el) => {
                liveVideoElRef.current = el;
                compositeRecorderRef.current?.setVideoElement(el);
              }}
              onLocalAudioTrackReady={(track) => {
                localAudioTrackRef.current = track;
                compositeRecorderRef.current?.setAudioTrack(track);
              }}
              onRemoteCountChange={setDailyRemoteCount}
              onCallSenderReady={(fn) => {
                dailySendAppMsgRef.current = fn;
              }}
              onAppMessage={(data) => {
                if (data?.type === 'speaker_request' && data?.userId) {
                  const uid = String(data.userId);
                  const uname = String(data.userName || 'Spectateur');
                  setGuestSpeakerRequests((prev) => {
                    const others = prev.filter((r) => r.userId !== uid);
                    return [
                      {
                        userId: uid,
                        userName: uname,
                        status: 'pending',
                        approvedUntilMs: 0,
                      },
                      ...others,
                    ];
                  });
                }
              }}
            />
          </div>

          {liveDoc?.isPaused && (
            <CoffeePauseOverlay isHost={true} onResume={handleTogglePause} />
          )}

          <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/75 pointer-events-none" />

          {/* UI Layer (TikTok-inspired sleek Host HUD) */}
          <div className="relative z-30 h-full flex flex-col justify-between p-3 sm:p-4 pointer-events-none">
            <div className="space-y-2 pointer-events-auto">
              {/* LIGNE UNIQUE HAUT : [Profil + Likes] | [Pause] | [Spectateurs] | [X Fermer] */}
              <div className="flex items-center justify-between gap-2">
                {/* HAUT GAUCHE : Profil + Compteur des Likes */}
                <button
                  type="button"
                  onClick={() => currentUser && onOpenSellerProfile?.(currentUser.uid)}
                  className="flex items-center gap-2 p-1 pr-2.5 rounded-full bg-black/50 backdrop-blur-md border border-white/10 max-w-[44%] cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-full overflow-hidden border border-white/40 shrink-0 bg-zinc-800 flex items-center justify-center">
                    {userProfile?.photoURL || currentUser?.photoURL ? (
                      <img
                        src={userProfile?.photoURL || currentUser?.photoURL || ''}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-xs font-black">
                        {(userProfile?.displayName || currentUser?.displayName || 'H').charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 text-left">
                    <span className="text-[11px] font-black text-white block truncate">
                      {userProfile?.displayName || currentUser?.displayName || 'Hôte'}
                    </span>
                    <span className="flex items-center gap-1 text-[10px] font-bold text-rose-300">
                      <Heart size={10} className="text-rose-500 fill-rose-500 shrink-0" />
                      <span>{formatLiveCompactCount(liveDoc?.likeCount ?? 0)}</span>
                    </span>
                  </div>
                </button>

                {/* MILIEU HAUT : Bouton Pause + Temps restant juste en dessous */}
                <div className="flex flex-col items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className={`px-3 py-1.5 rounded-full backdrop-blur-md border text-[11px] font-black flex items-center gap-1.5 cursor-pointer transition-colors ${
                      liveDoc?.isPaused
                        ? 'bg-emerald-600/90 border-emerald-400 text-white'
                        : 'bg-black/55 border-white/15 hover:bg-white/15 text-white'
                    }`}
                  >
                    {liveDoc?.isPaused ? <Play size={13} /> : <Pause size={13} />}
                    <span>{liveDoc?.isPaused ? 'Reprendre' : 'Pause'}</span>
                  </button>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-black backdrop-blur-md ${
                      activeCountdownMs <= 10 * 60 * 1000
                        ? 'bg-rose-600/80 text-white animate-pulse'
                        : 'bg-black/50 text-zinc-200'
                    }`}
                  >
                    {formatCountdownMs(activeCountdownMs)}
                  </span>
                </div>

                {/* DROITE HAUT : Spectateurs + Bouton Fermer X */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowViewersModal(true)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-black/50 backdrop-blur-md border border-white/15 text-[11px] font-extrabold text-white cursor-pointer"
                  >
                    <Users size={13} />
                    <span>
                      {formatLiveCompactCount(Math.max(viewers.length, dailyRemoteCount, liveDoc?.viewerCount || 0))}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEndConfirm(true)}
                    className="w-8 h-8 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg cursor-pointer"
                    title="Fermer le live"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* NOTIFICATIONS DEMANDER LA PAROLE (Autoriser 60s / Refuser / Couper le micro) */}
              {mergedSpeakerRequests
                .filter(
                  (r) =>
                    r.status === 'pending' ||
                    (r.status === 'approved' && (r.approvedUntilMs || 0) > nowMs)
                )
                .map((req) => {
                  const remSec =
                    req.status === 'approved' && req.approvedUntilMs
                      ? Math.max(0, Math.ceil((req.approvedUntilMs - nowMs) / 1000))
                      : 0;
                  return (
                    <div
                      key={req.userId}
                      className="max-w-md mx-auto px-3.5 py-2.5 rounded-2xl bg-zinc-900/90 border border-cyan-400/50 backdrop-blur-md flex items-center justify-between gap-2 shadow-xl"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Mic size={16} className="text-cyan-400 shrink-0 animate-pulse" />
                        <span className="text-xs font-extrabold text-white truncate">
                          {req.status === 'approved'
                            ? `${req.userName} parle (${remSec}s)`
                            : `${req.userName} veut parler`}
                        </span>
                      </div>
                      {req.status === 'pending' ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleApproveSpeaker(req)}
                            className="px-3 py-1 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black cursor-pointer"
                          >
                            Autoriser
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDenySpeaker(req)}
                            className="px-3 py-1 rounded-full bg-zinc-700 hover:bg-zinc-600 text-zinc-100 text-[11px] font-bold cursor-pointer"
                          >
                            Refuser
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRevokeSpeaker(req)}
                          className="px-3 py-1 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black shrink-0 cursor-pointer"
                        >
                          Couper le micro
                        </button>
                      )}
                    </div>
                  );
                })}

              {/* Commentaire épinglé en haut */}
              {liveDoc?.pinnedComment && (
                <div className="max-w-md mx-auto px-3 py-1.5 rounded-xl bg-black/60 border border-amber-400/50 backdrop-blur-md flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Pin size={13} className="text-amber-400 shrink-0" />
                    <span className="truncate">
                      <strong className="text-amber-300">{liveDoc.pinnedComment.userName} : </strong>
                      {liveDoc.pinnedComment.text}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => pinLiveComment(liveCreds.liveId, null)}
                    className="text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}
            </div>

            {/* ZONE BASSE : Chat temps réel + Actions droite + Panier Live Vente */}
            <div className="space-y-2 pointer-events-auto">
              <div className="flex items-end justify-between gap-3">
                {/* Flux commentaires & cadeaux qui montent et s'estompent */}
                <div
                  className="flex-1 max-w-md max-h-48 overflow-y-auto space-y-1.5 pr-2 no-scrollbar"
                  style={{ maskImage: 'linear-gradient(to bottom, transparent, black 25%)' }}
                >
                  {comments.map((c) => (
                    <div
                      key={c.id}
                      onClick={() => !c.isSystem && setSelectedCommentMod(c)}
                      className={`w-fit max-w-[90%] px-3 py-1.5 rounded-2xl text-xs backdrop-blur-md cursor-pointer ${
                        c.isSystem
                          ? c.systemType === 'gift'
                            ? 'bg-rose-600/50 border border-rose-400/40 font-bold'
                            : 'bg-white/15 font-semibold'
                          : 'bg-black/45 border border-white/10'
                      }`}
                    >
                      {!c.isSystem && (
                        <span className="font-extrabold text-cyan-300 mr-1.5">{c.userName} :</span>
                      )}
                      <span className="text-white">{c.text}</span>
                    </div>
                  ))}
                </div>

                {/* Boutons droite hôte : Micro, Caméra, Flip, Panier (Live Vente), Cadeaux reçus, Modération */}
                <div className="flex flex-col items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    className={`w-10 h-10 rounded-full ${isMicMuted ? 'bg-rose-600' : 'bg-black/55 border border-white/15'} text-white flex items-center justify-center cursor-pointer`}
                    title="Micro"
                  >
                    {isMicMuted ? <MicOff size={17} /> : <Mic size={17} />}
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleCamera}
                    className={`w-10 h-10 rounded-full ${isCamOff ? 'bg-rose-600' : 'bg-black/55 border border-white/15'} text-white flex items-center justify-center cursor-pointer`}
                    title="Caméra"
                  >
                    {isCamOff ? <VideoOff size={17} /> : <Video size={17} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlipCameraTick((n) => n + 1)}
                    className="w-10 h-10 rounded-full bg-black/55 border border-white/15 text-white flex items-center justify-center cursor-pointer"
                    title="Retourner la caméra"
                  >
                    <RefreshCw size={16} />
                  </button>

                  {liveType === 'vente' && (
                    <button
                      type="button"
                      onClick={() => setShowShopModal(true)}
                      className="relative w-11 h-11 rounded-full bg-cyan-400 text-black flex items-center justify-center shadow-xl cursor-pointer"
                    >
                      <ShoppingBag size={20} />
                      <span className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-black">
                        {hostProducts.length || selectedProductIds.length}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowGiftsReceivedModal(true)}
                    className="relative w-11 h-11 rounded-full bg-black/55 border border-amber-400/50 text-amber-400 flex items-center justify-center cursor-pointer"
                    title="Cadeaux reçus"
                  >
                    <Gift size={20} />
                    <span className="absolute -top-1 -right-1 px-1.5 rounded-full bg-amber-500 text-black text-[9px] font-black">
                      {liveDoc?.giftCount ?? gifts.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowViewersModal(true)}
                    className="w-11 h-11 rounded-full bg-black/55 border border-white/15 text-white flex items-center justify-center cursor-pointer"
                    title="Modération spectateurs"
                  >
                    <Shield size={19} />
                  </button>
                </div>
              </div>

              {/* Barre basse hôte : Partager + Commentaire */}
              <form onSubmit={handleSendHostComment} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await incrementLiveShareCount(liveCreds.liveId);
                    const liveUrl = liveCreds.roomUrl || buildDailyRoomUrl(liveCreds.vendeurId || currentUser?.uid || '');
                    const shareText = `Regardez "${title}" en direct sur AUDIS : ${liveUrl}`;
                    if (navigator.share) {
                      navigator.share({ title, text: shareText, url: liveUrl }).catch(() => {});
                    } else {
                      navigator.clipboard.writeText(shareText);
                      showToast('Lien du live copié !');
                    }
                  }}
                  className="w-9 h-9 rounded-full bg-black/50 border border-white/15 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Share2 size={16} />
                </button>
                <input
                  type="text"
                  value={commentInput}
                  onFocus={() => setIsCommentExpanded(true)}
                  onBlur={() => setIsCommentExpanded(false)}
                  onChange={(e) => setCommentInput(e.target.value)}
                  placeholder="Dis quelque chose..."
                  className={`transition-all duration-200 px-3.5 py-2 rounded-full bg-black/50 border border-white/20 text-xs text-white placeholder-zinc-400 focus:outline-none focus:border-rose-500 ${
                    isCommentExpanded ? 'flex-1' : 'w-44'
                  }`}
                />
                {commentInput.trim() && (
                  <button
                    type="submit"
                    className="w-9 h-9 rounded-full bg-rose-600 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Send size={15} />
                  </button>
                )}
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          ÉTAPE 3 : ÉCRAN APRÈS LE LIVE (Live terminé - Merci d'avoir regardé)
         ============================================================ */}
      {step === 'finished' && (
        <div className="flex-1 overflow-y-auto p-6 max-w-md mx-auto w-full flex flex-col justify-center space-y-5">
          <div className="text-center space-y-2">
            <div className="w-14 h-14 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
              <Check size={28} />
            </div>
            <h3 className="text-xl font-black text-white">
              Live terminé - Merci d&apos;avoir regardé
            </h3>
            <p className="text-xs text-zinc-400">
              {endedByTimeLimit
                ? 'La limite de durée est atteinte.'
                : finalSummary?.title || title || 'Votre diffusion est terminée.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800">
              <span className="text-lg font-black block">
                {formatLiveDurationSeconds(finalSummary?.durationSeconds ?? elapsedSec)}
              </span>
              <span className="text-[11px] text-zinc-400">Durée</span>
            </div>
            <div className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800">
              <span className="text-lg font-black block">
                {formatLiveCompactCount(finalSummary?.maxViewerCount ?? viewers.length)}
              </span>
              <span className="text-[11px] text-zinc-400">Max spectateurs</span>
            </div>
            <div className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800">
              <span className="text-lg font-black block">
                {formatLiveCompactCount(finalSummary?.likeCount ?? 0)}
              </span>
              <span className="text-[11px] text-zinc-400">Likes</span>
            </div>
            <div className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800">
              <span className="text-lg font-black block">
                {formatLiveCompactCount(finalSummary?.commentCount ?? comments.length)}
              </span>
              <span className="text-[11px] text-zinc-400">Commentaires</span>
            </div>
            <div className="col-span-2 p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800">
              <span className="text-lg font-black block">
                {formatLiveCompactCount(finalSummary?.giftCount ?? gifts.length)}
              </span>
              <span className="text-[11px] text-zinc-400">Cadeaux reçus</span>
            </div>
          </div>

          {!isLiveProNow && endedByTimeLimit && (
            <button
              type="button"
              onClick={() => onOpenSubscription?.({ initialPack: 'live' })}
              className="w-full py-3 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-black flex items-center justify-center gap-2 cursor-pointer"
            >
              <Crown size={15} />
              <span>Passer à Live Pro (10$/mois)</span>
            </button>
          )}

          {preparingMp4 ? (
            <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 text-center text-xs text-zinc-300 animate-pulse">
              Préparation de votre vidéo (.mp4)...
            </div>
          ) : hasRecordedBlob ? (
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={downloadingMp4}
                onClick={handleDownloadReplay}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white text-xs font-black flex items-center justify-center gap-2 shadow-xl cursor-pointer"
              >
                <Download size={16} />
                <span>{downloadingMp4 ? 'Téléchargement...' : 'Télécharger (.mp4)'}</span>
              </button>
              <p className="text-[11px] text-amber-300 text-center leading-snug">
                Si vous quittez cet espace sans télécharger, la vidéo disparaîtra (aucune sauvegarde serveur).
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-zinc-400 text-center">
              Si vous quittez cet espace sans télécharger, la vidéo disparaîtra (aucune sauvegarde serveur).
            </p>
          )}

          <button
            type="button"
            onClick={() => {
              recordedReplayBlobRef.current = null;
              onLiveCreated();
              onClose();
            }}
            className="w-full py-3.5 rounded-2xl bg-white text-black text-xs font-black cursor-pointer"
          >
            Fermer
          </button>
        </div>
      )}

      {/* ============================================================
          MODALES AUXILIAIRES (RECADRAGE, TEST CAM/MICRO, VIEWERS, CADEAUX, SHOP, CONFIRMATION)
         ============================================================ */}

      {/* Crop Modal */}
      {cropSourceUrl && (
        <div className="fixed inset-0 z-[95] bg-black/90 flex flex-col items-center justify-center p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-black">
            <Crop size={18} />
            <span>Recadrer la miniature</span>
          </div>
          <div className="w-56 h-80 rounded-2xl overflow-hidden border-2 border-white/40 bg-black flex items-center justify-center">
            <img
              src={cropSourceUrl}
              alt="Crop"
              style={{ transform: `scale(${cropZoom})` }}
              className="w-full h-full object-cover transition-transform"
            />
          </div>
          <div className="w-56 flex items-center gap-2 text-xs">
            <span>Zoom</span>
            <input
              type="range"
              min="1"
              max="2.5"
              step="0.1"
              value={cropZoom}
              onChange={(e) => setCropZoom(Number(e.target.value))}
              className="flex-1"
            />
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setCropSourceUrl(null)}
              className="px-5 py-2.5 rounded-xl bg-zinc-800 text-xs font-bold cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={applyCroppedThumbnail}
              className="px-5 py-2.5 rounded-xl bg-rose-600 text-xs font-black cursor-pointer"
            >
              Valider
            </button>
          </div>
        </div>
      )}

      {/* Camera Thumbnail Capture Modal */}
      {showThumbCamera && (
        <div className="fixed inset-0 z-[95] bg-black flex flex-col items-center justify-center p-4 space-y-4">
          <video
            ref={thumbCameraVideoRef}
            autoPlay
            playsInline
            muted
            className="w-72 h-96 rounded-3xl object-cover border border-white/20"
          />
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => {
                if (thumbCameraStreamRef.current) {
                  thumbCameraStreamRef.current.getTracks().forEach((t) => t.stop());
                }
                setShowThumbCamera(false);
              }}
              className="px-5 py-2.5 rounded-xl bg-zinc-800 text-xs font-bold cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={captureThumbFromCamera}
              className="px-5 py-2.5 rounded-xl bg-rose-600 text-xs font-black cursor-pointer"
            >
              Capturer
            </button>
          </div>
        </div>
      )}

      {/* Tester Caméra / Micro Modal */}
      {showTesterModal && (
        <div className="fixed inset-0 z-[95] bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-zinc-900 border border-white/15 overflow-hidden">
            <div className="relative aspect-[9/14] bg-black">
              <video ref={testerVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              <div className="absolute top-3 left-3 right-3 p-2.5 rounded-2xl bg-black/60 backdrop-blur-md flex items-center gap-2">
                <Mic size={16} className="text-emerald-400 shrink-0" />
                <div className="flex-1 h-2 rounded-full bg-zinc-700 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all"
                    style={{ width: `${micLevel}%` }}
                  />
                </div>
                <span className="text-[10px] font-bold">Micro OK</span>
              </div>
            </div>
            <div className="p-3">
              <button
                type="button"
                onClick={closeCamMicTester}
                className="w-full py-2.5 rounded-xl bg-white text-black text-xs font-black cursor-pointer"
              >
                Fermer le test
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modale Spectateurs (descend du haut, floutée, modération hôte) */}
      {showViewersModal && liveCreds && (
        <div
          onClick={() => setShowViewersModal(false)}
          className="fixed inset-0 z-[80] bg-black/40 flex flex-col items-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-b-3xl bg-black/65 backdrop-blur-xl border-b border-white/15 p-4 max-h-[65vh] overflow-y-auto animate-in slide-in-from-top"
          >
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-black">
                Spectateurs en direct ({formatLiveCompactCount(viewers.length)})
              </h4>
              <button type="button" onClick={() => setShowViewersModal(false)} className="p-1 text-zinc-400 cursor-pointer">
                <X size={18} />
              </button>
            </div>
            {viewers.length === 0 ? (
              <p className="text-xs text-zinc-400 text-center py-6">Aucun spectateur pour le moment.</p>
            ) : (
              <div className="space-y-2.5">
                {viewers.map((v) => (
                  <ViewerRowWithModeration
                    key={v.userId}
                    viewer={v}
                    liveId={liveCreds.liveId}
                    currentUserId={currentUser?.uid || ''}
                    currentUserName={userProfile?.displayName || currentUser?.displayName || 'Hôte'}
                    onOpenProfile={(uid) => onOpenSellerProfile?.(uid)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modale Cadeaux reçus */}
      {showGiftsReceivedModal && (
        <div
          onClick={() => setShowGiftsReceivedModal(false)}
          className="fixed inset-0 z-[80] bg-black/60 flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-3xl bg-zinc-900 border-t border-white/15 p-4 max-h-[60vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-black">Cadeaux reçus ({gifts.length})</h4>
              <button type="button" onClick={() => setShowGiftsReceivedModal(false)} className="cursor-pointer">
                <X size={18} />
              </button>
            </div>
            {gifts.length === 0 ? (
              <p className="text-xs text-zinc-400 text-center py-8">Aucun cadeau reçu pour le moment.</p>
            ) : (
              <div className="space-y-2">
                {gifts.map((g) => (
                  <div key={g.id} className="flex items-center gap-3 p-2.5 rounded-xl bg-white/5">
                    <span className="text-2xl">{g.giftIcon}</span>
                    <div className="text-xs">
                      <strong className="block">{g.fromUserName}</strong>
                      <span className="text-zinc-400">a offert {g.giftName}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modale Produits Live Vente (Hôte peut épingler en bas) */}
      {showShopModal && liveCreds && (
        <div
          onClick={() => setShowShopModal(false)}
          className="fixed inset-0 z-[80] bg-black/60 flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-3xl bg-zinc-900 border-t border-white/15 p-4 max-h-[65vh] overflow-y-auto space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black">Produits du Live ({hostProducts.length})</h4>
              <button type="button" onClick={() => setShowShopModal(false)} className="cursor-pointer">
                <X size={18} />
              </button>
            </div>
            {hostProducts.map((p) => {
              const isPinned = liveDoc?.pinnedProductId === p.id;
              return (
                <div key={p.id} className="flex items-center gap-3 p-2.5 rounded-xl bg-white/5 border border-white/10">
                  <img src={p.imageUrl} alt={p.title} className="w-12 h-12 rounded-lg object-cover shrink-0" />
                  <div className="flex-1 min-w-0">
                    <span className="text-xs font-bold block truncate">{p.title}</span>
                    <span className="text-[11px] text-cyan-400 font-bold">
                      {p.price} {p.currency || '$'} • Stock : {(p as any).stock ?? 1}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await pinLiveProduct(liveCreds.liveId, isPinned ? '' : p.id);
                      setShowShopModal(false);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${
                      isPinned ? 'bg-cyan-400 text-black' : 'bg-zinc-800 text-white'
                    }`}
                  >
                    {isPinned ? 'Épinglé' : 'Épingler'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modération d'un commentaire (Épingler / Muter / Bloquer / Retirer) */}
      {selectedCommentMod && liveCreds && (
        <div
          onClick={() => setSelectedCommentMod(null)}
          className="fixed inset-0 z-[85] bg-black/55 flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-3xl bg-zinc-900 p-4 space-y-2 border-t border-white/15"
          >
            <p className="text-xs text-zinc-400 truncate">
              {selectedCommentMod.userName} : {selectedCommentMod.text}
            </p>
            <button
              type="button"
              onClick={async () => {
                await pinLiveComment(liveCreds.liveId, {
                  id: selectedCommentMod.id,
                  userId: selectedCommentMod.userId,
                  userName: selectedCommentMod.userName,
                  text: selectedCommentMod.text
                });
                setSelectedCommentMod(null);
              }}
              className="w-full py-2.5 rounded-xl bg-amber-500/20 text-amber-300 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Pin size={15} />
              <span>Épingler ce commentaire en haut</span>
            </button>
            {selectedCommentMod.userId !== currentUser?.uid && (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    await muteLiveViewer(liveCreds.liveId, selectedCommentMod.userId);
                    setSelectedCommentMod(null);
                    showToast('Spectateur mis en sourdine.');
                  }}
                  className="w-full py-2.5 rounded-xl bg-zinc-800 text-orange-300 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <VolumeX size={15} />
                  <span>Muter cet utilisateur</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await blockLiveViewer(liveCreds.liveId, selectedCommentMod.userId);
                    setSelectedCommentMod(null);
                    showToast('Spectateur bloqué et retiré.');
                  }}
                  className="w-full py-2.5 rounded-xl bg-rose-600/20 text-rose-400 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Ban size={15} />
                  <span>Bloquer et retirer</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Terminer Live */}
      {showEndConfirm && (
        <div className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-zinc-900 border border-white/15 p-5 space-y-4 text-center">
            <AlertTriangle size={28} className="text-rose-500 mx-auto" />
            <h4 className="text-sm font-black">Voulez-vous vraiment fermer et terminer le live ?</h4>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowEndConfirm(false)}
                className="flex-1 py-2.5 rounded-xl bg-zinc-800 text-xs font-bold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmEndLive}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 text-xs font-black cursor-pointer"
              >
                Confirmer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const ViewerRowWithModeration: React.FC<{
  viewer: LiveViewerItem;
  liveId: string;
  currentUserId: string;
  currentUserName: string;
  onOpenProfile: (uid: string) => void;
}> = ({ viewer, liveId, currentUserId, currentUserName, onOpenProfile }) => {
  const [followLabel, setFollowLabel] = useState<"S'abonner" | 'Abonné' | "S'abonner en retour" | 'self'>("S'abonner");

  useEffect(() => {
    return subscribeToFollowRelation(currentUserId, viewer.userId, setFollowLabel);
  }, [currentUserId, viewer.userId]);

  return (
    <div className="flex items-center gap-2.5 p-2 rounded-2xl bg-white/5">
      <button type="button" onClick={() => onOpenProfile(viewer.userId)} className="shrink-0 cursor-pointer">
        <img
          src={viewer.photo || ''}
          alt={viewer.name}
          className="w-9 h-9 rounded-full object-cover bg-zinc-800"
        />
      </button>
      <span className="flex-1 text-xs font-bold truncate">{viewer.name}</span>
      {followLabel !== 'self' && (
        <button
          type="button"
          onClick={() => toggleLiveFollow(currentUserId, currentUserName, viewer.userId, liveId)}
          className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer ${
            followLabel === 'Abonné' ? 'bg-white/15 text-white' : 'bg-rose-600 text-white'
          }`}
        >
          {followLabel}
        </button>
      )}
      {viewer.userId !== currentUserId && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => muteLiveViewer(liveId, viewer.userId)}
            className="p-1.5 rounded-lg bg-zinc-800 text-orange-300 cursor-pointer"
            title="Muter"
          >
            <VolumeX size={13} />
          </button>
          <button
            type="button"
            onClick={() => removeLiveViewer(liveId, viewer.userId)}
            className="p-1.5 rounded-lg bg-zinc-800 text-zinc-300 cursor-pointer"
            title="Retirer"
          >
            <UserMinus size={13} />
          </button>
          <button
            type="button"
            onClick={() => blockLiveViewer(liveId, viewer.userId)}
            className="p-1.5 rounded-lg bg-rose-600/30 text-rose-400 cursor-pointer"
            title="Bloquer"
          >
            <Ban size={13} />
          </button>
        </div>
      )}
    </div>
  );
};
