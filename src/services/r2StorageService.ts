/**
 * AUDIS Centralized Media Storage Service
 * Official Worker: https://audisfile2.jokajoko141.workers.dev
 *
 * STRICT ARCHITECTURE RULE:
 * - ZERO R2 access keys, secret keys, or direct S3 SigV4 calls in client code.
 * - ZERO base64 / blob: persistence in Firestore.
 * - ALL heavy media (images, videos, voice notes, audio, documents) MUST go through
 *   POST https://audisfile2.jokajoko141.workers.dev/api/media/upload
 *   and play/display via GET /api/media/get?key=R2KEY&userId=CURRENT_USER_ID.
 * - Firestore ONLY stores r2Key, mediaId, URL, ownership, and text metadata.
 */

export const MEDIA_WORKER_URL = 'https://audisfile2.jokajoko141.workers.dev';

export type MediaKind =
  | 'message-image'
  | 'message-video'
  | 'message-audio'
  | 'message-file'
  | 'feed-video'
  | 'reel'
  | 'feed-audio'
  | 'comment-image'
  | 'comment-video'
  | 'comment-audio'
  | 'product-image'
  | 'product-video'
  | 'product-audio'
  | 'profile'
  | 'cover'
  | 'status-image'
  | 'status-video'
  | 'status-audio'
  | 'live-replay'
  | 'live-thumbnail'
  | 'pro-proof'
  | 'wallpaper-image'
  | 'channel-image'
  | 'channel-video'
  | 'channel-audio'
  | 'channel-file'
  | 'group-image'
  | 'group-video'
  | 'group-audio'
  | 'group-file';

export type R2Folder =
  | 'status'
  | 'messages'
  | 'audio'
  | 'wallpapers'
  | 'profiles'
  | 'documents'
  | 'videos'
  | 'stickers'
  | 'products'
  | 'lives'
  | 'pro-proofs'
  | 'channels'
  | 'groups'
  | 'comments';

export interface WorkerUploadOptions {
  userId?: string;
  toUserId?: string;
  groupId?: string;
  channelId?: string;
  kind?: MediaKind | string;
  caption?: string;
  title?: string;
  price?: number | string;
  region?: string;
  country?: string;
  watermark?: boolean | string;
  ownerUsername?: string;
  ownerDisplayName?: string;
  ownerAvatarKey?: string;
  hashtags?: string | string[];
  attachedProductId?: string;
  attachedProductTitle?: string;
  attachedProductPrice?: number | string;
  attachedProductImageKey?: string;
  visibility?: 'public' | 'followers';
  fileName?: string;
}

export interface WorkerMediaResult {
  mediaId: string;
  r2Key: string;
  key: string;
  fileUrl: string;
  url: string;
  size: number;
  contentType: string;
  kind: string;
  status?: string;
  watermark?: boolean;
}

/**
 * Safely parse Worker watermark flag ("1" / true => true, "0" / false / empty => false)
 */
export function parseWatermarkFlag(value: unknown): boolean {
  if (value === true || value === 1) return true;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return normalized === '1' || normalized === 'true';
  }
  return false;
}

/**
 * Resolve real owner username & displayName from authenticated user & profile.
 * Never invents fake placeholder handles.
 */
export function resolveOwnerIdentity(userProfile?: any, currentUser?: any): {
  ownerUsername: string;
  ownerDisplayName: string;
} {
  const displayName = (
    userProfile?.businessName ||
    userProfile?.displayName ||
    currentUser?.displayName ||
    (currentUser?.email ? String(currentUser.email).split('@')[0] : '') ||
    ''
  ).trim();

  const rawHandle = (
    userProfile?.username ||
    userProfile?.businessName ||
    userProfile?.displayName ||
    currentUser?.displayName ||
    (currentUser?.email ? String(currentUser.email).split('@')[0] : '') ||
    ''
  )
    .trim()
    .replace(/^@+/, '')
    .replace(/\s+/g, '_')
    .toLowerCase();

  return {
    ownerUsername: rawHandle,
    ownerDisplayName: displayName
  };
}

/**
 * Resolve region and country from user profile with safe DRC defaults.
 */
export function resolveUserLocation(userProfile?: any): { region: string; country: string } {
  const region = (userProfile?.city || 'Goma').trim() || 'Goma';
  const rawCountry = (userProfile?.country || 'CD').trim();
  const country = rawCountry.toUpperCase() === 'RDC' ? 'CD' : rawCountry || 'CD';
  return { region, country };
}

