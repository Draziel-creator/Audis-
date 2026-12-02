import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Heart,
  Send,
  Gift,
  ShoppingBag,
  Users,
  Share2,
  Flag,
  Pin,
  AlertTriangle,
  MessageCircle,
  CheckCircle2,
  Minus,
  Plus,
  Mic,
  MicOff,
  ShieldCheck
} from 'lucide-react';
import { LiveStreamItem, LiveCommentItem, ServiceItem, OrderItem } from '../types';
import { db, doc, getDoc } from '../firebase/firebase';
import { useAuth } from '../context/AuthContext';
import {
  LIVE_GIFTS_CATALOG,
  LiveGiftCatalogItem,
  LiveViewerItem,
  LiveSpeakerRequest,
  buildDailyRoomUrl,
  fetchSellerDailyRoomAndToken,
  formatLiveCompactCount,
  subscribeToLiveDocument,
  subscribeToLiveViewers,
  subscribeToLiveComments,
  subscribeToUserHasLikedLive,
  subscribeToFollowerCount,
  subscribeToFollowRelation,
  subscribeToMySpeakerRequest,
  requestToSpeakInLive,
  revokeSpeakerMic,
  joinLiveAsViewer,
  leaveLiveAsViewer,
  sendLiveComment,
  sendLiveLikeTransaction,
  sendLiveGift,
  incrementLiveShareCount,
  toggleLiveFollow,
  reportLiveOrComment,
  fetchProductsByIds
} from '../services/liveService';
import { placeLiveOrder, createOrOpenOrderChat } from '../services/liveOrderService';
import { computeEffectiveServicePricing } from '../services/ambassadorService';
import { CoffeePauseOverlay } from '../components/CoffeePauseOverlay';
import { DailyLiveView } from '../components/DailyLiveView';

interface LiveStreamModalProps {
  live: LiveStreamItem;
  isOpen: boolean;
  onClose: () => void;
  onOpenCheckout: (productId: string) => void;
  onOpenSellerProfile?: (sellerId: string) => void;
  onOpenChat?: (chatId: string) => void;
}

