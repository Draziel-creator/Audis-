import React, { useState } from 'react';
import { 
  X, 
  Search, 
  Mail, 
  UserCheck, 
  UserX, 
  MessageSquare, 
  Send, 
  GraduationCap, 
  Building2, 
  ShieldCheck, 
  Sparkles,
  ExternalLink
} from 'lucide-react';
import { db, collection, query, where, getDocs, addDoc, serverTimestamp } from '../firebase/firebase';
import { UserProfile } from '../types';
import { useAuth } from '../context/AuthContext';

export interface AddContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenChat: (chatId: string) => void;
}

export const AddContactModal: React.FC<AddContactModalProps> = ({
  isOpen,
  onClose,
  onOpenChat
}) => {
  const { currentUser, userProfile } = useAuth();
  const [emailInput, setEmailInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [searchedUser, setSearchedUser] = useState<UserProfile | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanEmail = emailInput.trim().toLowerCase();
    if (!cleanEmail) return;

    if (cleanEmail === currentUser?.email?.toLowerCase()) {
      setError("C'est votre propre adresse email !");
      return;
    }

    setLoading(true);
    setError(null);
    setSearchedUser(null);
    setHasSearched(true);

    try {
      const usersRef = collection(db, 'users');
      const q = query(usersRef, where('email', '==', cleanEmail));
      const snap = await getDocs(q);

      if (!snap.empty) {
        const docSnap = snap.docs[0];
        setSearchedUser({ id: docSnap.id, uid: docSnap.id, ...docSnap.data() } as unknown as UserProfile);
      } else {
        setSearchedUser(null);
      }
    } catch (err: any) {
      console.error('Error finding user by email:', err);
      setError("Erreur lors de la recherche dans l'annuaire.");
    } finally {
      setLoading(false);
    }
  };

  const handleStartConversation = async () => {
    if (!currentUser || !searchedUser) return;
    setLoading(true);

    try {
      const chatsRef = collection(db, 'chats');
      // Look for existing direct chat between these two
      const q = query(chatsRef, where('participants', 'array-contains', currentUser.uid));
      const snap = await getDocs(q);

      const targetUid = searchedUser.uid || searchedUser.id || '';
      let existingChatId: string | null = null;
      snap.forEach((doc) => {
        const data = doc.data();
        if (data.type !== 'group' && data.type !== 'channel' && data.participants?.includes(targetUid)) {
          existingChatId = doc.id;
        }
      });

      if (existingChatId) {
        onOpenChat(existingChatId);
        onClose();
        return;
      }

      // Create new direct conversation
      const newChatDoc = await addDoc(chatsRef, {
        type: 'direct',
        participants: [currentUser.uid, targetUid],
        participantDetails: {
          [currentUser.uid]: {
            displayName: userProfile?.displayName || currentUser.displayName || 'Utilisateur AUDIS',
            photoURL: userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || '',
            isPro: !!userProfile?.isPro,
            badge: userProfile?.badge || '',
            email: currentUser.email || ''
          },
          [targetUid]: {
            displayName: searchedUser.displayName || 'Utilisateur AUDIS',
            photoURL: searchedUser.photoURL || searchedUser.photoBase64 || '',
            isPro: !!searchedUser.isPro,
            badge: searchedUser.badge || '',
            email: searchedUser.email || ''
          }
        },
        lastMessage: 'Nouvelle conversation démarrée',
        lastSenderId: currentUser.uid,
        unreadCounts: {
          [currentUser.uid]: 0,
          [targetUid]: 0
        },
        updatedAt: serverTimestamp(),
        createdAt: serverTimestamp()
      });

      onOpenChat(newChatDoc.id);
      onClose();
    } catch (err: any) {
      console.error('Error starting direct chat:', err);
      setError("Erreur lors de la création de la discussion.");
    } finally {
      setLoading(false);
    }
  };

  const handleInviteEmail = () => {
    const cleanEmail = emailInput.trim();
    const myName = userProfile?.displayName || currentUser?.displayName || 'Un ami sur AUDIS';
    const subject = encodeURIComponent(`${myName} t'invite à rejoindre AUDIS !`);
    const body = encodeURIComponent(
      `Bonjour,\n\n${myName} souhaite échanger avec toi sur l'application AUDIS, la marketplace estudiantine et professionnelle !\n\n` +
      `Rejoins-nous dès maintenant sur AUDIS pour discuter, envoyer des messages sécurisés, des fichiers et découvrir tous nos services.\n\n` +
      `À très vite sur AUDIS !`
    );
    window.location.href = `mailto:${cleanEmail}?subject=${subject}&body=${body}`;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
      <div className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-3xl overflow-hidden shadow-2xl space-y-4 p-5">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center">
              <Mail size={16} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Nouveau Correspondant</h3>
              <p className="text-[10px] text-zinc-400">Recherche internationale par adresse email</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-zinc-900 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        {/* Search input form */}
        <form onSubmit={handleSearch} className="space-y-3">
          <div className="relative">
            <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="email"
              value={emailInput}
              onChange={(e) => {
                setEmailInput(e.target.value);
                setHasSearched(false);
                setError(null);
              }}
              placeholder="ex: contact@domaine.com"
              required
              className="w-full pl-10 pr-24 py-2.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 transition-colors"
            />
            <button
              type="submit"
              disabled={loading || !emailInput.trim()}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
            >
              {loading ? <span className="animate-spin text-xs">●</span> : <Search size={13} />}
              <span>Scanner</span>
            </button>
          </div>

          {error && (
            <p className="text-[11px] text-rose-400 font-medium px-1">{error}</p>
          )}
        </form>

        {/* Scan Result */}
        {hasSearched && (
          <div className="pt-2 animate-in fade-in">
            {searchedUser ? (
              <div className="p-4 rounded-2xl bg-zinc-900 border border-emerald-500/30 space-y-3">
                <div className="flex items-center gap-1 text-[10px] text-emerald-400 font-bold uppercase tracking-wider">
                  <UserCheck size={12} />
                  <span>Correspondant trouvé sur AUDIS</span>
                </div>

                <div className="flex items-center gap-3">
                  {searchedUser.photoURL || searchedUser.photoBase64 ? (
                    <img
                      src={searchedUser.photoURL || searchedUser.photoBase64}
                      alt={searchedUser.displayName}
                      className="w-12 h-12 rounded-full object-cover border-2 border-emerald-500/40"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-lg">
                      {searchedUser.displayName?.charAt(0) || 'U'}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-white truncate">
                        {searchedUser.displayName}
                      </span>
                      {searchedUser.isPro && (
                        <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-blue-500 text-white">PRO</span>
                      )}
                    </div>
                    <span className="text-[11px] text-zinc-400 block truncate">{searchedUser.email}</span>

                    <div className="flex items-center gap-2 mt-1">
                      {searchedUser.accountType === 'business' ? (
                        <span className="text-[10px] text-amber-400 flex items-center gap-1 font-semibold">
                          <Building2 size={11} />
                          <span>Professionnel</span>
                        </span>
                      ) : (
                        <span className="text-[10px] text-blue-400 flex items-center gap-1 font-semibold">
                          <GraduationCap size={11} />
                          <span>Étudiant {searchedUser.campus || ''}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleStartConversation}
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-white text-zinc-900 hover:bg-zinc-100 font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <MessageSquare size={14} />
                  <span>Démarrer la discussion</span>
                </button>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-3 text-center">
                <div className="w-10 h-10 mx-auto rounded-full bg-zinc-800 text-zinc-400 flex items-center justify-center">
                  <UserX size={18} />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-white">Aucun compte AUDIS avec cet email</h4>
                  <p className="text-[11px] text-zinc-400 max-w-xs mx-auto mt-0.5">
                    L&apos;adresse {emailInput} n&apos;est pas encore enregistrée. Invitez-la directement par email à créer son compte gratuit.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleInviteEmail}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ExternalLink size={14} />
                  <span>Inviter cet email sur AUDIS</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
