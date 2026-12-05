/**
 * Real Media Downloader for AUDIS Messaging & Reels
 * - On Android APK: uses native AudisDownloadPlugin (MediaStore -> Movies/AUDIS, Pictures/AUDIS, Downloads/AUDIS)
 * - On Web / Chrome: saves cleanly via Blob + <a download>
 */

export type DownloadMediaKind = 'image' | 'video' | 'audio' | 'file';

export interface MediaDownloadResult {
  ok: boolean;
  label: string;
  error?: string;
}

function getExtensionFromMimeOrUrl(mime: string, url: string, kind: DownloadMediaKind): string {
  const cleanMime = (mime || '').toLowerCase();
  if (cleanMime.includes('png')) return 'png';
  if (cleanMime.includes('webp')) return 'webp';
  if (cleanMime.includes('gif')) return 'gif';
  if (cleanMime.includes('jpeg') || cleanMime.includes('jpg')) return 'jpg';
  if (cleanMime.includes('mp4')) return 'mp4';
  if (cleanMime.includes('quicktime')) return 'mov';
  if (cleanMime.includes('mpeg') || cleanMime.includes('mp3')) return 'mp3';
  if (cleanMime.includes('ogg')) return 'ogg';
  if (cleanMime.includes('wav')) return 'wav';
  if (cleanMime.includes('aac') || cleanMime.includes('m4a')) return 'm4a';
  if (cleanMime.includes('webm')) return 'webm';
  if (cleanMime.includes('pdf')) return 'pdf';

  try {
    const cleanUrl = url.split('?')[0].split('#')[0];
    const lastSeg = cleanUrl.split('/').pop() || '';
    if (lastSeg.includes('.')) {
      const ext = lastSeg.split('.').pop() || '';
      if (/^[a-zA-Z0-9]{2,5}$/.test(ext)) return ext.toLowerCase();
    }
  } catch {}

  if (kind === 'image') return 'jpg';
  if (kind === 'video') return 'mp4';
  if (kind === 'audio') return 'webm';
  return 'bin';
}

function getSuccessLabel(kind: DownloadMediaKind): string {
  switch (kind) {
    case 'image':
      return 'Image enregistrée dans la galerie';
    case 'video':
      return 'Vidéo enregistrée dans la galerie';
    case 'audio':
      return 'Audio enregistré';
    default:
      return 'Fichier enregistré';
  }
}

function isAllowedMediaUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  return /^(https?:|blob:|data:)/i.test(url.trim());
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const base64 = res.includes(',') ? res.split(',')[1] : res;
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error || new Error('Conversion base64 échouée'));
    reader.readAsDataURL(blob);
  });
}

export function getNativeAudisDownloadPlugin(): {
  downloadMedia: (opts: {
    url?: string;
    base64?: string;
    fileName?: string;
    mimeType?: string;
    kind?: DownloadMediaKind;
  }) => Promise<{ ok?: boolean; path?: string; uri?: string }>;
} | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as any)?.Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  const plugin = cap?.Plugins?.AudisDownload;
  return plugin && typeof plugin.downloadMedia === 'function' ? plugin : null;
}

export async function saveBlobNativelyOrBrowser(
  blob: Blob,
  fileName: string,
  kind: DownloadMediaKind = 'video',
  fallbackRemoteUrl?: string
): Promise<boolean> {
  const nativeDl = getNativeAudisDownloadPlugin();
  if (nativeDl) {
    // Prefer direct streaming when file is large (> 24 MB) to avoid WebView bridge base64 OOM
    if (blob.size <= 24 * 1024 * 1024) {
      try {
        const base64 = await blobToBase64(blob);
        await nativeDl.downloadMedia({
          base64,
          fileName,
          mimeType: (blob.type || 'video/mp4').split(';')[0].trim(),
          kind
        });
        return true;
      } catch (err) {
        console.warn('[AUDIS Download] Native base64 save failed, trying URL stream:', err);
      }
    }
    if (fallbackRemoteUrl && /^https?:\/\//i.test(fallbackRemoteUrl)) {
      await nativeDl.downloadMedia({
        url: fallbackRemoteUrl,
        fileName,
        mimeType: (blob.type || 'video/mp4').split(';')[0].trim(),
        kind
      });
      return true;
    }
  }

  // Standard Chrome / Web browser Blob download
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  setTimeout(() => {
    try {
      document.body.removeChild(anchor);
      URL.revokeObjectURL(objectUrl);
    } catch {}
  }, 2500);
  return true;
}

export async function downloadChatMedia(params: {
  url: string;
  kind: DownloadMediaKind;
  fileName?: string;
}): Promise<MediaDownloadResult> {
  const { url, kind, fileName } = params;

  if (!isAllowedMediaUrl(url)) {
    return { ok: false, label: '', error: 'Lien média invalide pour le téléchargement.' };
  }

  const safePrefix =
    kind === 'image'
      ? 'AUDIS_image'
      : kind === 'video'
      ? 'AUDIS_video'
      : kind === 'audio'
      ? 'AUDIS_audio'
      : 'AUDIS_fichier';

  try {
    // 1. Native Android APK direct streaming into MediaStore (gallery / downloads) — works for ANY video size!
    const nativeDl = getNativeAudisDownloadPlugin();
    if (nativeDl && /^https?:\/\//i.test(url.trim())) {
      const ext = getExtensionFromMimeOrUrl('', url, kind);
      const resolvedName =
        fileName && fileName.trim()
          ? fileName.trim().startsWith('AUDIS_')
            ? fileName.trim()
            : `AUDIS_${fileName.trim()}`
          : `${safePrefix}_${Date.now()}.${ext}`;
      await nativeDl.downloadMedia({
        url: url.trim(),
        fileName: resolvedName,
        kind
      });
      return { ok: true, label: getSuccessLabel(kind) };
    }

    const res = await fetch(url, { mode: 'cors' }).catch(() => fetch(url));
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const blob = await res.blob();
    if (!blob || blob.size === 0) {
      throw new Error('Fichier vide.');
    }

    const ext = getExtensionFromMimeOrUrl(blob.type, url, kind);
    const resolvedName =
      fileName && fileName.trim()
        ? fileName.trim().startsWith('AUDIS_')
          ? fileName.trim()
          : `AUDIS_${fileName.trim()}`
        : `${safePrefix}_${Date.now()}.${ext}`;

    await saveBlobNativelyOrBrowser(blob, resolvedName, kind, /^https?:\/\//i.test(url) ? url : undefined);
    return { ok: true, label: getSuccessLabel(kind) };
  } catch (err: any) {
    return {
      ok: false,
      label: '',
      error: `Échec du téléchargement : ${err?.message || 'Vérifiez votre connexion.'}`
    };
  }
}
