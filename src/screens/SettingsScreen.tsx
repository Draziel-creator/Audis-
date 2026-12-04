import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  User, 
  Shield, 
  Palette, 
  Globe, 
  Bell, 
  HelpCircle, 
  LogOut, 
  ChevronRight, 
  Check, 
  Lock, 
  FileText, 
  MessageSquare, 
  AlertTriangle, 
  Volume2, 
  CheckCircle2, 
  Sparkles,
  Info,
  ChevronDown,
  GraduationCap,
  Building2,
  ArrowRight,
  ArrowLeft,
  Store,
  Briefcase,
  ShieldCheck,
  AlertCircle,
  X,
  Smartphone,
  Link2,
  Plus,
  Pencil,
  Trash2,
  Search,
  Mail
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme, getRelativeLuminance } from '../context/ThemeContext';
import { checkRealInternetConnection, OFFLINE_ERROR_MESSAGE } from '../utils/network';
import { ThemeType, UserAccountType, UserProfileLink, SubscriptionRecord } from '../types';
import { WORLD_UNIVERSITIES, WORLD_CITIES, PRO_BUSINESS_CATEGORIES } from '../data/universities';
import { WORLD_LANGUAGES, searchWorldLanguages, findWorldLanguage } from '../data/worldLanguages';
import { searchWorldCountries, validateWorldCountryInput } from '../utils/worldCountries';
import CustomColorPickerModal from '../components/CustomColorPickerModal';
import LegalPagesModal, { LegalPageId } from '../components/LegalPagesModal';
import AutocompleteSelect from '../components/AutocompleteSelect';
import { 
  getNotificationSettings, 
  saveNotificationSettings, 
  showRichNotification, 
  requestNotificationPermission,
  type NotificationSettings 
} from '../services/notificationService';
import { isProfessionalAccount } from '../services/ambassadorService';
import { subscribeToUserSubscription, hasActiveLivePro } from '../services/subscriptionService';
import {
  MAX_PROFILE_LINKS,
  normalizeAndValidateProfileUrl,
  sanitizeProfileLinks,
} from '../utils/profileLinks';

interface SettingsScreenProps {
  onBack?: () => void;
  onOpenProfile: () => void;
  onOpenMessagingSettings?: () => void;
}

const UNIVERSITY_OPTIONS = WORLD_UNIVERSITIES.map(u => `${u.name} — ${u.city} (${u.country})`);
const CITY_OPTIONS = WORLD_CITIES;

