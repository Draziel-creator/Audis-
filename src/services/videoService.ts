/**
 * AUDIS Video & Live Service
 * Official Worker Brain handles all media storage & ranking (`collection("media")` is Worker-managed).
 * Client NEVER reads or writes the dead `videos` collection!
 * Comments on Worker media are stored in top-level `media_comments` and notify Worker /api/interact.
 */

import {
  db,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  query,
  where,
  serverTimestamp
} from '../firebase/firebase';
import { VideoItem, VideoCommentItem, LiveStreamItem } from '../types';
import {
  getFeed,
  getMyMedia,
  interactMedia,
  sendCommentInteract,
  WorkerMyMediaItem
} from './workerService';

/**
 * Format numbers in TikTok style (1.2k, 15.4k, 1.2m)
 */
export const formatCount = (count?: number): string => {
  if (!count || count <= 0) return '0';
  if (count >= 1000000) {
    const val = (count / 1000000).toFixed(1);
    return val.endsWith('.0') ? `${Math.floor(count / 1000000)}m` : `${val}m`;
  }
  if (count >= 1000) {
    const val = (count / 1000).toFixed(1);
    return val.endsWith('.0') ? `${Math.floor(count / 1000)}k` : `${val}k`;
  }
  return count.toString();
};

/**
 * Fetch video feed exclusively from the Official Worker Brain (GET /api/feed)
 */
export const fetchVideos = async (
  filter: 'foryou' | 'following',
  userFollowingIds: string[] = [],
  userId: string = '',
  region?: string,
  country?: string
): Promise<VideoItem[]> => {
  try {
    const res = await getFeed({
      userId,
      seed: String(Date.now()),
      region,
      country,
      limit: 24
    });
    const allVideos = res.feed || [];

    if (filter === 'following') {
      if (userFollowingIds.length === 0) {
        return [];
      }
      return allVideos.filter(
        (v) => userFollowingIds.includes(v.ownerId || '') || userFollowingIds.includes(v.sellerId)
      );
    }

    return allVideos;
  } catch (err) {
    console.warn('fetchVideos Worker note:', err);
    return [];
  }
};

export const safeFirestoreDocId = (raw: string): string => {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  if (cleaned.length >= 2 && cleaned.length <= 120) return cleaned;
  return `id_${cleaned.slice(0, 110) || 'doc'}`;
};

/**
 * Fetch user's persistent Reels video likes from Firestore (`media_likes`)
 */
export const fetchUserMediaLikes = async (userId: string): Promise<Set<string>> => {
  const liked = new Set<string>();
  if (!userId) return liked;
  try {
    const q = query(collection(db, 'media_likes'), where('userId', '==', userId));
    const snap = await getDocs(q);
    snap.forEach((d) => {
      const data = d.data();
      if (data.mediaId) liked.add(String(data.mediaId));
      if (data.videoId) liked.add(String(data.videoId));
    });
  } catch (err) {
    console.warn('fetchUserMediaLikes note:', err);
  }
  return liked;
};

/**
 * Toggle Video Like via Firestore (`media_likes`) AND Worker POST /api/interact ("like" or "unlike")
 */
export const toggleVideoLike = async (
  videoId: string,
  userId: string,
  currentLiked: boolean,
  mediaId?: string
): Promise<boolean> => {
  if (!videoId || !userId) return !currentLiked;
  const canonicalMediaId = mediaId || videoId;
  const nextLiked = !currentLiked;
  const likeDocId = safeFirestoreDocId(`like_${userId}_${canonicalMediaId}`);
  const likeRef = doc(db, 'media_likes', likeDocId);

  try {
    if (nextLiked) {
      await setDoc(likeRef, {
        userId,
        mediaId: canonicalMediaId,
        videoId,
        createdAt: serverTimestamp()
      });
    } else {
      await deleteDoc(likeRef);
      if (videoId !== canonicalMediaId) {
        const legacyRef = doc(db, 'media_likes', safeFirestoreDocId(`like_${userId}_${videoId}`));
        await deleteDoc(legacyRef).catch(() => {});
      }
    }
  } catch (err) {
    console.warn('toggleVideoLike Firestore note:', err);
  }

  const action = currentLiked ? 'unlike' : 'like';
  interactMedia({ mediaId: canonicalMediaId, userId, action }).catch(() => {});
  return nextLiked;
};

