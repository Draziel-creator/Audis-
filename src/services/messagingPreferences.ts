import { MessagingSettingsState } from '../types';

export const MESSAGING_SETTINGS_STORAGE_KEY = 'audis_messaging_settings_v1';
export const MESSAGING_SETTINGS_EVENT = 'audis-messaging-settings-updated';
export const BIOMETRIC_CRED_PREFIX = 'audis_msg_biometric_cred_';

export const DEFAULT_MESSAGING_SETTINGS: MessagingSettingsState = {
  notifyDirect: true,
  notifyGroups: true,
  notifyChannels: true,
  notifyCommunities: true,
  notificationSound: 'audis_chime',
  vibrationEnabled: true,
  vibrationType: 'defaut',
  popupEnabled: true,
  badgeCountEnabled: true,
  messagePreviewEnabled: true,
  whoCanSeePhoto: 'all',
  whoCanSeeStatus: 'contacts',
  whoCanSeeOnline: 'all',
  whoCanSeeLastSeen: 'contacts',
  readReceiptsEnabled: true,
  deliveryReceiptsEnabled: true,
  globalWallpaper: '',
  fontSize: 'medium',
  theme: 'dark',
  language: 'fr',
  passcodeEnabled: false,
  passcodePin: '1234',
  autoBackupEnabled: true,
  backupEmail: '',
  autoDownloadImages: 'wifi_cellular',
  autoDownloadVideos: 'wifi',
  autoDownloadAudio: 'wifi_cellular',
  uploadImageQuality: 'high',
  uploadVideoQuality: '720p',
  acceptCalls: true,
  dataSaverCalls: false,
  blockedUsers: [],
  archivedChats: [],
  pinnedChats: [],
  ephemeralDefault: 0,
  starredMessages: [],
  doNotDisturb: false,
  silenceStart: '22:00',
  silenceEnd: '06:00',
  autoArchiveDays: 30,
  autoDeleteDays: 0,
  defaultTranslateLang: 'Français',
  autoTranslateEnabled: false,
  voiceInputEnabled: true,
  saveAudiosInR2: true,
  showProBadgeBesideName: true
};

export function getMessagingSettings(): MessagingSettingsState {
  try {
    const raw = localStorage.getItem(MESSAGING_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MESSAGING_SETTINGS };
    return { ...DEFAULT_MESSAGING_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_MESSAGING_SETTINGS };
  }
}

export function saveMessagingSettings(next: MessagingSettingsState): void {
  try {
    localStorage.setItem(MESSAGING_SETTINGS_STORAGE_KEY, JSON.stringify(next));
    localStorage.setItem('audis_msg_passcode_enabled', String(Boolean(next.passcodeEnabled)));
    if (next.passcodePin) {
      localStorage.setItem('audis_msg_passcode_pin', String(next.passcodePin));
    }
    window.dispatchEvent(new CustomEvent(MESSAGING_SETTINGS_EVENT, { detail: next }));
  } catch (e) {
    console.warn('Messaging settings save note:', e);
  }
}

function parseClockMinutes(hhmm?: string): number | null {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm.trim())) return null;
  const [hStr, mStr] = hhmm.trim().split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

/**
 * Checks whether "Ne pas déranger" is enabled manually OR current local time falls inside
 * [silenceStart, silenceEnd] (supports overnight ranges such as 22:00 -> 06:00).
 */
export function isMessagingInSilenceMode(settingsInput?: MessagingSettingsState): boolean {
  const s = settingsInput || getMessagingSettings();
  if (s.doNotDisturb) return true;

  const startMin = parseClockMinutes(s.silenceStart);
  const endMin = parseClockMinutes(s.silenceEnd);
  if (startMin === null || endMin === null || startMin === endMin) return false;

  const now = new Date();
  const curMin = now.getHours() * 60 + now.getMinutes();

  if (startMin < endMin) {
    return curMin >= startMin && curMin < endMin;
  }
  // Overnight span (e.g. 22:00 to 06:00)
  return curMin >= startMin || curMin < endMin;
}

export function isOnWifiConnection(): boolean {
  try {
    const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
    if (!conn) return true; // If NetworkInformation API unsupported, assume permissive Wi-Fi unless user picks "never"
    if (conn.type) {
      return conn.type === 'wifi' || conn.type === 'ethernet';
    }
    return true;
  } catch {
    return true;
  }
}

export function shouldAutoDownloadMedia(
  mediaKind: 'image' | 'video' | 'audio',
  settingsInput?: MessagingSettingsState
): boolean {
  const s = settingsInput || getMessagingSettings();
  const pref =
    mediaKind === 'image'
      ? s.autoDownloadImages
      : mediaKind === 'video'
      ? s.autoDownloadVideos
      : s.autoDownloadAudio;

  if (pref === 'never') return false;
  if (pref === 'wifi') return isOnWifiConnection();
  return true; // 'wifi_cellular'
}

