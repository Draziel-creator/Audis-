import {
  JAMENDO_API_BASE,
  JAMENDO_CLIENT_ID,
  JAMENDO_CLIENT_SECRET
} from '../config/mediaApis';
import { ArtistMusicItem, LinkedProductInfo, MusicTrackItem, StudioOverlayClip, StudioTimelineClip } from '../types';
import {
  db,
  collection,
  query,
  where,
  doc,
  setDoc,
  getDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
  handleFirestoreError,
  OperationType
} from '../firebase/firebase';
import {
  uploadMediaToWorker,
  compressImageFile,
  getWorkerMediaUrl,
  resolveOwnerIdentity,
  resolveUserLocation
} from './r2StorageService';
import { deleteWorkerMedia } from './workerService';

export type JamendoCategory =
  | 'Tendance'
  | 'Afro'
  | 'Amapiano'
  | 'Drill'
  | 'Instruments'
  | 'Piano'
  | 'AUDIS Afro';

export const JAMENDO_CATEGORIES: JamendoCategory[] = [
  'Tendance',
  'Afro',
  'Amapiano',
  'Drill',
  'Instruments',
  'Piano',
  'AUDIS Afro'
];

export interface JamendoFetchResult {
  tracks: MusicTrackItem[];
  hasMore: boolean;
  totalResults: number;
}

export function formatMusicDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function toSafeVideoDocId(mediaId: string): string {
  return String(mediaId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
}

/**
 * Fetch streaming music tracks live from Jamendo API v3.0.
 * Zero hardcoded tracks — supports category filtering, search queries, and unlimited offset pagination.
 */
export async function fetchJamendoTracks(params: {
  query?: string;
  category?: JamendoCategory;
  offset?: number;
  limit?: number;
}): Promise<JamendoFetchResult> {
  const { query: searchQuery = '', category = 'Tendance', offset = 0, limit = 20 } = params;

  const endpoint = new URL('tracks/', JAMENDO_API_BASE);
  endpoint.searchParams.set('client_id', JAMENDO_CLIENT_ID);
  endpoint.searchParams.set('client_secret', JAMENDO_CLIENT_SECRET);
  endpoint.searchParams.set('format', 'json');
  endpoint.searchParams.set('limit', String(limit));
  endpoint.searchParams.set('offset', String(offset));
  endpoint.searchParams.set('audioformat', 'mp32');
  endpoint.searchParams.set('include', 'musicinfo');
  endpoint.searchParams.set('imagesize', '200');

  const trimmedQuery = searchQuery.trim();
  if (trimmedQuery) {
    endpoint.searchParams.set('search', trimmedQuery);
    endpoint.searchParams.set('order', 'relevance');
  } else {
    switch (category) {
      case 'Afro':
        endpoint.searchParams.set('fuzzytags', 'afro+afrobeat+world');
        endpoint.searchParams.set('order', 'popularity_total');
        break;
      case 'Amapiano':
        endpoint.searchParams.set('fuzzytags', 'house+afro+electronic+groove');
        endpoint.searchParams.set('order', 'popularity_month');
        break;
      case 'Drill':
        endpoint.searchParams.set('fuzzytags', 'hiphop+trap+rap+urban');
        endpoint.searchParams.set('order', 'popularity_month');
        break;
      case 'Instruments':
        endpoint.searchParams.set('vocalinstrumental', 'instrumental');
        endpoint.searchParams.set('order', 'popularity_week');
        break;
      case 'Piano':
        endpoint.searchParams.set('fuzzytags', 'piano+acoustic');
        endpoint.searchParams.set('order', 'popularity_total');
        break;
      case 'AUDIS Afro':
        endpoint.searchParams.set('fuzzytags', 'african+afro+rumba+world');
        endpoint.searchParams.set('order', 'popularity_total');
        break;
      case 'Tendance':
      default:
        endpoint.searchParams.set('order', 'popularity_week');
        break;
    }
  }

  const response = await fetch(endpoint.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' }
  });

  if (!response.ok) {
    throw new Error(`Musiques AUDIS indisponible (HTTP ${response.status})`);
  }

  const data = await response.json();
  if (data?.headers?.status === 'failed') {
    throw new Error(data?.headers?.error_message || 'Erreur catalogue Musiques AUDIS');
  }

  const rawResults = Array.isArray(data?.results) ? data.results : [];
  const tracks: MusicTrackItem[] = rawResults
    .filter((item: any) => Boolean(item?.audio))
    .map((item: any) => ({
      id: `jamendo_${item.id}`,
      title: String(item.name || 'Sans titre').trim(),
      artist: String(item.artist_name || 'Artiste AUDIS').trim(),
      duration: Number(item.duration || 0),
      category,
      url: String(item.audio || item.audiodownload || '').trim(),
      coverUrl: String(item.album_image || item.image || '').trim(),
      artistPhoto: String(item.album_image || item.image || '').trim(),
      source: 'jamendo'
    }));

  const fullCount = Number(data?.headers?.results_fullcount || 0);
  const resultsCount = Number(data?.headers?.results_count || tracks.length);
  const hasMore = fullCount > 0 ? offset + tracks.length < fullCount : resultsCount >= limit;

  return {
    tracks,
    hasMore,
    totalResults: fullCount || tracks.length
  };
}

function readAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file);
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      const timer = setTimeout(() => {
        URL.revokeObjectURL(url);
        resolve(0);
      }, 3500);
      audio.onloadedmetadata = () => {
        clearTimeout(timer);
        const dur = Number.isFinite(audio.duration) ? Math.round(audio.duration) : 0;
        URL.revokeObjectURL(url);
        resolve(dur);
      };
      audio.onerror = () => {
        clearTimeout(timer);
        URL.revokeObjectURL(url);
        resolve(0);
      };
      audio.src = url;
    } catch {
      resolve(0);
    }
  });
}

/**
 * Upload an artist's original MP3 & cover photo through AUDIS Media Worker -> R2,
 * and register it in Firestore `musics` so every user in AUDIS can discover & use it.
 */
export async function uploadArtistMusicToR2AndFirestore(params: {
  mp3File: File;
  coverFile?: File | null;
  title: string;
  artistName: string;
  userId: string;
  userProfile?: any;
  currentUser?: any;
  authorizedForAll: boolean;
}): Promise<ArtistMusicItem> {
  const {
    mp3File,
    coverFile,
    title,
    artistName,
    userId,
    userProfile,
    currentUser,
    authorizedForAll
  } = params;

  if (!authorizedForAll) {
    throw new Error("Vous devez autoriser tout le monde dans AUDIS à utiliser votre musique.");
  }
  if (!title.trim() || !artistName.trim()) {
    throw new Error("Le titre et le nom de l'artiste sont requis.");
  }

  const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
  const { region, country } = resolveUserLocation(userProfile);

  const duration = await readAudioDuration(mp3File);

  // 1. Upload MP3 to R2 via Official Worker
  const audioUploadRes = await uploadMediaToWorker({
    file: mp3File,
    userId,
    kind: 'feed-audio',
    title: title.trim(),
    caption: `${title.trim()} - ${artistName.trim()}`,
    region,
    country,
    ownerUsername,
    ownerDisplayName
  });

  // 2. Upload Cover / Artist Photo if provided, else use profile avatar
  let photoUrl = getWorkerMediaUrl(
    userProfile?.profileImageKey || userProfile?.photoKey || userProfile?.photoURL || currentUser?.photoURL || '',
    userId
  );
  let photoKey = '';

  if (coverFile) {
    const compressedCover = await compressImageFile(coverFile, 720, 0.85);
    const coverRes = await uploadMediaToWorker({
      file: compressedCover,
      userId,
      kind: 'profile',
      title: `Cover - ${title.trim()}`,
      caption: artistName.trim(),
      region,
      country,
      ownerUsername,
      ownerDisplayName
    });
    photoUrl = coverRes.fileUrl;
    photoKey = coverRes.r2Key;
  }

  const musicId = `music_${userId.slice(0, 12)}_${Date.now()}`.replace(/[^a-zA-Z0-9_-]/g, '_');

  const docPayload: Omit<ArtistMusicItem, 'id'> = {
    title: title.trim(),
    artistName: artistName.trim(),
    ownerId: userId,
    ownerName: ownerDisplayName || ownerUsername || artistName.trim(),
    ownerPhoto: getWorkerMediaUrl(
      userProfile?.profileImageKey || userProfile?.photoKey || userProfile?.photoURL || currentUser?.photoURL || '',
      userId
    ),
    photoUrl: photoUrl || '',
    photoKey,
    audioUrl: audioUploadRes.fileUrl,
    audioKey: audioUploadRes.r2Key,
    mediaId: audioUploadRes.mediaId,
    duration,
    authorizedForAll: true,
    category: 'AUDIS',
    createdAt: serverTimestamp()
  };

  await setDoc(doc(db, 'musics', musicId), docPayload);

  return {
    id: musicId,
    ...docPayload,
    createdAt: new Date().toISOString()
  };
}

/**
 * Real-time subscription to all community Goma artist musics (`musics` collection)
 */
export function subscribeGomaArtistMusics(
  onUpdate: (items: ArtistMusicItem[]) => void
): () => void {
  const q = query(collection(db, 'musics'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ArtistMusicItem[] = [];
      snapshot.forEach((d) => {
        const data = d.data() as Omit<ArtistMusicItem, 'id'>;
        if (data.authorizedForAll !== false && data.audioUrl) {
          list.push({ id: d.id, ...data });
        }
      });
      list.sort((a, b) => {
        const tA = a.createdAt?.toMillis ? a.createdAt.toMillis() : (typeof a.createdAt === 'string' ? Date.parse(a.createdAt) || 0 : 0);
        const tB = b.createdAt?.toMillis ? b.createdAt.toMillis() : (typeof b.createdAt === 'string' ? Date.parse(b.createdAt) || 0 : 0);
        return tB - tA;
      });
      onUpdate(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'musics');
      onUpdate([]);
    }
  );
}