/**
 * Fetch user's persistent favorited video IDs from Firestore (`favorites`)
 */
export const fetchUserVideoFavorites = async (userId: string): Promise<Set<string>> => {
  const favs = new Set<string>();
  if (!userId) return favs;
  try {
    const q = query(collection(db, 'favorites'), where('userId', '==', userId));
    const snap = await getDocs(q);
    snap.forEach((d) => {
      const data = d.data();
      if (data.kind === 'video') {
        if (data.mediaId) favs.add(String(data.mediaId));
        if (data.serviceId) favs.add(String(data.serviceId));
      }
    });
  } catch (err) {
    console.warn('fetchUserVideoFavorites note:', err);
  }
  return favs;
};

/**
 * Toggle Video Favorite / Bookmark via Firestore `favorites` collection (stores snapshot for FavoritesScreen Vidéos tab)
 */
export const toggleVideoFavorite = async (
  videoId: string,
  userId: string,
  currentFavorited: boolean,
  videoSnapshot?: VideoItem
): Promise<boolean> => {
  if (!videoId || !userId) return !currentFavorited;
  const canonicalId = videoSnapshot?.mediaId || videoId;
  const favDocId = safeFirestoreDocId(`vid_${userId}_${canonicalId}`);
  const legacyDocId = safeFirestoreDocId(`vid_${userId}_${videoId}`);

  try {
    if (currentFavorited) {
      await deleteDoc(doc(db, 'favorites', favDocId));
      if (legacyDocId !== favDocId) {
        await deleteDoc(doc(db, 'favorites', legacyDocId)).catch(() => {});
      }
      return false;
    } else {
      const snapshotPayload = videoSnapshot
        ? {
            id: videoSnapshot.id,
            mediaId: videoSnapshot.mediaId || videoSnapshot.id,
            r2Key: videoSnapshot.r2Key || '',
            videoKey: videoSnapshot.videoKey || '',
            url: videoSnapshot.url || '',
            videoUrl: videoSnapshot.videoUrl || '',
            thumbnailUrl: videoSnapshot.thumbnailUrl || '',
            title: videoSnapshot.title || videoSnapshot.caption || '',
            description: videoSnapshot.description || videoSnapshot.caption || '',
            sellerId: videoSnapshot.sellerId || videoSnapshot.ownerId || '',
            ownerId: videoSnapshot.ownerId || videoSnapshot.sellerId || '',
            sellerName: videoSnapshot.sellerName || videoSnapshot.ownerDisplayName || '',
            ownerDisplayName: videoSnapshot.ownerDisplayName || videoSnapshot.sellerName || '',
            ownerUsername: videoSnapshot.ownerUsername || '',
            ownerAvatarKey: videoSnapshot.ownerAvatarKey || '',
            sellerPhoto: videoSnapshot.sellerPhoto || '',
            likeCount: Number(videoSnapshot.likeCount ?? videoSnapshot.likes ?? 0),
            commentCount: Number(videoSnapshot.commentCount ?? videoSnapshot.commentsCount ?? 0),
            shareCount: Number(videoSnapshot.shareCount ?? videoSnapshot.sharesCount ?? 0),
            aspectRatio: videoSnapshot.aspectRatio || '9:16',
            isVerified: Boolean(videoSnapshot.isVerified),
            isPro: Boolean(videoSnapshot.isPro),
            creatorStarsBadge: videoSnapshot.creatorStarsBadge || ''
          }
        : undefined;

      await setDoc(doc(db, 'favorites', favDocId), {
        userId,
        serviceId: canonicalId,
        mediaId: canonicalId,
        kind: 'video',
        ...(snapshotPayload ? { videoSnapshot: snapshotPayload } : {}),
        createdAt: serverTimestamp()
      });
      return true;
    }
  } catch (e) {
    console.warn('toggleVideoFavorite note:', e);
    return !currentFavorited;
  }
};

