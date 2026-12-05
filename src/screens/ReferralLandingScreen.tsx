import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  Sparkles, 
  Gift, 
  Rocket, 
  Award, 
  CheckCircle2, 
  Download, 
  ArrowRight, 
  MapPin, 
  GraduationCap, 
  ShieldCheck,
  Star
} from 'lucide-react';
import LogoAUDIS from '../components/LogoAUDIS';
import { findUserByReferralCode, setStoredReferralCode } from '../utils/referral';
import { UserProfile } from '../types';
import { resolveAmbassadorBadgeLabel } from '../services/ambassadorService';

interface ReferralLandingScreenProps {
  referralCode: string;
  onContinueOnSite: () => void;
}

export const ReferralLandingScreen: React.FC<ReferralLandingScreenProps> = ({
  referralCode,
  onContinueOnSite
}) => {
  const [referrer, setReferrer] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const cleanCode = referralCode ? referralCode.trim().toUpperCase() : '';
  const originParam =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('p') === 'vendeur'
      ? 'vendeur'
      : undefined;

  useEffect(() => {
    let isMounted = true;
    async function loadReferrer() {
      if (!cleanCode) {
        setLoading(false);
        return;
      }
      setLoading(true);
      // Auto-save referral code (and ?p=vendeur origin if present) so registration picks it up
      setStoredReferralCode(cleanCode, originParam);

      try {
        const u = await findUserByReferralCode(cleanCode);
        if (isMounted) {
          setReferrer(u);
        }
      } catch (err) {
        console.warn('Error fetching referrer info:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadReferrer();
    return () => { isMounted = false; };
  }, [cleanCode, originParam]);

  const referrerName = referrer?.displayName || cleanCode || 'Un membre AUDIS';
  const referrerPhoto = referrer?.photoURL || referrer?.photoBase64;
  const ambassadorBadgeLabel = resolveAmbassadorBadgeLabel(referrer);
  const isAmbassador = Boolean(ambassadorBadgeLabel);

  const handleContinue = () => {
    setStoredReferralCode(cleanCode, originParam);
    try {
      if (navigator.clipboard && cleanCode) {
        navigator.clipboard.writeText(cleanCode).catch(() => {});
      }
    } catch {}
    onContinueOnSite();
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col justify-between items-center px-4 py-8 relative overflow-hidden">
      {/* Background ambient lighting */}
      <div className="absolute -top-32 -left-32 w-80 h-80 bg-blue-600/20 rounded-full blur-[100px] pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-80 h-80 bg-emerald-600/20 rounded-full blur-[100px] pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-purple-600/10 rounded-full blur-[120px] pointer-events-none" />

      {/* Top Header */}
      <header
        className="w-full max-w-md sm:max-w-lg mx-auto flex items-center justify-between pb-6 relative z-10"
        style={{ paddingTop: 'max(var(--safe-top, 0px), 12px)' }}
      >
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center shadow-lg shadow-blue-500/10">
            <LogoAUDIS size={24} color="#38bdf8" />
          </div>
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-white leading-tight">
              AUDIS
            </h1>
            <span className="text-[10px] text-zinc-400 font-medium">Plateforme Campus & Pro Internationale</span>
          </div>
        </div>

        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400">
          Invitation
        </span>
      </header>

      {/* Main Content Box */}
      <main className="w-full max-w-md sm:max-w-lg mx-auto relative z-10 flex-1 flex flex-col justify-center py-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="rounded-3xl bg-zinc-900/90 border border-zinc-800/90 p-6 shadow-2xl backdrop-blur-xl space-y-6 text-center"
        >
          {/* Referrer Avatar Card */}
          <div className="flex flex-col items-center">
            <div className="relative mb-3">
              {referrerPhoto ? (
                <img
                  src={referrerPhoto}
                  alt={referrerName}
                  className="w-20 h-20 rounded-full object-cover ring-4 ring-blue-500/30 shadow-xl"
                />
              ) : (
                <div className="w-20 h-20 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-2xl font-black text-white ring-4 ring-blue-500/30 shadow-xl">
                  {referrerName.charAt(0)}
                </div>
              )}
              {isAmbassador ? (
                <span 
                  title="Ambassadeur AUDIS"
                  className="absolute -bottom-1 -right-1 bg-amber-500 text-black p-1.5 rounded-full shadow-md text-xs font-bold"
                >
                  🏆
                </span>
              ) : (
                <span className="absolute -bottom-1 -right-1 bg-blue-600 text-white p-1.5 rounded-full shadow-md">
                  <GraduationCap size={14} />
                </span>
              )}
            </div>

            {/* Referrer Name & Campus */}
            <div className="space-y-1">
              <div className="flex items-center justify-center gap-1.5 flex-wrap">
                <span className="text-base font-bold text-white">{referrerName}</span>
                {referrer?.isPremium && (
                  <ShieldCheck size={16} className="text-blue-400" />
                )}
                {ambassadorBadgeLabel && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40">
                    <Award size={11} className="text-amber-400" />
                    <span>{ambassadorBadgeLabel}</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 flex items-center justify-center gap-1">
                <MapPin size={12} className="text-purple-400 shrink-0" />
                <span>{referrer?.university || referrer?.campus || referrer?.city || "Campus & Pro International"}</span>
              </p>
            </div>
          </div>

          {/* Invitation Headline */}
          <div className="space-y-2">
            <h2 className="text-xl font-black text-white tracking-tight leading-snug">
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-emerald-400 to-teal-300">
                {referrerName}
              </span>{' '}
              t&apos;invite sur AUDIS
            </h2>
            <p className="text-xs text-zinc-300 leading-relaxed max-w-sm mx-auto">
              Rejoins la marketplace internationale AUDIS : devoirs, saisie, impressions, cours, services commerçants, boutiques et entraide campus dans le monde entier.
            </p>
          </div>

          {/* Referral Perks (Without Money - Strictly Community & Boosting) */}
          <div className="p-4 rounded-2xl bg-zinc-950/70 border border-zinc-800 text-left space-y-2.5">
            <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
              <Gift size={14} />
              <span>Tes avantages de bienvenue (100% Gratuit)</span>
            </span>

            <div className="space-y-2 text-xs text-zinc-200">
              <div className="flex items-start gap-2">
                <CheckCircle2 size={15} className="text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Badge <strong className="text-white">Nouveau - Parrainé</strong> sur votre profil pendant 7 jours.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Rocket size={15} className="text-blue-400 shrink-0 mt-0.5" />
                <span>
                  Vos <strong className="text-white">3 premières annonces</strong> automatiquement propulsées en tête d&apos;accueil pendant 3 jours.
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Award size={15} className="text-purple-400 shrink-0 mt-0.5" />
                <span>
                  Messagerie directe sécurisée avec tous les membres et commerçants vérifiés.
                </span>
              </div>
            </div>
          </div>

          {/* Referral Code Badge */}
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-zinc-950 border border-zinc-800 text-xs text-zinc-400">
            <span>Code parrain :</span>
            <span className="font-mono font-bold text-amber-400 tracking-wider">{cleanCode}</span>
          </div>

          {/* Action Buttons: 1. Continuer sur le site, 2. Télécharger l'APK */}
          <div className="space-y-3 pt-2">
            <button
              onClick={handleContinue}
              className="w-full py-4 px-5 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 active:scale-98 text-white font-extrabold text-sm shadow-xl shadow-blue-600/30 transition-all cursor-pointer flex items-center justify-center gap-2 group"
            >
              <span>Continuer vers le web (Rejoindre AUDIS)</span>
              <ArrowRight size={18} className="group-hover:translate-x-1 transition-transform" />
            </button>

            <a
              href="https://audisapk.vercel.app/app-debug.apk"
              download="app-debug.apk"
              className="w-full py-3 px-4 rounded-2xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white font-bold text-xs border border-zinc-700/80 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download size={15} />
              <span>📥 Télécharger l&apos;APK Android</span>
            </a>
          </div>
        </motion.div>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-md sm:max-w-lg mx-auto text-center pt-4 relative z-10 text-[11px] text-zinc-500">
        AUDIS &bull; Marketplace Internationale Campus & Pro
      </footer>
    </div>
  );
};

export default ReferralLandingScreen;
