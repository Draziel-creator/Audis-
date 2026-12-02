import React, { useState, useEffect } from 'react';
import {
  Lock,
  Mail,
  AlertCircle,
  Delete,
  Fingerprint,
  LogIn
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, doc, setDoc, collection, addDoc, serverTimestamp } from '../firebase/firebase';
import {
  getMessagingSettings,
  saveMessagingSettings,
  getSavedBiometricCredentialId,
  verifyMessagingBiometric
} from '../services/messagingPreferences';

export interface MessagingLockModalProps {
  isLocked: boolean;
  correctPin: string;
  onUnlocked: () => void;
  onPinReset?: (newPin: string) => void;
}

export const MessagingLockModal: React.FC<MessagingLockModalProps> = ({
  isLocked,
  correctPin,
  onUnlocked,
  onPinReset
}) => {
  const { currentUser, openAuthModal } = useAuth();
  const [enteredPin, setEnteredPin] = useState('');
  const [error, setError] = useState(false);
  const [biometricError, setBiometricError] = useState<string | null>(null);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [resetSent, setResetSent] = useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);

  const hasBiometric = Boolean(getSavedBiometricCredentialId(currentUser?.uid));

  useEffect(() => {
    if (!isLocked) return;
    // Automatically prompt biometric check once if enabled & registered
    const settings = getMessagingSettings();
    if (settings.biometricLockEnabled && hasBiometric) {
      handleBiometricUnlock();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLocked]);

  if (!isLocked) return null;

  const handleDigit = (digit: string) => {
    if (enteredPin.length < 4) {
      const next = enteredPin + digit;
      setEnteredPin(next);
      setError(false);

      if (next.length === 4) {
        if (next === correctPin) {
          onUnlocked();
          setEnteredPin('');
        } else {
          setError(true);
          setTimeout(() => {
            setEnteredPin('');
            setError(false);
          }, 800);
        }
      }
    }
  };

  const handleDelete = () => {
    setEnteredPin((prev) => prev.slice(0, -1));
    setError(false);
  };

  const handleBiometricUnlock = async () => {
    setBiometricError(null);
    setBiometricLoading(true);
    try {
      const res = await verifyMessagingBiometric(currentUser?.uid);
      if (res.ok) {
        onUnlocked();
        setEnteredPin('');
      } else {
        setBiometricError(res.error || 'Empreinte non reconnue.');
      }
    } finally {
      setBiometricLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setRecoveryNotice(null);

    if (!currentUser) {
      setRecoveryNotice('Connectez-vous à votre compte AUDIS pour récupérer votre code par email.');
      openAuthModal('Connectez-vous pour récupérer votre code de messagerie par email');
      return;
    }

    const email = currentUser.email || '';
    if (!email) {
      setRecoveryNotice("Aucune adresse email associée à ce compte. Ajoutez un email ou connectez-vous avec Google/Email.");
      openAuthModal('Connectez-vous avec votre email pour récupérer votre code');
      return;
    }

    // Generate new random 4-digit code automatically and persist locally + Firestore
    const newCode = Math.floor(1000 + Math.random() * 9000).toString();
    localStorage.setItem('audis_msg_passcode_pin', newCode);
    const currentSettings = getMessagingSettings();
    saveMessagingSettings({
      ...currentSettings,
      passcodeEnabled: true,
      passcodePin: newCode,
      backupEmail: email
    });

    if (onPinReset) onPinReset(newCode);
    setResetSent(newCode);

    try {
      await setDoc(
        doc(db, 'users', currentUser.uid),
        {
          msgPasscodeEnabled: true,
          msgPasscodePin: newCode
        },
        { merge: true }
      );
      await addDoc(collection(db, 'user_notifications'), {
        recipientUid: currentUser.uid,
        senderId: currentUser.uid,
        senderName: 'Sécurité AUDIS',
        type: 'pin_recovery',
        body: `Votre nouveau code cadenas Messagerie AUDIS est : ${newCode}`,
        read: false,
        createdAt: serverTimestamp()
      });
    } catch {
      // Local recovery still persisted
    }

    // Prepare email recovery message to user's verified email
    const subject = encodeURIComponent('Votre nouveau code Cadenas Messagerie AUDIS');
    const body = encodeURIComponent(
      `Bonjour ${currentUser.displayName || ''},\n\nVoici votre nouveau code PIN de déverrouillage pour l'espace messagerie AUDIS :\n\n${newCode}\n\nConservez-le précieusement.\n\nL'équipe Sécurité AUDIS`
    );
    const mailLink = document.createElement('a');
    mailLink.href = `mailto:${email}?subject=${subject}&body=${body}`;
    mailLink.click();
  };

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950 flex flex-col items-center justify-center p-6 text-center select-none animate-in fade-in">
      <div className="w-full max-w-xs space-y-5">
        {/* Icon */}
        <div className="w-20 h-20 mx-auto rounded-3xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center shadow-xl">
          <Lock size={36} />
        </div>

        <div className="space-y-1">
          <h2 className="text-xl font-black text-white">Espace Messagerie Verrouillé</h2>
          <p className="text-xs text-zinc-400">
            Entrez votre code secret à 4 chiffres{hasBiometric ? ' ou utilisez votre empreinte' : ''}
          </p>
        </div>

        {/* PIN Dots */}
        <div className="flex items-center justify-center gap-3 py-2">
          {[0, 1, 2, 3].map((idx) => {
            const isFilled = idx < enteredPin.length;
            return (
              <div
                key={idx}
                className={`w-4 h-4 rounded-full border-2 transition-all ${
                  error
                    ? 'border-rose-500 bg-rose-500 animate-shake'
                    : isFilled
                    ? 'border-blue-500 bg-blue-500 scale-110 shadow-md shadow-blue-500/50'
                    : 'border-zinc-700 bg-zinc-900'
                }`}
              />
            );
          })}
        </div>

        {error && (
          <p className="text-xs text-rose-400 font-semibold animate-in fade-in">Code incorrect. Réessayez.</p>
        )}

        {biometricError && (
          <p className="text-[11px] text-amber-400 font-semibold flex items-center justify-center gap-1">
            <AlertCircle size={13} />
            <span>{biometricError}</span>
          </p>
        )}

        {recoveryNotice && (
          <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs flex items-center justify-center gap-2">
            <LogIn size={15} className="shrink-0" />
            <span>{recoveryNotice}</span>
          </div>
        )}

        {resetSent && (
          <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs space-y-1">
            <p className="font-bold">Nouveau code généré automatiquement :</p>
            <p className="text-xl font-mono font-black text-white">{resetSent}</p>
            <p className="text-[10px] text-zinc-400">
              Synchronisé avec votre compte & envoyé vers {currentUser?.email}
            </p>
          </div>
        )}

        {/* Number Pad */}
        <div className="grid grid-cols-3 gap-3 pt-1">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              className="h-14 rounded-2xl bg-zinc-900 border border-zinc-800 text-lg font-bold text-white hover:bg-zinc-800 active:scale-95 transition-all cursor-pointer shadow-md"
            >
              {digit}
            </button>
          ))}
          {hasBiometric ? (
            <button
              type="button"
              onClick={handleBiometricUnlock}
              disabled={biometricLoading}
              title="Déverrouiller avec empreinte digitale"
              className="h-14 rounded-2xl bg-blue-600/20 border border-blue-500/40 text-blue-300 hover:bg-blue-600/30 flex items-center justify-center active:scale-95 transition-all cursor-pointer shadow-md"
            >
              <Fingerprint size={24} className={biometricLoading ? 'animate-pulse' : ''} />
            </button>
          ) : (
            <div />
          )}
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-14 rounded-2xl bg-zinc-900 border border-zinc-800 text-lg font-bold text-white hover:bg-zinc-800 active:scale-95 transition-all cursor-pointer shadow-md"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="h-14 rounded-2xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer shadow-md"
          >
            <Delete size={20} />
          </button>
        </div>

        {hasBiometric && (
          <button
            type="button"
            onClick={handleBiometricUnlock}
            disabled={biometricLoading}
            className="w-full py-2.5 rounded-2xl bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/30 text-blue-300 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            <Fingerprint size={16} />
            <span>{biometricLoading ? 'Vérification empreinte...' : 'Déverrouiller par empreinte digitale'}</span>
          </button>
        )}

        {/* Forgot password */}
        <div>
          <button
            type="button"
            onClick={handleForgotPassword}
            className="text-xs text-blue-400 font-semibold hover:underline flex items-center justify-center gap-1.5 mx-auto cursor-pointer"
          >
            <Mail size={13} />
            <span>Code oublié ? Récupérer par email</span>
          </button>
        </div>
      </div>
    </div>
  );
};