/**
 * Fetch user's liked comments for a video (`comment_likes`)
 */
export const fetchUserCommentLikes = async (
  userId: string,
  mediaId: string
): Promise<Set<string>> => {
  const liked = new Set<string>();
  if (!userId || !mediaId) return liked;
  try {
    const q = query(
      collection(db, 'comment_likes'),
      where('userId', '==', userId),
      where('mediaId', '==', mediaId)
    );
    const snap = await getDocs(q);
    snap.forEach((d) => {
      const data = d.data();
      if (data.commentId) liked.add(String(data.commentId));
    });
  } catch (err) {
    console.warn('fetchUserCommentLikes note:', err);
  }
  return liked;
};

/**
 * Toggle like on a video comment with Firestore memory (`comment_likes` + `media_comments.likes`)
 */
export const toggleCommentLike = async (
  commentId: string,
  mediaId: string,
  userId: string,
  currentLiked: boolean,
  currentLikesCount: number
): Promise<{ liked: boolean; likes: number }> => {
  const nextLiked = !currentLiked;
  const nextLikes = Math.max(0, (currentLikesCount || 0) + (nextLiked ? 1 : -1));
  if (!commentId || !mediaId || !userId) return { liked: nextLiked, likes: nextLikes };

  const likeDocId = safeFirestoreDocId(`clike_${userId}_${commentId}`);
  const likeRef = doc(db, 'comment_likes', likeDocId);
  const commentRef = doc(db, 'media_comments', commentId);

  try {
    if (nextLiked) {
      await setDoc(likeRef, {
        userId,
        commentId,
        mediaId,
        createdAt: serverTimestamp()
      });
    } else {
      await deleteDoc(likeRef);
    }
    const commentSnap = await getDoc(commentRef);
    if (commentSnap.exists()) {
      const serverLikes = Number(commentSnap.data()?.likes || 0);
      const safeNext = Math.max(0, serverLikes + (nextLiked ? 1 : -1));
      await updateDoc(commentRef, { likes: safeNext });
      return { liked: nextLiked, likes: safeNext };
    }
  } catch (err) {
    console.warn('toggleCommentLike note:', err);
  }
  return { liked: nextLiked, likes: nextLikes };
};

/**
 * Fetch persistent share counts for a batch of videos from `media_stats`
 */
export const fetchMediaShareCounts = async (
  mediaIds: string[]
): Promise<Record<string, number>> => {
  const map: Record<string, number> = {};
  const uniqueIds = Array.from(new Set(mediaIds.filter(Boolean))).slice(0, 30);
  if (uniqueIds.length === 0) return map;

  await Promise.all(
    uniqueIds.map(async (mId) => {
      try {
        const statId = safeFirestoreDocId(`stat_${mId}`);
        const snap = await getDoc(doc(db, 'media_stats', statId));
        if (snap.exists()) {
          const val = Number(snap.data()?.shareCount || 0);
          if (val > 0) map[mId] = val;
        }
      } catch {}
    })
  );
  return map;
};

/**
 * Increment persistent share count in Firestore (`media_stats`) + Worker /api/interact
 */
export const incrementMediaShareCount = async (
  mediaId: string,
  userId: string,
  baselineWorkerShares = 0
): Promise<number> => {
  if (!mediaId) return baselineWorkerShares + 1;
  const statId = safeFirestoreDocId(`stat_${mediaId}`);
  const statRef = doc(db, 'media_stats', statId);
  try {
    const snap = await getDoc(statRef);
    if (snap.exists()) {
      const currentStored = Number(snap.data()?.shareCount || 0);
      const nextCount = Math.max(currentStored, baselineWorkerShares) + 1;
      await updateDoc(statRef, {
        shareCount: nextCount,
        updatedAt: serverTimestamp()
      });
      return nextCount;
    } else {
      const nextCount = Math.max(0, baselineWorkerShares) + 1;
      await setDoc(statRef, {
        mediaId,
        shareCount: nextCount,
        updatedAt: serverTimestamp()
      });
      return nextCount;
    }
  } catch (err) {
    console.warn('incrementMediaShareCount note:', err);
    return baselineWorkerShares + 1;
  }
};