export const LiveStreamModal: React.FC<LiveStreamModalProps> = ({
  live,
  isOpen,
  onClose,
  onOpenSellerProfile,
  onOpenChat
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();
  const liveId = live.liveId || live.id;
  const hostId = live.vendeurId || live.userId || live.hostId || live.ownerId || live.sellerId;
  const isReplayMode =
    live.status === 'terminé' ||
    live.status === 'ended' ||
    live.status === 'ready_to_publish' ||
    live.status === 'published_replay';

  const [liveDoc, setLiveDoc] = useState<LiveStreamItem>(live);
  const [viewers, setViewers] = useState<LiveViewerItem[]>([]);
  const [comments, setComments] = useState<LiveCommentItem[]>([]);
  const [hasLiked, setHasLiked] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [followLabel, setFollowLabel] = useState<"S'abonner" | 'Abonné' | "S'abonner en retour" | 'self'>("S'abonner");

  const [floatingHearts, setFloatingHearts] = useState<Array<{ id: number; right: number; color: string }>>([]);
  const [inputText, setInputText] = useState('');
  const [isCommentExpanded, setIsCommentExpanded] = useState(false);
  const [showGiftPicker, setShowGiftPicker] = useState(false);
  const [showViewersModal, setShowViewersModal] = useState(false);
  const [showShopModal, setShowShopModal] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [showReportLiveModal, setShowReportLiveModal] = useState(false);
  const [reportCommentTarget, setReportCommentTarget] = useState<LiveCommentItem | null>(null);
  const [selectedProductDetails, setSelectedProductDetails] = useState<ServiceItem | null>(null);
  const [orderQuantity, setOrderQuantity] = useState<number>(1);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<OrderItem | null>(null);
  const [openingChat, setOpeningChat] = useState(false);
  const [liveProducts, setLiveProducts] = useState<ServiceItem[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [liveEnded, setLiveEnded] = useState<boolean>(false);
  const [activeSpeakerReq, setActiveSpeakerReq] = useState<LiveSpeakerRequest | null>(null);
  const [speakerRemainingSec, setSpeakerRemainingSec] = useState<number>(0);
  const [dailyRemoteCount, setDailyRemoteCount] = useState<number>(0);
  const [dailySession, setDailySession] = useState<{ roomUrl: string; token?: string } | null>(null);
  const [hostIsPro, setHostIsPro] = useState<boolean>(Boolean((live as any)?.isPro || (live as any)?.isPremium));
  const liveEndedRef = useRef<boolean>(false);
  const prevLikeCountRef = useRef<number>(live.likeCount ?? live.likes ?? 0);
  const dailySendAppMsgRef = useRef<((data: any, to?: string) => void) | null>(null);

  const guestSpectatorId = React.useMemo(() => {
    try {
      const key = 'joka_guest_spectator_id';
      const existing = sessionStorage.getItem(key);
      if (existing) return existing;
      const generated = `guest_${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(key, generated);
      return generated;
    } catch {
      return `guest_${Math.random().toString(36).slice(2, 10)}`;
    }
  }, []);

  const effectiveSpeakerUserId = currentUser?.uid || guestSpectatorId;

  useEffect(() => {
    if (!isOpen) return;
    setLiveEnded(false);
    setDailySession(null);
    setActiveSpeakerReq(null);
    setDailyRemoteCount(0);
    liveEndedRef.current = false;
  }, [isOpen, liveId]);

  useEffect(() => {
    if (!isOpen || !hostId) return;
    let active = true;
    getDoc(doc(db, 'users', hostId))
      .then((snap) => {
        if (active && snap.exists()) {
          const data = snap.data() as any;
          setHostIsPro(Boolean(data?.isPro || data?.isPremium));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, hostId]);

  // Appelle le Worker Cloudflare pour récupérer l'URL permanente du vendeur (sans compte/login requis)
  useEffect(() => {
    if (!isOpen || isReplayMode || liveEnded || !hostId) return;
    let active = true;
    const viewerName = userProfile?.displayName || currentUser?.displayName || 'Spectateur';
    fetchSellerDailyRoomAndToken(hostId, viewerName)
      .then((res) => {
        if (active) setDailySession({ roomUrl: res.roomUrl, token: res.token });
      })
      .catch(() => {
        if (active) {
          setDailySession({ roomUrl: liveDoc.roomUrl || buildDailyRoomUrl(hostId) });
        }
      });
    return () => {
      active = false;
    };
  }, [isOpen, isReplayMode, liveEnded, hostId, currentUser?.uid]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 3500);
  };

  // Real-time Firestore subscriptions
  useEffect(() => {
    if (!isOpen || !liveId) return;

    const unsubLive = subscribeToLiveDocument(liveId, (updated) => {
      if (!updated || updated.status === 'terminé' || updated.status === 'ended') {
        if (!isReplayMode) {
          liveEndedRef.current = true;
          setLiveEnded(true);
        }
        return;
      }
      const nextLikes = updated.likeCount ?? updated.likes ?? 0;
      if (nextLikes > prevLikeCountRef.current) {
        spawnHeart();
      }
      prevLikeCountRef.current = nextLikes;
      setLiveDoc(updated);
    });
    const unsubViewers = subscribeToLiveViewers(liveId, setViewers);
    const unsubComments = subscribeToLiveComments(liveId, setComments);
    const unsubLiked = currentUser
      ? subscribeToUserHasLikedLive(liveId, currentUser.uid, setHasLiked)
      : () => {};
    const unsubFollowers = subscribeToFollowerCount(hostId, setFollowerCount);
    const unsubRel = currentUser
      ? subscribeToFollowRelation(currentUser.uid, hostId, setFollowLabel)
      : () => {};
    const unsubSpeaker =
      !isReplayMode && currentUser
        ? subscribeToMySpeakerRequest(liveId, currentUser.uid, (req) => {
            if (req) setActiveSpeakerReq(req);
          })
        : () => {};

    if (!isReplayMode && currentUser) {
      joinLiveAsViewer(liveId, {
        userId: currentUser.uid,
        name: userProfile?.displayName || currentUser.displayName || 'Membre',
        photo:
          userProfile?.profileImageKey ||
          userProfile?.photoKey ||
          userProfile?.photoURL ||
          currentUser.photoURL ||
          ''
      });
    }

    return () => {
      unsubLive();
      unsubViewers();
      unsubComments();
      unsubLiked();
      unsubFollowers();
      unsubRel();
      unsubSpeaker();
      if (!isReplayMode && currentUser && !liveEndedRef.current) {
        leaveLiveAsViewer(liveId, currentUser.uid);
      }
    };
  }, [isOpen, liveId, hostId, currentUser?.uid, isReplayMode]);

  // 60-second timer for approved speaker mic -> auto-cuts mic when 60s finishes
  useEffect(() => {
    if (!activeSpeakerReq || activeSpeakerReq.status !== 'approved' || !activeSpeakerReq.approvedUntilMs) {
      setSpeakerRemainingSec(0);
      return;
    }

    const updateRemaining = () => {
      const rem = Math.max(0, Math.ceil((activeSpeakerReq.approvedUntilMs! - Date.now()) / 1000));
      setSpeakerRemainingSec(rem);
      if (rem <= 0) {
        setActiveSpeakerReq((prev) => (prev ? { ...prev, status: 'revoked', approvedUntilMs: 0 } : null));
        if (currentUser?.uid) {
          revokeSpeakerMic(liveId, currentUser.uid).catch(() => {});
        }
      }
    };

    updateRemaining();
    const timer = setInterval(updateRemaining, 500);
    return () => clearInterval(timer);
  }, [activeSpeakerReq?.status, activeSpeakerReq?.approvedUntilMs, liveId, currentUser?.uid]);

  // Load real products for Live Vente
  useEffect(() => {
    const ids = liveDoc.productIds || [];
    if (ids.length === 0) {
      setLiveProducts([]);
      return;
    }
    fetchProductsByIds(ids).then(setLiveProducts);
  }, [liveDoc.productIds?.join(',')]);

  // Eject immediately if blocked by host
  useEffect(() => {
    if (currentUser && liveDoc.blockedUsers?.includes(currentUser.uid)) {
      onClose();
    }
  }, [liveDoc.blockedUsers, currentUser]);

  const spawnHeart = () => {
    const palette = ['#f43f5e', '#ec4899', '#fb7185', '#f59e0b'];
    const id = Date.now() + Math.random();
    const right = 18 + Math.random() * 44;
    const color = palette[Math.floor(Math.random() * palette.length)];
    setFloatingHearts((prev) => [...prev.slice(-24), { id, right, color }]);
    setTimeout(() => {
      setFloatingHearts((prev) => prev.filter((h) => h.id !== id));
    }, 2200);
  };

  const handleHeartClick = async () => {
    spawnHeart();
    if (!currentUser) {
      openAuthModal('Connectez-vous pour aimer ce live');
      return;
    }
    await sendLiveLikeTransaction(
      liveId,
      currentUser.uid,
      userProfile?.displayName || currentUser.displayName || 'Membre',
      hostId
    );
  };

  const handleSendComment = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim()) return;
    if (!currentUser) {
      openAuthModal('Connectez-vous pour commenter');
      return;
    }
    const text = inputText.trim();
    setInputText('');
    try {
      await sendLiveComment(liveId, {
        userId: currentUser.uid,
        userName: userProfile?.displayName || currentUser.displayName || 'Membre',
        userPhoto: userProfile?.photoURL || currentUser.photoURL || '',
        text
      });
    } catch (err: any) {
      showToast(err?.message || 'Commentaire refusé');
    }
  };

  const handleSendGift = async (gift: LiveGiftCatalogItem) => {
    if (!currentUser) {
      openAuthModal('Connectez-vous pour offrir un cadeau');
      return;
    }
    setShowGiftPicker(false);
    await sendLiveGift(
      liveId,
      currentUser.uid,
      userProfile?.displayName || currentUser.displayName || 'Membre',
      gift
    );
    spawnHeart();
  };

  const handleConfirmLeave = async () => {
    setShowLeaveConfirm(false);
    if (!isReplayMode && currentUser) {
      await leaveLiveAsViewer(liveId, currentUser.uid);
    }
    onClose();
  };

  if (!isOpen) return null;

  const replaySrc = liveDoc.mp4Url || liveDoc.replayUrl || liveDoc.playbackUrl || '';
  const dailyShareUrl = dailySession?.roomUrl || liveDoc.roomUrl || buildDailyRoomUrl(hostId || liveId);
  const isAudioAllowed = Boolean(activeSpeakerReq?.status === 'approved' && speakerRemainingSec > 0);

  const handleRequestSpeak = async () => {
    if (activeSpeakerReq?.status === 'pending' || isAudioAllowed) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      showToast('Permission refusée, clique à nouveau pour autoriser');
      return;
    }
    const viewerName = userProfile?.displayName || currentUser?.displayName || 'Spectateur';
    try {
      setActiveSpeakerReq({
        userId: effectiveSpeakerUserId,
        userName: viewerName,
        userPhoto: userProfile?.photoURL || currentUser?.photoURL || '',
        status: 'pending',
        approvedUntilMs: 0,
      });
      dailySendAppMsgRef.current?.({
        type: 'speaker_request',
        userId: effectiveSpeakerUserId,
        userName: viewerName,
      });
      if (currentUser) {
        await requestToSpeakInLive(liveId, {
          userId: currentUser.uid,
          userName: viewerName,
          userPhoto: userProfile?.photoURL || currentUser.photoURL || ''
        }).catch(() => {});
      }
      showToast('Demande envoyée au vendeur...');
    } catch {
      showToast("Impossible d'envoyer la demande.");
    }
  };

  const pinnedProduct = liveProducts.find((p) => p.id === liveDoc.pinnedProductId);

  return (
    <div className="fixed inset-0 z-50 bg-black text-white flex flex-col justify-between overflow-hidden select-none">
      {toastMsg && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 rounded-full bg-zinc-900/95 border border-white/15 text-xs font-bold shadow-2xl">
          {toastMsg}
        </div>
      )}

      {/* Video Layer (Daily.js plein écran dans AUDIS, ou Replay) */}
      <div className="absolute inset-0 bg-black">
        {liveEnded ? (
          <div className="w-full h-full relative z-50 flex flex-col items-center justify-center bg-black p-6 text-center">
            {liveDoc.thumbnailUrl && (
              <img
                src={liveDoc.thumbnailUrl}
                alt={liveDoc.title}
                className="absolute inset-0 w-full h-full object-cover opacity-20 blur-md"
              />
            )}
            <div className="relative z-10 max-w-xs w-full rounded-3xl bg-zinc-950/90 border border-white/15 backdrop-blur-md p-6 space-y-4 shadow-2xl">
              <h3 className="text-xl font-black text-white">Live terminé - Merci d&apos;avoir regardé</h3>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        ) : isReplayMode ? (
          replaySrc ? (
            <video
              src={replaySrc}
              poster={liveDoc.thumbnailUrl}
              controls
              autoPlay
              playsInline
              className="w-full h-full object-cover bg-black"
            />
          ) : (
            liveDoc.thumbnailUrl && (
              <img src={liveDoc.thumbnailUrl} alt={liveDoc.title} className="w-full h-full object-cover" />
            )
          )
        ) : dailySession ? (
          <DailyLiveView
            roomUrl={dailySession.roomUrl}
            token={dailySession.token}
            role="spectator"
            displayName={userProfile?.displayName || currentUser?.displayName || 'Spectateur'}
            hostUserId={hostId}
            isAudioAllowed={isAudioAllowed}
            onRoomError={(msg) => {
              if (msg) showToast(msg);
            }}
            onRemoteCountChange={setDailyRemoteCount}
            onCallSenderReady={(fn) => {
              dailySendAppMsgRef.current = fn;
            }}
            onAppMessage={(data) => {
              if (!data?.targetId || data.targetId !== effectiveSpeakerUserId) return;
              if (data.type === 'speaker_approved') {
                const until = Number(data.approvedUntilMs) || Date.now() + 60_000;
                setActiveSpeakerReq((prev) => ({
                  userId: effectiveSpeakerUserId,
                  userName: prev?.userName || 'Spectateur',
                  status: 'approved',
                  approvedUntilMs: until,
                }));
              } else if (data.type === 'speaker_denied') {
                setActiveSpeakerReq((prev) => ({
                  userId: effectiveSpeakerUserId,
                  userName: prev?.userName || 'Spectateur',
                  status: 'denied',
                  approvedUntilMs: 0,
                }));
              } else if (data.type === 'speaker_revoked') {
                setActiveSpeakerReq((prev) => ({
                  userId: effectiveSpeakerUserId,
                  userName: prev?.userName || 'Spectateur',
                  status: 'revoked',
                  approvedUntilMs: 0,
                }));
              }
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-zinc-950 text-xs font-bold text-zinc-400 animate-pulse">
            Connexion au direct...
          </div>
        )}
        <div className="absolute inset-0 z-[1] bg-gradient-to-b from-black/60 via-transparent to-black/80 pointer-events-none" />
      </div>

      {/* Pause Overlay (Tasse de café + vapeur animée) */}
      {!isReplayMode && !liveEnded && liveDoc.isPaused && <CoffeePauseOverlay isHost={false} />}

      {/* Infinite Floating Hearts */}
      {floatingHearts.map((h) => (
        <div
          key={h.id}
          style={{ right: `${h.right}px`, color: h.color }}
          className="absolute bottom-24 z-30 pointer-events-none animate-float-heart drop-shadow-md"
        >
          <Heart size={28} fill="currentColor" />
        </div>
      ))}

      {/* UI OVERLAY */}
      <div className="relative z-30 flex-1 flex flex-col justify-between p-3 sm:p-4 pointer-events-none">
        {/* TOP SECTION */}
        <div className="space-y-2 pointer-events-auto">
          <div className="flex items-center justify-between gap-2">
            {/* HAUT GAUCHE : Photo ronde hôte (clic -> profil), nom + abonnés réel, bouton S'abonner / Abonné / S'abonner en retour */}
            <div className="flex items-center gap-2 p-1 pr-2.5 rounded-full bg-black/45 backdrop-blur-md border border-white/10 max-w-[66%]">
              <button
                type="button"
                onClick={() => {
                  if (onOpenSellerProfile && hostId) {
                    onClose();
                    onOpenSellerProfile(hostId);
                  }
                }}
                className="w-9 h-9 rounded-full overflow-hidden border border-white/40 shrink-0 cursor-pointer"
              >
                {liveDoc.sellerPhoto ? (
                  <img src={liveDoc.sellerPhoto} alt={liveDoc.sellerName} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full bg-zinc-800 flex items-center justify-center text-xs font-bold">
                    {(liveDoc.sellerName || 'H').charAt(0).toUpperCase()}
                  </div>
                )}
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-xs font-black truncate">{liveDoc.sellerName || 'Hôte'}</span>
                  {hostIsPro && (
                    <span title="Membre Pro Vérifié" className="text-blue-400 shrink-0 inline-flex items-center">
                      <ShieldCheck size={13} strokeWidth={2.6} />
                    </span>
                  )}
                </div>
                <span className="text-[10px] text-zinc-300 block">
                  {formatLiveCompactCount(followerCount)} abonnés
                </span>
              </div>

              {followLabel !== 'self' && (
                <button
                  type="button"
                  onClick={() => {
                    if (!currentUser) {
                      openAuthModal("Connectez-vous pour vous abonner");
                      return;
                    }
                    toggleLiveFollow(
                      currentUser.uid,
                      userProfile?.displayName || currentUser.displayName || 'Membre',
                      hostId,
                      liveId
                    );
                  }}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 cursor-pointer ${
                    followLabel === 'Abonné' ? 'bg-white/20 text-white' : 'bg-rose-600 text-white'
                  }`}
                >
                  {followLabel}
                </button>
              )}
            </div>

            {/* HAUT DROITE : Compteur spectateurs réel + Bouton X */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowViewersModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/45 backdrop-blur-md border border-white/10 text-xs font-extrabold cursor-pointer"
              >
                <Users size={13} />
                <span>{formatLiveCompactCount(isReplayMode ? liveDoc.maxViewerCount || 0 : Math.max(viewers.length, dailyRemoteCount))}</span>
              </button>
              <button
                type="button"
                onClick={() => (isReplayMode ? onClose() : setShowLeaveConfirm(true))}
                className="w-9 h-9 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* MILIEU HAUT : Compteur des Likes réel avec cœur */}
          <div className="flex justify-center">
            <div className="px-3 py-1 rounded-full bg-black/40 backdrop-blur-md flex items-center gap-1.5 text-xs font-bold">
              <Heart size={13} className="text-rose-500 fill-rose-500" />
              <span>{formatLiveCompactCount(liveDoc.likeCount ?? liveDoc.likes ?? 0)}</span>
            </div>
          </div>

          {/* Commentaire épinglé en haut */}
          {liveDoc.pinnedComment && (
            <div className="max-w-md mx-auto px-3 py-1.5 rounded-xl bg-black/60 border border-amber-400/50 backdrop-blur-md flex items-center gap-2 text-xs">
              <Pin size={13} className="text-amber-400 shrink-0" />
              <span className="truncate">
                <strong className="text-amber-300">{liveDoc.pinnedComment.userName} : </strong>
                {liveDoc.pinnedComment.text}
              </span>
            </div>
          )}
        </div>

        {/* BOTTOM SECTION */}
        <div className="space-y-2.5 pointer-events-auto">
          <div className="flex items-end justify-between gap-3">
            {/* MILIEU BAS : Commentaires & cadeaux qui montent et s'estompent */}
            <div
              className="flex-1 max-w-md max-h-48 overflow-y-auto space-y-1.5 pr-2 no-scrollbar"
              style={{ maskImage: 'linear-gradient(to bottom, transparent, black 25%)' }}
            >
              {comments.map((c) => (
                <div
                  key={c.id}
                  onClick={() => {
                    if (!c.isSystem && c.userId !== currentUser?.uid) {
                      setReportCommentTarget(c);
                    }
                  }}
                  className={`w-fit max-w-[90%] px-3 py-1.5 rounded-2xl text-xs backdrop-blur-md cursor-pointer ${
                    c.isSystem
                      ? c.systemType === 'gift'
                        ? 'bg-rose-600/55 border border-rose-400/40 font-bold'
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

            {/* BAS À DROITE : Panier (Live Vente), Signaler, Cadeaux, Cœur géant */}
            <div className="flex flex-col items-center gap-2.5 shrink-0">
              {liveDoc.type === 'vente' && (
                <button
                  type="button"
                  onClick={() => setShowShopModal(true)}
                  className="relative w-11 h-11 rounded-full bg-cyan-400 text-black flex items-center justify-center shadow-xl cursor-pointer"
                >
                  <ShoppingBag size={20} />
                  <span className="absolute -top-1 -right-1 px-1.5 rounded-full bg-rose-600 text-white text-[10px] font-black">
                    {liveProducts.length || liveDoc.productIds?.length || 0}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowReportLiveModal(true)}
                className="w-10 h-10 rounded-full bg-black/50 border border-white/15 flex items-center justify-center text-white cursor-pointer"
                title="Signaler le live"
              >
                <Flag size={17} />
              </button>

              <button
                type="button"
                onClick={() => setShowGiftPicker(true)}
                className="w-11 h-11 rounded-full bg-black/55 border border-amber-400/60 text-amber-400 flex items-center justify-center shadow-xl cursor-pointer"
                title="Offrir un cadeau"
              >
                <Gift size={21} />
              </button>

              <button
                type="button"
                onClick={handleHeartClick}
                className="w-13 h-13 p-3 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
                title="Aimer"
              >
                <Heart
                  size={34}
                  className={hasLiked ? 'text-rose-500 fill-rose-500' : 'text-zinc-400 fill-zinc-400/60'}
                />
              </button>
            </div>
          </div>

          {/* Bouton visible Demander la parole (micro 60s sur accord de la hôte, caméra toujours OFF) */}
          {!isReplayMode && !liveEnded && (
            <div className="flex items-center gap-2">
              {isAudioAllowed ? (
                <div className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-emerald-600/90 border border-emerald-300 text-white text-xs font-black shadow-lg">
                  <Mic size={15} className="animate-pulse" />
                  <span>Micro activé ({speakerRemainingSec}s)</span>
                </div>
              ) : activeSpeakerReq?.status === 'pending' ? (
                <button
                  type="button"
                  disabled
                  className="px-4 py-2 rounded-full bg-amber-500/25 border border-amber-400/60 text-amber-200 text-xs font-extrabold cursor-default"
                >
                  Demande envoyée... En attente
                </button>
              ) : activeSpeakerReq?.status === 'denied' ? (
                <button
                  type="button"
                  onClick={handleRequestSpeak}
                  className="px-4 py-2 rounded-full bg-rose-950/90 border border-rose-400/60 text-rose-200 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <MicOff size={14} />
                  <span>Demande refusée</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRequestSpeak}
                  className="px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 border border-white/30 backdrop-blur-md text-white text-xs font-black shadow-lg cursor-pointer"
                >
                  ✋ Demander la parole
                </button>
              )}
            </div>
          )}

          {/* Produit épinglé en bas (Live Vente) */}
          {liveDoc.type === 'vente' && pinnedProduct && (
            <div className="p-2.5 rounded-2xl bg-black/70 backdrop-blur-md border border-cyan-400/50 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={pinnedProduct.imageUrl}
                  alt={pinnedProduct.title}
                  className="w-11 h-11 rounded-xl object-cover shrink-0"
                />
                <div className="min-w-0">
                  <span className="text-[10px] font-black uppercase text-cyan-300 block">
                    Produit épinglé
                  </span>
                  <span className="text-xs font-bold block truncate">{pinnedProduct.title}</span>
                  <span className="text-xs font-black text-emerald-400">
                    {pinnedProduct.price} {pinnedProduct.currency || '$'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={typeof pinnedProduct.stock === 'number' && pinnedProduct.stock <= 0}
                onClick={() => {
                  setOrderQuantity(1);
                  setOrderError(null);
                  setConfirmedOrder(null);
                  setSelectedProductDetails(pinnedProduct);
                }}
                className="px-3.5 py-1.5 rounded-full bg-rose-600 disabled:bg-zinc-700 disabled:text-zinc-400 text-xs font-black shrink-0 cursor-pointer"
              >
                {typeof pinnedProduct.stock === 'number' && pinnedProduct.stock <= 0 ? 'Épuisé' : 'Commander'}
              </button>
            </div>
          )}

          {/* BARRE DU BAS : Partager à gauche + Commentaires AUDIS */}
          <form onSubmit={handleSendComment} className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await incrementLiveShareCount(liveId);
                const text = `Regarde "${liveDoc.title}" en direct sur AUDIS : ${dailyShareUrl}`;
                if (navigator.share) {
                  navigator.share({ title: liveDoc.title, text, url: dailyShareUrl }).catch(() => {});
                } else {
                  navigator.clipboard.writeText(text);
                  showToast('Lien du live copié !');
                }
              }}
              className="w-9 h-9 rounded-full bg-black/50 border border-white/15 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Share2 size={16} />
            </button>

            <input
              type="text"
              value={inputText}
              onFocus={() => setIsCommentExpanded(true)}
              onBlur={() => setIsCommentExpanded(false)}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Dis quelque chose..."
              className={`transition-all duration-200 px-3.5 py-2 rounded-full bg-black/50 border border-white/20 text-xs text-white placeholder-zinc-400 focus:outline-none focus:border-rose-500 ${
                isCommentExpanded ? 'flex-1' : 'w-44'
              }`}
            />

            {inputText.trim() && (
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

      {/* MODALE SPECTATEURS (descend du haut, fond transparent flouté) */}
      {showViewersModal && (
        <div
          onClick={() => setShowViewersModal(false)}
          className="fixed inset-0 z-[80] bg-black/35 flex flex-col items-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-b-3xl bg-black/65 backdrop-blur-xl border-b border-white/15 p-4 max-h-[65vh] overflow-y-auto animate-in slide-in-from-top"
          >
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-black">
                Spectateurs en direct ({formatLiveCompactCount(viewers.length)})
              </h4>
              <button type="button" onClick={() => setShowViewersModal(false)} className="cursor-pointer">
                <X size={18} />
              </button>
            </div>
            {viewers.length === 0 ? (
              <p className="text-xs text-zinc-400 text-center py-6">Aucun spectateur actif.</p>
            ) : (
              <div className="space-y-2.5">
                {viewers.map((v) => (
                  <ViewerListRow
                    key={v.userId}
                    viewer={v}
                    liveId={liveId}
                    currentUserId={currentUser?.uid || ''}
                    currentUserName={userProfile?.displayName || currentUser?.displayName || 'Membre'}
                    onOpenProfile={(uid) => {
                      if (onOpenSellerProfile) {
                        onClose();
                        onOpenSellerProfile(uid);
                      }
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* BOÎTE CADEAUX (avec alerte discrète fond invisible en haut) */}
      {showGiftPicker && (
        <div
          onClick={() => setShowGiftPicker(false)}
          className="fixed inset-0 z-[80] bg-black/60 flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-3xl bg-zinc-950/95 border-t border-white/15 p-4 space-y-3"
          >
            <p className="text-center text-[11px] text-zinc-300 bg-transparent px-2">
              Les cadeaux ne valent pas d&apos;argent pour l&apos;instant, c&apos;est juste pour encourager l&apos;hôte.
            </p>
            <div className="grid grid-cols-5 gap-2">
              {LIVE_GIFTS_CATALOG.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => handleSendGift(g)}
                  className="p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <span className="text-2xl">{g.icon}</span>
                  <span className="text-[10px] font-bold text-zinc-200">{g.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PANIER LIVE VENTE */}
      {showShopModal && (
        <div
          onClick={() => setShowShopModal(false)}
          className="fixed inset-0 z-[80] bg-black/60 flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-3xl bg-zinc-900 border-t border-white/15 p-4 max-h-[65vh] overflow-y-auto space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-black">Produits du Live ({liveProducts.length})</h4>
              <button type="button" onClick={() => setShowShopModal(false)} className="cursor-pointer">
                <X size={18} />
              </button>
            </div>
            {liveProducts.length === 0 ? (
              <p className="text-xs text-zinc-400 text-center py-6">Aucun produit sélectionné.</p>
            ) : (
              liveProducts.map((p) => {
                const hasNumericStock = typeof p.stock === 'number' && !Number.isNaN(p.stock);
                const out = hasNumericStock && (p.stock as number) <= 0;
                const pricing = computeEffectiveServicePricing(
                  p,
                  userProfile,
                  currentUser?.uid === (p.ownerId || hostId)
                );
                return (
                  <div key={p.id} className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/5 border border-white/10">
                    <img src={p.imageUrl} alt={p.title} className="w-14 h-14 rounded-xl object-cover shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold block truncate">{p.title}</span>
                        {pricing.appliedDiscountPct > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-400 text-black text-[9px] font-black shrink-0">
                            -{pricing.appliedDiscountPct}%
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-xs font-black text-cyan-400">
                          {pricing.finalPrice} {p.currency || '$'}
                        </span>
                        {pricing.appliedDiscountPct > 0 && (
                          <span className="text-[10px] text-zinc-500 line-through">
                            {pricing.basePrice} {p.currency || '$'}
                          </span>
                        )}
                      </div>
                      <span className={`text-[10px] ${out ? 'text-rose-400 font-bold' : 'text-zinc-400'}`}>
                        {out ? 'Épuisé' : hasNumericStock ? `Stock : ${p.stock}` : 'Disponible'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={out}
                      onClick={() => {
                        setShowShopModal(false);
                        setOrderQuantity(1);
                        setOrderError(null);
                        setConfirmedOrder(null);
                        setSelectedProductDetails(p);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 disabled:bg-zinc-800 disabled:text-zinc-500 text-white text-xs font-black shrink-0 cursor-pointer"
                    >
                      {out ? 'Épuisé' : 'Commander'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* DÉTAILS DU PRODUIT & COMMANDE EN DIRECT */}
      {selectedProductDetails && (
        <div
          onClick={() => {
            setSelectedProductDetails(null);
            setConfirmedOrder(null);
            setOrderError(null);
          }}
          className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-zinc-900 border border-white/15 p-4 space-y-3.5 shadow-2xl"
          >
            {confirmedOrder ? (
              <div className="space-y-3.5 text-center">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
                  <CheckCircle2 size={26} />
                </div>
                <div>
                  <h4 className="text-base font-black text-white">Commande envoyée !</h4>
                  <p className="text-xs text-emerald-400 font-mono font-bold mt-0.5">
                    #{confirmedOrder.orderNumber}
                  </p>
                </div>
                <div className="p-3 rounded-2xl bg-zinc-950 border border-zinc-800 text-xs text-left space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Produit :</span>
                    <strong className="text-white truncate max-w-[180px]">{confirmedOrder.productName || confirmedOrder.serviceTitle}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Quantité :</span>
                    <strong className="text-white">{confirmedOrder.quantity || 1}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">Total :</span>
                    <strong className="text-emerald-400 font-mono">{confirmedOrder.totalAmount} {confirmedOrder.currency}</strong>
                  </div>
                  <p className="text-[11px] text-amber-300 pt-1.5 border-t border-zinc-800">
                    Paiement à la livraison — À convenir avec le vendeur dans le chat
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={openingChat}
                    onClick={async () => {
                      if (!currentUser || !confirmedOrder) return;
                      setOpeningChat(true);
                      try {
                        const chatId = await createOrOpenOrderChat({
                          order: confirmedOrder,
                          currentUserId: currentUser.uid,
                          currentUserName: userProfile?.displayName || currentUser.displayName || 'Acheteur',
                          currentUserPhoto: userProfile?.photoURL || currentUser.photoURL || ''
                        });
                        setSelectedProductDetails(null);
                        setConfirmedOrder(null);
                        if (!isReplayMode) {
                          await leaveLiveAsViewer(liveId, currentUser.uid).catch(() => {});
                        }
                        onClose();
                        onOpenChat?.(chatId);
                      } catch (err: any) {
                        showToast(err?.message || 'Impossible d’ouvrir le chat.');
                      } finally {
                        setOpeningChat(false);
                      }
                    }}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <MessageCircle size={14} />
                    <span>{openingChat ? 'Ouverture...' : 'Message au vendeur'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedProductDetails(null);
                      setConfirmedOrder(null);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-zinc-800 text-zinc-200 text-xs font-bold cursor-pointer"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="relative">
                  <img
                    src={selectedProductDetails.imageUrl}
                    alt={selectedProductDetails.title}
                    className="w-full h-44 object-cover rounded-2xl bg-zinc-950"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedProductDetails(null)}
                    className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>

                {(() => {
                  const detailPricing = computeEffectiveServicePricing(
                    selectedProductDetails,
                    userProfile,
                    currentUser?.uid === (selectedProductDetails.ownerId || hostId)
                  );
                  return (
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-base font-black text-white">{selectedProductDetails.title}</h4>
                        {detailPricing.appliedDiscountPct > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-400 text-black text-[10px] font-black shrink-0">
                            -{detailPricing.appliedDiscountPct}%
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between mt-1">
                        <div className="flex items-baseline gap-2">
                          <p className="text-sm font-black text-cyan-400">
                            {detailPricing.finalPrice} {selectedProductDetails.currency || 'USD'}
                          </p>
                          {detailPricing.appliedDiscountPct > 0 && (
                            <span className="text-xs text-zinc-500 line-through">
                              {detailPricing.basePrice} {selectedProductDetails.currency || 'USD'}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300">
                          {typeof selectedProductDetails.stock === 'number'
                            ? selectedProductDetails.stock <= 0
                              ? 'Épuisé'
                              : `Stock : ${selectedProductDetails.stock}`
                            : 'En stock'}
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {selectedProductDetails.description && (
                  <p className="text-xs text-zinc-300 line-clamp-3">{selectedProductDetails.description}</p>
                )}

                {/* Quantité */}
                <div className="p-2.5 rounded-2xl bg-zinc-950 border border-zinc-800 flex items-center justify-between">
                  <span className="text-xs font-bold text-zinc-300">Quantité</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setOrderQuantity((q) => Math.max(1, q - 1))}
                      className="w-8 h-8 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white flex items-center justify-center cursor-pointer"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-8 text-center text-sm font-black font-mono text-white">
                      {orderQuantity}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setOrderQuantity((q) => {
                          const maxStock =
                            typeof selectedProductDetails.stock === 'number'
                              ? selectedProductDetails.stock
                              : 99;
                          return Math.min(Math.max(1, maxStock), q + 1);
                        })
                      }
                      className="w-8 h-8 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white flex items-center justify-center cursor-pointer"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-200 leading-snug">
                  <strong>Paiement à la livraison</strong> — Paiement à convenir avec le vendeur dans le chat.
                </div>

                {orderError && (
                  <p className="text-xs text-rose-400 font-semibold">{orderError}</p>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={
                      placingOrder ||
                      (typeof selectedProductDetails.stock === 'number' && selectedProductDetails.stock <= 0)
                    }
                    onClick={async () => {
                      if (!currentUser) {
                        openAuthModal('Connectez-vous pour commander ce produit');
                        return;
                      }
                      if (currentUser.uid === (selectedProductDetails.ownerId || hostId)) {
                        setOrderError('Vous ne pouvez pas commander votre propre produit.');
                        return;
                      }
                      setPlacingOrder(true);
                      setOrderError(null);
                      try {
                        const result = await placeLiveOrder({
                          liveId,
                          liveTitle: liveDoc.title || 'Live AUDIS',
                          product: selectedProductDetails,
                          quantity: orderQuantity,
                          buyerId: currentUser.uid,
                          buyerName: userProfile?.displayName || currentUser.displayName || 'Acheteur',
                          buyerPhoto: userProfile?.photoURL || currentUser.photoURL || '',
                          buyerPhone: userProfile?.phone || userProfile?.moneyNumber || '',
                          buyerProfile: userProfile,
                          sellerId: selectedProductDetails.ownerId || hostId,
                          sellerName: liveDoc.sellerName || selectedProductDetails.ownerName || 'Vendeur',
                          sellerPhoto: liveDoc.sellerPhoto || selectedProductDetails.ownerPhoto || ''
                        });
                        if (typeof result.remainingStock === 'number') {
                          setLiveProducts((prev) =>
                            prev.map((item) =>
                              item.id === selectedProductDetails.id
                                ? { ...item, stock: result.remainingStock as number }
                                : item
                            )
                          );
                        }
                        setConfirmedOrder(result.order);
                        showToast('Commande enregistrée !');
                      } catch (err: any) {
                        setOrderError(err?.message || 'Impossible de passer la commande.');
                      } finally {
                        setPlacingOrder(false);
                      }
                    }}
                    className="flex-1 py-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
                  >
                    {placingOrder
                      ? 'Envoi...'
                      : `Commander (${(computeEffectiveServicePricing(selectedProductDetails, userProfile, currentUser?.uid === (selectedProductDetails.ownerId || hostId)).finalPrice * orderQuantity).toFixed(2)} ${selectedProductDetails.currency || 'USD'})`}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* SIGNALER UN COMMENTAIRE MÉCHANT */}
      {reportCommentTarget && (
        <div
          onClick={() => setReportCommentTarget(null)}
          className="fixed inset-0 z-[85] bg-black/60 flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-3xl bg-zinc-900 p-4 space-y-3 border-t border-white/15"
          >
            <p className="text-xs text-zinc-400">
              Commentaire de {reportCommentTarget.userName} : &quot;{reportCommentTarget.text}&quot;
            </p>
            <button
              type="button"
              onClick={async () => {
                if (!currentUser) return;
                await reportLiveOrComment({
                  liveId,
                  reporterId: currentUser.uid,
                  reason: 'Commentaire méchant / abusif',
                  commentId: reportCommentTarget.id,
                  commentText: reportCommentTarget.text
                });
                setReportCommentTarget(null);
                showToast('Commentaire signalé.');
              }}
              className="w-full py-3 rounded-xl bg-rose-600/20 text-rose-400 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Flag size={15} />
              <span>Signaler ce commentaire méchant</span>
            </button>
          </div>
        </div>
      )}

      {/* SIGNALER LE LIVE */}
      {showReportLiveModal && (
        <div
          onClick={() => setShowReportLiveModal(false)}
          className="fixed inset-0 z-[85] bg-black/60 flex items-end justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-3xl bg-zinc-900 p-4 space-y-2 border-t border-white/15"
          >
            <h4 className="text-sm font-black mb-1">Signaler ce live</h4>
            {['Contenu inapproprié', 'Arnaque / Fraude', 'Harcèlement', 'Violence'].map((reason) => (
              <button
                key={reason}
                type="button"
                onClick={async () => {
                  if (!currentUser) return;
                  await reportLiveOrComment({
                    liveId,
                    reporterId: currentUser.uid,
                    reason
                  });
                  setShowReportLiveModal(false);
                  showToast('Live signalé.');
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-left text-xs font-bold cursor-pointer"
              >
                {reason}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* CONFIRMATION QUITTER LE LIVE */}
      {showLeaveConfirm && (
        <div className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-3xl bg-zinc-900 border border-white/15 p-5 space-y-4 text-center">
            <AlertTriangle size={28} className="text-amber-400 mx-auto" />
            <h4 className="text-sm font-black">Voulez-vous vraiment quitter le live ?</h4>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowLeaveConfirm(false)}
                className="flex-1 py-2.5 rounded-xl bg-zinc-800 text-xs font-bold cursor-pointer"
              >
                Rester
              </button>
              <button
                type="button"
                onClick={handleConfirmLeave}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 text-xs font-black cursor-pointer"
              >
                Quitter
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const ViewerListRow: React.FC<{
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
    </div>
  );
};
