import React, { useState, useEffect } from 'react';
import { 
  ArrowLeft, 
  Bell, 
  Shield, 
  Palette, 
  Lock, 
  HardDrive, 
  Phone, 
  Globe, 
  Moon, 
  RotateCcw, 
  Check, 
  Search, 
  ChevronRight, 
  Download, 
  Trash2, 
  Sparkles, 
  Volume2, 
  Vibrate, 
  Eye, 
  FileText,
  User,
  Users,
  UserX,
  Ban,
  Fingerprint,
  Mail,
  AlertCircle
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MessagingSettingsState, ChatItem } from '../types';
import {
  db,
  collection,
  query,
  where,
  getDocs,
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  arrayRemove,
  serverTimestamp
} from '../firebase/firebase';
import { WORLD_LANGUAGES, searchWorldLanguages } from '../data/worldLanguages';
import {
  DEFAULT_MESSAGING_SETTINGS,
  getMessagingSettings,
  saveMessagingSettings,
  isPlatformBiometricAvailable,
  getSavedBiometricCredentialId,
  clearBiometricCredential,
  enrollMessagingBiometric
} from '../services/messagingPreferences';
import {
  saveLocalChatWallpaper,
  getLocalChatWallpaperUrl,
  clearLocalChatWallpaper
} from '../services/offlineMessagingCache';

export interface MessagingSettingsScreenProps {
  onBack: () => void;
}

export type SettingsCategory = 
  | 'hub'
  | 'notifications'
  | 'confidentialite'
  | 'apparence'
  | 'verrouillage'
  | 'stockage'
  | 'appels'
  | 'traduction'
  | 'silence';