/**
 * Pick the best supported audio MIME type for MediaRecorder on current browser/WebView.
 */
export function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg'
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // ignore unsupported check error
    }
  }
  return '';
}

export function getAudioExtensionForMime(mimeType?: string): string {
  const mime = (mimeType || '').toLowerCase();
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  if (mime.includes('wav')) return 'wav';
  return 'webm';
}

/**
 * Extract the clean R2 key if keyOrUrl is a Worker URL or already an R2 key.
 */
export function extractR2Key(keyOrUrl?: string): string {
  if (!keyOrUrl || typeof keyOrUrl !== 'string') return '';
  const trimmed = keyOrUrl.trim();
  if (!trimmed) return '';

  if (trimmed.includes('/api/media/get') || trimmed.startsWith(MEDIA_WORKER_URL)) {
    try {
      const parsed = new URL(trimmed, MEDIA_WORKER_URL);
      const keyParam = parsed.searchParams.get('key');
      if (keyParam) return keyParam;
    } catch {
      // fallback
    }
  }

  if (
    !trimmed.startsWith('http://') &&
    !trimmed.startsWith('https://') &&
    !trimmed.startsWith('/') &&
    !trimmed.startsWith('blob:') &&
    !trimmed.startsWith('data:')
  ) {
    return trimmed;
  }
  return '';
}

/**
 * Resolve a Worker display/stream URL from a stored R2 key or existing URL.
 * Always rebuilds `/api/media/get?key=...&userId=CURRENT_USER_ID` on audisfile2
 * so private audio/media (like message-audio with toUserId) authenticates for the active viewer.
 */
export function getWorkerMediaUrl(keyOrUrl?: string, viewerUserId?: string): string {
  if (!keyOrUrl || typeof keyOrUrl !== 'string') return '';
  const trimmed = keyOrUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) return trimmed;
  // Local static public assets (e.g. /favicon.png, /logo-audis-transparent.png) must NOT be rewritten to Worker URLs
  if (trimmed.startsWith('/') && !trimmed.startsWith('/api/')) return trimmed;

  // If it's a Worker media/get URL (legacy audisfile or audisfile2) or a raw R2 key, normalize with viewerUserId
  const extractedKey = extractR2Key(trimmed);
  if (extractedKey) {
    const url = new URL('/api/media/get', MEDIA_WORKER_URL);
    url.searchParams.set('key', extractedKey);
    if (viewerUserId) {
      url.searchParams.set('userId', viewerUserId);
    }
    return url.toString();
  }

  if (trimmed.startsWith('/api/')) {
    const url = new URL(trimmed, MEDIA_WORKER_URL);
    if (viewerUserId && url.pathname.includes('/api/media/get')) {
      url.searchParams.set('userId', viewerUserId);
    }
    return url.toString();
  }

  // Upgrade any non-2 workers.dev media URL dynamically onto MEDIA_WORKER_URL (audisfile2)
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      const targetHost = new URL(MEDIA_WORKER_URL).hostname;
      if (parsed.hostname.endsWith('.workers.dev') && parsed.hostname !== targetHost && parsed.hostname.includes('jokajoko141') && !parsed.hostname.includes('audiscall')) {
        parsed.hostname = targetHost;
        return parsed.toString();
      }
    } catch {
      // ignore invalid URL
    }
  }

  return trimmed;
}

function inferExtension(contentType: string, originalName?: string): string {
  if (originalName && originalName.includes('.')) {
    const ext = originalName.split('.').pop()?.trim().toLowerCase();
    if (ext) return ext;
  }
  const mime = (contentType || '').toLowerCase();
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('gif')) return 'gif';
  if (mime.includes('mp4')) return 'mp4';
  if (mime.includes('quicktime')) return 'mov';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('aac') || mime.includes('m4a')) return 'm4a';
  if (mime.includes('pdf')) return 'pdf';
  return 'bin';
}