export function playConfiguredMessagingAlert(isGroup = false): void {
  const s = getMessagingSettings();
  if (isMessagingInSilenceMode(s)) return;
  if (isGroup && !s.notifyGroups) return;
  if (!isGroup && !s.notifyDirect) return;

  // Vibration pattern based on MessagingSettings
  if (s.vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
    const pattern =
      s.vibrationType === 'court'
        ? [50]
        : s.vibrationType === 'long'
        ? [260, 80, 260]
        : isGroup
        ? [60, 50, 90]
        : [120];
    try {
      navigator.vibrate(pattern);
    } catch {}
  }

  // Sound tone based on notificationSound
  if (s.notificationSound === 'aucun') return;

  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (s.notificationSound === 'discret') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(640, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.21);
    } else if (s.notificationSound === 'officiel') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(659.25, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.09);
      osc.frequency.setValueAtTime(1046.5, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.11, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.43);
    } else {
      // audis_chime (default)
      osc.type = isGroup ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(isGroup ? 523.25 : 587.33, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    }
  } catch {
    // Audio playback blocked prior to user gesture
  }
}

// ---------------- Biometric (Fingerprint / Device Passkey) Helpers ----------------

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUint8Array(str: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const buffer = new ArrayBuffer(raw.length);
  const arr = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

function getNativeBiometricPlugin(): any {
  if (typeof window === 'undefined') return null;
  const cap = (window as any).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap?.Plugins?.AudisBiometric || null;
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  try {
    const nativeBio = getNativeBiometricPlugin();
    if (nativeBio?.isAvailable) {
      const res = await nativeBio.isAvailable();
      return Boolean(res?.available);
    }

    if (
      typeof window === 'undefined' ||
      typeof PublicKeyCredential === 'undefined' ||
      !navigator.credentials
    ) {
      return false;
    }
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function getSavedBiometricCredentialId(uid?: string): string | null {
  try {
    const key = `${BIOMETRIC_CRED_PREFIX}${uid || 'local'}`;
    return localStorage.getItem(key) || localStorage.getItem(`${BIOMETRIC_CRED_PREFIX}local`);
  } catch {
    return null;
  }
}

export function clearBiometricCredential(uid?: string): void {
  try {
    localStorage.removeItem(`${BIOMETRIC_CRED_PREFIX}${uid || 'local'}`);
    localStorage.removeItem(`${BIOMETRIC_CRED_PREFIX}local`);
  } catch {}
}

export async function enrollMessagingBiometric(uid: string, displayName: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const nativeBio = getNativeBiometricPlugin();
    if (nativeBio?.authenticate) {
      const avail = await nativeBio.isAvailable?.();
      if (!avail?.available) {
        return {
          ok: false,
          error: "Aucune empreinte digitale enregistrée dans les paramètres de votre téléphone."
        };
      }
      const authRes = await nativeBio.authenticate({
        title: "Activer l'empreinte AUDIS",
        subtitle: "Confirmez votre empreinte digitale pour déverrouiller la messagerie",
        negativeButtonText: 'Annuler'
      });
      if (!authRes?.authenticated) {
        return { ok: false, error: 'Authentification biométrique annulée.' };
      }
      localStorage.setItem(`${BIOMETRIC_CRED_PREFIX}${uid || 'local'}`, 'native_android_biometric');
      localStorage.setItem(`${BIOMETRIC_CRED_PREFIX}local`, 'native_android_biometric');
      return { ok: true };
    }

    const supported = await isPlatformBiometricAvailable();
    if (!supported) {
      return {
        ok: false,
        error: "Capteur d'empreinte digitale indisponible sur cet appareil ou navigateur."
      };
    }

    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userIdBytes = new TextEncoder().encode(uid || 'audis_local_user');

    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'AUDIS Messagerie',
          id: window.location.hostname || 'localhost'
        },
        user: {
          id: userIdBytes,
          name: displayName || 'membre@audis',
          displayName: displayName || 'Membre AUDIS'
        },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' },
          { alg: -257, type: 'public-key' }
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required'
        },
        timeout: 60000
      }
    })) as PublicKeyCredential | null;

    if (!cred?.rawId) {
      return { ok: false, error: "Enregistrement biométrique annulé." };
    }

    const encodedId = bufferToBase64Url(cred.rawId);
    localStorage.setItem(`${BIOMETRIC_CRED_PREFIX}${uid || 'local'}`, encodedId);
    localStorage.setItem(`${BIOMETRIC_CRED_PREFIX}local`, encodedId);
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || "Impossible d'activer l'empreinte digitale sur cet appareil."
    };
  }
}

export async function verifyMessagingBiometric(uid?: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const savedId = getSavedBiometricCredentialId(uid);
    if (!savedId) {
      return { ok: false, error: 'Aucune empreinte configurée.' };
    }

    const nativeBio = getNativeBiometricPlugin();
    if (nativeBio?.authenticate) {
      const authRes = await nativeBio.authenticate({
        title: 'Déverrouiller AUDIS Messagerie',
        subtitle: 'Utilisez votre empreinte digitale',
        negativeButtonText: 'Utiliser le code PIN'
      });
      if (authRes?.authenticated) {
        return { ok: true };
      }
      return { ok: false, error: 'Empreinte non reconnue.' };
    }

    const supported = await isPlatformBiometricAvailable();
    if (!supported) {
      return { ok: false, error: 'Capteur biométrique indisponible.' };
    }

    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            id: base64UrlToUint8Array(savedId),
            type: 'public-key'
          }
        ],
        userVerification: 'required',
        timeout: 60000
      }
    });

    if (!assertion) {
      return { ok: false, error: 'Vérification biométrique refusée.' };
    }
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Empreinte non reconnue ou annulée.'
    };
  }
}