/**
 * Fetch comments for a Worker media item from `media_comments`
 */
export const fetchVideoComments = async (mediaId: string): Promise<VideoCommentItem[]> => {
  if (!mediaId) return [];
  try {
    const commentsRef = collection(db, 'media_comments');
    const q = query(commentsRef, where('mediaId', '==', mediaId));
    const snap = await getDocs(q);

    const comments: VideoCommentItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      comments.push({
        id: d.id,
        videoId: data.mediaId || mediaId,
        ...data
      } as VideoCommentItem);
    });

    comments.sort((a, b) => {
      const tA = a.createdAt?.toMillis ? a.createdAt.toMillis() : Date.parse(a.createdAt || '') || 0;
      const tB = b.createdAt?.toMillis ? b.createdAt.toMillis() : Date.parse(b.createdAt || '') || 0;
      return tB - tA;
    });

    return comments;
  } catch (e) {
    console.warn('fetchVideoComments note:', e);
    return [];
  }
};

/**
 * Add a comment (Text, Audio note, or Image) in `media_comments` and notify Worker /api/interact
 */
export const addVideoComment = async (
  videoId: string,
  commentData: {
    userId: string;
    userName: string;
    userPhoto?: string;
    isPro?: boolean;
    creatorStarsBadge?: string;
    ambassadorBadge?: string;
    text?: string;
    imageUrl?: string;
    imageKey?: string;
    mediaId?: string;
    r2Key?: string;
    audioUrl?: string;
    audioKey?: string;
    audioDuration?: number;
    size?: number;
    parentId?: string;
    replyToName?: string;
  }
): Promise<VideoCommentItem> => {
  const newComment: VideoCommentItem = {
    id: `c_${Date.now()}`,
    videoId,
    ownerId: commentData.userId,
    userId: commentData.userId,
    userName: commentData.userName,
    userPhoto: commentData.userPhoto || '',
    ...(commentData.isPro ? { isPro: true } : {}),
    ...(commentData.creatorStarsBadge ? { creatorStarsBadge: commentData.creatorStarsBadge } : {}),
    ...(commentData.ambassadorBadge ? { ambassadorBadge: commentData.ambassadorBadge } : {}),
    text: commentData.text || '',
    ...(commentData.imageUrl ? { imageUrl: commentData.imageUrl } : {}),
    ...(commentData.imageKey ? { imageKey: commentData.imageKey } : {}),
    ...(commentData.mediaId ? { mediaId: commentData.mediaId } : {}),
    ...(commentData.r2Key ? { r2Key: commentData.r2Key } : {}),
    ...(commentData.audioUrl ? { audioUrl: commentData.audioUrl } : {}),
    ...(commentData.audioKey ? { audioKey: commentData.audioKey } : {}),
    ...(typeof commentData.audioDuration === 'number' ? { audioDuration: commentData.audioDuration } : {}),
    ...(typeof commentData.size === 'number' ? { size: commentData.size } : {}),
    likes: 0,
    ...(commentData.parentId ? { parentId: commentData.parentId } : {}),
    ...(commentData.replyToName ? { replyToName: commentData.replyToName } : {}),
    createdAt: new Date().toISOString()
  };

  try {
    const firestorePayload: Record<string, any> = {
      mediaId: videoId,
      videoId,
      ownerId: commentData.userId,
      userId: commentData.userId,
      userName: commentData.userName,
      userPhoto: commentData.userPhoto || '',
      text: commentData.text || '',
      likes: 0,
      createdAt: serverTimestamp()
    };
    if (commentData.isPro) firestorePayload.isPro = true;
    if (commentData.creatorStarsBadge) firestorePayload.creatorStarsBadge = commentData.creatorStarsBadge;
    if (commentData.ambassadorBadge) firestorePayload.ambassadorBadge = commentData.ambassadorBadge;
    if (commentData.imageUrl) firestorePayload.imageUrl = commentData.imageUrl;
    if (commentData.imageKey) firestorePayload.imageKey = commentData.imageKey;
    if (commentData.mediaId) firestorePayload.audioMediaId = commentData.mediaId;
    if (commentData.r2Key) firestorePayload.r2Key = commentData.r2Key;
    if (commentData.audioUrl) firestorePayload.audioUrl = commentData.audioUrl;
    if (commentData.audioKey) firestorePayload.audioKey = commentData.audioKey;
    if (typeof commentData.audioDuration === 'number') firestorePayload.audioDuration = commentData.audioDuration;
    if (typeof commentData.size === 'number') firestorePayload.size = commentData.size;
    if (commentData.parentId) firestorePayload.parentId = commentData.parentId;
    if (commentData.replyToName) firestorePayload.replyToName = commentData.replyToName;

    const docRef = await addDoc(collection(db, 'media_comments'), firestorePayload);
    newComment.id = docRef.id;
    sendCommentInteract(videoId, commentData.userId);
  } catch (e) {
    console.warn('addVideoComment note:', e);
  }

  return newComment;
};