function inferKindFromFolderAndMime(folder: R2Folder | string, contentType: string): MediaKind {
  const mime = (contentType || '').toLowerCase();
  switch (folder) {
    case 'audio':
      return 'message-audio';
    case 'messages':
      if (mime.startsWith('image/')) return 'message-image';
      if (mime.startsWith('video/')) return 'message-video';
      if (mime.startsWith('audio/')) return 'message-audio';
      return 'message-file';
    case 'status':
      if (mime.startsWith('video/')) return 'status-video';
      if (mime.startsWith('audio/')) return 'status-audio';
      return 'status-image';
    case 'videos':
      if (mime.startsWith('audio/')) return 'feed-audio';
      return 'feed-video';
    case 'comments':
      if (mime.startsWith('image/')) return 'comment-image';
      if (mime.startsWith('video/')) return 'comment-video';
      return 'comment-audio';
    case 'products':
      if (mime.startsWith('video/')) return 'product-video';
      if (mime.startsWith('audio/')) return 'product-audio';
      return 'product-image';
    case 'profiles':
      return 'profile';
    case 'lives':
      return mime.startsWith('image/') ? 'live-thumbnail' : 'live-replay';
    case 'wallpapers':
      return 'wallpaper-image';
    case 'channels':
      if (mime.startsWith('video/')) return 'channel-video';
      if (mime.startsWith('audio/')) return 'channel-audio';
      return mime.startsWith('image/') ? 'channel-image' : 'channel-file';
    case 'groups':
      if (mime.startsWith('video/')) return 'group-video';
      if (mime.startsWith('audio/')) return 'group-audio';
      return mime.startsWith('image/') ? 'group-image' : 'group-file';
    case 'pro-proofs':
      return 'pro-proof';
    default:
      if (mime.startsWith('image/')) return 'message-image';
      if (mime.startsWith('video/')) return 'message-video';
      if (mime.startsWith('audio/')) return 'message-audio';
      return 'message-file';
  }
}

/**
 * Primary Upload Entrypoint: sends any image, audio, video, or file through
 * POST https://audisfile2.jokajoko141.workers.dev/api/media/upload
 */
