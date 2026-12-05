import React, { useState } from 'react';
import { 
  ArrowLeft, 
  ShieldCheck, 
  Sparkles, 
  Award, 
  Upload, 
  Copy, 
  Check, 
  Smartphone, 
  Zap, 
  TrendingUp, 
  Eye, 
  CheckCircle2, 
  ExternalLink 
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface DevenirProScreenProps {
  onBack: () => void;
  onGoToUploadProof: () => void;
}

export const DevenirProScreen: React.FC<DevenirProScreenProps> = ({ onBack, onGoToUploadProof }) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();
  const [copiedUssd, setCopiedUssd] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);

  const userId = currentUser?.uid ? currentUser.uid.slice(0, 8).toUpperCase() : 'USER';
  const paymentRef = `PRO-${userId}`;
  const ussdCode = `*501*1*0962393094*10#`;

  const handleCopyUssd = () => {
    navigator.clipboard.writeText(ussdCode);
    setCopiedUssd(true);
    setTimeout(() => setCopiedUssd(false), 2000);
  };

  const handleCopyRef = () => {
    navigator.clipboard.writeText(paymentRef);
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 2000);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col pb-24">
      {/* Top Header */}
      <header
        className="sticky top-0 z-30 bg-zinc-950/80 backdrop-blur-md border-b border-zinc-800/80 px-4 pb-3 flex items-center justify-between"
        style={{ paddingTop: 'max(var(--safe-top, 0px), 12px)' }}
      >
        <button
          type="button"
          onClick={onBack}
          className="p-2 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
        >
          <ArrowLeft size={16} />
          <span>Retour</span>
        </button>
        <span className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
          <Sparkles size={14} />
          <span>Statut AUDIS PRO</span>
        </span>
        <div className="w-16" />
      </header>

      <main className="max-w-xl mx-auto w-full p-4 sm:p-6 space-y-6">
        {/* Hero Card */}
        <div className="relative overflow-hidden p-6 rounded-3xl bg-gradient-to-br from-indigo-950 via-zinc-900 to-blue-950 border border-blue-500/30 shadow-2xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 text-blue-300 text-xs font-extrabold border border-blue-400/40">
            <ShieldCheck size={14} className="text-blue-400" />
            <span>Offre Spéciale Campus & Pro</span>
          </div>

          <div className="flex items-baseline justify-between flex-wrap gap-2">
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                Devenir Vendeur PRO
              </h1>
              <p className="text-xs text-zinc-300 mt-1">
                Activez votre badge de confiance et propulsez vos ventes
              </p>
            </div>
            <div className="text-right">
              <span className="text-2xl sm:text-3xl font-black text-amber-400 font-mono">
                10 $
              </span>
              <span className="text-[11px] text-zinc-400 block font-medium">
                pour 3 mois (90 jours)
              </span>
            </div>
          </div>

          {/* Advantages Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
            <div className="p-3 rounded-2xl bg-zinc-900/80 border border-zinc-800 text-center space-y-1">
              <div className="w-7 h-7 mx-auto rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center">
                <ShieldCheck size={15} />
              </div>
              <span className="text-xs font-bold text-white block">Badge Bleu</span>
              <span className="text-[10px] text-zinc-400 block">Vérifié AUDIS</span>
            </div>

            <div className="p-3 rounded-2xl bg-zinc-900/80 border border-zinc-800 text-center space-y-1">
              <div className="w-7 h-7 mx-auto rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center">
                <Award size={15} />
              </div>
              <span className="text-xs font-bold text-white block">Cercle PRO</span>
              <span className="text-[10px] text-zinc-400 block">Autour de votre photo</span>
            </div>

            <div className="p-3 rounded-2xl bg-zinc-900/80 border border-zinc-800 text-center space-y-1">
              <div className="w-7 h-7 mx-auto rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                <TrendingUp size={15} />
              </div>
              <span className="text-xs font-bold text-white block">En tête du feed</span>
              <span className="text-[10px] text-zinc-400 block">Visibilité prioritaire</span>
            </div>
          </div>
        </div>

        {/* Instructions Claires Step by Step */}
        <div className="p-5 rounded-3xl bg-zinc-900/90 border border-zinc-800 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-white flex items-center gap-2">
            <Smartphone size={16} className="text-blue-400" />
            <span>Instructions de paiement Mobile Money</span>
          </h2>

          <div className="space-y-4">
            {/* Étape 1 */}
            <div className="p-3.5 rounded-2xl bg-zinc-950/80 border border-zinc-800/80 space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                  1
                </span>
                <span className="text-xs font-bold text-zinc-200">
                  Va payer 10$ sur Airtel Money
                </span>
              </div>
              <p className="text-xs text-zinc-400 pl-8 leading-relaxed">
                Compose le code ci-dessous sur ton téléphone ou envoie 10$ au numéro Airtel :
              </p>

              <div className="pl-8 space-y-2">
                <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-700/80 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-zinc-500 block">Syntaxe USSD directe</span>
                    <span className="text-xs font-mono font-bold text-emerald-400">{ussdCode}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyUssd}
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    {copiedUssd ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                    <span>{copiedUssd ? 'Copié' : 'Copier'}</span>
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-700/80 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-zinc-500 block">Nom du compte récepteur</span>
                    <span className="text-xs font-bold text-white">BYAMUNGU Gédéon</span>
                    <span className="text-[11px] text-zinc-400 block font-mono">0962393094</span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-zinc-900 border border-zinc-700/80 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-zinc-500 block">Référence obligatoire à indiquer</span>
                    <span className="text-xs font-mono font-bold text-amber-400">{paymentRef}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyRef}
                    className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    {copiedRef ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                    <span>{copiedRef ? 'Copié' : 'Copier'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Étape 2 */}
            <div className="p-3.5 rounded-2xl bg-zinc-950/80 border border-zinc-800/80 space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                  2
                </span>
                <span className="text-xs font-bold text-zinc-200">
                  Fais une capture d&apos;écran du SMS de confirmation
                </span>
              </div>
              <p className="text-xs text-zinc-400 pl-8 leading-relaxed">
                Après avoir effectué le transfert de 10$, prends une capture d&apos;écran propre du SMS de confirmation reçu d&apos;Airtel Money.
              </p>
            </div>

            {/* Étape 3 */}
            <div className="p-3.5 rounded-2xl bg-zinc-950/80 border border-zinc-800/80 space-y-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                  3
                </span>
                <span className="text-xs font-bold text-zinc-200">
                  Upload ta preuve ici
                </span>
              </div>
              <p className="text-xs text-zinc-400 pl-8 leading-relaxed">
                Envoie ta capture d&apos;écran avec le formulaire d&apos;upload. L&apos;administrateur validera immédiatement tes 3 mois PRO.
              </p>

              <div className="pl-8 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (!currentUser) {
                      openAuthModal("Connectez-vous pour uploader votre preuve PRO");
                      return;
                    }
                    onGoToUploadProof();
                  }}
                  className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500 hover:from-emerald-500 hover:to-teal-400 text-white font-extrabold text-xs sm:text-sm shadow-xl shadow-emerald-950/60 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                >
                  <Upload size={17} />
                  <span>Envoyer ma preuve de paiement</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default DevenirProScreen;
