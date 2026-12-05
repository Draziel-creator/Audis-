import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  FileText,
  Info,
  Mail,
  Phone,
  MapPin,
  User,
  Send,
  CheckCircle2,
  Lock,
  Camera,
  Mic,
  Database,
  Scale,
  Clock,
  Copy,
  Check,
  MessageSquare,
  Video,
  Globe,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import LogoAUDIS from './LogoAUDIS';

export type LegalPageId = 'privacy' | 'terms' | 'about' | 'contact';

interface LegalPagesModalProps {
  isOpen: boolean;
  initialPage: LegalPageId;
  onClose: () => void;
}

const OFFICIAL_INFO = {
  appName: 'AUDIS',
  creator: 'BYAMUNGU KASHIHA GÉDÉON',
  email: 'jokajoko141@gmail.com',
  phone: '+243 962 393 094',
  whatsappDigits: '243962393094',
  location: 'Goma, République Démocratique du Congo',
  foundedDate: '1er novembre 2026',
};

const PAGE_TABS: { id: LegalPageId; label: string; icon: React.ComponentType<any> }[] = [
  { id: 'privacy', label: 'Confidentialité', icon: ShieldCheck },
  { id: 'terms', label: 'Conditions', icon: FileText },
  { id: 'about', label: 'À Propos', icon: Info },
  { id: 'contact', label: 'Contact', icon: Mail },
];