/**
 * Fetch all videos by a specific seller via Worker GET /api/my-media (feed-video + reel)
 */
export const fetchSellerVideos = async (sellerId: string): Promise<VideoItem[]> => {
  if (!sellerId) return [];
  try {
    const [feedVids, reels] = await Promise.all([
      getMyMedia(sellerId, 'feed-video'),
      getMyMedia(sellerId, 'reel')
    ]);
    const combined: WorkerMyMediaItem[] = [...feedVids, ...reels];
    const seen = new Set<string>();
    const results: VideoItem[] = [];

    for (const m of combined) {
      const id = m.mediaId || m.id;
      if (seen.has(id)) continue;
      seen.add(id);
      if (String(m.status || 'approved').toLowerCase() !== 'approved') continue;
      results.push({
        id: m.id,
        mediaId: m.mediaId || m.id,
        r2Key: m.r2Key,
        url: m.url,
        kind: m.kind,
        ownerId: m.ownerId,
        ownerUsername: m.ownerUsername,
        ownerDisplayName: m.ownerDisplayName,
        sellerId: m.ownerId,
        sellerName: m.ownerDisplayName || m.ownerUsername || '',
        sellerPhoto: '',
        title: m.title || m.caption || '',
        description: m.caption || m.title || '',
        caption: m.caption || '',
        videoUrl: m.url,
        videoKey: m.r2Key,
        aspectRatio: '9:16',
        likeCount: m.likeCount,
        commentCount: m.commentCount,
        shareCount: m.shareCount,
        viewCount: m.viewCount,
        reportCount: m.reportCount,
        likes: m.likeCount,
        commentsCount: m.commentCount,
        favoritesCount: 0,
        sharesCount: m.shareCount,
        views: m.viewCount,
        hashtags: m.hashtags || [],
        watermark: m.watermark,
        visibility: (m as any).visibility === 'followers' ? 'followers' : 'public',
        isProBoosted: m.isProBoosted,
        isBoosted: m.isBoosted,
        status: m.status || 'approved',
        createdAt: m.createdAt || new Date().toISOString()
      });
    }

    return results;
  } catch (err) {
    console.warn('fetchSellerVideos note:', err);
    return [];
  }
};

export const SAMPLE_LIVES: LiveStreamItem[] = [];
export const SAMPLE_PAST_LIVES: LiveStreamItem[] = [];

/**
 * Fetch active live streams from Firestore (status live or created, sorted by viewerCount desc)
 */