export async function uploadMediaToWorker(params: {
  file: Blob | File | Uint8Array;
  userId: string;
  toUserId?: string;
  groupId?: string;
  channelId?: string;
  kind: MediaKind | string;
  caption?: string;
  title?: string;
  price?: number | string;
  region?: string;
  country?: string;
  watermark?: boolean | string;
  ownerUsername?: string;
  ownerDisplayName?: string;
  ownerAvatarKey?: string;
  hashtags?: string | string[];
  attachedProductId?: string;
  attachedProductTitle?: string;
  attachedProductPrice?: number | string;
  attachedProductImageKey?: string;
  visibility?: 'public' | 'followers';
  fileName?: string;
}): Promise<WorkerMediaResult> {
  const {
    file,
    userId,
    toUserId,
    groupId,
    channelId,
    kind,
    caption = '',
    title,
    price,
    region = 'Goma',
    country = 'CD',
    watermark,
    ownerUsername,
    ownerDisplayName,
    ownerAvatarKey,
    hashtags,
    attachedProductId,
    attachedProductTitle,
    attachedProductPrice,
    attachedProductImageKey,
    visibility,
    fileName
  } = params;

  let contentType = 'application/octet-stream';
  let originalName = fileName || '';
  let uploadBlob: Blob;

  const isNativeApk =
    typeof window !== 'undefined' && Boolean((window as any).Capacitor?.isNativePlatform?.());

  const normalizeMime = (raw: string, targetKind: string): string => {
    const base = (raw || '').split(';')[0].trim().toLowerCase();
    if (targetKind.includes('video')) {
      if (!base || base === 'application/octet-stream' || base === 'video/x-matroska') {
        return originalName.toLowerCase().endsWith('.mp4') ? 'video/mp4' : 'video/webm';
      }
      return base;
    }
    if (targetKind.includes('audio') && base) return base;
    return base || 'application/octet-stream';
  };

  if (file instanceof File) {
    originalName = originalName || file.name || 'media';
    contentType = normalizeMime(file.type || contentType, kind);
    const mimeWasParameterized = Boolean(file.type && file.type !== contentType);
    if ((isNativeApk || mimeWasParameterized) && file.size > 0 && file.size <= 75 * 1024 * 1024) {
      try {
        // Detach Android WebView content:// handle & strip `;codecs=...` so Worker treats recorded videos identically to file-manager videos
        const buf = await file.arrayBuffer();
        uploadBlob = new Blob([buf], { type: contentType });
      } catch {
        uploadBlob = mimeWasParameterized ? file.slice(0, file.size, contentType) : file;
      }
    } else {
      uploadBlob = file;
    }
  } else if (file instanceof Blob) {
    contentType = normalizeMime(file.type || contentType, kind);
    uploadBlob = file.type !== contentType ? file.slice(0, file.size, contentType) : file;
  } else {
    contentType = normalizeMime(contentType, kind);
    const bufferCopy = new Uint8Array(file).buffer;
    uploadBlob = new Blob([bufferCopy], { type: contentType });
  }

  if (uploadBlob.size <= 0) {
    throw new Error('Le fichier média est vide (0 octet). Veuillez réessayer.');
  }

  const size = uploadBlob.size;
  const ext = inferExtension(contentType, originalName);
  const safeBaseName = (originalName ? originalName.replace(/\.[^/.]+$/, '') : `${kind}_${Date.now()}`)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 48);
  const finalFilename = `${safeBaseName || 'media'}.${ext}`;

  const formData = new FormData();
  formData.append('file', uploadBlob, finalFilename);
  formData.append('userId', userId || '');
  formData.append('kind', kind);

  // toUserId is ONLY for private 1-on-1 messages (comment-*, status-*, group-*, channel-* are NEVER private toUserId)
  if (toUserId && kind.startsWith('message-')) {
    formData.append('toUserId', toUserId);
  }
  if (groupId && kind.startsWith('group-')) {
    formData.append('groupId', groupId);
  }
  if (channelId && kind.startsWith('channel-')) {
    formData.append('channelId', channelId);
  }
  if (caption) formData.append('caption', caption);
  if (title) formData.append('title', title);
  formData.append('price', price !== undefined && price !== null && price !== '' ? String(price) : '0');
  formData.append('region', region || 'Goma');
  formData.append('country', country || 'CD');
  if (watermark !== undefined) {
    formData.append('watermark', parseWatermarkFlag(watermark) ? '1' : '0');
  }
  if (visibility) {
    formData.append('visibility', visibility);
  }
  if (ownerUsername) formData.append('ownerUsername', ownerUsername);
  if (ownerDisplayName) formData.append('ownerDisplayName', ownerDisplayName);
  if (ownerAvatarKey) formData.append('ownerAvatarKey', extractR2Key(ownerAvatarKey) || ownerAvatarKey);

  // Attached product fields (for videos/reels)
  if (attachedProductId) formData.append('attachedProductId', attachedProductId);
  if (attachedProductTitle) formData.append('attachedProductTitle', attachedProductTitle);
  if (attachedProductPrice !== undefined && attachedProductPrice !== null && attachedProductPrice !== '') {
    formData.append('attachedProductPrice', String(attachedProductPrice));
  }
  if (attachedProductImageKey) {
    formData.append('attachedProductImageKey', extractR2Key(attachedProductImageKey) || attachedProductImageKey);
  }

  // Hashtags ONLY for videos/reels/comments (NEVER for products or lives)
  const isHashtagAllowed =
    kind === 'feed-video' ||
    kind === 'reel' ||
    kind === 'feed-audio' ||
    kind === 'comment-image' ||
    kind === 'comment-video' ||
    kind === 'comment-audio';
  if (isHashtagAllowed && hashtags) {
    const formattedHashtags = Array.isArray(hashtags) ? hashtags.join(' ') : String(hashtags);
    if (formattedHashtags.trim()) {
      formData.append('hashtags', formattedHashtags.trim());
    }
  }

  const endpoint = `${MEDIA_WORKER_URL}/api/media/upload`;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const uploadTimeout = setTimeout(() => {
    try { controller?.abort(); } catch {}
  }, 180000);

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      body: formData,
      signal: controller?.signal
    });
  } catch (netErr: any) {
    clearTimeout(uploadTimeout);
    if (netErr?.name === 'AbortError') {
      throw new Error('Envoi trop long (délai dépassé). Vérifiez votre connexion internet et réessayez.');
    }
    throw new Error('Connexion impossible au serveur média. Vérifiez votre réseau et réessayez.');
  } finally {
    clearTimeout(uploadTimeout);
  }

  const rawText = await response.text().catch(() => '');
  let parsed: any = null;
  try {
    parsed = rawText ? JSON.parse(rawText) : null;
  } catch {
    parsed = null;
  }

  const payload = parsed?.data || parsed?.media || parsed || {};
  const returnedStatus = String(payload?.status || parsed?.status || '').toLowerCase();

  if (returnedStatus === 'banned' || parsed?.banned === true) {
    const untilMsg = parsed?.until ? ` (jusqu'au ${new Date(parsed.until).toLocaleString('fr-FR')})` : '';
    const banReason = parsed?.reason || parsed?.message || parsed?.error || 'Compte temporairement suspendu par la modération AUDIS.';
    throw new Error(`${banReason}${untilMsg}`);
  }

  if (returnedStatus === 'rejected' || parsed?.rejected === true) {
    const rejReason = parsed?.reason || parsed?.message || parsed?.error || 'Contenu rejeté par la modération AUDIS.';
    throw new Error(rejReason);
  }

  if (!response.ok || parsed?.ok === false) {
    const errMsg = parsed?.reason || parsed?.error || parsed?.message || rawText || response.statusText;
    throw new Error(`Erreur Worker Media (HTTP ${response.status}): ${errMsg}`);
  }

  const returnedKey: string =
    payload.r2Key ||
    payload.key ||
    payload.mediaKey ||
    payload.path ||
    `${kind}/${userId || 'anonymous'}/${Date.now()}_${finalFilename}`;

  const returnedMediaId: string =
    payload.mediaId ||
    payload.id ||
    returnedKey;

  const returnedUrl: string =
    (typeof payload.url === 'string' && payload.url.trim())
      ? payload.url.trim()
      : (typeof payload.fileUrl === 'string' && payload.fileUrl.trim())
        ? payload.fileUrl.trim()
        : getWorkerMediaUrl(returnedKey, userId);

  return {
    mediaId: returnedMediaId,
    r2Key: returnedKey,
    key: returnedKey,
    fileUrl: returnedUrl,
    url: returnedUrl,
    size: typeof payload.fileSize === 'number' ? payload.fileSize : (typeof payload.size === 'number' ? payload.size : size),
    contentType: payload.fileType || payload.contentType || contentType,
    kind: payload.kind || kind,
    status: returnedStatus || 'approved',
    watermark: payload.watermark !== undefined ? parseWatermarkFlag(payload.watermark) : parseWatermarkFlag(watermark)
  };
}