const AUDIS_COMMUNITY_RULES = [
  "1. RÈGLE N°1 - SÉCURITÉ DES DISCUSSIONS : AUDIS ne touche pas à l'argent et toutes les transactions financières entre acheteurs et vendeurs ne concernent pas AUDIS. Cependant, toutes vos discussions doivent obligatoirement se passer UNIQUEMENT dans la messagerie AUDIS et nulle part ailleurs. Si vous discutez en dehors d'AUDIS et que vous êtes victime d'une arnaque, AUDIS ne disposera d'aucune preuve et ne pourra pas vous aider ni sanctionner le fraudeur.",
  "2. Intégrité Académique & Tutorat : L'aide aux devoirs doit consister en un accompagnement ou tutorat d'apprentissage. Toute tentative de fraude académique flagrante est strictement sanctionnée.",
  "3. Authenticité des Profils : Tout prestataire ou commerçant doit fournir des informations exactes et vérifiables sur son statut universitaire ou son activité commerciale.",
  "4. Devises & Transparence Tarifaire : Les prix sont indiqués clairement dans les devises autorisées, sans frais cachés ni surenchère imprévue après accord.",
  "5. Sécurité des Transactions & Lieux Publics : Pour toute transaction physique, privilégiez les lieux publics et fréquentés (campus, bibliothèques, centres d'affaires, points de retrait officiels).",
  "6. Respect Strict des Délais : Pour la saisie, l'impression, le développement technique ou la livraison, les délais mutuellement convenus doivent être scrupuleusement honorés.",
  "7. Qualité & Conformité des Travaux : Les documents, travaux académiques et produits vendus doivent respecter rigoureusement les normes de qualité convenues lors de la commande.",
  "8. Confidentialité des Fichiers & Données : Interdiction formelle de diffuser, copier ou revendre les travaux académiques, documents personnels ou clés de tiers sans autorisation explicite.",
  "9. Matériel Informatique & Intégrité Système : Lors de réparations ou de configurations d'ordinateurs ou téléphones, interdiction absolue d'accéder aux données privées sans consentement préalable.",
  "10. Produits Autorisés Uniquement : Vente exclusive d'articles licites (fournitures, matériel, ordinateurs, livres, vêtements, créations). Armes, drogues, substances et contrefaçons sont formellement bannies.",
  "11. Transparence sur l'État du Matériel : Pour les matériels et téléphones d'occasion, tous les défauts éventuels (rayures, usure, autonomie batterie) doivent être signalés à l'avance.",
  "12. Preuve & Responsabilité Financière : AUDIS ne touche pas à l'argent et les transactions financières ne concernent pas AUDIS. Gardez tous vos accords écrits, photos et preuves dans la messagerie AUDIS uniquement afin que l'équipe puisse enquêter et suspendre tout fraudeur en cas de litige.",
  "13. Courtoisie & Respect Mutuel : La messagerie interne AUDIS doit demeurer bienveillante et cordiale. Toute insulte, harcèlement ou discrimination entraîne une exclusion définitive immédiate.",
  "14. Médiation & Résolution des Litiges : En cas de désaccord ou de retard, les utilisateurs peuvent solliciter la médiation de l'équipe de support AUDIS pour un arbitrage impartial.",
  "15. Protection des Identifiants & Paiements : Ne divulguez jamais vos mots de passe, codes de sécurité Mobile Money ou coordonnées bancaires sur la messagerie.",
  "16. Unicité du Compte : Chaque utilisateur ne peut posséder qu'un seul compte personnel actif associé à son identité réelle.",
  "17. Signalement Communautaire : Tout utilisateur a le devoir civique de signaler une annonce suspecte, frauduleuse ou contraire à la présente charte.",
  "18. Garantie du Vendeur & Service Après-Vente : Le vendeur ou prestataire garantit la conformité de son bien ou service pendant au moins 48 heures après la remise.",
  "19. Mise à Jour de Disponibilité : Mettez vos annonces en pause ou en statut 'Terminé' dès que le stock est épuisé ou que votre planning de prestations est complet.",
  "20. Statut Professionnel & Engagements Commerciaux : Les comptes 'Commerçant & Pro' s'engagent à délivrer des produits conformes et un service client de premier ordre.",
  "21. Esprit Communautaire & Solidarité Internationale : L'entraide, le progrès partagé et la confiance mutuelle constituent la raison d'être fondamentale de la plateforme AUDIS."
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ onOpenProfile, onOpenMessagingSettings }) => {
  const { currentUser, userProfile, logOut, updateProfileInfo, openAuthModal } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const { theme, setTheme, customColor, setCustomColor } = useTheme();

  // Real Pro subscription check for Badge de Certification AUDIS
  const [userSub, setUserSub] = useState<SubscriptionRecord | null>(null);
  useEffect(() => {
    if (!currentUser?.uid) {
      setUserSub(null);
      return;
    }
    const unsub = subscribeToUserSubscription(currentUser.uid, setUserSub);
    return () => unsub();
  }, [currentUser?.uid]);

  const hasRealProBadge = Boolean(
    currentUser &&
      (userProfile?.isPro || userProfile?.isPremium || hasActiveLivePro(userSub, userProfile))
  );

  // Custom Color Modal ("Coutume")
  const [isCustomColorOpen, setIsCustomColorOpen] = useState(false);

  // Fullscreen Legal Pages Modal
  const [legalModalPage, setLegalModalPage] = useState<LegalPageId | null>(null);

  // World Language Search
  const [langSearch, setLangSearch] = useState('');

  // Edit Profile form state
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [university, setUniversity] = useState(userProfile?.university || userProfile?.campus || UNIVERSITY_OPTIONS[0]);
  const [faculty, setFaculty] = useState(userProfile?.faculty || 'Sciences & Économie');
  const [businessName, setBusinessName] = useState(userProfile?.businessName || '');
  const [businessCategory, setBusinessCategory] = useState(userProfile?.businessCategory || PRO_BUSINESS_CATEGORIES[0]);
  const [bio, setBio] = useState(userProfile?.bio || '');
  const [countryInput, setCountryInput] = useState(userProfile?.country || '');
  const [countryFocused, setCountryFocused] = useState(false);
  const [countryError, setCountryError] = useState<string | null>(null);
  const [countrySuggestion, setCountrySuggestion] = useState<string | null>(null);
  const [city, setCity] = useState(userProfile?.city || '');
  const [moneyNumber, setMoneyNumber] = useState(userProfile?.moneyNumber || '');
  const [savingMoneyNumber, setSavingMoneyNumber] = useState(false);
  const [moneyNumberSavedToast, setMoneyNumberSavedToast] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSavedToast, setProfileSavedToast] = useState(false);

  // Mes liens (up to 5 links) state
  const [isEditingLinks, setIsEditingLinks] = useState(false);
  const [profileLinks, setProfileLinks] = useState<UserProfileLink[]>(() =>
    sanitizeProfileLinks(userProfile?.links)
  );
  const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  const [linkTitleInput, setLinkTitleInput] = useState('');
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [savingLinks, setSavingLinks] = useState(false);
  const [linksSavedToast, setLinksSavedToast] = useState(false);

  useEffect(() => {
    setProfileLinks(sanitizeProfileLinks(userProfile?.links));
  }, [userProfile?.links]);

  const handleResetLinkForm = () => {
    setEditingLinkId(null);
    setLinkTitleInput('');
    setLinkUrlInput('');
    setLinkError(null);
  };

  const handleStartEditLink = (item: UserProfileLink) => {
    setEditingLinkId(item.id);
    setLinkTitleInput(item.title);
    setLinkUrlInput(item.url);
    setLinkError(null);
  };

  const handleSaveLinkItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setLinkError(null);

    const cleanTitle = linkTitleInput.trim().slice(0, 48);
    if (!cleanTitle) {
      setLinkError('Entre un titre pour ce lien');
      return;
    }

    const urlCheck = normalizeAndValidateProfileUrl(linkUrlInput);
    if (!urlCheck.valid || !urlCheck.url) {
      setLinkError('Lien invalide, vérifie');
      return;
    }

    let nextLinks: UserProfileLink[];
    if (editingLinkId) {
      nextLinks = profileLinks.map((item) =>
        item.id === editingLinkId
          ? { ...item, title: cleanTitle, url: urlCheck.url }
          : item
      );
    } else {
      if (profileLinks.length >= MAX_PROFILE_LINKS) {
        setLinkError(`Maximum ${MAX_PROFILE_LINKS} liens autorisés`);
        return;
      }
      nextLinks = [
        ...profileLinks,
        {
          id: `link_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title: cleanTitle,
          url: urlCheck.url,
        },
      ];
    }

    setSavingLinks(true);
    try {
      await updateProfileInfo({ links: nextLinks });
      setProfileLinks(nextLinks);
      handleResetLinkForm();
      setLinksSavedToast(true);
      setTimeout(() => setLinksSavedToast(false), 2200);
    } catch (err) {
      console.error('Error saving profile link:', err);
      setLinkError('Erreur lors de la sauvegarde');
    } finally {
      setSavingLinks(false);
    }
  };

  const handleDeleteLinkItem = async (linkId: string) => {
    const nextLinks = profileLinks.filter((item) => item.id !== linkId);
    setSavingLinks(true);
    setLinkError(null);
    try {
      await updateProfileInfo({ links: nextLinks });
      setProfileLinks(nextLinks);
      if (editingLinkId === linkId) {
        handleResetLinkForm();
      }
      setLinksSavedToast(true);
      setTimeout(() => setLinksSavedToast(false), 2200);
    } catch (err) {
      console.error('Error deleting profile link:', err);
      setLinkError('Erreur lors de la suppression');
    } finally {
      setSavingLinks(false);
    }
  };

  const handleSaveMoneyNumber = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!moneyNumber.trim()) return;
    setSavingMoneyNumber(true);
    try {
      await updateProfileInfo({ moneyNumber: moneyNumber.trim() });
      setMoneyNumberSavedToast(true);
      setTimeout(() => setMoneyNumberSavedToast(false), 2500);
    } catch (err) {
      console.error('Error saving money number:', err);
    } finally {
      setSavingMoneyNumber(false);
    }
  };

  const [isSwitchModalOpen, setIsSwitchModalOpen] = useState(false);
  const [switchStep, setSwitchStep] = useState<1 | 2 | 3>(1);
  const isProRole = isProfessionalAccount(userProfile?.accountType);
  const currentRole: UserAccountType = isProRole ? 'business' : 'student';
  const [targetRole, setTargetRole] = useState<UserAccountType>(currentRole === 'student' ? 'business' : 'student');
  const [switchUniversity, setSwitchUniversity] = useState(userProfile?.university || userProfile?.campus || UNIVERSITY_OPTIONS[0]);
  const [switchFaculty, setSwitchFaculty] = useState(userProfile?.faculty || 'Sciences & Technologies');
  const [switchBizName, setSwitchBizName] = useState(userProfile?.businessName || '');
  const [switchBizCategory, setSwitchBizCategory] = useState(userProfile?.businessCategory || PRO_BUSINESS_CATEGORIES[0]);
  const [switchCity, setSwitchCity] = useState(userProfile?.city || CITY_OPTIONS[0]);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [switchSuccessToast, setSwitchSuccessToast] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  // Rules accordion toggle
  const [showRules, setShowRules] = useState(false);

  // Notification toggles (3 toggles: Messages privés, Abonnements, Motivation 7h/12h/19h)
  const [notifSettings, setNotifSettings] = useState<NotificationSettings>(() => getNotificationSettings());
  const [testNotifSent, setTestNotifSent] = useState(false);

  const handleToggleNotif = (key: keyof NotificationSettings, val: boolean) => {
    const updated = { ...notifSettings, [key]: val };
    setNotifSettings(updated);
    saveNotificationSettings(updated);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setCountryError(null);
    setCountrySuggestion(null);

    let validatedCountryName = userProfile?.country || '';
    if (countryInput.trim()) {
      const check = validateWorldCountryInput(countryInput);
      if (!check.valid || !check.country) {
        setCountryError(check.error || 'Veuillez saisir un pays valide reconnu.');
        if (check.suggestedCountry) {
          setCountrySuggestion(check.suggestedCountry.frenchName);
        }
        return;
      }
      validatedCountryName = check.country.frenchName;
      setCountryInput(validatedCountryName);
    }

    setSavingProfile(true);
    try {
      await updateProfileInfo({
        displayName,
        university,
        campus: university,
        faculty,
        businessName: isProRole ? businessName : undefined,
        businessCategory: isProRole ? businessCategory : undefined,
        country: validatedCountryName,
        city: city.trim(),
        bio,
        moneyNumber: moneyNumber.trim()
      });
      setProfileSavedToast(true);
      setTimeout(() => {
        setProfileSavedToast(false);
        setIsEditingProfile(false);
      }, 1200);
    } catch (err) {
      console.error(err);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleExecuteAccountSwitch = async () => {
    setSwitchError(null);
    const hasNet = await checkRealInternetConnection();
    if (!hasNet) {
      setSwitchError(OFFLINE_ERROR_MESSAGE);
      return;
    }
    setSwitchingRole(true);
    try {
      const updateData: any = {
        accountType: targetRole,
      };

      if (targetRole === 'student') {
        updateData.university = switchUniversity;
        updateData.campus = switchUniversity;
        updateData.faculty = switchFaculty;
      } else {
        updateData.businessName = switchBizName.trim() || 'Boutique Pro';
        updateData.businessCategory = switchBizCategory;
        updateData.city = switchCity;
      }

      await updateProfileInfo(updateData);
      setSwitchSuccessToast(true);
      setTimeout(() => {
        setSwitchSuccessToast(false);
        setIsSwitchModalOpen(false);
        setSwitchStep(1);
      }, 1500);
    } catch (err) {
      console.error('Account switch error:', err);
      const stillOnline = await checkRealInternetConnection(1500);
      setSwitchError(stillOnline ? 'Erreur lors du changement de profil. Réessayez.' : OFFLINE_ERROR_MESSAGE);
    } finally {
      setSwitchingRole(false);
    }
  };

  const THEMES: { id: ThemeType; label: string; color: string; bg: string }[] = [
    { id: 'dark', label: 'Sombre', color: '#38bdf8', bg: '#09090b' },
    { id: 'light', label: 'Clair', color: '#2563eb', bg: '#f8fafc' },
    { id: 'blue', label: 'Bleu Nuit', color: '#38bdf8', bg: '#030712' },
    { id: 'crimson', label: 'Rouge Rubis', color: '#f43f5e', bg: '#140507' },
    { id: 'violet', label: 'Violet Astral', color: '#a855f7', bg: '#0c0517' },
  ];

  const filteredWorldLanguages = searchWorldLanguages(langSearch);
  const currentLangEntry = findWorldLanguage(language);
  const countryMatches = searchWorldCountries(countryInput, 8);

  return (
    <div
      className="flex-1 w-full max-w-md sm:max-w-xl md:max-w-5xl lg:max-w-6xl mx-auto pb-32 md:pb-12 px-4 pt-3 space-y-4"
      style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 14px)' }}
    >
      {/* Title */}
      <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
        <h2 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
          <span>{t.settingsTitle}</span>
          <span className="text-[10px] text-zinc-500 font-normal">v3.0.0 Global</span>
        </h2>
      </div>

      {/* Responsive 2-Column Grid on Tablet / PC */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        <div className="md:col-span-5 space-y-4">
      {/* Profile Summary Card */}
      {currentUser && (
        <div 
          onClick={onOpenProfile}
          className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 hover:border-zinc-700 transition-all flex items-center justify-between cursor-pointer group"
        >
          <div className="flex items-center gap-3 min-w-0">
            {userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL ? (
              <img
                src={userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || ''}
                alt="Avatar"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-full object-cover bg-zinc-800 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-zinc-800 text-zinc-300 font-bold flex items-center justify-center shrink-0">
                {currentUser.displayName?.charAt(0) || 'U'}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-bold text-white group-hover:text-blue-400 transition-colors truncate">
                  {isProRole && userProfile?.businessName
                    ? userProfile.businessName
                    : (userProfile?.displayName || currentUser.displayName || 'Membre AUDIS')}
                </h3>
              </div>
              <p className="text-[11px] text-zinc-400 truncate">
                {currentUser.email}
              </p>
              <div className="flex items-center gap-2 mt-1">
                {isProRole ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                    <Building2 size={10} />
                    <span>Professionnel &amp; Commerçant</span>
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30 flex items-center gap-1">
                    <GraduationCap size={10} />
                    <span>Compte Personnel</span>
                  </span>
                )}
              </div>
            </div>
          </div>
          <ChevronRight size={18} className="text-zinc-500 group-hover:text-white transition-colors" />
        </div>
      )}

      {/* SECTION: Gestion du Type de Compte (TikTok-Style 3 Steps) */}
      <div className="space-y-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 px-1">
          Statut & Rôle du Compte
        </h4>

        <div className="p-4 rounded-2xl bg-gradient-to-br from-zinc-900 via-indigo-950/20 to-zinc-900 border border-zinc-800 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                currentRole === 'business' ? 'bg-amber-500/20 text-amber-400' : 'bg-blue-500/20 text-blue-400'
              }`}>
                {currentRole === 'business' ? <Building2 size={18} /> : <GraduationCap size={18} />}
              </div>
              <div>
                <span className="text-[10px] uppercase font-semibold text-zinc-400 block">Rôle actuel</span>
                <span className="text-xs font-bold text-white">
                  {currentRole === 'business' ? '🏢 Commerçant & Professionnel' : '🎓 Étudiant Campus'}
                </span>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-300 border border-zinc-700">
              Actif
            </span>
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed">
            {currentRole === 'business' 
              ? 'Vous vendez en tant qu’entreprise/commerçant. Vous pouvez basculer en compte étudiant à tout moment.' 
              : 'Vous vendez des services ou objets campus. Vous pouvez basculer en compte commerçant pour vos activités professionnelles.'}
          </p>

          <button
            type="button"
            onClick={() => {
              setTargetRole(currentRole === 'student' ? 'business' : 'student');
              setSwitchStep(1);
              setIsSwitchModalOpen(true);
            }}
            className="w-full py-2.5 px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 active:scale-[0.98] text-white font-bold text-xs border border-zinc-700 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm"
          >
            <Sparkles size={14} className="text-amber-400" />
            <span>Changer de type de compte (3 étapes)</span>
          </button>
        </div>
      </div>

      {/* SECTION: Compte & Profil */}
      <div className="space-y-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 px-1">
          {t.account} & Coordonnées
        </h4>

        <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800/80 overflow-hidden">
          {/* Modifier Profil Button */}
          <button
            onClick={() => setIsEditingProfile(!isEditingProfile)}
            className="w-full p-3.5 flex items-center justify-between text-left hover:bg-zinc-800/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center">
                <User size={16} />
              </div>
              <div>
                <span className="text-xs font-semibold text-zinc-200 block">
                  Modifier mes informations
                </span>
                <span className="text-[10px] text-zinc-500">
                  Nom, établissement/boutique, localisation, bio
                </span>
              </div>
            </div>
            <ChevronDown
              size={16}
              className={`text-zinc-500 transition-transform ${isEditingProfile ? 'rotate-180' : ''}`}
            />
          </button>

          {/* Inline Edit Profile Drawer */}
          {isEditingProfile && (
            <form onSubmit={handleSaveProfile} className="p-4 bg-zinc-950/60 space-y-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Nom complet ou Titre</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none"
                  required
                />
              </div>

              {isProRole ? (
                <>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Nom de la boutique / Entreprise</label>
                    <input
                      type="text"
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="ex: Kivu Tech Store ou Pressing Express"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Catégorie commerciale</label>
                    <select
                      value={businessCategory}
                      onChange={(e) => setBusinessCategory(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none"
                    >
                      {PRO_BUSINESS_CATEGORIES.map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>
                </>
              ) : (
                <>
                  {/* Université / Campus avec Autocomplétion Mondiale */}
                  <AutocompleteSelect
                    label="Université / Campus / Établissement"
                    placeholder="Rechercher une université dans le monde..."
                    value={university}
                    onChange={setUniversity}
                    options={UNIVERSITY_OPTIONS}
                    type="university"
                  />

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Faculté / Promotion</label>
                    <input
                      type="text"
                      value={faculty}
                      onChange={(e) => setFaculty(e.target.value)}
                      placeholder="ex: Sciences Informatiques, Droit, Médecine"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none"
                    />
                  </div>
                </>
              )}

              {/* Pays (validation mondiale intelligente — rejette les villes & noms invalides) */}
              <div className="relative">
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Pays de résidence (Pays du monde uniquement)
                </label>
                <div className="relative">
                  <Globe size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={countryInput}
                    onFocus={() => setCountryFocused(true)}
                    onBlur={() => setTimeout(() => setCountryFocused(false), 180)}
                    onChange={(e) => {
                      setCountryInput(e.target.value);
                      if (countryError) setCountryError(null);
                      if (countrySuggestion) setCountrySuggestion(null);
                    }}
                    placeholder="Ex: République démocratique du Congo, France, Sénégal..."
                    className={`w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-900 border text-xs text-white focus:outline-none ${
                      countryError ? 'border-rose-500' : 'border-zinc-700 focus:border-blue-500'
                    }`}
                  />
                </div>

                {countryFocused && countryMatches.length > 0 && (
                  <div className="absolute z-40 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-xl bg-zinc-900 border border-zinc-700 shadow-2xl divide-y divide-zinc-800/70">
                    {countryMatches.map((c) => (
                      <button
                        key={c.isoCode}
                        type="button"
                        onMouseDown={(ev) => {
                          ev.preventDefault();
                          setCountryInput(c.frenchName);
                          setCountryError(null);
                          setCountrySuggestion(null);
                          setCountryFocused(false);
                        }}
                        className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-zinc-800 text-xs text-zinc-100 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <span>{c.flag}</span>
                          <span className="font-medium truncate">{c.frenchName}</span>
                        </span>
                        <span className="text-[10px] text-zinc-500 font-mono shrink-0">{c.isoCode}</span>
                      </button>
                    ))}
                  </div>
                )}

                {countryError && (
                  <div className="mt-1.5 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-1.5">
                    <p className="text-[11px] text-rose-300 font-semibold flex items-start gap-1.5">
                      <AlertCircle size={13} className="shrink-0 mt-0.5 text-rose-400" />
                      <span>{countryError}</span>
                    </p>
                    {countrySuggestion && (
                      <button
                        type="button"
                        onClick={() => {
                          setCountryInput(countrySuggestion);
                          setCountryError(null);
                          setCountrySuggestion(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold cursor-pointer"
                      >
                        Sélectionner : {countrySuggestion}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Ville / Quartier (optionnel)</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Ex: Goma, Kinshasa, Lubumbashi, Paris..."
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Numéro Mobile Money pour recevoir paiement (Obligatoire pour publier)
                </label>
                <input
                  type="tel"
                  value={moneyNumber}
                  onChange={(e) => setMoneyNumber(e.target.value)}
                  placeholder="ex: 0991234567 ou 097..."
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Biographie <span className="text-[10px] text-zinc-500">(illimitée)</span>
                </label>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  rows={3}
                  placeholder="Présentez votre activité, vos compétences ou votre boutique sans limite de caractères..."
                  className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none resize-y"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsEditingProfile(false)}
                  className="px-3 py-1.5 rounded-xl text-xs text-zinc-400 hover:text-white"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shadow"
                >
                  {savingProfile ? 'Enregistrement...' : 'Sauvegarder'}
                </button>
              </div>

              {profileSavedToast && (
                <p className="text-center text-[11px] text-emerald-400 font-semibold pt-1">
                  Profil mis à jour avec succès !
                </p>
              )}
            </form>
          )}

          {/* Mes liens (jusqu'à 5 liens sur le profil) */}
          <button
            type="button"
            onClick={() => setIsEditingLinks((prev) => !prev)}
            className="w-full p-3.5 flex items-center justify-between text-left hover:bg-zinc-800/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-sky-500/10 text-sky-400 flex items-center justify-center">
                <Link2 size={16} />
              </div>
              <div>
                <span className="text-xs font-semibold text-zinc-200 block">
                  Mes liens
                </span>
                <span className="text-[10px] text-zinc-500">
                  {profileLinks.length}/{MAX_PROFILE_LINKS} liens affichés sur votre profil
                </span>
              </div>
            </div>
            <ChevronDown
              size={16}
              className={`text-zinc-500 transition-transform ${isEditingLinks ? 'rotate-180' : ''}`}
            />
          </button>

          {isEditingLinks && (
            <div className="p-4 bg-zinc-950/60 space-y-3">
              {profileLinks.length > 0 && (
                <div className="space-y-2">
                  {profileLinks.map((item, idx) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-zinc-900 border border-zinc-800"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-zinc-100 truncate">
                          {idx === 0 ? `${item.title} (Principal)` : item.title}
                        </p>
                        <p className="text-[10px] text-sky-400 truncate">
                          {item.url}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEditLink(item)}
                          disabled={savingLinks}
                          title="Modifier"
                          className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer transition-colors"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLinkItem(item.id)}
                          disabled={savingLinks}
                          title="Supprimer"
                          className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer transition-colors"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {(editingLinkId || profileLinks.length < MAX_PROFILE_LINKS) ? (
                <form onSubmit={handleSaveLinkItem} className="space-y-2.5 pt-1">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Titre du lien
                    </label>
                    <input
                      type="text"
                      value={linkTitleInput}
                      onChange={(e) => {
                        setLinkTitleInput(e.target.value);
                        if (linkError) setLinkError(null);
                      }}
                      placeholder="Ex: Ma boutique, Mon TikTok, Mon YouTube..."
                      maxLength={48}
                      className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Lien / URL
                    </label>
                    <input
                      type="text"
                      inputMode="url"
                      value={linkUrlInput}
                      onChange={(e) => {
                        setLinkUrlInput(e.target.value);
                        if (linkError) setLinkError(null);
                      }}
                      placeholder="https://..."
                      className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none"
                    />
                  </div>

                  {linkError && (
                    <p className="text-[11px] text-red-400 font-semibold flex items-center gap-1">
                      <AlertCircle size={12} />
                      <span>{linkError}</span>
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-2">
                    {editingLinkId && (
                      <button
                        type="button"
                        onClick={handleResetLinkForm}
                        className="px-3 py-1.5 rounded-xl text-xs text-zinc-400 hover:text-white cursor-pointer"
                      >
                        Annuler
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={savingLinks}
                      className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shadow cursor-pointer disabled:opacity-50"
                    >
                      <Plus size={13} />
                      <span>
                        {savingLinks
                          ? 'Enregistrement...'
                          : editingLinkId
                            ? 'Enregistrer'
                            : 'Ajouter le lien'}
                      </span>
                    </button>
                  </div>
                </form>
              ) : (
                <p className="text-[11px] text-amber-400 font-semibold">
                  Limite de {MAX_PROFILE_LINKS} liens atteinte. Modifie ou supprime un lien existant.
                </p>
              )}

              {linksSavedToast && (
                <p className="text-center text-[11px] text-emerald-400 font-semibold">
                  Liens sauvegardés !
                </p>
              )}
            </div>
          )}

          {/* Statut de Vérification — Lié au véritable badge Pro Firebase */}
          <div className="p-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                  hasRealProBadge
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-zinc-800 text-zinc-400'
                }`}
              >
                <ShieldCheck size={16} />
              </div>
              <div>
                <span className="text-xs font-semibold text-zinc-200 block">
                  Badge de certification AUDIS
                </span>
                <span className="text-[10px] text-zinc-500">
                  {hasRealProBadge
                    ? 'Badge Pro réel actif sur votre profil'
                    : 'Aucun badge Pro actif — Activez un pack Pro'}
                </span>
              </div>
            </div>
            {hasRealProBadge ? (
              <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/15 px-2.5 py-0.5 rounded-full border border-emerald-500/30">
                Actif
              </span>
            ) : (
              <span className="text-[10px] font-bold text-zinc-400 bg-zinc-800 px-2.5 py-0.5 rounded-full border border-zinc-700">
                Inactif
              </span>
            )}
          </div>
        </div>
      </div>

      {/* SECTION: Numéro Mobile Money pour recevoir paiement (NOUVEAU SYSTÈME OBLIGATOIRE VENDEUR) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            Paiements Vendeur (Mobile Money)
          </h4>
          <span className="text-[10px] font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
            Obligatoire pour vendre
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
              <Smartphone size={18} />
            </div>
            <div>
              <span className="text-xs font-bold text-white block">
                Numéro Mobile Money pour recevoir paiement
              </span>
              <p className="text-[11px] text-zinc-400 leading-relaxed mt-0.5">
                Ce numéro sera affiché directement à l&apos;acheteur après sa commande pour qu&apos;il vous paie en direct (Airtel Money, M-Pesa, Orange Money ou main propre).
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveMoneyNumber} className="space-y-2.5 pt-1">
            <div className="relative">
              <input
                type="tel"
                value={moneyNumber}
                onChange={(e) => setMoneyNumber(e.target.value)}
                placeholder="ex: 0991234567 ou 097..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500 font-mono transition-colors"
                required
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-zinc-500">
                {userProfile?.moneyNumber ? `Enregistré : ${userProfile.moneyNumber}` : 'Aucun numéro configuré'}
              </span>

              <button
                type="submit"
                disabled={savingMoneyNumber || !moneyNumber.trim()}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-extrabold text-xs shadow-md transition-all cursor-pointer flex items-center gap-1.5"
              >
                {savingMoneyNumber ? (
                  <span>Enregistrement...</span>
                ) : (
                  <>
                    <Check size={13} />
                    <span>Enregistrer mon numéro</span>
                  </>
                )}
              </button>
            </div>

            {moneyNumberSavedToast && (
              <p className="text-[11px] text-emerald-400 font-semibold bg-emerald-500/10 p-2 rounded-xl border border-emerald-500/20 text-center animate-in fade-in">
                ✓ Numéro Mobile Money enregistré dans votre profil avec succès !
              </p>
            )}
          </form>
        </div>
      </div>

      {/* SECTION: Paramètres Messagerie (50 OPTIONS AVANCÉES) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            Messagerie & Communications
          </h4>
          <span className="text-[10px] text-blue-400 font-bold bg-blue-500/10 px-2 py-0.5 rounded-full border border-blue-500/20">
            50 Paramètres
          </span>
        </div>

        <div 
          onClick={onOpenMessagingSettings}
          className="p-4 rounded-2xl bg-gradient-to-r from-blue-950/40 via-zinc-900 to-zinc-900 border border-blue-500/30 hover:border-blue-400/50 transition-all cursor-pointer flex items-center justify-between group shadow-lg"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <MessageSquare size={20} />
            </div>
            <div>
              <span className="text-xs font-bold text-white group-hover:text-blue-400 transition-colors block">
                Paramètres Messagerie AUDIS
              </span>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Notifications, confidentialité, fond d&apos;écran, cadenas, appels, sons et plus
              </p>
            </div>
          </div>
          <ChevronRight size={18} className="text-zinc-500 group-hover:text-white transition-colors" />
        </div>
      </div>
        </div>

        <div className="md:col-span-7 space-y-4">
      {/* SECTION: Apparence (Thème) */}
      <div className="space-y-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 px-1">
          {t.theme}
        </h4>

        <div className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-3">
          <div className="flex items-center gap-2 mb-2">
            <Palette size={16} className="text-purple-400" />
            <span className="text-xs font-semibold text-white">Palette de l&apos;application</span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {THEMES.map((th) => {
              const isSelected = theme === th.id;
              const isSwatchLight = getRelativeLuminance(th.bg) > 0.35;
              return (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => setTheme(th.id)}
                  className={`min-w-[66px] flex-1 p-2 rounded-xl flex flex-col items-center gap-1.5 border transition-all cursor-pointer shrink-0 ${
                    isSelected
                      ? 'border-blue-500 bg-zinc-800 shadow-md ring-1 ring-blue-500'
                      : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                  }`}
                >
                  <div
                    className={`w-6 h-6 rounded-full shadow-inner flex items-center justify-center border ${
                      isSwatchLight ? 'border-slate-300' : 'border-white/25'
                    }`}
                    style={{ backgroundColor: th.bg }}
                  >
                    {isSelected && (
                      <Check
                        size={12}
                        strokeWidth={3}
                        className={isSwatchLight ? 'text-slate-900' : 'text-blue-400'}
                      />
                    )}
                  </div>
                  <span className="text-[9px] font-medium text-zinc-300 truncate w-full text-center">
                    {th.label}
                  </span>
                </button>
              );
            })}

            {/* Coutume — Roue chromatique personnalisée */}
            <button
              type="button"
              onClick={() => setIsCustomColorOpen(true)}
              className={`min-w-[68px] flex-1 p-2 rounded-xl flex flex-col items-center gap-1.5 border transition-all cursor-pointer shrink-0 ${
                theme === 'custom'
                  ? 'border-purple-400 bg-zinc-800 shadow-md ring-1 ring-purple-400'
                  : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
              }`}
            >
              <div
                className={`w-6 h-6 rounded-full shadow-inner flex items-center justify-center border ${
                  theme === 'custom' && getRelativeLuminance(customColor) > 0.35
                    ? 'border-slate-400'
                    : 'border-white/30'
                }`}
                style={{
                  background:
                    theme === 'custom'
                      ? customColor
                      : 'conic-gradient(from 0deg, #ff3b30, #ff9500, #ffcc00, #34c759, #32ade6, #5856d6, #af52de, #ff2d55, #ff3b30)'
                }}
              >
                {theme === 'custom' && (
                  <Check
                    size={12}
                    strokeWidth={3}
                    className={getRelativeLuminance(customColor) > 0.35 ? 'text-slate-900' : 'text-white'}
                  />
                )}
              </div>
              <span className="text-[9px] font-semibold text-zinc-200 truncate w-full text-center">
                Coutume
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* SECTION: Langues du Monde (Traduction Complète) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            {t.language} ({WORLD_LANGUAGES.length}+ langues)
          </h4>
          {currentLangEntry && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/30">
              {currentLangEntry.label}
            </span>
          )}
        </div>

        <div className="rounded-2xl bg-zinc-900 border border-zinc-800 overflow-hidden">
          <div className="p-2.5 border-b border-zinc-800/80">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={langSearch}
                onChange={(e) => setLangSearch(e.target.value)}
                placeholder="Rechercher n'importe quelle langue du monde (English, Lingála, Kiswahili, العربية, 中文...)"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="divide-y divide-zinc-800/80 max-h-72 overflow-y-auto no-scrollbar">
            {filteredWorldLanguages.length === 0 ? (
              <p className="p-4 text-center text-xs text-zinc-500">
                Aucune langue trouvée pour &quot;{langSearch}&quot;.
              </p>
            ) : (
              filteredWorldLanguages.map((lang) => {
                const isSelected = language === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => setLanguage(lang.code)}
                    className={`w-full p-3 flex items-center justify-between text-left transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-500/15' : 'hover:bg-zinc-800/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-zinc-800 text-zinc-200 flex items-center justify-center font-bold text-[10px] uppercase shrink-0">
                        {lang.code}
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-zinc-100 block truncate">
                          {lang.nativeName} <span className="text-zinc-400 font-normal">({lang.label})</span>
                        </span>
                        <span className="text-[10px] text-zinc-500 block truncate">
                          {lang.frenchName} · {lang.englishName}
                        </span>
                      </div>
                    </div>

                    {isSelected && <Check size={16} className="text-blue-400 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* SECTION: Notifications (3 Toggles) */}
      <div className="space-y-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 px-1">
          Centre de Notifications
        </h4>

        <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800/80">
          {/* Toggle A: Messages Privés */}
          <div className="p-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3 pr-2">
              <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center shrink-0">
                <Bell size={16} />
              </div>
              <div>
                <span className="text-xs font-semibold text-zinc-200 block">
                  a) Messages privés AUDIS
                </span>
                <span className="text-[10px] text-zinc-500">
                  Notification instantanée avec bouton de réponse rapide
                </span>
              </div>
            </div>
            <input
              type="checkbox"
              checked={notifSettings.messages}
              onChange={(e) => handleToggleNotif('messages', e.target.checked)}
              className="w-4 h-4 accent-blue-600 rounded cursor-pointer shrink-0"
            />
          </div>

          {/* Toggle B: Nouveaux services de mes abonnements */}
          <div className="p-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3 pr-2">
              <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-400 flex items-center justify-center shrink-0">
                <Sparkles size={16} />
              </div>
              <div>
                <span className="text-xs font-semibold text-zinc-200 block">
                  b) Nouveaux services de mes abonnements
                </span>
                <span className="text-[10px] text-zinc-500">
                  Alerte dès qu&apos;un vendeur ou étudiant suivi publie une offre
                </span>
              </div>
            </div>
            <input
              type="checkbox"
              checked={notifSettings.follows}
              onChange={(e) => handleToggleNotif('follows', e.target.checked)}
              className="w-4 h-4 accent-purple-600 rounded cursor-pointer shrink-0"
            />
          </div>

          {/* Toggle C: Rappels système / Motivation (7h, 12h, 19h) */}
          <div className="p-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3 pr-2">
              <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center shrink-0">
                <Volume2 size={16} />
              </div>
              <div>
                <span className="text-xs font-semibold text-zinc-200 block">
                  c) Rappels système / Motivation (7h, 12h, 19h)
                </span>
                <span className="text-[10px] text-zinc-500">
                  Push automatique hors ligne pour booster tes gains et tes commandes
                </span>
              </div>
            </div>
            <input
              type="checkbox"
              checked={notifSettings.system}
              onChange={(e) => handleToggleNotif('system', e.target.checked)}
              className="w-4 h-4 accent-amber-500 rounded cursor-pointer shrink-0"
            />
          </div>

          {/* Bouton Test Notification Instantanée */}
          <div className="p-3.5 bg-zinc-950/40 flex items-center justify-between gap-3">
            <div className="text-[11px] text-zinc-400">
              Vérifier le fonctionnement des alertes push
            </div>
            <button
              type="button"
              onClick={async () => {
                await requestNotificationPermission();
                showRichNotification("AUDIS Test Push 🚀", {
                  body: "Félicitations Champion ! Vos notifications AUDIS fonctionnent parfaitement à 100% !",
                  url: '/'
                });
                setTestNotifSent(true);
                setTimeout(() => setTestNotifSent(false), 3000);
              }}
              className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 active:scale-95 text-white font-bold text-xs border border-zinc-700 transition-all cursor-pointer shrink-0 flex items-center gap-1.5 shadow-sm"
            >
              <Bell size={13} className="text-amber-400" />
              <span>{testNotifSent ? 'Envoyé !' : 'Tester la notification'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* SECTION: 21 Règles de Sécurité & Charte Internationale */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-emerald-400" />
            <span>Sécurité & Charte AUDIS (21 Règles)</span>
          </h4>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            21 règles
          </span>
        </div>

        <div className="rounded-2xl bg-zinc-900 border border-zinc-800 overflow-hidden">
          <button
            onClick={() => setShowRules(!showRules)}
            className="w-full p-3.5 flex items-center justify-between text-left hover:bg-zinc-800/40 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-rose-500/15 text-rose-400 flex items-center justify-center font-bold text-xs">
                #1
              </div>
              <div className="min-w-0 pr-2">
                <span className="text-xs font-bold text-white block truncate">
                  RÈGLE N°1 - SÉCURITÉ & 20 Règles de Conduite
                </span>
                <span className="text-[10px] text-rose-400 font-semibold truncate block">
                  Discussions 100% dans AUDIS • Transactions hors AUDIS
                </span>
              </div>
            </div>
            <ChevronDown
              size={16}
              className={`text-zinc-500 transition-transform ${showRules ? 'rotate-180' : ''}`}
            />
          </button>

          {showRules && (
            <div className="p-4 bg-zinc-950/70 space-y-2.5 max-h-96 overflow-y-auto no-scrollbar border-t border-zinc-800 text-xs text-zinc-300 leading-relaxed">
              {/* Highlight prominent Rule 1 */}
              <div className="p-3 rounded-xl bg-gradient-to-r from-rose-500/20 via-amber-500/15 to-zinc-900 border border-rose-500/40 text-rose-200 text-xs space-y-1 shadow-md">
                <div className="flex items-center gap-1.5 font-black text-rose-300 text-[11px] uppercase tracking-wider">
                  <AlertTriangle size={15} className="text-rose-400 shrink-0" />
                  <span>RÈGLE N°1 - SÉCURITÉ DES DISCUSSIONS</span>
                </div>
                <p className="text-[11px] text-white font-medium leading-relaxed">
                  AUDIS ne touche pas à l&apos;argent et toutes les transactions d&apos;argent ne concernent pas AUDIS. Cependant, toutes les discussions doivent obligatoirement se passer UNIQUEMENT dans la messagerie AUDIS et nulle part ailleurs. Si vous discutez hors d&apos;AUDIS et que vous vous faites arnaquer, AUDIS ne pourra pas vérifier les preuves ni intervenir.
                </p>
              </div>

              {/* The remaining 20 rules */}
              {AUDIS_COMMUNITY_RULES.slice(1).map((rule, idx) => (
                <div key={idx} className="p-2.5 rounded-lg bg-zinc-900/60 border border-zinc-800/60">
                  <p className="text-[11px] text-zinc-300 leading-relaxed">{rule}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* SECTION: Déconnexion */}
      {currentUser && (
        <div className="pt-2">
          <button
            type="button"
            onClick={async () => {
              await logOut();
              openAuthModal('Vous êtes déconnecté. Connectez-vous ou créez un compte AUDIS.');
            }}
            className="w-full p-3.5 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-400 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <LogOut size={16} />
            <span>{t.logout}</span>
          </button>
        </div>
      )}

      {/* SECTION: Légal (4 Pages Officielles AUDIS en plein écran) */}
      <div className="space-y-2 pt-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 px-1">
          Légal
        </h4>

        <div className="rounded-2xl bg-zinc-900 border border-zinc-800 divide-y divide-zinc-800/80 overflow-hidden">
          {[
            {
              id: 'privacy' as LegalPageId,
              title: 'Politique de Confidentialité',
              desc: 'Données collectées, stockage Firebase, caméra/micro et suppression',
              icon: ShieldCheck,
              color: 'bg-emerald-500/10 text-emerald-400',
            },
            {
              id: 'terms' as LegalPageId,
              title: "Conditions d'Utilisation",
              desc: 'Âge minimum 13 ans, conduite, 21 règles et responsabilité',
              icon: FileText,
              color: 'bg-blue-500/10 text-blue-400',
            },
            {
              id: 'about' as LegalPageId,
              title: 'À Propos de Nous',
              desc: 'Histoire d’AUDIS (Goma, 1er novembre 2026) et notre mission',
              icon: Info,
              color: 'bg-sky-500/10 text-sky-400',
            },
            {
              id: 'contact' as LegalPageId,
              title: 'Contactez-Nous',
              desc: 'jokajoko141@gmail.com · +243 962 393 094 · Réponse 24h - 48h',
              icon: Mail,
              color: 'bg-purple-500/10 text-purple-400',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setLegalModalPage(item.id)}
                className="w-full p-3.5 flex items-center justify-between text-left hover:bg-zinc-800/40 transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${item.color}`}>
                    <Icon size={16} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-zinc-200 group-hover:text-white block truncate">
                      {item.title}
                    </span>
                    <span className="text-[10px] text-zinc-500 block truncate">
                      {item.desc}
                    </span>
                  </div>
                </div>
                <ChevronRight size={16} className="text-zinc-500 group-hover:text-white shrink-0 transition-colors" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Footer Branding International */}
      <div className="text-center pt-4 text-[10px] text-zinc-600">
        <p>AUDIS • Plateforme Internationale de Services & Commerces</p>
        <p className="mt-0.5">Campus Universitaires & Boutiques Professionnelles Partenaires</p>
      </div>
        </div>
      </div>

      {/* MODAL 3 ÉTAPES (STYLE TIKTOK) : CHANGER DE TYPE DE COMPTE */}
      <AnimatePresence>
        {isSwitchModalOpen && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, y: 100 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 100 }}
              className="relative w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-t-[32px] sm:rounded-[32px] p-6 text-zinc-100 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto no-scrollbar"
            >
              <button
                onClick={() => setIsSwitchModalOpen(false)}
                className="absolute top-5 right-5 p-2 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors"
              >
                <X size={16} />
              </button>

              {/* Header with step indicators */}
              <div className="text-center pt-1 pb-2">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/30">
                  Étape {switchStep} sur 3
                </span>
                <h3 className="text-base font-extrabold text-white mt-2">
                  Changer de type de compte
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Processus officiel sécurisé pour modifier votre statut vendeur.
                </p>

                {/* Progress bar */}
                <div className="flex items-center gap-1.5 justify-center mt-3">
                  <div className={`h-1.5 rounded-full transition-all ${switchStep >= 1 ? 'w-10 bg-blue-500' : 'w-6 bg-zinc-800'}`} />
                  <div className={`h-1.5 rounded-full transition-all ${switchStep >= 2 ? 'w-10 bg-blue-500' : 'w-6 bg-zinc-800'}`} />
                  <div className={`h-1.5 rounded-full transition-all ${switchStep >= 3 ? 'w-10 bg-blue-500' : 'w-6 bg-zinc-800'}`} />
                </div>
              </div>

              {/* ÉTAPE 1 : CHOIX DU NOUVEAU RÔLE */}
              {switchStep === 1 && (
                <div className="space-y-3 pt-2">
                  <p className="text-xs text-zinc-300 font-medium">
                    Sélectionnez le type de compte vers lequel vous souhaitez basculer :
                  </p>

                  <div className="space-y-2.5">
                    {/* Option 1: Étudiant Campus */}
                    <button
                      type="button"
                      onClick={() => setTargetRole('student')}
                      className={`w-full p-4 rounded-2xl border text-left transition-all cursor-pointer relative ${
                        targetRole === 'student'
                          ? 'border-blue-500 bg-blue-500/10 ring-2 ring-blue-500/50 shadow-lg'
                          : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0">
                            <GraduationCap size={20} />
                          </div>
                          <div>
                            <span className="text-xs font-bold text-white block">
                              🎓 Étudiant Campus
                            </span>
                            <span className="text-[10px] text-zinc-400">Prestataire académique & universitaire</span>
                          </div>
                        </div>
                        {targetRole === 'student' && <CheckCircle2 size={18} className="text-blue-400 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-zinc-300 mt-2 leading-relaxed">
                        Idéal pour vendre tes cours, devoirs, tutorat, impressions et matériels à d&apos;autres étudiants de ton campus.
                      </p>
                    </button>

                    {/* Option 2: Commerçant & Professionnel */}
                    <button
                      type="button"
                      onClick={() => setTargetRole('business')}
                      className={`w-full p-4 rounded-2xl border text-left transition-all cursor-pointer relative ${
                        targetRole === 'business'
                          ? 'border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/50 shadow-lg'
                          : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                            <Building2 size={20} />
                          </div>
                          <div>
                            <span className="text-xs font-bold text-white block">
                              🏢 Commerçant & Professionnel
                            </span>
                            <span className="text-[10px] text-zinc-400">Boutique, entreprise & services pros</span>
                          </div>
                        </div>
                        {targetRole === 'business' && <CheckCircle2 size={18} className="text-amber-400 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-zinc-300 mt-2 leading-relaxed">
                        Idéal pour les boutiques, magasins de tech, restaurants, librairies et entreprises vendant des produits et services pros.
                      </p>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSwitchStep(2)}
                    className="w-full mt-3 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-blue-600/20"
                  >
                    <span>Continuer vers l&apos;étape 2</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              )}

              {/* ÉTAPE 2 : FORMULAIRE D'INFORMATIONS SPÉCIFIQUES */}
              {switchStep === 2 && (
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between pb-1">
                    <span className="text-xs font-bold text-white">
                      {targetRole === 'student' ? 'Profil Universitaire Étudiant' : 'Profil Entreprise & Commerce'}
                    </span>
                    <span className="text-[10px] text-zinc-400">Champs requis</span>
                  </div>

                  {targetRole === 'student' ? (
                    <div className="space-y-3">
                      {/* Autocomplete université */}
                      <AutocompleteSelect
                        label="Université / Campus d'inscription"
                        placeholder="Rechercher une université dans le monde..."
                        value={switchUniversity}
                        onChange={setSwitchUniversity}
                        options={UNIVERSITY_OPTIONS}
                        type="university"
                        required
                      />

                      <div>
                        <label className="block text-xs font-semibold text-zinc-300 mb-1">
                          Faculté / Filière académique *
                        </label>
                        <input
                          type="text"
                          value={switchFaculty}
                          onChange={(e) => setSwitchFaculty(e.target.value)}
                          placeholder="ex: Sciences Informatiques, Droit, Économie"
                          className="w-full px-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white focus:outline-none focus:border-blue-500"
                          required
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-zinc-300 mb-1">
                          Nom de la boutique / Entreprise *
                        </label>
                        <input
                          type="text"
                          value={switchBizName}
                          onChange={(e) => setSwitchBizName(e.target.value)}
                          placeholder="ex: Alpha Tech Goma ou Librairie Centrale"
                          className="w-full px-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white focus:outline-none focus:border-amber-400"
                          required
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-zinc-300 mb-1">
                          Catégorie d&apos;activité pro *
                        </label>
                        <select
                          value={switchBizCategory}
                          onChange={(e) => setSwitchBizCategory(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white focus:outline-none focus:border-amber-400"
                        >
                          {PRO_BUSINESS_CATEGORIES.map(cat => (
                            <option key={cat} value={cat}>{cat}</option>
                          ))}
                        </select>
                      </div>

                      <AutocompleteSelect
                        label="Ville / Quartier d'implantation *"
                        placeholder="Rechercher une ville dans le monde..."
                        value={switchCity}
                        onChange={setSwitchCity}
                        options={CITY_OPTIONS}
                        type="city"
                        required
                      />
                    </div>
                  )}

                  {switchError && (
                    <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-semibold flex items-center gap-2">
                      <AlertCircle size={14} className="shrink-0" />
                      <span>{switchError}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSwitchError(null);
                        setSwitchStep(1);
                      }}
                      className="px-4 py-3 rounded-xl bg-zinc-800 text-zinc-300 hover:text-white font-bold text-xs flex items-center gap-1.5 transition-colors"
                    >
                      <ArrowLeft size={14} />
                      <span>Retour</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (targetRole === 'business' && !switchBizName.trim()) {
                          setSwitchError('Veuillez renseigner le nom de votre boutique ou entreprise.');
                          return;
                        }
                        setSwitchError(null);
                        setSwitchStep(3);
                      }}
                      className="flex-1 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-blue-600/20"
                    >
                      <span>Vérifier & Valider (Étape 3)</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              )}

              {/* ÉTAPE 3 : CONFIRMATION ET VALIDATION SÉCURISÉE */}
              {switchStep === 3 && (
                <div className="space-y-3 pt-2">
                  <div className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-2">
                    <span className="text-[10px] uppercase font-bold text-zinc-500 block">
                      Récapitulatif du changement
                    </span>
                    <div className="flex items-center gap-2">
                      {targetRole === 'business' ? (
                        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                          <Building2 size={13} />
                          <span>Commerçant & Pro</span>
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30 flex items-center gap-1">
                          <GraduationCap size={13} />
                          <span>Étudiant Campus</span>
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-zinc-300 space-y-1 pt-1 border-t border-zinc-800">
                      {targetRole === 'business' ? (
                        <>
                          <p>Boutique : <strong className="text-white">{switchBizName}</strong></p>
                          <p>Catégorie : <span className="text-amber-400">{switchBizCategory}</span></p>
                          <p>Ville : {switchCity}</p>
                        </>
                      ) : (
                        <>
                          <p>Établissement : <strong className="text-white">{switchUniversity}</strong></p>
                          <p>Filière : <span className="text-blue-400">{switchFaculty}</span></p>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-300 text-xs flex items-start gap-2">
                    <ShieldCheck size={16} className="text-blue-400 shrink-0 mt-0.5" />
                    <span>
                      Votre profil public et vos annonces arboreront immédiatement votre nouveau badge officiel. Vos avis et votre réputation sont intégralement conservés.
                    </span>
                  </div>

                  {switchError && (
                    <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 text-xs font-semibold flex items-center gap-2">
                      <AlertCircle size={14} className="shrink-0" />
                      <span>{switchError}</span>
                    </div>
                  )}

                  {switchSuccessToast && (
                    <div className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-xs text-center flex items-center justify-center gap-2">
                      <CheckCircle2 size={16} />
                      <span>Changement de compte activé avec succès !</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      disabled={switchingRole}
                      onClick={() => setSwitchStep(2)}
                      className="px-4 py-3 rounded-xl bg-zinc-800 text-zinc-300 hover:text-white font-bold text-xs flex items-center gap-1.5 transition-colors"
                    >
                      <ArrowLeft size={14} />
                      <span>Modifier</span>
                    </button>
                    <button
                      type="button"
                      disabled={switchingRole}
                      onClick={handleExecuteAccountSwitch}
                      className="flex-1 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-emerald-600/30 disabled:opacity-50"
                    >
                      <Check size={16} />
                      <span>{switchingRole ? 'Activation en cours...' : 'Confirmer et Activer'}</span>
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Palette Coutume (Roue chromatique + nuances) */}
      <CustomColorPickerModal
        isOpen={isCustomColorOpen}
        initialColor={customColor}
        onClose={() => setIsCustomColorOpen(false)}
        onConfirm={(pickedHex) => {
          setCustomColor(pickedHex);
          setTheme('custom');
        }}
      />

      {/* Pages Légales en plein écran */}
      <LegalPagesModal
        isOpen={legalModalPage !== null}
        initialPage={legalModalPage || 'privacy'}
        onClose={() => setLegalModalPage(null)}
      />
    </div>
  );
};

export default SettingsScreen;