export const fetchActiveLives = async (): Promise<LiveStreamItem[]> => {
  try {
    const livesRef = collection(db, 'lives');
    const q = query(livesRef, where('status', '==', 'live'));
    const snap = await getDocs(q);

    const items: LiveStreamItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      const vendeurId = String(data.vendeurId || data.userId || data.hostId || data.ownerId || '');
      const roomUrl = String(data.roomUrl || '');
      if (!roomUrl.startsWith('https://audis.daily.co/joka-')) {
        return;
      }
      const resolvedId = data.liveId || d.id;
      items.push({
        id: d.id,
        liveId: resolvedId,
        vendeurId,
        vendeurNom: data.vendeurNom || data.ownerDisplayName || data.sellerName || '',
        produit: data.produit || data.title || '',
        prix: Number(data.prix) || 0,
        userId: vendeurId,
        sellerId: vendeurId,
        sellerName: data.vendeurNom || data.ownerDisplayName || data.sellerName || '',
        sellerPhoto: data.sellerPhoto || '',
        title: data.title || data.produit || '',
        description: data.description || '',
        thumbnailUrl: data.thumbnailUrl || '',
        type: data.type || 'normal',
        productIds: Array.isArray(data.productIds) ? data.productIds : [],
        status: data.status || 'live',
        viewerCount: Number(data.viewerCount) || 0,
        likes: Number(data.likeCount ?? data.likes) || 0,
        likeCount: Number(data.likeCount ?? data.likes) || 0,
        roomName: data.roomName || `joka-${vendeurId}`,
        roomUrl,
        dailyDomain: 'audis.daily.co',
        createdAt: data.createdAt,
      } as LiveStreamItem);
    });

    return items.sort((a, b) => (b.viewerCount || 0) - (a.viewerCount || 0));
  } catch (err) {
    console.warn('fetchActiveLives note:', err);
    return [];
  }
};

/**
 * Fetch past lives (terminé, ended, ready_to_publish, published_replay) from Firestore
 */
export const fetchPastLives = async (): Promise<LiveStreamItem[]> => {
  try {
    const livesRef = collection(db, 'lives');
    const q = query(
      livesRef,
      where('status', 'in', ['terminé', 'ended', 'ready_to_publish', 'published_replay'])
    );
    const snap = await getDocs(q);

    const items: LiveStreamItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      const vendeurId = String(data.vendeurId || data.userId || data.hostId || data.ownerId || '');
      items.push({
        id: d.id,
        liveId: data.liveId || d.id,
        vendeurId,
        vendeurNom: data.vendeurNom || data.ownerDisplayName || data.sellerName || '',
        produit: data.produit || data.title || '',
        prix: Number(data.prix) || 0,
        userId: vendeurId,
        sellerId: vendeurId,
        sellerName: data.vendeurNom || data.ownerDisplayName || data.sellerName || '',
        sellerPhoto: data.sellerPhoto || '',
        title: data.title || data.produit || '',
        description: data.description || '',
        thumbnailUrl: data.thumbnailUrl || '',
        type: data.type || 'normal',
        productIds: Array.isArray(data.productIds) ? data.productIds : [],
        status: data.status || 'terminé',
        viewerCount: Number(data.maxViewerCount ?? data.viewerCount) || 0,
        likes: Number(data.likeCount ?? data.likes) || 0,
        likeCount: Number(data.likeCount ?? data.likes) || 0,
        mp4Url: data.mp4Url || data.replayUrl || '',
        replayUrl: data.mp4Url || data.replayUrl || '',
        playbackUrl: data.replayUrl || data.playbackUrl || '',
        createdAt: data.endedAt || data.createdAt,
      } as LiveStreamItem);
    });

    return items.sort((a, b) => {
      const ta = a.createdAt?.toMillis?.() || Date.parse(a.createdAt || '') || 0;
      const tb = b.createdAt?.toMillis?.() || Date.parse(b.createdAt || '') || 0;
      return tb - ta;
    });
  } catch (err) {
    console.warn('fetchPastLives note:', err);
    return [];
  }
};

/**
 * Create a new Live Stream
 */
export const createLiveStream = async (liveData: Omit<LiveStreamItem, 'id' | 'createdAt'>): Promise<string> => {
  try {
    const docRef = await addDoc(collection(db, 'lives'), {
      ...liveData,
      status: 'live',
      viewerCount: 1,
      likes: 0,
      createdAt: serverTimestamp()
    });
    return docRef.id;
  } catch (e) {
    console.error('createLiveStream note:', e);
    return `live_${Date.now()}`;
  }
};