export const LegalPagesModal: React.FC<LegalPagesModalProps> = ({
  isOpen,
  initialPage,
  onClose,
}) => {
  const [activePage, setActivePage] = useState<LegalPageId>(initialPage);

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSent, setContactSent] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setActivePage(initialPage);
      setContactError(null);
      setContactSent(false);
    }
  }, [isOpen, initialPage]);

  if (!isOpen) return null;

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(OFFICIAL_INFO.email);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2500);
    } catch {}
  };

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);

    if (!contactName.trim()) {
      setContactError('Veuillez entrer votre nom complet.');
      return;
    }
    if (!contactEmail.trim() || !contactEmail.includes('@')) {
      setContactError('Veuillez entrer une adresse email valide.');
      return;
    }
    if (!contactMessage.trim() || contactMessage.trim().length < 5) {
      setContactError('Veuillez écrire votre message.');
      return;
    }

    const subject = encodeURIComponent(`[AUDIS Support] Message de ${contactName.trim()}`);
    const body = encodeURIComponent(
      `Nom : ${contactName.trim()}\nEmail : ${contactEmail.trim()}\nPlateforme : AUDIS (${OFFICIAL_INFO.location})\n\nMessage :\n${contactMessage.trim()}`
    );

    const link = document.createElement('a');
    link.href = `mailto:${OFFICIAL_INFO.email}?subject=${subject}&body=${body}`;
    link.click();

    setContactSent(true);
  };

  return (
    <div className="fixed inset-0 z-[120] bg-zinc-950 text-zinc-100 flex flex-col overflow-hidden">
      {/* Top Sticky Header */}
      <header
        className="shrink-0 bg-zinc-950/95 backdrop-blur-md border-b border-zinc-800 px-3 sm:px-6 pb-3"
        style={{ paddingTop: 'max(var(--safe-top, 0px), 12px)' }}
      >
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 border border-zinc-700/80 flex items-center justify-center shrink-0 shadow">
              <LogoAUDIS size={22} color="#38bdf8" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-black tracking-tight text-white">AUDIS</span>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/30">
                  Légal &amp; Officiel
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 truncate">
                {activePage === 'privacy' && 'Politique de Confidentialité'}
                {activePage === 'terms' && "Conditions Générales d'Utilisation"}
                {activePage === 'about' && 'À Propos de Nous'}
                {activePage === 'contact' && 'Contactez-Nous'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <X size={16} />
            <span className="hidden sm:inline">Fermer</span>
          </button>
        </div>

        {/* Navigation Tabs across the 4 pages */}
        <nav className="max-w-4xl mx-auto mt-3 grid grid-cols-4 gap-1.5">
          {PAGE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activePage === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActivePage(tab.id)}
                className={`py-2 px-2 rounded-xl text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer border ${
                  active
                    ? 'bg-blue-600 text-white border-blue-500 shadow-lg shadow-blue-600/20'
                    : 'bg-zinc-900/90 text-zinc-400 hover:text-zinc-200 border-zinc-800'
                }`}
              >
                <Icon size={14} className="shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Scrollable Legal Document Body */}
      <main className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 pb-20">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* ===================================================================
              PAGE 1 : POLITIQUE DE CONFIDENTIALITÉ
             =================================================================== */}
          {activePage === 'privacy' && (
            <article className="space-y-6 text-sm text-zinc-300 leading-relaxed">
              {/* Document Hero Banner */}
              <section className="p-6 rounded-3xl bg-gradient-to-br from-zinc-900 via-blue-950/25 to-zinc-900 border border-zinc-800 space-y-4 shadow-xl">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-2xl bg-zinc-950 border border-blue-500/30 flex items-center justify-center shrink-0">
                    <LogoAUDIS size={34} color="#38bdf8" />
                  </div>
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                      Politique de Confidentialité — {OFFICIAL_INFO.appName}
                    </h1>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Dernière mise à jour : Novembre 2026 • {OFFICIAL_INFO.location}
                    </p>
                  </div>
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  La présente Politique de Confidentialité décrit avec une transparence totale la manière dont la plateforme{' '}
                  <strong className="text-white">{OFFICIAL_INFO.appName}</strong>, conçue et dirigée par{' '}
                  <strong className="text-white">{OFFICIAL_INFO.creator}</strong> à{' '}
                  <strong className="text-white">{OFFICIAL_INFO.location}</strong>, collecte, utilise, protège, stocke et supprime vos données personnelles lorsque vous utilisez notre application web, notre PWA installable ou nos services associés.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <div className="p-3 rounded-2xl bg-zinc-950/70 border border-zinc-800 text-xs">
                    <p className="font-bold text-emerald-400 flex items-center gap-1.5">
                      <ShieldCheck size={14} /> Zéro vente de données
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-1">
                      AUDIS ne vend JAMAIS vos données personnelles à des tiers.
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-zinc-950/70 border border-zinc-800 text-xs">
                    <p className="font-bold text-blue-400 flex items-center gap-1.5">
                      <Camera size={14} /> Caméra &amp; Micro stricts
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-1">
                      Activés UNIQUEMENT au clic explicite, jamais en arrière-plan.
                    </p>
                  </div>
                  <div className="p-3 rounded-2xl bg-zinc-950/70 border border-zinc-800 text-xs">
                    <p className="font-bold text-purple-400 flex items-center gap-1.5">
                      <Database size={14} /> Stockage Firebase
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-1">
                      Hébergement sécurisé avec contrôle de visibilité dans Paramètres.
                    </p>
                  </div>
                </div>
              </section>

              {/* Article 1 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-blue-500/15 text-blue-400 text-xs font-black">Article 1</span>
                  Identité du responsable du traitement
                </h2>
                <p>
                  L&apos;application <strong className="text-white">{OFFICIAL_INFO.appName}</strong> est éditée et administrée par{' '}
                  <strong className="text-white">{OFFICIAL_INFO.creator}</strong>, basé à{' '}
                  <strong className="text-white">{OFFICIAL_INFO.location}</strong>. Pour toute question relative à la protection de la vie privée ou à l&apos;exercice de vos droits, vous pouvez nous écrire à{' '}
                  <a href={`mailto:${OFFICIAL_INFO.email}`} className="text-blue-400 underline font-semibold">
                    {OFFICIAL_INFO.email}
                  </a>{' '}
                  ou nous joindre par téléphone / WhatsApp au{' '}
                  <a href={`tel:${OFFICIAL_INFO.phone.replace(/\s+/g, '')}`} className="text-blue-400 underline font-semibold">
                    {OFFICIAL_INFO.phone}
                  </a>.
                </p>
              </section>

              {/* Article 2 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-blue-500/15 text-blue-400 text-xs font-black">Article 2</span>
                  Données personnelles que nous collectons
                </h2>
                <p>
                  Pour faire fonctionner <strong className="text-white">AUDIS</strong> de manière fluide, fiable et sécurisée, nous collectons uniquement les données nécessaires à l&apos;utilisation des fonctionnalités que vous choisissez d&apos;utiliser :
                </p>
                <ul className="list-disc pl-5 space-y-2 text-zinc-300">
                  <li>
                    <strong className="text-white">Informations d&apos;identité et de compte Google :</strong> nom complet, pseudonyme, adresse email, photo de profil Google (ou photo importée volontairement par l&apos;utilisateur), identifiant unique Firebase, type de compte (<em>Étudiant Campus</em> ou <em>Commerçant &amp; Professionnel</em>), nom d&apos;établissement/université, faculté, nom de boutique, catégorie commerciale, biographie et jusqu&apos;à 5 liens de profil.
                  </li>
                  <li>
                    <strong className="text-white">Localisation déclarative :</strong> pays de résidence reconnu, ville ou quartier saisis volontairement dans les Paramètres pour faciliter la mise en relation locale et internationale.
                  </li>
                  <li>
                    <strong className="text-white">Coordonnées commerciales :</strong> numéro Mobile Money (Airtel Money, M-Pesa, Orange Money) enregistré volontairement par le vendeur dans les Paramètres afin que l&apos;acheteur puisse le contacter ou payer en direct, ainsi que les données de commandes et suivi d&apos;activité. Conformément aux règles d&apos;AUDIS, <strong className="text-white">ne divulguez jamais vos mots de passe, codes PIN Mobile Money ou codes secrets bancaires</strong>.
                  </li>
                  <li>
                    <strong className="text-white">Messages et communications :</strong> messages écrits privés, discussions de groupe, chaînes, réponses rapides, notes vocales audio, photos, vidéos, vidéos en forme, documents et fichiers partagés via la messagerie AUDIS.
                  </li>
                  <li>
                    <strong className="text-white">Contenus publics et directs :</strong> annonces de produits et services, vidéos courtes (Réels), commentaires écrits et vocaux, statuts éphémères 24h, likes, abonnements, listes de favoris et diffusions vidéo en direct (Live) ainsi que leurs commentaires.
                  </li>
                  <li>
                    <strong className="text-white">Données techniques et préférences locales :</strong> langue choisie parmi plus de 100 langues, thème visuel (y compris couleur personnalisée), paramètres de notifications, liste noire des contacts bloqués et réglages d&apos;économiseur de données.
                  </li>
                </ul>
              </section>

              {/* Article 3 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-blue-500/15 text-blue-400 text-xs font-black">Article 3</span>
                  Pourquoi nous collectons ces données (Finalités)
                </h2>
                <p>Chaque donnée collectée répond à un besoin concret de fonctionnement de la plateforme AUDIS :</p>
                <ul className="list-disc pl-5 space-y-2">
                  <li>
                    <strong className="text-white">Faire fonctionner la messagerie instantanée et les groupes :</strong> acheminer en temps réel vos messages texte, photos, fichiers, vidéos, statuts 24h et accusés de réception/lecture.
                  </li>
                  <li>
                    <strong className="text-white">Permettre les appels audio et vidéo ainsi que le Live :</strong> établir la connexion temps réel entre appelants et participants, appliquer les filtres de voix HD (réduction de bruit, suppression d&apos;écho, contrôle de gain) et activer le mode économiseur de données pour les connexions faibles.
                  </li>
                  <li>
                    <strong className="text-white">Sécuriser les échanges et lutter contre la fraude :</strong> conformément à la <strong className="text-white">Règle N°1 des Paramètres AUDIS</strong>, conserver l&apos;historique des discussions et accords au sein de la messagerie AUDIS permet à l&apos;équipe de médiation d&apos;examiner les preuves en cas de litige et de suspendre tout fraudeur.
                  </li>
                  <li>
                    <strong className="text-white">Personnaliser l&apos;application :</strong> afficher la langue sélectionnée, traduire les messages par correspondant, afficher les badges PRO réels vérifiés et envoyer uniquement les notifications autorisées.
                  </li>
                </ul>
              </section>

              {/* Article 4 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-400 text-xs font-black">Article 4</span>
                  Caméra et Microphone : Zéro activation automatique ou en arrière-plan
                </h2>
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2 text-xs sm:text-sm text-emerald-100">
                  <p className="font-bold flex items-center gap-2 text-emerald-300">
                    <Mic size={16} /> <Camera size={16} /> Engagement technique absolu d&apos;AUDIS
                  </p>
                  <p>
                    La caméra et le microphone de votre appareil ne s&apos;activent <strong className="text-white">JAMAIS</strong> au démarrage, à l&apos;ouverture de la page ni en arrière-plan. L&apos;accès matériel est demandé <strong className="text-white">UNIQUEMENT</strong> lorsque vous cliquez vous-même explicitement sur un bouton caméra ou micro (lancement d&apos;un appel audio/vidéo, décrochage d&apos;un appel, enregistrement d&apos;une note vocale, prise de vidéo/statut ou prise de parole en Live). Vous pouvez refuser l&apos;accès à tout moment sans plantage ni rechargement forcé de l&apos;application.
                  </p>
                </div>
              </section>

              {/* Article 5 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-blue-500/15 text-blue-400 text-xs font-black">Article 5</span>
                  Stockage sécurisé (Firebase) &amp; Stockage local sur l&apos;appareil
                </h2>
                <p>
                  Vos données de compte, profils, messages, statuts et annonces sont stockées de manière sécurisée sur les serveurs <strong className="text-white">Google Firebase</strong> (Firebase Authentication et Cloud Firestore) protégés par des règles d&apos;accès strictes. Les médias volumineux (photos, vidéos, fichiers audio) sont acheminés via notre infrastructure sécurisée dédiée.
                </p>
                <p>
                  En complément, conformément aux <strong className="text-white">Paramètres de Messagerie AUDIS</strong>, certaines données restent <strong className="text-white">strictement locales sur votre appareil</strong> et ne sont jamais envoyées à nos serveurs :
                </p>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>Les fonds d&apos;écran personnalisés de discussion (enregistrés uniquement dans le cache local de votre appareil).</li>
                  <li>L&apos;empreinte biométrique / verrouillage WebAuthn du cadenas de messagerie (vérifiée matériellement par votre téléphone ou ordinateur ; aucune donnée biométrique n&apos;est transmise à AUDIS).</li>
                  <li>Le cache hors-ligne et le téléchargement sélectif (Wi-Fi uniquement, cellulaire ou manuel), que vous pouvez vider à tout moment depuis Paramètres &gt; Stockage &amp; Données.</li>
                </ul>
              </section>

              {/* Article 6 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-400 text-xs font-black">Article 6</span>
                  Non-revente absolue des données et confidentialité entre utilisateurs
                </h2>
                <p>
                  <strong className="text-white">AUDIS ne vend, ne loue et ne cède JAMAIS vos données personnelles</strong> à des courtiers de données, régies publicitaires externes ou tiers commerciaux.
                </p>
                <p>
                  Conformément aux règles des Paramètres AUDIS (Règle N°8 et Règle N°9) : il est strictement interdit aux utilisateurs et prestataires de diffuser, copier, revendre les documents académiques ou privés d&apos;autrui sans autorisation explicite, ou d&apos;accéder aux données privées d&apos;un client lors de prestations techniques ou réparations matérielles.
                </p>
              </section>

              {/* Article 7 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-blue-500/15 text-blue-400 text-xs font-black">Article 7</span>
                  Vos contrôles de confidentialité intégrés dans les Paramètres
                </h2>
                <p>Depuis les Paramètres et les Paramètres Messagerie AUDIS, vous gardez un contrôle total sur votre vie privée :</p>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li><strong className="text-white">Visibilité ciblée :</strong> choisissez séparément qui peut voir votre photo de profil, vos statuts 24h, votre présence « En ligne » et votre dernière connexion « Vu à... » (Tout le monde, Mes correspondants ou Personne).</li>
                  <li><strong className="text-white">Accusés de lecture :</strong> activez ou désactivez les coches de lecture (1 V gris envoyé, 2 V gris remis, 2 V verts lu).</li>
                  <li><strong className="text-white">Liste Noire (Blacklist) :</strong> bloquez et débloquez instantanément tout correspondant indésirable.</li>
                  <li><strong className="text-white">Verrouillage PIN &amp; Biométrie :</strong> protégez votre messagerie par un code PIN à 4 chiffres et/ou empreinte digitale avec récupération par email.</li>
                  <li><strong className="text-white">Mode Ne pas déranger &amp; Notifications :</strong> gérez vos plages horaires calmes et choisissez exactement quelles alertes recevoir (messages privés, abonnements, rappels).</li>
                  <li><strong className="text-white">Sauvegarde et exportation :</strong> exportez vos conversations en fichier JSON ou videz le cache local en un clic.</li>
                </ul>
              </section>

              {/* Article 8 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-blue-500/15 text-blue-400 text-xs font-black">Article 8</span>
                  Protection des mineurs (13 ans minimum)
                </h2>
                <p>
                  L&apos;utilisation d&apos;AUDIS est réservée aux personnes âgées d&apos;au moins <strong className="text-white">13 ans</strong>. Nous ne collectons pas sciemment de données personnelles auprès d&apos;enfants de moins de 13 ans. Si un parent ou tuteur constate qu&apos;un mineur de moins de 13 ans a créé un compte, il peut contacter immédiatement{' '}
                  <a href={`mailto:${OFFICIAL_INFO.email}`} className="text-blue-400 underline">{OFFICIAL_INFO.email}</a>{' '}
                  pour suppression immédiate.
                </p>
              </section>

              {/* Article 9 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-400 text-xs font-black">Article 9</span>
                  Conservation, droits d&apos;accès et suppression de votre compte
                </h2>
                <p>
                  Vos données sont conservées tant que votre compte reste actif afin de maintenir votre historique de messagerie, vos annonces, votre réputation et vos preuves de sécurité.
                </p>
                <p>
                  Vous disposez à tout moment du droit d&apos;accéder à vos informations, de les modifier directement depuis votre profil et les Paramètres, ou de demander la <strong className="text-white">suppression complète et définitive de votre compte et de toutes vos données personnelles</strong> en envoyant un email à{' '}
                  <a href={`mailto:${OFFICIAL_INFO.email}`} className="text-blue-400 underline font-bold">
                    {OFFICIAL_INFO.email}
                  </a>{' '}
                  (ou par WhatsApp au <strong className="text-white">{OFFICIAL_INFO.phone}</strong>). Votre demande est traitée dans un délai de réponse initial de <strong className="text-white">24h - 48h</strong>.
                </p>
              </section>
            </article>
          )}

          {/* ===================================================================
              PAGE 2 : CONDITIONS D'UTILISATION
             =================================================================== */}
          {activePage === 'terms' && (
            <article className="space-y-6 text-sm text-zinc-300 leading-relaxed">
              {/* Hero */}
              <section className="p-6 rounded-3xl bg-gradient-to-br from-zinc-900 via-indigo-950/25 to-zinc-900 border border-zinc-800 space-y-4 shadow-xl">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-2xl bg-zinc-950 border border-indigo-500/30 flex items-center justify-center shrink-0">
                    <LogoAUDIS size={34} color="#38bdf8" />
                  </div>
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                      Conditions Générales d&apos;Utilisation — {OFFICIAL_INFO.appName}
                    </h1>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Plateforme AUDIS • Créateur : {OFFICIAL_INFO.creator} • {OFFICIAL_INFO.location}
                    </p>
                  </div>
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  En créant un compte, en cochant la case d&apos;acceptation ou en utilisant l&apos;application <strong className="text-white">AUDIS</strong>, vous acceptez sans réserve les présentes Conditions Générales d&apos;Utilisation ainsi que l&apos;intégralité des <strong className="text-white">21 Règles de Sécurité &amp; Charte Communautaire</strong> accessibles à tout moment dans l&apos;espace Paramètres de l&apos;application.
                </p>
              </section>

              {/* Article 1 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-400 text-xs font-black">Article 1</span>
                  Éligibilité : Âge minimum de 13 ans et unicité du compte
                </h2>
                <p>
                  Pour accéder à <strong className="text-white">AUDIS</strong> et créer un compte (Étudiant Campus ou Commerçant &amp; Professionnel), vous devez être âgé d&apos;au moins <strong className="text-white">13 ans et plus</strong>. Si vous êtes mineur selon la législation de votre pays, vous confirmez utiliser AUDIS sous la supervision et avec l&apos;accord de vos parents ou représentants légaux.
                </p>
                <p>
                  Conformément à la <strong className="text-white">Règle N°16 des Paramètres AUDIS</strong>, chaque utilisateur s&apos;engage à ne posséder qu&apos;un seul compte personnel actif associé à son identité réelle et à fournir des informations exactes et vérifiables sur son statut universitaire ou commercial (<strong className="text-white">Règle N°3</strong>).
                </p>
              </section>

              {/* Article 2 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-400 text-xs font-black">Article 2</span>
                  Règles de conduite : Interdiction absolue d&apos;insultes, harcèlement et contenus interdits
                </h2>
                <p>
                  Conformément à la <strong className="text-white">Règle N°13</strong> (Courtoisie &amp; Respect Mutuel) et à la <strong className="text-white">Règle N°10</strong> (Produits Autorisés Uniquement) issues des Paramètres d&apos;AUDIS :
                </p>
                <ul className="list-disc pl-5 space-y-2">
                  <li>
                    Il est strictement interdit d&apos;insulter, harceler, intimider, menacer, diffamer ou discriminer un autre membre en messagerie, dans les commentaires vidéo, en Live ou sur les annonces.
                  </li>
                  <li>
                    Il est formellement interdit de publier, envoyer ou promouvoir des contenus illicites, violents, haineux, pornographiques, des armes, drogues, substances prohibées, contrefaçons ou escroqueries.
                  </li>
                  <li>
                    <strong className="text-white">Intégrité académique (Règle N°2) :</strong> l&apos;aide aux devoirs proposée sur la plateforme doit constituer un accompagnement ou tutorat d&apos;apprentissage ; toute fraude académique flagrante est interdite.
                  </li>
                  <li>
                    <strong className="text-white">Protection des systèmes et de la vie privée (Règles N°8 &amp; N°9) :</strong> défense absolue de copier/revendre des documents sans droit ou de consulter les données privées d&apos;un client lors d&apos;une réparation matérielle.
                  </li>
                </ul>
              </section>

              {/* Article 3 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-400 text-xs font-black">Article 3</span>
                  Responsabilité de l&apos;utilisateur sur ses publications et échanges
                </h2>
                <p>
                  Chaque utilisateur est <strong className="text-white">entièrement et personnellement responsable</strong> de tout ce qu&apos;il publie, diffuse ou envoie sur AUDIS : messages texte, notes vocales, appels audio/vidéo, photos, vidéos, fichiers, statuts 24h, commentaires, diffusions Live et fiches produits/services.
                </p>
                <p>
                  Les vendeurs et prestataires garantissent la transparence des prix (Règle N°4), l&apos;état exact du matériel d&apos;occasion (Règle N°11), le respect des délais convenus (Règle N°6), la mise à jour de disponibilité de leurs offres (Règle N°19) ainsi qu&apos;une garantie de conformité et service après-vente de 48 heures minimum après remise (Règle N°18).
                </p>
              </section>

              {/* Article 4 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-400 text-xs font-black">Article 4</span>
                  Règle N°1 des Paramètres : Sécurité des discussions et Transactions
                </h2>
                <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-2 text-xs sm:text-sm text-rose-100">
                  <p className="font-bold text-rose-300 uppercase tracking-wider text-xs">
                    Règle fondamentale issue des Paramètres AUDIS (Règles N°1, N°5, N°12, N°14 &amp; N°15)
                  </p>
                  <p>
                    <strong className="text-white">AUDIS ne touche pas à l&apos;argent</strong> et les transactions financières entre acheteurs et vendeurs s&apos;effectuent directement entre eux (main propre ou Mobile Money) et ne concernent pas AUDIS. Toutefois, <strong className="text-white">toutes vos discussions, négociations, photos et accords doivent obligatoirement se passer UNIQUEMENT dans la messagerie AUDIS</strong> et nulle part ailleurs. Si vous quittez la messagerie AUDIS et êtes victime d&apos;une arnaque ailleurs, AUDIS ne disposera d&apos;aucune preuve vérifiable et ne pourra pas arbitrer ni sanctionner le fraudeur.
                  </p>
                  <p>
                    Pour les échanges physiques, privilégiez toujours des lieux publics et fréquentés (campus, bibliothèques, points officiels) et ne partagez jamais vos codes secrets Mobile Money ou mots de passe.
                  </p>
                </div>
              </section>

              {/* Article 5 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-400 text-xs font-black">Article 5</span>
                  Signalement, modération et suspension de compte
                </h2>
                <p>
                  Tout membre a le devoir de signaler un contenu, une annonce ou un utilisateur suspect ou contraire à la charte (Règle N°17). <strong className="text-white">AUDIS se réserve le droit de restreindre, suspendre temporairement ou supprimer définitivement, sans préavis, tout compte qui ne respecte pas les présentes Conditions d&apos;Utilisation ou les 21 Règles des Paramètres</strong>, notamment en cas d&apos;arnaque prouvée dans la messagerie, de harcèlement, d&apos;insultes, de fraude ou de mise en danger de la communauté.
                </p>
                <p>
                  Les utilisateurs disposent également de la fonction <strong className="text-white">Liste Noire (Blacklist)</strong> dans Paramètres Messagerie pour bloquer immédiatement tout interlocuteur indésirable.
                </p>
              </section>

              {/* Article 6 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-zinc-700 text-zinc-200 text-xs font-black">Article 6</span>
                  Disponibilité du service et limitation de garantie
                </h2>
                <p>
                  Bien qu&apos;AUDIS soit optimisée pour fonctionner même avec une faible connexion internet (avec cache hors-ligne et mode économiseur de données), <strong className="text-white">AUDIS fournit le service « en l&apos;état » et ne garantit pas un fonctionnement à 100 % sans coupure</strong>, sans erreur technique, sans maintenance planifiée ou sans interruption liée aux opérateurs télécoms, aux réseaux mobiles ou à des cas de force majeure.
                </p>
              </section>

              {/* Article 7 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-400 text-xs font-black">Article 7</span>
                  Récapitulatif des 21 Règles de la Charte AUDIS (Paramètres)
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-zinc-300">
                  {[
                    '1. Discussions 100% dans AUDIS pour garantir les preuves',
                    '2. Intégrité académique & tutorat honnête',
                    '3. Authenticité vérifiable des profils étudiants et pros',
                    '4. Transparence tarifaire sans frais cachés',
                    '5. Remises physiques en lieux publics sécurisés',
                    '6. Respect strict des délais convenus',
                    '7. Qualité et conformité des travaux et articles',
                    '8. Confidentialité des documents et travaux tiers',
                    '9. Respect des données privées sur matériel confié',
                    '10. Produits licites uniquement (zéro contrefaçon/illicite)',
                    '11. Signalement honnête des défauts du matériel d’occasion',
                    '12. Conservation des preuves dans la messagerie AUDIS',
                    '13. Courtoisie absolue (zéro insulte ni harcèlement)',
                    '14. Médiation impartiale par le support AUDIS',
                    '15. Zéro partage de mots de passe ou PIN Mobile Money',
                    '16. Un seul compte personnel par identité réelle',
                    '17. Signalement communautaire des abus',
                    '18. Garantie vendeur & SAV minimum 48 heures',
                    '19. Mise à jour rapide des stocks et disponibilités',
                    '20. Exigence de qualité des comptes Commerçant & Pro',
                    '21. Entraide et solidarité campus & internationale',
                  ].map((item) => (
                    <div key={item} className="p-2.5 rounded-xl bg-zinc-950/70 border border-zinc-800/80">
                      {item}
                    </div>
                  ))}
                </div>
              </section>

              {/* Article 8 */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-2">
                <h2 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-400 text-xs font-black">Article 8</span>
                  Médiation, modifications et contact légal
                </h2>
                <p>
                  AUDIS peut actualiser les présentes Conditions d&apos;Utilisation pour suivre l&apos;évolution technique et légale de la plateforme. Pour toute question, médiation ou réclamation, contactez <strong className="text-white">{OFFICIAL_INFO.creator}</strong> à{' '}
                  <a href={`mailto:${OFFICIAL_INFO.email}`} className="text-blue-400 underline">{OFFICIAL_INFO.email}</a>{' '}
                  ou au <strong className="text-white">{OFFICIAL_INFO.phone}</strong> ({OFFICIAL_INFO.location}).
                </p>
              </section>
            </article>
          )}

          {/* ===================================================================
              PAGE 3 : À PROPOS DE NOUS
             =================================================================== */}
          {activePage === 'about' && (
            <article className="space-y-6 text-sm text-zinc-300 leading-relaxed">
              {/* Grand Logo Hero */}
              <section className="p-8 rounded-3xl bg-gradient-to-b from-zinc-900 via-sky-950/25 to-zinc-900 border border-zinc-800 text-center space-y-4 shadow-2xl">
                <div className="w-24 h-24 rounded-3xl bg-zinc-950 border border-sky-400/30 flex items-center justify-center mx-auto shadow-xl shadow-sky-500/10">
                  <LogoAUDIS size={62} color="#38bdf8" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                    À Propos de {OFFICIAL_INFO.appName}
                  </h1>
                  <p className="text-xs sm:text-sm font-semibold text-sky-400">
                    Créée le {OFFICIAL_INFO.foundedDate} à {OFFICIAL_INFO.location}
                  </p>
                </div>
                <p className="max-w-xl mx-auto text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  Fondée par <strong className="text-white">{OFFICIAL_INFO.creator}</strong>, <strong className="text-white">{OFFICIAL_INFO.appName}</strong> est née d&apos;une vision simple et ambitieuse depuis <strong className="text-white">{OFFICIAL_INFO.location}</strong> : rapprocher les étudiants, les créateurs, les commerçants et les familles sur une plateforme rapide, humaine et accessible partout.
                </p>
              </section>

              {/* Notre Histoire */}
              <section className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
                <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                  <Sparkles size={18} className="text-amber-400" />
                  1. L&apos;histoire d&apos;AUDIS (Goma, 1er novembre 2026)
                </h2>
                <p>
                  Le <strong className="text-white">{OFFICIAL_INFO.foundedDate}</strong>, à <strong className="text-white">{OFFICIAL_INFO.location}</strong>, <strong className="text-white">{OFFICIAL_INFO.creator}</strong> a lancé <strong className="text-white">AUDIS</strong> pour répondre aux réalités concrètes des utilisateurs et des campus africains et internationaux : pouvoir échanger librement, vendre et acheter des services ou produits en confiance, appeler ses proches ou ses clients, et partager en vidéo ou en direct sans être bloqué par une connexion instable.
                </p>
                <p>
                  Partie de Goma, en République Démocratique du Congo, la plateforme AUDIS rassemble aujourd&apos;hui une communauté mondiale qui combine communication instantanée, appels clairs, commerce de proximité et création vidéo dans une interface moderne installable en PWA sur mobile et ordinateur.
                </p>
              </section>

              {/* Notre Mission */}
              <section className="p-6 rounded-2xl bg-gradient-to-r from-blue-950/40 via-zinc-900 to-zinc-900 border border-blue-500/30 space-y-3">
                <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                  <Globe size={18} className="text-blue-400" />
                  2. Notre Mission
                </h2>
                <p className="text-base font-bold text-sky-200">
                  « Permettre à tout le monde de communiquer facilement — discuter, appeler en vidéo, partager, en direct, même avec une petite connexion. »
                </p>
                <p>
                  Chaque brique technologique d&apos;AUDIS est optimisée pour la réalité du terrain : réduction automatique du débit vidéo sur réseau faible (passage adaptatif 720p vers 480p en priorisant la voix), filtres vocaux HD anti-bruit, économiseur de données dans les appels, cache hors-ligne et téléchargement sélectif des médias.
                </p>
              </section>

              {/* Ce que fait AUDIS */}
              <section className="p-6 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-4">
                <h2 className="text-lg font-extrabold text-white">
                  3. Ce que vous pouvez faire sur AUDIS
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3.5 rounded-2xl bg-zinc-950/70 border border-zinc-800 space-y-1">
                    <p className="font-bold text-white flex items-center gap-1.5">
                      <MessageSquare size={15} className="text-blue-400" /> Messagerie, Groupes &amp; Traduction
                    </p>
                    <p className="text-zinc-400">
                      Discussions privées, groupes, notes vocales, partage de fichiers, statuts 24h, cadenas PIN/empreinte et traduction dans plus de 100 langues.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-zinc-950/70 border border-zinc-800 space-y-1">
                    <p className="font-bold text-white flex items-center gap-1.5">
                      <Phone size={15} className="text-emerald-400" /> Appels Audio &amp; Vidéo HD
                    </p>
                    <p className="text-zinc-400">
                      Appels fluides 1-à-1 et de groupe avec filtres vocaux professionnels et économiseur de données sur réseau cellulaire.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-zinc-950/70 border border-zinc-800 space-y-1">
                    <p className="font-bold text-white flex items-center gap-1.5">
                      <Video size={15} className="text-rose-400" /> Vidéos &amp; Live en Direct
                    </p>
                    <p className="text-zinc-400">
                      Studio de publication vidéo, vidéos en forme, commentaires vocaux et directs interactifs avec prise de parole contrôlée.
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-zinc-950/70 border border-zinc-800 space-y-1">
                    <p className="font-bold text-white flex items-center gap-1.5">
                      <ShieldCheck size={15} className="text-amber-400" /> Confiance &amp; Charte 21 Règles
                    </p>
                    <p className="text-zinc-400">
                      Protection active de la communauté, contrôle strict de la vie privée dans les Paramètres et transparence totale.
                    </p>
                  </div>
                </div>
              </section>

              {/* Fiche d'identité officielle */}
              <section className="p-5 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-2 text-xs">
                <h2 className="text-sm font-extrabold text-white uppercase tracking-wider">
                  4. Fiche d&apos;identité officielle
                </h2>
                <p><strong className="text-zinc-400">Plateforme :</strong> <span className="text-white font-bold">{OFFICIAL_INFO.appName}</span></p>
                <p><strong className="text-zinc-400">Fondateur &amp; Créateur :</strong> <span className="text-white font-bold">{OFFICIAL_INFO.creator}</span></p>
                <p><strong className="text-zinc-400">Date de création :</strong> <span className="text-white">{OFFICIAL_INFO.foundedDate}</span></p>
                <p><strong className="text-zinc-400">Siège / Lieu :</strong> <span className="text-white">{OFFICIAL_INFO.location}</span></p>
                <p><strong className="text-zinc-400">Email officiel :</strong> <span className="text-blue-400">{OFFICIAL_INFO.email}</span></p>
                <p><strong className="text-zinc-400">Téléphone / WhatsApp :</strong> <span className="text-emerald-400">{OFFICIAL_INFO.phone}</span></p>
              </section>
            </article>
          )}

          {/* ===================================================================
              PAGE 4 : CONTACTEZ-NOUS
             =================================================================== */}
          {activePage === 'contact' && (
            <article className="space-y-6 text-sm text-zinc-300 leading-relaxed">
              {/* Hero */}
              <section className="p-6 rounded-3xl bg-gradient-to-br from-zinc-900 via-emerald-950/20 to-zinc-900 border border-zinc-800 space-y-3 shadow-xl">
                <div className="flex items-center gap-3">
                  <div className="w-14 h-14 rounded-2xl bg-zinc-950 border border-emerald-500/30 flex items-center justify-center shrink-0">
                    <LogoAUDIS size={34} color="#38bdf8" />
                  </div>
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                      Contactez-Nous — {OFFICIAL_INFO.appName}
                    </h1>
                    <p className="text-xs text-emerald-400 font-bold flex items-center gap-1.5 mt-0.5">
                      <Clock size={13} /> On répond en 24h - 48h
                    </p>
                  </div>
                </div>
                <p className="text-xs sm:text-sm text-zinc-300">
                  Une question sur votre compte, une demande de suppression de données, un signalement ou une suggestion pour <strong className="text-white">{OFFICIAL_INFO.appName}</strong> ? L&apos;équipe dirigée par <strong className="text-white">{OFFICIAL_INFO.creator}</strong> à <strong className="text-white">{OFFICIAL_INFO.location}</strong> vous écoute et répond sous <strong className="text-white">24h - 48h</strong>.
                </p>
              </section>

              {/* Direct Contact Cards */}
              <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                      <Mail size={14} className="text-blue-400" /> Email officiel
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyEmail}
                      className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 flex items-center gap-1 cursor-pointer"
                    >
                      {copiedEmail ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                      <span>{copiedEmail ? 'Copié' : 'Copier'}</span>
                    </button>
                  </div>
                  <a
                    href={`mailto:${OFFICIAL_INFO.email}`}
                    className="block text-sm font-extrabold text-blue-400 hover:underline break-all"
                  >
                    {OFFICIAL_INFO.email}
                  </a>
                  <p className="text-[11px] text-zinc-500">On répond en 24h - 48h</p>
                </div>

                <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                    <Phone size={14} className="text-emerald-400" /> Téléphone / WhatsApp
                  </span>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <a
                      href={`tel:${OFFICIAL_INFO.phone.replace(/\s+/g, '')}`}
                      className="text-sm font-extrabold text-emerald-400 hover:underline"
                    >
                      {OFFICIAL_INFO.phone}
                    </a>
                    <a
                      href={`https://wa.me/${OFFICIAL_INFO.whatsappDigits}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold flex items-center gap-1"
                    >
                      <span>WhatsApp</span>
                      <ExternalLink size={11} />
                    </a>
                  </div>
                  <p className="text-[11px] text-zinc-500 flex items-center gap-1">
                    <MapPin size={11} /> {OFFICIAL_INFO.location}
                  </p>
                </div>
              </section>

              {/* Contact Form */}
              <section className="p-5 sm:p-6 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h2 className="text-base font-extrabold text-white">Envoyer un message direct</h2>
                    <p className="text-xs text-zinc-400">
                      Destinataire : <span className="text-blue-400 font-semibold">{OFFICIAL_INFO.email}</span> • On répond en 24h - 48h
                    </p>
                  </div>
                </div>

                {contactError && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold">
                    {contactError}
                  </div>
                )}

                {contactSent && (
                  <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs space-y-1">
                    <p className="font-bold flex items-center gap-1.5 text-emerald-300">
                      <CheckCircle2 size={15} /> Votre message vers {OFFICIAL_INFO.email} est prêt !
                    </p>
                    <p>
                      Si votre application de messagerie ne s&apos;est pas ouverte automatiquement, écrivez-nous directement à{' '}
                      <strong className="text-white">{OFFICIAL_INFO.email}</strong> ou sur WhatsApp au{' '}
                      <strong className="text-white">{OFFICIAL_INFO.phone}</strong>. On répond en 24h - 48h.
                    </p>
                  </div>
                )}

                <form onSubmit={handleContactSubmit} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1">
                      Nom complet *
                    </label>
                    <div className="relative">
                      <User size={15} className="absolute left-3.5 top-3 text-zinc-500" />
                      <input
                        type="text"
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="Votre nom complet"
                        required
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1">
                      Votre Email *
                    </label>
                    <div className="relative">
                      <Mail size={15} className="absolute left-3.5 top-3 text-zinc-500" />
                      <input
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="vous@exemple.com"
                        required
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1">
                      Message *
                    </label>
                    <textarea
                      value={contactMessage}
                      onChange={(e) => setContactMessage(e.target.value)}
                      rows={5}
                      placeholder="Décrivez votre question, demande ou problème..."
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 resize-y"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-xs shadow-lg flex items-center justify-center gap-2 cursor-pointer transition-all"
                  >
                    <Send size={15} />
                    <span>Envoyer à {OFFICIAL_INFO.email}</span>
                  </button>
                </form>
              </section>
            </article>
          )}

          {/* Persistent Official Legal Footer */}
          <footer className="pt-4 border-t border-zinc-800/80 text-center text-[11px] text-zinc-500 space-y-1">
            <p className="font-semibold text-zinc-400">
              {OFFICIAL_INFO.appName} — Créé par {OFFICIAL_INFO.creator}
            </p>
            <p>
              {OFFICIAL_INFO.location} • {OFFICIAL_INFO.email} • {OFFICIAL_INFO.phone}
            </p>
          </footer>
        </div>
      </main>
    </div>
  );
};

export default LegalPagesModal;