export const MessagingSettingsScreen: React.FC<MessagingSettingsScreenProps> = ({ onBack }) => {
  const { currentUser, openAuthModal } = useAuth();
  const [activeCategory, setActiveCategory] = useState<SettingsCategory>('hub');

  const [settings, setSettings] = useState<MessagingSettingsState>(() => getMessagingSettings());
  const [localWallpaperPreview, setLocalWallpaperPreview] = useState<string | null>(null);
  const [wallpaperStatusText, setWallpaperStatusText] = useState<string | null>(null);
  const [biometricSupported, setBiometricSupported] = useState<boolean>(false);
  const [biometricLoading, setBiometricLoading] = useState<boolean>(false);
  const [biometricFeedback, setBiometricFeedback] = useState<string | null>(null);
  const [pinRecoveryNotice, setPinRecoveryNotice] = useState<string | null>(null);
  const [recoveredPin, setRecoveredPin] = useState<string | null>(null);

  const [savedToast, setSavedToast] = useState(false);
  const [backupLoading, setBackupLoading] = useState(false);
  const [cacheCleared, setCacheCleared] = useState(false);

  // Translation search & Contact-specific state
  const [langSearch, setLangSearch] = useState('');
  const [contactsList, setContactsList] = useState<ChatItem[]>([]);
  const [selectedContactForLang, setSelectedContactForLang] = useState<string>('');
  const [contactCustomLang, setContactCustomLang] = useState<string>('');

  // Blacklist state
  const [blacklistUsers, setBlacklistUsers] = useState<{ id: string; name: string; email?: string }[]>([]);
  const [loadingBlacklist, setLoadingBlacklist] = useState(false);

  const loadBlacklist = async () => {
    if (!currentUser) return;
    setLoadingBlacklist(true);
    try {
      const userDocRef = doc(db, 'users', currentUser.uid);
      const snap = await getDoc(userDocRef);
      let ids: string[] = [];
      if (snap.exists()) {
        const data = snap.data();
        ids = Array.isArray(data.blacklist) ? data.blacklist : [];
      }
      try {
        const local = JSON.parse(localStorage.getItem('audis_blacklist_contacts') || '[]');
        if (Array.isArray(local)) {
          ids = Array.from(new Set([...ids, ...local]));
        }
      } catch {}

      const results: { id: string; name: string; email?: string }[] = [];
      for (const targetId of ids) {
        try {
          const tSnap = await getDoc(doc(db, 'users', targetId));
          if (tSnap.exists()) {
            const tData = tSnap.data();
            results.push({
              id: targetId,
              name: tData.displayName || tData.name || 'Correspondant AUDIS',
              email: tData.email
            });
          } else {
            results.push({ id: targetId, name: `Contact (${targetId.slice(0, 6)}...)` });
          }
        } catch {
          results.push({ id: targetId, name: `Contact (${targetId.slice(0, 6)}...)` });
        }
      }
      setBlacklistUsers(results);
    } catch (err) {
      console.error('Error loading blacklist:', err);
    } finally {
      setLoadingBlacklist(false);
    }
  };

  const handleRemoveFromBlacklist = async (targetId: string) => {
    if (!currentUser) return;
    try {
      const userDocRef = doc(db, 'users', currentUser.uid);
      await updateDoc(userDocRef, {
        blacklist: arrayRemove(targetId)
      });
      try {
        const local = JSON.parse(localStorage.getItem('audis_blacklist_contacts') || '[]');
        const updated = local.filter((id: string) => id !== targetId);
        localStorage.setItem('audis_blacklist_contacts', JSON.stringify(updated));
      } catch {}

      setBlacklistUsers(prev => prev.filter(u => u.id !== targetId));
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } catch (err) {
      console.error('Error unblacklisting:', err);
    }
  };

  useEffect(() => {
    if (activeCategory === 'confidentialite') {
      loadBlacklist();
    }
  }, [activeCategory, currentUser]);

  // Load user's active chats for per-contact translation assignment
  useEffect(() => {
    if (!currentUser) return;
    async function loadContacts() {
      try {
        const chatsRef = collection(db, 'chats');
        const q = query(chatsRef, where('participants', 'array-contains', currentUser!.uid));
        const snap = await getDocs(q);
        const list: ChatItem[] = [];
        snap.forEach((d) => {
          const data = d.data();
          list.push({ id: d.id, ...data } as ChatItem);
        });
        setContactsList(list);
      } catch (err) {
        console.warn('Load contacts note:', err);
      }
    }
    loadContacts();
  }, [currentUser]);

  // Load saved per-contact language when contact changes
  useEffect(() => {
    if (selectedContactForLang) {
      const saved = localStorage.getItem(`audis_contact_lang_${selectedContactForLang}`) || '';
      setContactCustomLang(saved);
    }
  }, [selectedContactForLang]);

  // Load local wallpaper preview from IndexedDB/localStorage cache
  useEffect(() => {
    let active = true;
    if (!settings.globalWallpaper) {
      setLocalWallpaperPreview(null);
      return;
    }
    getLocalChatWallpaperUrl().then((url) => {
      if (active) {
        setLocalWallpaperPreview(url || (settings.globalWallpaper.startsWith('http') ? settings.globalWallpaper : null));
      }
    });
    return () => {
      active = false;
    };
  }, [settings.globalWallpaper]);

  // Check WebAuthn platform fingerprint support
  useEffect(() => {
    isPlatformBiometricAvailable().then(setBiometricSupported).catch(() => setBiometricSupported(false));
  }, []);

  // Sync to local storage & broadcast changes immediately app-wide
  const updateSetting = <K extends keyof MessagingSettingsState>(key: K, value: MessagingSettingsState[K]) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      saveMessagingSettings(next);
      return next;
    });

    if (currentUser?.uid && (key === 'passcodeEnabled' || key === 'passcodePin' || key === 'biometricLockEnabled')) {
      const payload: Record<string, any> = {};
      if (key === 'passcodeEnabled') payload.msgPasscodeEnabled = Boolean(value);
      if (key === 'passcodePin') payload.msgPasscodePin = String(value);
      if (key === 'biometricLockEnabled') payload.msgBiometricEnabled = Boolean(value);
      setDoc(doc(db, 'users', currentUser.uid), payload, { merge: true }).catch(() => {});
    }

    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1400);
  };

  const handleSaveContactLanguage = async (contactId: string, lang: string) => {
    if (!contactId) return;
    localStorage.setItem(`audis_contact_lang_${contactId}`, lang);
    setContactCustomLang(lang);
    try {
      if (currentUser) {
        const chatRef = doc(db, 'chats', contactId);
        await updateDoc(chatRef, {
          [`customLanguages.${currentUser.uid}`]: lang
        });
      }
    } catch (e) {
      console.warn('Chat lang save note:', e);
    }
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1400);
  };

  // Export full backup
  const handleExportBackup = async () => {
    if (!currentUser) return;
    setBackupLoading(true);
    try {
      const chatsRef = collection(db, 'chats');
      const q = query(chatsRef, where('participants', 'array-contains', currentUser.uid));
      const snap = await getDocs(q);

      const backupData: any = {
        app: 'AUDIS Messagerie',
        userId: currentUser.uid,
        userEmail: currentUser.email,
        exportedAt: new Date().toISOString(),
        chatsCount: snap.size,
        chats: []
      };

      for (const d of snap.docs) {
        backupData.chats.push({
          id: d.id,
          ...d.data()
        });
      }

      const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `AUDIS_Sauvegarde_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Backup error:', err);
    } finally {
      setBackupLoading(false);
    }
  };

  // Clear cache
  const handleClearCache = () => {
    try {
      sessionStorage.clear();
      setCacheCleared(true);
      setTimeout(() => setCacheCleared(false), 2000);
    } catch {}
  };

  // Reset all settings
  const handleResetAll = async () => {
    if (window.confirm('Voulez-vous réinitialiser tous les paramètres aux valeurs par défaut ?')) {
      setSettings(DEFAULT_MESSAGING_SETTINGS);
      saveMessagingSettings(DEFAULT_MESSAGING_SETTINGS);
      await clearLocalChatWallpaper().catch(() => {});
      clearBiometricCredential(currentUser?.uid);
      setLocalWallpaperPreview(null);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 1400);
    }
  };

  // Wallpaper Upload (Strictly Local Cache Only — zero Worker/R2 upload)
  const handleWallpaperUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const sentinel = await saveLocalChatWallpaper(file);
      const preview = await getLocalChatWallpaperUrl();
      setLocalWallpaperPreview(preview);
      updateSetting('globalWallpaper', sentinel);
      setWallpaperStatusText('Enregistré localement dans le cache de l\'application (hors-ligne inclus).');
    } catch (err) {
      console.warn('Local wallpaper save note:', err);
      setWallpaperStatusText('Impossible de sauvegarder cette image localement.');
    }
  };

  const handleRemoveWallpaper = async () => {
    await clearLocalChatWallpaper().catch(() => {});
    setLocalWallpaperPreview(null);
    setWallpaperStatusText(null);
    updateSetting('globalWallpaper', '');
  };

  const handleToggleBiometric = async (enabled: boolean) => {
    setBiometricFeedback(null);
    if (!enabled) {
      clearBiometricCredential(currentUser?.uid);
      updateSetting('biometricLockEnabled', false);
      return;
    }

    setBiometricLoading(true);
    try {
      const res = await enrollMessagingBiometric(
        currentUser?.uid || 'audis_local',
        currentUser?.email || currentUser?.displayName || 'Membre AUDIS'
      );
      if (res.ok) {
        updateSetting('biometricLockEnabled', true);
        setBiometricFeedback('Empreinte digitale enregistrée avec succès pour AUDIS Messagerie !');
      } else {
        setBiometricFeedback(res.error || "Impossible d'activer l'empreinte.");
        updateSetting('biometricLockEnabled', false);
      }
    } finally {
      setBiometricLoading(false);
    }
  };

  const handleRecoverPinByEmail = async () => {
    setPinRecoveryNotice(null);
    setRecoveredPin(null);

    if (!currentUser) {
      setPinRecoveryNotice('Connectez-vous à votre compte AUDIS pour récupérer ou réinitialiser votre code PIN par email.');
      openAuthModal('Connectez-vous pour récupérer votre code PIN de messagerie par email');
      return;
    }

    const email = currentUser.email || '';
    if (!email) {
      setPinRecoveryNotice("Aucune adresse email liée à ce compte. Connectez-vous avec un email ou Google.");
      openAuthModal('Connectez-vous avec votre email pour récupérer votre code PIN');
      return;
    }

    const newPin = Math.floor(1000 + Math.random() * 9000).toString();
    updateSetting('passcodeEnabled', true);
    updateSetting('passcodePin', newPin);
    setRecoveredPin(newPin);

    try {
      await setDoc(
        doc(db, 'users', currentUser.uid),
        {
          msgPasscodeEnabled: true,
          msgPasscodePin: newPin
        },
        { merge: true }
      );
      await addDoc(collection(db, 'user_notifications'), {
        recipientUid: currentUser.uid,
        senderId: currentUser.uid,
        senderName: 'Sécurité AUDIS',
        type: 'pin_recovery',
        body: `Votre nouveau code cadenas Messagerie AUDIS est : ${newPin}`,
        read: false,
        createdAt: serverTimestamp()
      });
    } catch {}

    const subject = encodeURIComponent('Votre nouveau code PIN Messagerie AUDIS');
    const body = encodeURIComponent(
      `Bonjour ${currentUser.displayName || ''},\n\nVoici votre nouveau code PIN de verrouillage de la messagerie AUDIS :\n\n${newPin}\n\nCordialement,\nAUDIS Sécurité`
    );
    const link = document.createElement('a');
    link.href = `mailto:${email}?subject=${subject}&body=${body}`;
    link.click();
  };

  const filteredLanguages = searchWorldLanguages(langSearch);
  const hasRegisteredBiometric = Boolean(
    settings.biometricLockEnabled && getSavedBiometricCredentialId(currentUser?.uid)
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col pb-24">
      {/* Top Header - Widen to touch mobile edges */}
      <header className="sticky top-0 z-30 bg-zinc-950/90 backdrop-blur-md border-b border-zinc-800 px-3 sm:px-4 py-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            if (activeCategory === 'hub') {
              onBack();
            } else {
              setActiveCategory('hub');
            }
          }}
          className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
        >
          <ArrowLeft size={16} />
          <span>{activeCategory === 'hub' ? 'Retour' : 'Catégories'}</span>
        </button>

        <div className="text-center">
          <h1 className="text-sm font-bold text-white">
            {activeCategory === 'hub' && 'Paramètres Messagerie'}
            {activeCategory === 'notifications' && 'Notifications & Alertes'}
            {activeCategory === 'confidentialite' && 'Confidentialité & Sécurité'}
            {activeCategory === 'apparence' && 'Apparence & Fonds d\'écran'}
            {activeCategory === 'verrouillage' && 'Verrouillage & Cadenas'}
            {activeCategory === 'stockage' && 'Stockage & Données'}
            {activeCategory === 'appels' && 'Appels Audio & Vidéo'}
            {activeCategory === 'traduction' && 'Traduction & Langues'}
            {activeCategory === 'silence' && 'Silences & Ne pas déranger'}
          </h1>
          <p className="text-[10px] text-zinc-400">AUDIS Messagerie</p>
        </div>

        <button
          type="button"
          onClick={handleResetAll}
          className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-rose-400 hover:text-rose-300 transition-colors cursor-pointer text-xs"
          title="Réinitialiser tout"
        >
          <RotateCcw size={15} />
        </button>
      </header>

      {/* Floating Save Notification Toast */}
      {savedToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-2xl bg-emerald-500 text-zinc-950 text-xs font-bold shadow-xl flex items-center gap-1.5 animate-in fade-in">
          <Check size={14} />
          <span>Paramètre enregistré avec succès</span>
        </div>
      )}

      {/* Main Container: Widened, touches mobile edges */}
      <main className="w-full max-w-4xl mx-auto px-2 sm:px-4 py-3 sm:py-4 space-y-4">
        {/* =========================================================================
            CATEGORY HUB VIEW (8 Thematic Cards)
           ========================================================================= */}
        {activeCategory === 'hub' ? (
          <div className="space-y-4">
            <div className="px-1">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Catégories de configuration
              </h2>
              <p className="text-[11px] text-zinc-500">
                Sélectionnez un thème pour ajuster vos préférences
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                { id: 'notifications', title: 'Notifications & Alertes', desc: 'Sons, vibrations, alertes directes et groupes', icon: Bell, color: 'text-amber-400 bg-amber-500/10 border-amber-500/20' },
                { id: 'confidentialite', title: 'Confidentialité & Sécurité', desc: 'Statut en ligne, vu à, photos, accusés de lecture', icon: Shield, color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' },
                { id: 'apparence', title: 'Apparence & Fonds d\'écran', desc: 'Thème, fonds de discussion, taille de police', icon: Palette, color: 'text-purple-400 bg-purple-500/10 border-purple-500/20' },
                { id: 'verrouillage', title: 'Verrouillage & Cadenas', desc: 'Code PIN à 4 chiffres, verrouillage immédiat', icon: Lock, color: 'text-rose-400 bg-rose-500/10 border-rose-500/20' },
                { id: 'stockage', title: 'Stockage & Données', desc: 'Téléchargement auto, sauvegarde, libération de cache', icon: HardDrive, color: 'text-blue-400 bg-blue-500/10 border-blue-500/20' },
                { id: 'appels', title: 'Appels Audio & Vidéo', desc: 'Filtres de voix HD, économiseur de données', icon: Phone, color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20' },
                { id: 'traduction', title: 'Traduction & Langues', desc: 'Traduction mondiale et par correspondant', icon: Globe, color: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20' },
                { id: 'silence', title: 'Silences & Ne pas déranger', desc: 'Plages horaires calmes et mode discret', icon: Moon, color: 'text-zinc-300 bg-zinc-800 border-zinc-700' }
              ].map((cat) => {
                const IconComponent = cat.icon;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id as SettingsCategory)}
                    className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 hover:border-zinc-700 hover:bg-zinc-850 transition-all flex items-center justify-between text-left cursor-pointer group shadow-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${cat.color} group-hover:scale-105 transition-transform`}>
                        <IconComponent size={20} />
                      </div>
                      <div className="min-w-0">
                        <span className="font-bold text-xs text-white block truncate group-hover:text-blue-400 transition-colors">
                          {cat.title}
                        </span>
                        <span className="text-[11px] text-zinc-400 block truncate mt-0.5">
                          {cat.desc}
                        </span>
                      </div>
                    </div>
                    <ChevronRight size={17} className="text-zinc-600 group-hover:text-zinc-300 group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* =========================================================================
            SUBPAGE 1: NOTIFICATIONS & ALERTES
           ========================================================================= */}
        {activeCategory === 'notifications' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800/80 overflow-hidden text-xs">
              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Notifications discussions directes</span>
                  <span className="text-[11px] text-zinc-400">Recevoir les alertes pour les messages privés</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.notifyDirect}
                  onChange={(e) => updateSetting('notifyDirect', e.target.checked)}
                  className="w-5 h-5 accent-blue-600 rounded cursor-pointer"
                />
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Notifications pour groupes</span>
                  <span className="text-[11px] text-zinc-400">Alertes lors des discussions d&apos;équipe</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.notifyGroups}
                  onChange={(e) => updateSetting('notifyGroups', e.target.checked)}
                  className="w-5 h-5 accent-blue-600 rounded cursor-pointer"
                />
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Sonnerie des messages</span>
                  <span className="text-[11px] text-zinc-400">Tonalité d&apos;alerte à l&apos;arrivée d&apos;un message</span>
                </div>
                <select
                  value={settings.notificationSound}
                  onChange={(e) => updateSetting('notificationSound', e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                >
                  <option value="audis_chime">Carillon AUDIS</option>
                  <option value="discret">Bip discret</option>
                  <option value="officiel">Alerte Pro</option>
                  <option value="aucun">Aucun son</option>
                </select>
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Vibration</span>
                  <span className="text-[11px] text-zinc-400">Activer le vibreur lors des réceptions</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.vibrationEnabled}
                  onChange={(e) => updateSetting('vibrationEnabled', e.target.checked)}
                  className="w-5 h-5 accent-blue-600 rounded cursor-pointer"
                />
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Rythme de vibration</span>
                  <span className="text-[11px] text-zinc-400">Intensité et durée de la vibration</span>
                </div>
                <select
                  value={settings.vibrationType}
                  onChange={(e) => updateSetting('vibrationType', e.target.value as any)}
                  className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                >
                  <option value="court">Courte</option>
                  <option value="defaut">Par défaut</option>
                  <option value="long">Longue</option>
                </select>
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Aperçu du texte</span>
                  <span className="text-[11px] text-zinc-400">Afficher le texte du message dans la notification</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.messagePreviewEnabled}
                  onChange={(e) => updateSetting('messagePreviewEnabled', e.target.checked)}
                  className="w-5 h-5 accent-blue-600 rounded cursor-pointer"
                />
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Badge de messages non lus</span>
                  <span className="text-[11px] text-zinc-400">Pastille rouge du nombre de messages</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.badgeCountEnabled}
                  onChange={(e) => updateSetting('badgeCountEnabled', e.target.checked)}
                  className="w-5 h-5 accent-blue-600 rounded cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            SUBPAGE 2: CONFIDENTIALITÉ & SÉCURITÉ
           ========================================================================= */}
        {activeCategory === 'confidentialite' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800/80 overflow-hidden text-xs">
              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Qui peut voir ma photo de profil</span>
                  <span className="text-[11px] text-zinc-400">Visibilité de votre photo</span>
                </div>
                <select
                  value={settings.whoCanSeePhoto}
                  onChange={(e) => updateSetting('whoCanSeePhoto', e.target.value as any)}
                  className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                >
                  <option value="all">Tout le monde</option>
                  <option value="contacts">Mes correspondants</option>
                  <option value="nobody">Personne</option>
                </select>
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Qui peut voir mes statuts</span>
                  <span className="text-[11px] text-zinc-400">Accès à vos publications 24h</span>
                </div>
                <select
                  value={settings.whoCanSeeStatus}
                  onChange={(e) => updateSetting('whoCanSeeStatus', e.target.value as any)}
                  className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                >
                  <option value="all">Tout le monde</option>
                  <option value="contacts">Mes correspondants</option>
                  <option value="nobody">Personne</option>
                </select>
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Présence &quot;En ligne&quot;</span>
                  <span className="text-[11px] text-zinc-400">Afficher quand vous êtes actif sur l&apos;application</span>
                </div>
                <select
                  value={settings.whoCanSeeOnline}
                  onChange={(e) => updateSetting('whoCanSeeOnline', e.target.value as any)}
                  className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                >
                  <option value="all">Tout le monde</option>
                  <option value="contacts">Mes correspondants</option>
                  <option value="nobody">Personne</option>
                </select>
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Dernière présence (&quot;Vu à...&quot;)</span>
                  <span className="text-[11px] text-zinc-400">Afficher l&apos;heure de dernière connexion</span>
                </div>
                <select
                  value={settings.whoCanSeeLastSeen}
                  onChange={(e) => updateSetting('whoCanSeeLastSeen', e.target.value as any)}
                  className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                >
                  <option value="contacts">Mes correspondants</option>
                  <option value="all">Tout le monde</option>
                  <option value="nobody">Personne</option>
                </select>
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Accusés de lecture (2 V verts)</span>
                  <span className="text-[11px] text-zinc-400">1 V gris = envoyé, 2 V gris = remis, 2 V verts = lu</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.readReceiptsEnabled}
                  onChange={(e) => updateSetting('readReceiptsEnabled', e.target.checked)}
                  className="w-5 h-5 accent-blue-600 rounded cursor-pointer"
                />
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Badge PRO vérifié</span>
                  <span className="text-[11px] text-zinc-400">Afficher votre écusson bleu PRO à côté de votre nom</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.showProBadgeBesideName}
                  onChange={(e) => updateSetting('showProBadgeBesideName', e.target.checked)}
                  className="w-5 h-5 accent-blue-600 rounded cursor-pointer"
                />
              </div>
            </div>

            {/* SECTION: Liste Noire (Blacklist) */}
            <div className="space-y-2 mt-4">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold text-red-400 uppercase tracking-wider flex items-center gap-1.5">
                  <UserX size={14} /> Liste Noire & Contacts Bloqués ({blacklistUsers.length})
                </span>
                <button
                  type="button"
                  onClick={loadBlacklist}
                  disabled={loadingBlacklist}
                  className="text-[11px] text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  {loadingBlacklist ? 'Chargement...' : 'Actualiser'}
                </button>
              </div>

              <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800/80 overflow-hidden text-xs">
                {blacklistUsers.length === 0 ? (
                  <div className="p-6 text-center text-zinc-500 space-y-1">
                    <Shield size={24} className="mx-auto text-zinc-600 mb-2" />
                    <p className="font-semibold text-zinc-400">Aucun contact dans la liste noire</p>
                    <p className="text-[10px] text-zinc-500">
                      Vous pouvez bloquer ou ajouter un correspondant à la liste noire depuis le menu de discussion (3 points).
                    </p>
                  </div>
                ) : (
                  blacklistUsers.map((user) => (
                    <div key={user.id} className="p-3.5 flex items-center justify-between hover:bg-zinc-850/50 transition-colors">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-red-950/60 border border-red-800/50 flex items-center justify-center text-red-400 text-xs font-bold shrink-0">
                          {user.name.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <span className="font-semibold text-white block truncate">{user.name}</span>
                          <span className="text-[10px] text-zinc-500 block truncate">
                            {user.email || `ID: ${user.id.slice(0, 10)}...`}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveFromBlacklist(user.id)}
                        className="px-3 py-1.5 rounded-xl bg-red-950/40 hover:bg-red-900/60 border border-red-850 text-red-400 hover:text-red-300 text-xs font-bold transition-all cursor-pointer shrink-0"
                      >
                        Débloquer
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            SUBPAGE 3: APPARENCE & FONDS D'ÉCRAN
           ========================================================================= */}
        {activeCategory === 'apparence' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800/80 overflow-hidden text-xs">
              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Taille de police des messages</span>
                  <span className="text-[11px] text-zinc-400">Ajuste le texte dans les bulles de discussion</span>
                </div>
                <select
                  value={settings.fontSize}
                  onChange={(e) => updateSetting('fontSize', e.target.value as any)}
                  className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                >
                  <option value="small">Petite</option>
                  <option value="medium">Moyenne (Recommandée)</option>
                  <option value="large">Grande</option>
                </select>
              </div>

              <div className="p-3.5 space-y-3">
                <div>
                  <span className="font-semibold text-white block">Fond d&apos;écran par défaut des discussions</span>
                  <span className="text-[11px] text-zinc-400">
                    Enregistré uniquement dans le cache local de l&apos;appareil (aucun envoi serveur, reste actif même si l&apos;image est supprimée de la galerie)
                  </span>
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                  <label className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs cursor-pointer flex items-center gap-1.5 shadow-md">
                    <Palette size={14} />
                    <span>Choisir une image</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleWallpaperUpload}
                      className="hidden"
                    />
                  </label>

                  {settings.globalWallpaper && (
                    <button
                      type="button"
                      onClick={handleRemoveWallpaper}
                      className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs cursor-pointer"
                    >
                      Supprimer le fond
                    </button>
                  )}
                </div>

                {wallpaperStatusText && (
                  <p className="text-[11px] text-emerald-400 font-semibold">{wallpaperStatusText}</p>
                )}

                {localWallpaperPreview && (
                  <div className="w-28 h-20 rounded-xl overflow-hidden border border-zinc-700 shadow">
                    <img src={localWallpaperPreview} alt="Fond actuel" className="w-full h-full object-cover" />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            SUBPAGE 4: VERROUILLAGE & CADENAS (CODE PIN + EMPREINTE DIGITALE)
           ========================================================================= */}
        {activeCategory === 'verrouillage' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800/80 overflow-hidden text-xs">
              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Verrouillage par code PIN</span>
                  <span className="text-[11px] text-zinc-400">Exige un code à 4 chiffres à l&apos;ouverture de l&apos;espace Messagerie</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.passcodeEnabled}
                  onChange={(e) => updateSetting('passcodeEnabled', e.target.checked)}
                  className="w-5 h-5 accent-blue-600 rounded cursor-pointer"
                />
              </div>

              {settings.passcodeEnabled && (
                <>
                  <div className="p-3.5 flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-white block">Code PIN (4 chiffres)</span>
                      <span className="text-[11px] text-zinc-400">Code secret de déverrouillage</span>
                    </div>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={settings.passcodePin}
                      onChange={(e) => {
                        const clean = e.target.value.replace(/\D/g, '').slice(0, 4);
                        updateSetting('passcodePin', clean);
                      }}
                      className="w-24 px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-center font-mono text-sm tracking-widest text-white"
                    />
                  </div>

                  {/* Empreinte digitale (WebAuthn Device Biometrics) */}
                  <div className="p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0">
                        <Fingerprint size={17} />
                      </div>
                      <div className="min-w-0">
                        <span className="font-semibold text-white block">
                          Empreinte digitale / Biométrie de l&apos;appareil
                        </span>
                        <span className="text-[11px] text-zinc-400 block">
                          {biometricSupported
                            ? hasRegisteredBiometric
                              ? 'Empreinte configurée — déverrouillage instantané activé'
                              : 'Utiliser le capteur d\'empreinte du téléphone ou PC'
                            : 'Capteur biométrique matériel non détecté sur ce navigateur'}
                        </span>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      disabled={biometricLoading}
                      checked={Boolean(settings.biometricLockEnabled)}
                      onChange={(e) => handleToggleBiometric(e.target.checked)}
                      className="w-5 h-5 accent-blue-600 rounded cursor-pointer shrink-0"
                    />
                  </div>

                  {biometricFeedback && (
                    <div className="px-3.5 py-2.5 bg-zinc-950/60 text-[11px] text-amber-300 font-semibold flex items-center gap-2">
                      <AlertCircle size={14} className="shrink-0" />
                      <span>{biometricFeedback}</span>
                    </div>
                  )}

                  {/* Code oublié ? Récupérer par email (connexion requise) */}
                  <div className="p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-white block">Code oublié ?</span>
                        <span className="text-[11px] text-zinc-400">
                          Génère un nouveau PIN sécurisé et l&apos;envoie à votre email (connexion requise)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleRecoverPinByEmail}
                        className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Mail size={13} />
                        <span>Récupérer</span>
                      </button>
                    </div>

                    {pinRecoveryNotice && (
                      <p className="text-[11px] text-amber-300 font-semibold">{pinRecoveryNotice}</p>
                    )}

                    {recoveredPin && (
                      <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px]">
                        Nouveau PIN généré et synchronisé : <strong className="font-mono text-white text-sm">{recoveredPin}</strong> ({currentUser?.email})
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* =========================================================================
            SUBPAGE 5: STOCKAGE & DONNÉES
           ========================================================================= */}
        {activeCategory === 'stockage' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800/80 overflow-hidden text-xs">
              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Téléchargement auto des photos</span>
                  <span className="text-[11px] text-zinc-400">Mode de connexion pour le préchargement</span>
                </div>
                <select
                  value={settings.autoDownloadImages}
                  onChange={(e) => updateSetting('autoDownloadImages', e.target.value as any)}
                  className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                >
                  <option value="wifi_cellular">Wi-Fi et Réseau cellulaire</option>
                  <option value="wifi">Wi-Fi uniquement</option>
                  <option value="never">Jamais (Manuel)</option>
                </select>
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Téléchargement auto des vidéos</span>
                  <span className="text-[11px] text-zinc-400">Évite la surconsommation de forfait</span>
                </div>
                <select
                  value={settings.autoDownloadVideos}
                  onChange={(e) => updateSetting('autoDownloadVideos', e.target.value as any)}
                  className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                >
                  <option value="wifi">Wi-Fi uniquement</option>
                  <option value="wifi_cellular">Wi-Fi et Cellulaire</option>
                  <option value="never">Jamais (Manuel)</option>
                </select>
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Téléchargement auto des audios</span>
                  <span className="text-[11px] text-zinc-400">Contrôle des notes vocales reçues</span>
                </div>
                <select
                  value={settings.autoDownloadAudio}
                  onChange={(e) => updateSetting('autoDownloadAudio', e.target.value as any)}
                  className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                >
                  <option value="wifi_cellular">Wi-Fi et Réseau cellulaire</option>
                  <option value="wifi">Wi-Fi uniquement</option>
                  <option value="never">Jamais (Manuel)</option>
                </select>
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Qualité d&apos;envoi des photos</span>
                  <span className="text-[11px] text-zinc-400">Haute fidélité ou compression rapide</span>
                </div>
                <select
                  value={settings.uploadImageQuality}
                  onChange={(e) => updateSetting('uploadImageQuality', e.target.value as any)}
                  className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                >
                  <option value="high">Qualité HD maximale</option>
                  <option value="standard">Standard (Économique)</option>
                </select>
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Sauvegarde intégrale</span>
                  <span className="text-[11px] text-zinc-400">Exporter vos conversations et fichiers</span>
                </div>
                <button
                  type="button"
                  onClick={handleExportBackup}
                  disabled={backupLoading}
                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <Download size={13} />
                  <span>{backupLoading ? 'Sauvegarde...' : 'Exporter'}</span>
                </button>
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Libérer l&apos;espace cache</span>
                  <span className="text-[11px] text-zinc-400">Supprimer les fichiers temporaires locaux</span>
                </div>
                <button
                  type="button"
                  onClick={handleClearCache}
                  className="px-3.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 size={13} />
                  <span>{cacheCleared ? 'Nettoyé !' : 'Vider le cache'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            SUBPAGE 6: APPELS AUDIO & VIDÉO
           ========================================================================= */}
        {activeCategory === 'appels' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800/80 overflow-hidden text-xs">
              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Recevoir des appels</span>
                  <span className="text-[11px] text-zinc-400">Autoriser les correspondants à vous appeler</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.acceptCalls}
                  onChange={(e) => updateSetting('acceptCalls', e.target.checked)}
                  className="w-5 h-5 accent-blue-600 rounded cursor-pointer"
                />
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Économiseur de données pour appels</span>
                  <span className="text-[11px] text-zinc-400">Réduit le débit sur réseau cellulaire</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.dataSaverCalls}
                  onChange={(e) => updateSetting('dataSaverCalls', e.target.checked)}
                  className="w-5 h-5 accent-blue-600 rounded cursor-pointer"
                />
              </div>

              <div className="p-3.5 space-y-1">
                <span className="font-semibold text-white block">Filtres de voix HD</span>
                <span className="text-[11px] text-zinc-400 block">
                  3 technologies actives en permanence : réduction de bruit ambiant, suppression d&apos;écho et contrôle automatique de gain audio.
                </span>
                <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-bold">
                  ✓ Actif sur tous les appels
                </span>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            SUBPAGE 7: TRADUCTION DU MONDE ENTIER & PAR CORRESPONDANT
           ========================================================================= */}
        {activeCategory === 'traduction' && (
          <div className="space-y-4">
            {/* 1. Global Default Language */}
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-3 text-xs">
              <div>
                <span className="font-semibold text-white block">Langue de traduction générale</span>
                <span className="text-[11px] text-zinc-400">Langue cible par défaut pour traduire les messages reçus</span>
              </div>

              {/* Search language input */}
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={langSearch}
                  onChange={(e) => setLangSearch(e.target.value)}
                  placeholder="Rechercher une langue du monde (ex: Swahili, Anglais...)"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Language Chips */}
              <div className="flex flex-wrap gap-1.5 max-h-56 overflow-y-auto pt-1">
                {filteredLanguages.map((lang) => {
                  const displayLabel = `${lang.nativeName} (${lang.label})`;
                  const isSelected =
                    settings.defaultTranslateLang === displayLabel ||
                    settings.defaultTranslateLang === lang.label ||
                    settings.defaultTranslateLang === lang.nativeName;
                  return (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => updateSetting('defaultTranslateLang', displayLabel)}
                      className={`px-3 py-1 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                        isSelected 
                          ? 'bg-blue-600 text-white shadow-md' 
                          : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300'
                      }`}
                    >
                      {lang.nativeName} · {lang.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Contact-specific translation assignment */}
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 p-4 space-y-3 text-xs">
              <div>
                <span className="font-semibold text-white block">Traduire par correspondant spécifique</span>
                <span className="text-[11px] text-zinc-400">
                  Assignez une langue sur mesure à un contact en particulier (ex: Swahili pour tel vendeur, Anglais pour tel étudiant)
                </span>
              </div>

              {contactsList.length === 0 ? (
                <p className="text-zinc-500 text-[11px] italic">
                  Aucune conversation trouvée pour assigner une langue spécifique.
                </p>
              ) : (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className="text-[11px] text-zinc-400 block mb-1">Sélectionner un correspondant :</label>
                    <select
                      value={selectedContactForLang}
                      onChange={(e) => setSelectedContactForLang(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200"
                    >
                      <option value="">-- Choisir un correspondant --</option>
                      {contactsList.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name || 'Correspondant AUDIS'}
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedContactForLang && (
                    <div className="space-y-2 pt-2 border-t border-zinc-800">
                      <label className="text-[11px] text-zinc-400 block">Langue attribuée à ce correspondant :</label>
                      <select
                        value={contactCustomLang}
                        onChange={(e) => handleSaveContactLanguage(selectedContactForLang, e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-blue-500/50 text-xs text-white font-bold"
                      >
                        <option value="">(Langue par défaut générale)</option>
                        {WORLD_LANGUAGES.map((l) => (
                          <option key={l.code} value={`${l.nativeName} (${l.label})`}>
                            {l.nativeName} — {l.frenchName} ({l.englishName})
                          </option>
                        ))}
                      </select>

                      {contactCustomLang && (
                        <p className="text-[11px] text-emerald-400 font-semibold">
                          ✓ Les messages de ce correspondant seront traduits en {contactCustomLang}.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* =========================================================================
            SUBPAGE 8: SILENCES & NE PAS DÉRANGER
           ========================================================================= */}
        {activeCategory === 'silence' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800/80 overflow-hidden text-xs">
              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Mode &quot;Ne pas déranger&quot;</span>
                  <span className="text-[11px] text-zinc-400">Coupe toutes les notifications et sons immédiatement</span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.doNotDisturb}
                  onChange={(e) => updateSetting('doNotDisturb', e.target.checked)}
                  className="w-5 h-5 accent-blue-600 rounded cursor-pointer"
                />
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Heure de début du silence</span>
                  <span className="text-[11px] text-zinc-400">Passage automatique en mode silencieux le soir</span>
                </div>
                <input
                  type="time"
                  value={settings.silenceStart}
                  onChange={(e) => updateSetting('silenceStart', e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                />
              </div>

              <div className="p-3.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-white block">Heure de fin du silence</span>
                  <span className="text-[11px] text-zinc-400">Rétablissement automatique des alertes le matin</span>
                </div>
                <input
                  type="time"
                  value={settings.silenceEnd}
                  onChange={(e) => updateSetting('silenceEnd', e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white"
                />
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default MessagingSettingsScreen;
