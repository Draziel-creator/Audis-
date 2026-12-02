/**
 * Real Media Downloader for AUDIS Messaging
 * Saves images, videos, voice notes, and documents with real Blob downloads + Capacitor native fallback.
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
  if (cleanMime.includes('webm')) return kind === 'video' ? 'webm' : 'webm';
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
      return 'Image enregistrée';
    case 'video':
      return 'Vidéo enregistrée';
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

function blobToBase64(blob: Blob): Promise<string> {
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

export async function downloadChatMedia(params: {
  url: string;
  kind: DownloadMediaKind;
  fileName?: string;
}): Promise<MediaDownloadResult> {
  const { url, kind, fileName } = params;

  if (!isAllowedMediaUrl(url)) {
    return { ok: false, label: '', error: 'Lien média invalide pour le téléchargement.' };
  }

  try {
    const res = await fetch(url, { mode: 'cors' }).catch(() => fetch(url));
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const blob = await res.blob();
    if (!blob || blob.size === 0) {
      throw new Error('Fichier vide.');
    }

    const ext = getExtensionFromMimeOrUrl(blob.type, url, kind);
    const safePrefix =
      kind === 'image'
        ? 'AUDIS_image'
        : kind === 'video'
        ? 'AUDIS_video'
        : kind === 'audio'
        ? 'AUDIS_audio'
        : 'AUDIS_fichier';
    const resolvedName =
      fileName && fileName.trim()
        ? fileName.trim().startsWith('AUDIS_')
          ? fileName.trim()
          : `AUDIS_${fileName.trim()}`
        : `${safePrefix}_${Date.now()}.${ext}`;

    // Native Capacitor APK save into AUDIS directory if plugin is present
    const capFs = (window as any)?.Capacitor?.Plugins?.Filesystem;
    if (capFs && typeof capFs.writeFile === 'function') {
      try {
        const base64Data = await blobToBase64(blob);
        await capFs.writeFile({
          path: `AUDIS/${resolvedName}`,
          data: base64Data,
          directory: 'DOCUMENTS',
          recursive: true
        });
        return { ok: true, label: getSuccessLabel(kind) };
      } catch (capErr) {
        console.warn('Capacitor Filesystem fallback to browser download:', capErr);
      }
    }

    // Standard Web / Mobile WebView Blob anchor download
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = resolvedName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(() => {
      try {
        document.body.removeChild(anchor);
        URL.revokeObjectURL(objectUrl);
      } catch {}
    }, 2500);

    return { ok: true, label: getSuccessLabel(kind) };
  } catch (err: any) {
    return {
      ok: false,
      label: '',
      error: `Échec du téléchargement : ${err?.message || 'Vérifiez votre connexion.'}`
    };
  }
}
