import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Mail, Phone, Lock, User, AlertCircle, Sparkles, CheckCircle2, Gift, GraduationCap, Building2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import LogoAUDIS from './LogoAUDIS';
import { getStoredReferralCode, setStoredReferralCode } from '../utils/referral';
import { UserAccountType } from '../types';
import LegalPagesModal, { LegalPageId } from './LegalPagesModal';

export const AuthModal: React.FC = () => {
  const { 
    isAuthModalOpen, 
    closeAuthModal, 
    authModalReason, 
    authError,
    clearAuthError,
    signInWithGoogle, 
    signInWithEmail, 
    signUpWithEmail, 
    signInWithPhoneMock 
  } = useAuth();
  const { t } = useLanguage();

  const [mode, setMode] = useState<'google' | 'email' | 'phone'>('google');
  const [isRegister, setIsRegister] = useState(false);
  const [accountType, setAccountType] = useState<UserAccountType>('student');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [referralInput, setReferralInput] = useState<string>(() => getStoredReferralCode() || '');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [legalPage, setLegalPage] = useState<LegalPageId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  React.useEffect(() => {
    if (isAuthModalOpen) {
      const code = getStoredReferralCode();
      if (code) {
        setReferralInput(code);
        setIsRegister(true);
      }
      if (authError) {
        setError(authError);
      }
    }
  }, [isAuthModalOpen, authError]);

  if (!isAuthModalOpen) return null;

  const handleGoogleSignIn = async () => {
    if (!acceptedTerms) {
      setError("Cochez la case « J'accepte » pour continuer avec Google.");
      return;
    }
    setError(null);
    clearAuthError();
    setLoading(true);
    try {
      sessionStorage.setItem('audis_chosen_account_type', accountType);
      if (businessName.trim()) {
        sessionStorage.setItem('audis_chosen_business_name', businessName.trim());
      }
      if (referralInput.trim()) {
        setStoredReferralCode(referralInput.trim());
      }
      await signInWithGoogle();
    } catch (err: any) {
      if (err.code === 'auth/popup-closed-by-user') {
        setError('Fenêtre de connexion fermée');
      } else if (err.code === 'auth/unauthorized-domain' || (err.message && (err.message.includes('unauthorized-domain') || err.message.includes('Domaine non autorisé')))) {
        setError('Domaine non autorisé dans Firebase');
      } else {
        setError(err.message || 'Erreur lors de la connexion Google');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    if (referralInput.trim()) {
      setStoredReferralCode(referralInput.trim());
    }
    try {
      if (isRegister) {
        if (!name.trim()) throw new Error('Veuillez entrer votre nom complet');
        sessionStorage.setItem('audis_chosen_account_type', accountType);
        if (businessName.trim()) {
          sessionStorage.setItem('audis_chosen_business_name', businessName.trim());
        }
        await signUpWithEmail(email, password, name, accountType, businessName.trim() || undefined);
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err: any) {
      setError(err.message || 'Identifiants invalides');
    } finally {
      setLoading(false);
    }
  };

  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    if (referralInput.trim()) {
      setStoredReferralCode(referralInput.trim());
    }
    try {
      if (!phone.trim()) throw new Error('Entrez votre numéro (+243...)');
      const cleanPhone = phone.startsWith('+243') ? phone : `+243${phone.replace(/^0/, '')}`;
      const defaultName = name.trim() || (accountType === 'business' ? 'Professionnel AUDIS' : 'Membre AUDIS');
      sessionStorage.setItem('audis_chosen_account_type', accountType);
      await signInWithPhoneMock(cleanPhone, defaultName, accountType, businessName.trim() || undefined);
    } catch (err: any) {
      setError(err.message || 'Numéro invalide');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-md"
        style={{ paddingTop: 'max(var(--safe-top, 0px), 12px)' }}
      >
        <motion.div
          initial={{ opacity: 0, y: 100 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 100 }}
          transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          className="relative w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-t-[32px] sm:rounded-[32px] p-6 text-zinc-100 shadow-2xl max-h-[92dvh] overflow-y-auto no-scrollbar"
        >
          {/* Header gradient glow */}
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-20 bg-blue-500/15 blur-3xl rounded-full pointer-events-none" />

          {/* Close Button */}
          <button
            onClick={closeAuthModal}
            className="absolute top-5 right-5 p-2 rounded-full bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            <X size={18} />
          </button>

          {/* Logo & Headline */}
          <div className="text-center pt-2 pb-4">
            <div className="flex items-center justify-center mb-3">
              <div className="w-12 h-12 rounded-2xl bg-zinc-800/90 border border-zinc-700/60 flex items-center justify-center shadow-lg">
                <LogoAUDIS size={30} color="#38bdf8" />
              </div>
            </div>
            <h3 className="text-xl font-bold tracking-tight text-white flex items-center justify-center gap-2">
              AUDIS
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/30">
                Campus & Pro
              </span>
            </h3>
            <p className="text-xs text-zinc-400 mt-1 max-w-xs mx-auto">
              {authModalReason || t.loginRequiredDesc}
            </p>
          </div>

          {/* Choix du Rôle / Type de Compte */}
          <div className="mb-3.5 space-y-1.5">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Type de compte *
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAccountType('student')}
                className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
                  accountType === 'student'
                    ? 'border-blue-500 bg-blue-500/15 ring-1 ring-blue-500 shadow-sm'
                    : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1">
                  <GraduationCap size={15} className={accountType === 'student' ? 'text-blue-400' : 'text-zinc-500'} />
                  <span className="text-xs font-bold text-white">Étudiant Campus</span>
                </div>
                <p className="text-[10px] text-zinc-400 leading-tight">
                  Services, notes, cours & objets campus.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setAccountType('business')}
                className={`p-2.5 rounded-2xl border text-left transition-all cursor-pointer ${
                  accountType === 'business'
                    ? 'border-amber-500 bg-amber-500/15 ring-1 ring-amber-500 shadow-sm'
                    : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center gap-1.5 mb-1">
                  <Building2 size={15} className={accountType === 'business' ? 'text-amber-400' : 'text-zinc-500'} />
                  <span className="text-xs font-bold text-white">Commerçant & Pro</span>
                </div>
                <p className="text-[10px] text-zinc-400 leading-tight">
                  Produits et prestations professionnelles.
                </p>
              </button>
            </div>

            {accountType === 'business' && (
              <div className="pt-1">
                <input
                  type="text"
                  placeholder="Nom de votre boutique / entreprise (optionnel)"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-amber-500/40 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
                />
              </div>
            )}
          </div>

          {/* Code parrain / ID de parrain (optionnel) */}
          <div className="mb-4 p-3 rounded-2xl bg-zinc-950/70 border border-zinc-800/90 shadow-inner">
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[11px] font-semibold text-zinc-300 flex items-center gap-1.5">
                <Gift size={13} className="text-amber-400" />
                <span>Code parrain / ID de parrain (optionnel)</span>
              </label>
              {referralInput.trim() ? (
                <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                  Bonus actif
                </span>
              ) : (
                <span className="text-[10px] text-zinc-500 italic">Non obligatoire</span>
              )}
            </div>

            <div className="relative">
              <input
                type="text"
                placeholder="Ex: PATRICK82 ou ID de votre parrain"
                value={referralInput}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  setReferralInput(val);
                  setStoredReferralCode(val);
                }}
                className="w-full px-3.5 py-2 bg-zinc-900 border border-zinc-700/70 rounded-xl text-xs text-white placeholder-zinc-500 font-mono tracking-wider focus:outline-none focus:border-amber-400 transition-colors uppercase"
              />
            </div>

            <p className="text-[10px] text-zinc-400 mt-1.5 leading-snug">
              {referralInput.trim() ? (
                <span className="text-amber-300">
                  🎁 Vous obtiendrez le badge <strong>Nouveau - Parrainé</strong> et vos <strong>3 premières annonces boostées 3 jours</strong> !
                </span>
              ) : (
                <span>
                  Facultatif : Entrez le code ou l&apos;ID de votre parrain pour débloquer vos récompenses de bienvenue.
                </span>
              )}
            </p>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle size={16} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* MANDATORY LEGAL ACCEPTANCE CHECKBOX JUST BEFORE GOOGLE BUTTON */}
          <div className="mb-3.5 p-3 rounded-2xl bg-zinc-950/80 border border-zinc-800">
            <label className="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => {
                  setAcceptedTerms(e.target.checked);
                  if (e.target.checked && error?.includes("J'accepte")) {
                    setError(null);
                  }
                }}
                className="mt-0.5 w-4 h-4 accent-blue-600 rounded cursor-pointer shrink-0"
              />
              <span className="text-[11px] text-zinc-300 leading-relaxed">
                <strong className="text-white">J&apos;accepte</strong> — En continuant, tu acceptes nos{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setLegalPage('terms');
                  }}
                  className="text-blue-400 hover:text-blue-300 underline font-semibold cursor-pointer"
                >
                  Conditions d&apos;Utilisation
                </button>{' '}
                et notre{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setLegalPage('privacy');
                  }}
                  className="text-blue-400 hover:text-blue-300 underline font-semibold cursor-pointer"
                >
                  Politique de Confidentialité
                </button>
              </span>
            </label>
          </div>

          {/* MAIN BIG GOOGLE BUTTON */}
          <div className="space-y-2 mb-5">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading || !acceptedTerms}
              className={`w-full flex items-center justify-center gap-3 py-3.5 px-4 bg-white text-zinc-800 font-semibold text-sm rounded-2xl shadow-lg shadow-white/5 transition-all border border-zinc-200 ${
                loading || !acceptedTerms
                  ? 'opacity-50 cursor-not-allowed'
                  : 'hover:bg-zinc-50 active:scale-[0.98] cursor-pointer'
              }`}
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>{loading ? 'Connexion en cours...' : t.googleSignIn}</span>
            </button>
            {!acceptedTerms && (
              <p className="text-[10px] text-amber-400/90 text-center">
                Cochez « J&apos;accepte » ci-dessus pour activer la connexion avec Google.
              </p>
            )}
          </div>

          {/* Divider */}
          <div className="relative flex items-center justify-center my-4">
            <div className="border-t border-zinc-800 w-full" />
            <span className="bg-zinc-900 px-3 text-[11px] uppercase tracking-wider text-zinc-500 shrink-0">
              Ou options campus
            </span>
            <div className="border-t border-zinc-800 w-full" />
          </div>

          {/* Mode Switch Tabs */}
          <div className="grid grid-cols-2 gap-2 mb-4 p-1 bg-zinc-950/60 rounded-xl border border-zinc-800/80">
            <button
              onClick={() => { setMode('email'); setError(null); }}
              className={`py-2 text-xs font-medium rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                mode === 'email' ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Mail size={14} />
              <span>Email & Mot de passe</span>
            </button>
            <button
              onClick={() => { setMode('phone'); setError(null); }}
              className={`py-2 text-xs font-medium rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                mode === 'phone' ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Phone size={14} />
              <span>Numéro (+243)</span>
            </button>
          </div>

          {/* EMAIL FORM */}
          {mode === 'email' && (
            <form onSubmit={handleEmailSubmit} className="space-y-3">
              {isRegister && (
                <div>
                  <div className="relative">
                    <User size={15} className="absolute left-3.5 top-3.5 text-zinc-500" />
                    <input
                      type="text"
                      placeholder="Nom complet (ex: Patrick Baraka)"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 bg-zinc-800/60 border border-zinc-700/60 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 transition-colors"
                      required
                    />
                  </div>
                </div>
              )}

              <div>
                <div className="relative">
                  <Mail size={15} className="absolute left-3.5 top-3.5 text-zinc-500" />
                  <input
                    type="email"
                    placeholder="Adresse email étudiant"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-zinc-800/60 border border-zinc-700/60 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 transition-colors"
                    required
                  />
                </div>
              </div>

              <div>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-3.5 text-zinc-500" />
                  <input
                    type="password"
                    placeholder="Mot de passe (6 caractères min.)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-zinc-800/60 border border-zinc-700/60 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 transition-colors"
                    required
                    minLength={6}
                  />
                </div>
              </div>

              {isRegister && (
                <div>
                  <div className="relative">
                    <Gift size={15} className="absolute left-3.5 top-3.5 text-amber-400" />
                    <input
                      type="text"
                      placeholder="Code parrain / ID de parrain (optionnel)"
                      value={referralInput}
                      onChange={(e) => {
                        const val = e.target.value.trim();
                        setReferralInput(val);
                        setStoredReferralCode(val);
                      }}
                      className="w-full pl-10 pr-4 py-2.5 bg-zinc-800/60 border border-zinc-700/60 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400 uppercase font-mono tracking-wider transition-colors"
                    />
                  </div>
                  <p className="text-[10px] text-zinc-500 mt-1 pl-1">
                    Optionnel. Débloque le badge parrainé + 3 annonces boostées.
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-semibold text-xs rounded-xl shadow-lg transition-all disabled:opacity-50"
              >
                {loading ? 'Traitement...' : isRegister ? "S'inscrire sur AUDIS" : 'Se connecter'}
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => setIsRegister(!isRegister)}
                  className="text-xs text-blue-400 hover:underline"
                >
                  {isRegister ? 'Déjà un compte ? Se connecter' : 'Nouveau sur le campus ? Créer un compte'}
                </button>
              </div>
            </form>
          )}

          {/* PHONE FORM */}
          {mode === 'phone' && (
            <form onSubmit={handlePhoneSubmit} className="space-y-3">
              <div>
                <div className="relative">
                  <User size={15} className="absolute left-3.5 top-3.5 text-zinc-500" />
                  <input
                    type="text"
                    placeholder="Votre Nom & Prénom"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-zinc-800/60 border border-zinc-700/60 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 transition-colors"
                    required
                  />
                </div>
              </div>

              <div>
                <div className="relative">
                  <span className="absolute left-3.5 top-2.5 text-xs font-semibold text-zinc-400">
                    🇨🇩 +243
                  </span>
                  <input
                    type="tel"
                    placeholder="970 000 000 (Airtel, Vodacom, Orange)"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full pl-18 pr-4 py-2.5 bg-zinc-800/60 border border-zinc-700/60 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 transition-colors"
                    required
                  />
                </div>
                <p className="text-[10px] text-zinc-500 mt-1 pl-1">
                  Connectez-vous directement avec votre numéro M-Pesa ou Airtel Money.
                </p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold text-xs rounded-xl shadow-lg transition-all disabled:opacity-50"
              >
                {loading ? 'Connexion...' : 'Accéder avec mon numéro'}
              </button>
            </form>
          )}

          {/* Footer note — Badge glued strictly to the right of "Plateforme" */}
          <div className="mt-4 pt-3 border-t border-zinc-800/60 text-center">
            <p className="text-[10px] text-zinc-500 flex flex-wrap items-center justify-center gap-x-1 gap-y-0.5">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span>Plateforme</span>
                <CheckCircle2 size={12} className="text-emerald-500 shrink-0" />
              </span>
              <span>Internationale Certifiée • Campus Mondiaux &amp; Commerces Vérifiés</span>
            </p>
          </div>
        </motion.div>
      </div>

      {/* Fullscreen Legal Pages Modal opened from Conditions / Confidentialité links */}
      <LegalPagesModal
        isOpen={legalPage !== null}
        initialPage={legalPage || 'privacy'}
        onClose={() => setLegalPage(null)}
      />
    </AnimatePresence>
  );
};

export default AuthModal;
