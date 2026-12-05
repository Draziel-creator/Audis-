import React, { useState } from 'react';
import { 
  ArrowLeft, 
  Upload, 
  CheckCircle2, 
  AlertCircle, 
  Smartphone, 
  User, 
  ShieldCheck, 
  Sparkles, 
  ImageIcon, 
  Copy, 
  Check, 
  Clock 
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { 
  db, 
  collection, 
  addDoc, 
  serverTimestamp, 
  handleFirestoreError, 
  OperationType 
} from '../firebase/firebase';
import { uploadMediaToWorker, resolveOwnerIdentity, resolveUserLocation } from '../services/r2StorageService';

interface UploadPreuveProScreenProps {
  onBack: () => void;
  initialType?: 'activation_3mois' | 'renouvellement_mensuel';
  onSuccess?: () => void;
  onSuccessDone?: () => void;
}

export const UploadPreuveProScreen: React.FC<UploadPreuveProScreenProps> = ({
  onBack,
  initialType = 'activation_3mois',
  onSuccess,
  onSuccessDone
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();

  const [type, setType] = useState<'activation_3mois' | 'renouvellement_mensuel'>(initialType);
  const [phoneNumber, setPhoneNumber] = useState(userProfile?.moneyNumber || userProfile?.phone || '');
  const [accountName, setAccountName] = useState(userProfile?.displayName || currentUser?.displayName || '');
  
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const userId = currentUser?.uid ? currentUser.uid.slice(0, 8).toUpperCase() : 'USER';
  const paymentRef = type === 'activation_3mois' ? `PRO-${userId}` : `RENOUV-PRO-${userId}`;
  const ussdCode = type === 'activation_3mois' ? `*501*1*0962393094*10#` : `*501*1*0962393094*5#`;
  const amountText = type === 'activation_3mois' ? '10$ (3 mois)' : '5$ (1 mois)';

  const [copiedUssd, setCopiedUssd] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);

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

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError("Veuillez sélectionner un fichier image (JPG, PNG).");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("L'image ne doit pas dépasser 10 Mo.");
      return;
    }

    setError(null);
    setSelectedFile(file);
    if (filePreview && filePreview.startsWith('blob:')) {
      URL.revokeObjectURL(filePreview);
    }
    setFilePreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      openAuthModal("Connectez-vous pour envoyer votre preuve");
      return;
    }

    if (!selectedFile && !filePreview) {
      setError("Veuillez joindre une capture d'écran du SMS de paiement.");
      return;
    }

    if (!phoneNumber.trim()) {
      setError("Veuillez indiquer le numéro de téléphone qui a effectué le paiement.");
      return;
    }

    if (!accountName.trim()) {
      setError("Veuillez renseigner votre nom de compte AUDIS.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (!selectedFile) {
        throw new Error("Veuillez sélectionner une image de preuve.");
      }

      const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
      const { region, country } = resolveUserLocation(userProfile);

      const uploadRes = await uploadMediaToWorker({
        file: selectedFile,
        userId: currentUser.uid,
        kind: 'pro-proof',
        caption: type,
        title: type,
        region,
        country,
        ownerUsername,
        ownerDisplayName
      });

      // Create document in Firestore collection `pro_proofs`
      await addDoc(collection(db, 'pro_proofs'), {
        ownerId: currentUser.uid,
        userId: currentUser.uid,
        userEmail: currentUser.email || '',
        mediaId: uploadRes.mediaId,
        r2Key: uploadRes.r2Key,
        screenshotUrl: uploadRes.fileUrl,
        proofKey: uploadRes.r2Key,
        size: uploadRes.size,
        phone: phoneNumber.trim(),
        accountName: accountName.trim(),
        type,
        status: 'pending',
        createdAt: serverTimestamp()
      });

      setSuccess(true);
    } catch (err: any) {
      console.error('Error submitting pro proof:', err);
      setError(err.message || "Erreur lors de l'enregistrement de votre preuve.");
      handleFirestoreError(err, OperationType.CREATE, 'pro_proofs');
    } finally {
      setLoading(false);
    }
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
        <span className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
          <Upload size={14} className="text-blue-400" />
          <span>Upload Preuve PRO</span>
        </span>
        <div className="w-16" />
      </header>

      <main className="max-w-xl mx-auto w-full p-4 sm:p-6 space-y-6">
        {success ? (
          <div className="p-6 rounded-3xl bg-zinc-900/90 border border-emerald-500/30 text-center space-y-4 shadow-2xl">
            <div className="w-16 h-16 mx-auto rounded-3xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <CheckCircle2 size={36} />
            </div>

            <div className="space-y-1">
              <h2 className="text-xl font-black text-white">Preuve envoyée avec succès !</h2>
              <p className="text-xs text-zinc-300 leading-relaxed max-w-md mx-auto">
                Votre capture d&apos;écran a été transmise à l&apos;administrateur AUDIS. Dès vérification du paiement Mobile Money, votre badge PRO et vos avantages seront immédiatement activés sur votre compte.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-zinc-950/60 border border-zinc-800 text-xs text-zinc-400 space-y-1">
              <div className="flex justify-between">
                <span>Type de souscription :</span>
                <strong className="text-white">
                  {type === 'activation_3mois' ? 'Activation 3 mois (10$)' : 'Renouvellement 1 mois (5$)'}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Numéro émetteur :</span>
                <strong className="text-white">{phoneNumber}</strong>
              </div>
              <div className="flex justify-between">
                <span>Statut :</span>
                <span className="text-amber-400 font-bold">En attente de validation</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (onSuccess) onSuccess();
                else if (onSuccessDone) onSuccessDone();
                else onBack();
              }}
              className="w-full py-3 rounded-2xl bg-white text-zinc-900 font-bold text-xs hover:bg-zinc-100 transition-all cursor-pointer"
            >
              Retourner à mon profil
            </button>
          </div>
        ) : (
          <div className="p-5 sm:p-6 rounded-3xl bg-zinc-900/90 border border-zinc-800 shadow-xl space-y-5">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/15 text-blue-400 text-xs font-semibold border border-blue-500/30">
                <ShieldCheck size={13} />
                <span>Formulaire de vérification officiel</span>
              </div>
              <h1 className="text-xl font-black text-white">
                Envoyer la capture d&apos;écran du paiement
              </h1>
              <p className="text-xs text-zinc-400">
                Remplissez les informations ci-dessous après avoir effectué votre transfert Mobile Money.
              </p>
            </div>

            {/* Type selector: Activation 3 mois (10$) vs Renouvellement 1 mois (5$) */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-zinc-950 rounded-2xl border border-zinc-800">
              <button
                type="button"
                onClick={() => setType('activation_3mois')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  type === 'activation_3mois'
                    ? 'bg-blue-600 text-white shadow-md'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Activation 3 mois (10$)
              </button>
              <button
                type="button"
                onClick={() => setType('renouvellement_mensuel')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  type === 'renouvellement_mensuel'
                    ? 'bg-blue-600 text-white shadow-md'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Renouvellement 1 mois (5$)
              </button>
            </div>

            {/* Rappel du code de paiement */}
            <div className="p-3.5 rounded-2xl bg-zinc-950/70 border border-zinc-800/80 space-y-2 text-xs">
              <div className="flex items-center justify-between text-zinc-300">
                <span className="font-semibold">Montant à payer :</span>
                <span className="text-amber-400 font-extrabold font-mono text-sm">{amountText}</span>
              </div>
              <div className="flex items-center justify-between text-zinc-400">
                <span>Compte Airtel Money :</span>
                <strong className="text-white">BYAMUNGU Gédéon (0962393094)</strong>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-zinc-800/60">
                <div>
                  <span className="text-[10px] text-zinc-500 uppercase block">Code USSD</span>
                  <span className="font-mono text-emerald-400 font-bold">{ussdCode}</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyUssd}
                  className="px-2 py-1 rounded-lg bg-zinc-800 text-[11px] text-zinc-200 hover:text-white cursor-pointer flex items-center gap-1"
                >
                  {copiedUssd ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                  <span>{copiedUssd ? 'Copié' : 'Copier'}</span>
                </button>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-zinc-800/60">
                <div>
                  <span className="text-[10px] text-zinc-500 uppercase block">Référence requise</span>
                  <span className="font-mono text-amber-400 font-bold">{paymentRef}</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyRef}
                  className="px-2 py-1 rounded-lg bg-zinc-800 text-[11px] text-zinc-200 hover:text-white cursor-pointer flex items-center gap-1"
                >
                  {copiedRef ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                  <span>{copiedRef ? 'Copié' : 'Copier'}</span>
                </button>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Screenshot Input */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-zinc-300 block">
                  Capture d&apos;écran du SMS Airtel Money <span className="text-rose-400">*</span>
                </label>

                {filePreview ? (
                  <div className="relative rounded-2xl overflow-hidden border border-zinc-700 bg-zinc-950 max-h-56">
                    <img
                      src={filePreview}
                      alt="Capture SMS"
                      className="w-full h-auto max-h-56 object-contain mx-auto"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null);
                        setFilePreview(null);
                      }}
                      className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-black/70 hover:bg-black text-rose-400 text-xs font-semibold border border-rose-500/30 transition-colors cursor-pointer"
                    >
                      Changer
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center p-6 border-2 border-dashed border-zinc-700 hover:border-blue-500 rounded-2xl bg-zinc-950/60 hover:bg-zinc-950 cursor-pointer transition-all group">
                    <ImageIcon size={28} className="text-zinc-500 group-hover:text-blue-400 transition-colors mb-2" />
                    <span className="text-xs font-bold text-zinc-200 group-hover:text-white">
                      Cliquez pour importer votre capture d&apos;écran
                    </span>
                    <span className="text-[10px] text-zinc-500 mt-1">
                      PNG, JPG ou JPEG (Max 10 Mo)
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* Numéro qui a payé */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-zinc-300 block">
                  Numéro de téléphone qui a payé <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <Smartphone size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="ex: 0991234567 ou 096..."
                    required
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
              </div>

              {/* Nom du compte AUDIS */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-zinc-300 block">
                  Nom du compte AUDIS <span className="text-rose-400">*</span>
                </label>
                <div className="relative">
                  <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    placeholder="Nom affiché sur votre profil AUDIS"
                    required
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
              </div>

              {/* Bouton de validation */}
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 disabled:opacity-50 text-white font-extrabold text-xs sm:text-sm shadow-xl shadow-blue-900/40 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
              >
                {loading ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Upload size={16} />
                )}
                <span>{loading ? 'Envoi en cours...' : 'Envoyer ma preuve de paiement'}</span>
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
};

export default UploadPreuveProScreen;