/**
 * Real-time subscription to a single user's published musics (`ownerId == userId`)
 */
export function subscribeUserMusics(
  userId: string,
  onUpdate: (items: ArtistMusicItem[]) => void
): () => void {
  if (!userId) {
    onUpdate([]);
    return () => {};
  }
  const q = query(collection(db, 'musics'), where('ownerId', '==', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ArtistMusicItem[] = [];
      snapshot.forEach((d) => {
        list.push({ id: d.id, ...(d.data() as Omit<ArtistMusicItem, 'id'>) });
      });
      list.sort((a, b) => {
        const tA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const tB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return tB - tA;
      });
      onUpdate(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'musics');
      onUpdate([]);
    }
  );
}

/**
 * Delete an artist music (owner or admin only)
 */
export async function deleteArtistMusic(music: ArtistMusicItem, requesterUid?: string): Promise<void> {
  await deleteDoc(doc(db, 'musics', music.id));
  if (music.mediaId) {
    await deleteWorkerMedia(music.mediaId, music.ownerId || requesterUid || '').catch(() => {});
  }
}

export interface VideoStudioMetadata {
  mediaId: string;
  ownerId: string;
  musicTrack?: {
    id?: string;
    musicId?: string;
    title: string;
    artist: string;
    audioUrl?: string;
    audioKey?: string;
    coverUrl?: string;
    artistId?: string;
    artistPhoto?: string;
    source?: 'jamendo' | 'goma' | 'custom' | 'original' | 'audis';
  } | null;
  muteOriginalAudio?: boolean;
  originalVolume?: number;
  musicVolume?: number;
  composerMode?: 'creator' | 'vendeur';
  visibility?: 'public' | 'followers';
  thumbnailUrl?: string;
  backgroundUrl?: string;
  subtitles?: string;
  subtitleLanguage?: string;
  videoFilters?: string;
  speed?: number;
  trimStart?: number;
  trimEnd?: number;
  timelineClips?: StudioTimelineClip[];
  overlayClips?: StudioOverlayClip[];
  pinnedProducts?: LinkedProductInfo[];
  hashtags?: string[];
  region?: string;
  country?: string;
  commercialBadges?: string[];
  textOverlays?: Array<{
    text: string;
    color: string;
    position: 'top' | 'middle' | 'bottom';
    xPct?: number;
    yPct?: number;
  }>;
  updatedAt?: any;
  createdAt?: any;
}

/**
 * Save rich studio metadata (music attribution, overlays, timeline, pinned products, audio mix, subtitles) per Worker mediaId
 */
export async function saveVideoStudioMetadata(
  mediaId: string,
  payload: Omit<VideoStudioMetadata, 'mediaId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const safeId = toSafeVideoDocId(mediaId);
  if (!safeId || !payload.ownerId) return;
  try {
    await setDoc(
      doc(db, 'video_music', safeId),
      {
        mediaId: safeId,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Video studio metadata save note:', err);
  }
}

/**
 * Fetch saved studio metadata for a Worker mediaId
 */
export async function getVideoStudioMetadata(mediaId: string): Promise<VideoStudioMetadata | null> {
  const safeId = toSafeVideoDocId(mediaId);
  if (!safeId) return null;
  try {
    const snap = await getDoc(doc(db, 'video_music', safeId));
    if (!snap.exists()) return null;
    return snap.data() as VideoStudioMetadata;
  } catch {
    return null;
  }
}

/**
 * Batch-fetch studio metadata for multiple mediaIds cleanly in parallel
 */
export async function getBatchVideoStudioMetadata(
  mediaIds: string[]
): Promise<Record<string, VideoStudioMetadata>> {
  const uniqueIds = Array.from(
    new Set(mediaIds.map((id) => toSafeVideoDocId(id)).filter(Boolean))
  );
  if (uniqueIds.length === 0) return {};

  const entries = await Promise.all(
    uniqueIds.map(async (safeId) => {
      try {
        const snap = await getDoc(doc(db, 'video_music', safeId));
        if (snap.exists()) {
          return [safeId, snap.data() as VideoStudioMetadata] as const;
        }
      } catch {
        // ignore individual read failures
      }
      return null;
    })
  );

  const map: Record<string, VideoStudioMetadata> = {};
  entries.forEach((entry) => {
    if (entry) {
      map[entry[0]] = entry[1];
    }
  });
  return map;
}
