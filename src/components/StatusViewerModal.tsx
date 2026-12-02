import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Heart,
  MessageCircle,
  Eye,
  Send,
  Clock,
  Trash2,
  ShieldCheck
} from 'lucide-react';
import { StatusItem, StatusComment, StatusSlideItem } from '../types';
import { useAuth } from '../context/AuthContext';
import { WhatsAppAudioPlayer } from './WhatsAppAudioPlayer';
import { getWorkerMediaUrl, resolveOwnerIdentity } from '../services/r2StorageService';
import { sendView, sendLike, sendUnlike, deleteWorkerMedia } from '../services/workerService';
import { fetchVideoComments, addVideoComment } from '../services/videoService';

export interface StatusViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  statuses: StatusItem[];
  initialIndex?: number;
  onStatusDeleted?: (statusId: string) => void;
}

export const StatusViewerModal: React.FC<StatusViewerModalProps> = ({
  isOpen,
  onClose,
  statuses,
  initialIndex = 0,
  onStatusDeleted
}) => {
  const { currentUser, userProfile } = useAuth();
  const [currentUserStatusIndex, setCurrentUserStatusIndex] = useState(initialIndex);
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [commentText, setCommentText] = useState('');
  const [showComments, setShowComments] = useState(false);
  const [showViews, setShowViews] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isPausedForAudio, setIsPausedForAudio] = useState(false);
  const [likedSlidesMap, setLikedSlidesMap] = useState<Record<string, boolean>>({});
  const [likeCountsMap, setLikeCountsMap] = useState<Record<string, number>>({});
  const [slideCommentsMap, setSlideCommentsMap] = useState<Record<string, StatusComment[]>>({});
  const viewedSlidesRef = useRef<Set<string>>(new Set());
  const timerRef = useRef<any>(null);

  const currentStatus = statuses[currentUserStatusIndex];

  const slides: StatusSlideItem[] = currentStatus?.slides && currentStatus.slides.length > 0
    ? currentStatus.slides
    : currentStatus ? [{
        id: currentStatus.mediaId || currentStatus.id,
        type: currentStatus.type,
        mediaUrl: currentStatus.url || currentStatus.mediaUrl,
        mediaKey: currentStatus.mediaKey,
        r2Key: currentStatus.r2Key,
        mediaId: currentStatus.mediaId || currentStatus.id,
        audioDuration: currentStatus.audioDuration,
        caption: currentStatus.caption,
        text: currentStatus.text,
        backgroundStyle: currentStatus.backgroundStyle,
        createdAt: currentStatus.createdAt
      }] : [];

  const currentSlide = slides[currentSlideIndex] || slides[0];
  const activeSlideMediaId = currentSlide?.mediaId || currentSlide?.id || currentStatus?.mediaId || currentStatus?.id || '';

  useEffect(() => {
    setCurrentUserStatusIndex(initialIndex);
    setCurrentSlideIndex(0);
  }, [initialIndex]);

  // Track view via Official Worker POST /api/interact
  useEffect(() => {
    if (!isOpen || !currentStatus || !currentSlide || !currentUser) return;
    if (!activeSlideMediaId || viewedSlidesRef.current.has(activeSlideMediaId)) return;
    viewedSlidesRef.current.add(activeSlideMediaId);
    if ((currentStatus.ownerId || currentStatus.userId) !== currentUser.uid) {
      sendView(activeSlideMediaId, currentUser.uid);
    }
  }, [isOpen, currentUserStatusIndex, currentSlideIndex, activeSlideMediaId, currentUser?.uid]);

  // Load comments for active slide from media_comments when comments drawer opens
  useEffect(() => {
    if (!showComments || !activeSlideMediaId) return;
    let isMounted = true;
    fetchVideoComments(activeSlideMediaId).then((list) => {
      if (!isMounted) return;
      const mapped: StatusComment[] = list.map((c) => ({
        id: c.id,
        userId: c.userId,
        userName: c.userName,
        userPhoto: c.userPhoto,
        text: c.text || '',
        createdAt: c.createdAt
      }));
      setSlideCommentsMap((prev) => ({ ...prev, [activeSlideMediaId]: mapped }));
    });
    return () => {
      isMounted = false;
    };
  }, [showComments, activeSlideMediaId]);

  // Progress Bar timer (5s per slide, paused during audio/drawers)
  useEffect(() => {
    if (!isOpen || showComments || showViews || isPausedForAudio || !currentSlide) return;

    setProgress(0);
    const intervalTime = 50;
    const totalDuration = 5000;
    const step = (intervalTime / totalDuration) * 100;

    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          handleNextSlide();
          return 0;
        }
        return prev + step;
      });
    }, intervalTime);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isOpen, currentUserStatusIndex, currentSlideIndex, showComments, showViews, isPausedForAudio, slides.length]);

  const handleNextSlide = () => {
    if (currentSlideIndex < slides.length - 1) {
      setCurrentSlideIndex((s) => s + 1);
    } else if (currentUserStatusIndex < statuses.length - 1) {
      setCurrentUserStatusIndex((u) => u + 1);
      setCurrentSlideIndex(0);
    } else {
      onClose();
    }
  };

  const handlePrevSlide = () => {
    if (currentSlideIndex > 0) {
      setCurrentSlideIndex((s) => s - 1);
    } else if (currentUserStatusIndex > 0) {
      setCurrentUserStatusIndex((u) => u - 1);
      const prevSlides = statuses[currentUserStatusIndex - 1]?.slides;
      setCurrentSlideIndex(prevSlides && prevSlides.length > 0 ? prevSlides.length - 1 : 0);
    }
  };

  // Delete status or current slide via Worker
  const handleDeleteStatusOrSlide = async () => {
    if (!currentUser || !currentStatus || !activeSlideMediaId) return;

    const isOnlySlide = slides.length <= 1;
    const confirmMsg = isOnlySlide
      ? 'Voulez-vous vraiment supprimer votre statut ?'
      : 'Voulez-vous supprimer cet élément du statut ?';

    if (!window.confirm(confirmMsg)) return;

    try {
      const ok = await deleteWorkerMedia(activeSlideMediaId, currentUser.uid);
      if (ok) {
        if (onStatusDeleted) onStatusDeleted(activeSlideMediaId);
        if (isOnlySlide) {
          onClose();
        } else {
          setCurrentSlideIndex(Math.max(0, currentSlideIndex - 1));
        }
      }
    } catch (err) {
      console.error('Delete Worker slide error:', err);
    }
  };

  // Like / Unlike status via Worker
  const handleToggleLike = async () => {
    if (!currentUser || !currentStatus || !activeSlideMediaId) return;
    const isCurrentlyLiked = !!likedSlidesMap[activeSlideMediaId];
    const nextLiked = !isCurrentlyLiked;
    const baseCount = likeCountsMap[activeSlideMediaId] ?? currentStatus.likeCount ?? currentStatus.likes?.length ?? 0;

    setLikedSlidesMap((prev) => ({ ...prev, [activeSlideMediaId]: nextLiked }));
    setLikeCountsMap((prev) => ({
      ...prev,
      [activeSlideMediaId]: Math.max(0, baseCount + (nextLiked ? 1 : -1))
    }));

    if (nextLiked) {
      await sendLike(activeSlideMediaId, currentUser.uid);
    } else {
      await sendUnlike(activeSlideMediaId, currentUser.uid);
    }
  };

  // Submit comment via media_comments + Worker /api/interact
  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !commentText.trim() || !currentStatus || !activeSlideMediaId) return;

    const text = commentText.trim();
    setCommentText('');
    const { ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
    const created = await addVideoComment(activeSlideMediaId, {
      userId: currentUser.uid,
      userName: ownerDisplayName || userProfile?.displayName || currentUser.displayName || 'Membre AUDIS',
      userPhoto: getWorkerMediaUrl(userProfile?.profileImageKey || userProfile?.photoKey || userProfile?.photoURL || currentUser.photoURL || '', currentUser.uid),
      text
    });

    const formatted: StatusComment = {
      id: created.id,
      userId: created.userId,
      userName: created.userName,
      userPhoto: created.userPhoto,
      text: created.text || text,
      createdAt: created.createdAt
    };

    setSlideCommentsMap((prev) => ({
      ...prev,
      [activeSlideMediaId]: [formatted, ...(prev[activeSlideMediaId] || [])]
    }));
  };

  if (!isOpen || !currentStatus || !currentSlide) return null;

  const isOwner = currentUser?.uid === (currentStatus.ownerId || currentStatus.userId);
  const isLiked = !!likedSlidesMap[activeSlideMediaId];
  const likesCount = likeCountsMap[activeSlideMediaId] ?? currentStatus.likeCount ?? currentStatus.likes?.length ?? 0;
  const activeComments = slideCommentsMap[activeSlideMediaId] || currentStatus.comments || [];
  const commentsCount = Math.max(activeComments.length, currentStatus.commentCount ?? 0);
  const viewsCount = currentStatus.viewCount ?? currentStatus.views?.length ?? 0;

  const slideMediaUrl =
    currentSlide.mediaUrl ||
    currentStatus.url ||
    getWorkerMediaUrl(
      currentSlide.r2Key || currentSlide.mediaKey || currentStatus.r2Key || currentStatus.mediaKey || currentStatus.mediaUrl,
      currentUser?.uid
    );

  const formatTime = (ts: any) => {
    if (!ts) return '';
    const date = ts.toDate ? ts.toDate() : new Date(ts);
    return isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center select-none backdrop-blur-md">
      <div
        className="relative w-full max-w-md h-full sm:h-[94vh] sm:rounded-3xl overflow-hidden bg-zinc-950 flex flex-col justify-between shadow-2xl transition-all"
        style={{ perspective: 1000 }}
      >
        {/* Top Progress Bars */}
        <div className="absolute top-0 inset-x-0 z-30 p-3 pt-4 flex gap-1.5">
          {slides.map((_, idx) => (
            <div key={idx} className="flex-1 h-1 bg-white/20 rounded-full overflow-hidden">
              <div
                className="h-full bg-white transition-all duration-75"
                style={{
                  width: idx < currentSlideIndex ? '100%' : idx === currentSlideIndex ? `${progress}%` : '0%'
                }}
              />
            </div>
          ))}
        </div>

        {/* Top Bar: Owner info + Delete (if owner) + Close */}
        <header className="relative z-30 pt-7 px-4 pb-2 flex items-center justify-between bg-gradient-to-b from-black/85 via-black/45 to-transparent">
          <div className="flex items-center gap-2.5">
            {currentStatus.userPhoto ? (
              <img
                src={getWorkerMediaUrl(currentStatus.userPhoto, currentUser?.uid)}
                alt={currentStatus.userName}
                className="w-10 h-10 rounded-full object-cover border-2 border-blue-500 shadow-md"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-blue-600 border-2 border-blue-400 text-white font-bold flex items-center justify-center">
                {currentStatus.userName?.charAt(0) || 'U'}
              </div>
            )}
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-white drop-shadow-md">{currentStatus.userName}</span>
                {currentStatus.isPro && (
                  <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-blue-500 text-white shadow-sm flex items-center gap-0.5">
                    <ShieldCheck size={9} />
                    <span>PRO</span>
                  </span>
                )}
              </div>
              <span className="text-[10px] text-zinc-300 drop-shadow flex items-center gap-1">
                <Clock size={10} />
                <span>{formatTime(currentSlide.createdAt || currentStatus.createdAt)}</span>
                {slides.length > 1 && (
                  <span className="text-blue-300 ml-1">({currentSlideIndex + 1}/{slides.length})</span>
                )}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isOwner && (
              <button
                type="button"
                onClick={handleDeleteStatusOrSlide}
                className="p-2 rounded-full bg-rose-600/30 border border-rose-500/40 text-rose-300 hover:bg-rose-600 hover:text-white transition-colors cursor-pointer"
                title="Supprimer ce statut"
              >
                <Trash2 size={16} />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/80 transition-colors cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <div className="relative flex-1 flex items-center justify-center overflow-hidden">
          {currentSlide.type === 'text' ? (
            <div
              className="w-full h-full p-8 flex items-center justify-center text-center select-text"
              style={{ background: currentSlide.backgroundStyle || currentStatus.backgroundStyle || 'linear-gradient(135deg, #1e3a8a, #9333ea)' }}
            >
              <p className="text-2xl sm:text-3xl font-extrabold text-white leading-relaxed drop-shadow-lg max-w-sm">
                {currentSlide.text || currentStatus.text}
              </p>
            </div>
          ) : currentSlide.type === 'video' ? (
            <video
              src={slideMediaUrl}
              autoPlay
              playsInline
              loop
              className="w-full h-full object-cover"
            />
          ) : currentSlide.type === 'audio' ? (
            <div
              className="w-full h-full p-6 flex flex-col items-center justify-center gap-4 relative z-30"
              style={{ background: currentSlide.backgroundStyle || currentStatus.backgroundStyle || 'linear-gradient(135deg, #059669, #0284c7)' }}
            >
              <div className="p-4 rounded-3xl bg-black/50 backdrop-blur-md border border-white/20 shadow-2xl">
                <WhatsAppAudioPlayer
                  src={slideMediaUrl}
                  duration={currentSlide.audioDuration || currentStatus.audioDuration}
                  senderName={currentStatus.userName}
                  senderPhoto={currentStatus.userPhoto}
                  onPlayStart={() => setIsPausedForAudio(true)}
                  onPlayEnd={() => setIsPausedForAudio(false)}
                />
              </div>
            </div>
          ) : (
            <img
              src={slideMediaUrl}
              alt="Statut"
              className="w-full h-full object-contain"
            />
          )}

          {/* Caption */}
          {currentSlide.caption && currentSlide.type !== 'text' && (
            <div className="absolute bottom-16 inset-x-0 p-4 bg-gradient-to-t from-black/80 via-black/40 to-transparent text-center">
              <p className="text-sm font-semibold text-white drop-shadow-md">
                {currentSlide.caption}
              </p>
            </div>
          )}

          {/* Tap Zones */}
          <div className="absolute inset-y-0 left-0 w-1/3 z-20 cursor-pointer" onClick={handlePrevSlide} />
          <div className="absolute inset-y-0 right-0 w-1/3 z-20 cursor-pointer" onClick={handleNextSlide} />
        </div>

        {/* Bottom Interaction Bar */}
        <footer className="relative z-30 p-4 bg-gradient-to-t from-black/90 via-black/60 to-transparent flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <form onSubmit={handleSubmitComment} className="flex-1 flex items-center gap-2 bg-white/10 backdrop-blur-md rounded-full px-4 py-2 border border-white/20">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Répondre au statut..."
                className="flex-1 bg-transparent text-xs text-white placeholder-zinc-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!commentText.trim()}
                className="text-white disabled:opacity-40 hover:text-blue-400 transition-colors cursor-pointer"
              >
                <Send size={15} />
              </button>
            </form>

            {/* Like Button */}
            <button
              type="button"
              onClick={handleToggleLike}
              className={`p-2.5 rounded-full backdrop-blur-md border transition-all cursor-pointer flex items-center gap-1.5 ${
                isLiked
                  ? 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                  : 'bg-white/10 border-white/20 text-white hover:bg-white/20'
              }`}
            >
              <Heart size={18} className={isLiked ? 'fill-rose-500' : ''} />
              <span className="text-xs font-bold">{likesCount}</span>
            </button>

            {/* Comments button */}
            <button
              type="button"
              onClick={() => {
                setShowComments(!showComments);
                setShowViews(false);
              }}
              className="p-2.5 rounded-full bg-white/10 border border-white/20 text-white hover:bg-white/20 transition-all cursor-pointer flex items-center gap-1.5"
            >
              <MessageCircle size={18} />
              <span className="text-xs font-bold">{commentsCount}</span>
            </button>

            {/* Views badge for Owner */}
            {isOwner && (
              <button
                type="button"
                onClick={() => {
                  setShowViews(!showViews);
                  setShowComments(false);
                }}
                className="p-2.5 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-300 hover:bg-blue-500/30 transition-all cursor-pointer flex items-center gap-1"
                title="Vues de mon statut"
              >
                <Eye size={18} />
                <span className="text-xs font-bold">{viewsCount}</span>
              </button>
            )}
          </div>
        </footer>

        {/* Comments Drawer */}
        {showComments && (
          <div className="absolute inset-x-0 bottom-0 z-40 max-h-[60%] bg-zinc-900/95 border-t border-zinc-800 p-4 rounded-t-3xl backdrop-blur-lg flex flex-col space-y-3 animate-in slide-in-from-bottom">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <MessageCircle size={14} className="text-blue-400" />
                <span>Commentaires ({commentsCount})</span>
              </span>
              <button type="button" onClick={() => setShowComments(false)} className="text-zinc-400 hover:text-white">
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 max-h-60 pr-1">
              {activeComments.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-4">Aucun commentaire pour le moment.</p>
              ) : (
                activeComments.map((c) => (
                  <div key={c.id} className="p-2.5 rounded-xl bg-zinc-950/60 border border-zinc-800/80 flex items-start gap-2.5">
                    {c.userPhoto ? (
                      <img src={c.userPhoto} alt={c.userName} className="w-7 h-7 rounded-full object-cover shrink-0" />
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-zinc-800 text-zinc-300 text-xs font-bold flex items-center justify-center shrink-0">
                        {c.userName.charAt(0)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold text-white block">{c.userName}</span>
                      <p className="text-xs text-zinc-300">{c.text}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Views Drawer */}
        {showViews && isOwner && (
          <div className="absolute inset-x-0 bottom-0 z-40 max-h-[60%] bg-zinc-900/95 border-t border-zinc-800 p-4 rounded-t-3xl backdrop-blur-lg flex flex-col space-y-3 animate-in slide-in-from-bottom">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Eye size={14} className="text-emerald-400" />
                <span>Vues ({viewsCount})</span>
              </span>
              <button type="button" onClick={() => setShowViews(false)} className="text-zinc-400 hover:text-white">
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 max-h-60 pr-1">
              {!currentStatus.views || currentStatus.views.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-4">
                  {viewsCount > 0 ? `${viewsCount} vue(s) enregistrée(s) sur ce statut.` : "Personne n'a encore vu votre statut."}
                </p>
              ) : (
                currentStatus.views.map((v, i) => (
                  <div key={i} className="p-2 rounded-xl bg-zinc-950/60 border border-zinc-800 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {v.userPhoto ? (
                        <img src={v.userPhoto} alt={v.userName} className="w-7 h-7 rounded-full object-cover" />
                      ) : (
                        <div className="w-7 h-7 rounded-full bg-zinc-800 text-zinc-300 text-xs font-bold flex items-center justify-center">
                          {v.userName.charAt(0)}
                        </div>
                      )}
                      <span className="text-xs font-bold text-white">{v.userName}</span>
                    </div>
                    <span className="text-[10px] text-zinc-400">Vu</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