/**
 * Backwards-compatible wrapper that routes all legacy uploadToR2 calls
 * strictly through the official AUDIS Media Worker (audisfile2).
 */
export async function uploadToR2(
  fileOrBlob: Blob | File | Uint8Array,
  folderOrOptions: R2Folder | WorkerUploadOptions = 'messages',
  customFileName?: string,
  extraOptions?: WorkerUploadOptions
): Promise<WorkerMediaResult> {
  const options: WorkerUploadOptions =
    typeof folderOrOptions === 'string'
      ? { ...(extraOptions || {}), fileName: customFileName || extraOptions?.fileName }
      : folderOrOptions;

  const folder = typeof folderOrOptions === 'string' ? folderOrOptions : 'messages';
  const contentType = fileOrBlob instanceof Blob ? fileOrBlob.type : 'application/octet-stream';
  const kind = options.kind || inferKindFromFolderAndMime(folder, contentType);

  return uploadMediaToWorker({
    file: fileOrBlob,
    userId: options.userId || '',
    toUserId: options.toUserId,
    groupId: options.groupId,
    channelId: options.channelId,
    kind,
    caption: options.caption || '',
    title: options.title,
    price: options.price,
    region: options.region,
    country: options.country,
    watermark: options.watermark,
    ownerUsername: options.ownerUsername,
    ownerDisplayName: options.ownerDisplayName,
    ownerAvatarKey: options.ownerAvatarKey,
    hashtags: options.hashtags,
    attachedProductId: options.attachedProductId,
    attachedProductTitle: options.attachedProductTitle,
    attachedProductPrice: options.attachedProductPrice,
    attachedProductImageKey: options.attachedProductImageKey,
    fileName: options.fileName || customFileName
  });
}

/**
 * Compresses an image file on an offscreen Canvas and returns a clean JPEG File object
 * ready for Worker upload (NEVER base64).
 */
export function compressImageFile(
  file: File,
  maxDimension: number = 1080,
  quality: number = 0.85
): Promise<File> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Impossible de compresser l’image'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob) {
              reject(new Error('Compression image échouée'));
              return;
            }
            const cleanBase = file.name.replace(/\.[^/.]+$/, '') || 'image';
            resolve(new File([blob], `${cleanBase}.jpg`, { type: 'image/jpeg' }));
          },
          'image/jpeg',
          quality
        );
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Impossible de lire le fichier image'));
    };
    img.src = objectUrl;
  });
}

/**
 * Checks if a status has expired (older than 24 hours)
 */
export function isStatusExpired(createdAt: any): boolean {
  if (!createdAt) return false;
  const createdMs = createdAt.toMillis
    ? createdAt.toMillis()
    : createdAt.seconds
      ? createdAt.seconds * 1000
      : new Date(createdAt).getTime();
  const now = Date.now();
  const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
  return now - createdMs > TWENTY_FOUR_HOURS_MS;
}
