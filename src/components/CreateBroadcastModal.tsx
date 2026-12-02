import React, { useState } from 'react';
import { 
  X, 
  Radio, 
  Send, 
  CheckCheck, 
  Users, 
  Sparkles,
  AlertCircle
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db, collection, addDoc, serverTimestamp, updateDoc, doc, increment } from '../firebase/firebase';
import { ChatItem } from '../types';

export interface CreateBroadcastModalProps {
  isOpen: boolean;
  onClose: () => void;
  chats: ChatItem[];
}

export const CreateBroadcastModal: React.FC<CreateBroadcastModalProps> = ({
  isOpen,
  onClose,
  chats
}) => {
  const { currentUser, userProfile } = useAuth();
  const [selectedChatIds, setSelectedChatIds] = useState<string[]>([]);
  const [messageText, setMessageText] = useState('');
  const [loading, setLoading] = useState(false);
  const [successCount, setSuccessCount] = useState<number | null>(null);

  if (!isOpen) return null;

  // Filter direct client chats
  const directChats = chats.filter((c) => c.type !== 'official' && c.type !== 'ai');

  const toggleSelectAll = () => {
    if (selectedChatIds.length === directChats.length) {
      setSelectedChatIds([]);
    } else {
      setSelectedChatIds(directChats.map((c) => c.id));
    }
  };

  const toggleChat = (id: string) => {
    if (selectedChatIds.includes(id)) {
      setSelectedChatIds(selectedChatIds.filter((cid) => cid !== id));
    } else {
      setSelectedChatIds([...selectedChatIds, id]);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || selectedChatIds.length === 0 || !messageText.trim()) return;

    setLoading(true);
    let sent = 0;

    try {
      for (const chatId of selectedChatIds) {
        const targetChat = directChats.find((c) => c.id === chatId);
        const recipients = Array.from(
          new Set(
            [
              ...(targetChat?.participants || []),
              ...(targetChat?.otherUser?.id ? [targetChat.otherUser.id] : [])
            ].filter((uid) => uid && uid !== currentUser.uid)
          )
        );

        // Send message to each chat individually
        await addDoc(collection(db, 'chats', chatId, 'messages'), {
          chatId,
          senderId: currentUser.uid,
          senderName: userProfile?.displayName || currentUser.displayName || 'Vendeur AUDIS',
          senderPhoto: userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || '',
          text: messageText.trim(),
          type: 'text',
          read: false,
          isRead: false,
          createdAt: serverTimestamp()
        });

        // Update chat last message + increment recipients unreadCounts
        const chatUpdate: Record<string, any> = {
          lastMessage: messageText.trim(),
          lastSenderId: currentUser.uid,
          lastMessageType: 'text',
          updatedAt: serverTimestamp(),
          [`unreadCounts.${currentUser.uid}`]: 0
        };
        recipients.forEach((uid) => {
          chatUpdate[`unreadCounts.${uid}`] = increment(1);
        });
        await updateDoc(doc(db, 'chats', chatId), chatUpdate);

        sent++;
      }

      setSuccessCount(sent);
      setTimeout(() => {
        setLoading(false);
        setSuccessCount(null);
        onClose();
      }, 1500);
    } catch (err) {
      console.error('Broadcast send error:', err);
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
      <div className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-3xl overflow-hidden shadow-2xl space-y-4 p-5 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <Radio size={16} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Liste de Diffusion Vendeur</h3>
              <p className="text-[10px] text-zinc-400">Envoyer 1 message à plusieurs clients sans groupe</p>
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

        {successCount !== null ? (
          <div className="p-6 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-2 animate-in zoom-in">
            <CheckCheck size={36} className="text-emerald-400 mx-auto" />
            <h4 className="text-sm font-bold text-white">Diffusion envoyée avec succès !</h4>
            <p className="text-xs text-zinc-400">{successCount} client(s) ont reçu votre message individuellement.</p>
          </div>
        ) : (
          <form onSubmit={handleSendBroadcast} className="space-y-4 flex-1 overflow-y-auto pr-1">
            {/* Quick Template / Quick Replies suggestion */}
            <div className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 space-y-1.5">
              <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1">
                <Sparkles size={11} className="text-amber-400" />
                <span>Raccourcis rapides</span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { tag: '/promo', text: 'Nouvelle promotion disponible dans notre boutique ! Profitez-en aujourd’hui.' },
                  { tag: '/arrivage', text: 'Nouvel arrivage de produits de qualité ! Consultez notre catalogue sur AUDIS.' },
                  { tag: '/merci', text: 'Merci pour votre fidélité sur AUDIS ! Passez une excellente journée.' }
                ].map((tpl) => (
                  <button
                    key={tpl.tag}
                    type="button"
                    onClick={() => setMessageText(tpl.text)}
                    className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-amber-300 text-[10px] font-mono font-bold cursor-pointer"
                  >
                    {tpl.tag}
                  </button>
                ))}
              </div>
            </div>

            {/* Message input */}
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">Message de diffusion *</label>
              <textarea
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder="Écrivez le message que recevront vos clients..."
                rows={3}
                required
                className="w-full px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500 resize-none"
              />
            </div>

            {/* Recipients selection */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] text-zinc-400">
                  Destinataires ({selectedChatIds.length}/{directChats.length})
                </label>
                <button
                  type="button"
                  onClick={toggleSelectAll}
                  className="text-[11px] text-amber-400 font-bold hover:underline cursor-pointer"
                >
                  {selectedChatIds.length === directChats.length ? 'Désélectionner tout' : 'Tout sélectionner'}
                </button>
              </div>

              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {directChats.length === 0 ? (
                  <p className="text-xs text-zinc-500 text-center py-4">Aucune conversation client trouvée.</p>
                ) : (
                  directChats.map((chat) => {
                    const isSelected = selectedChatIds.includes(chat.id);
                    const name = chat.otherUser?.displayName || (chat.otherUser as any)?.name || chat.name || 'Client AUDIS';
                    const photo = chat.photoUrl || chat.otherUser?.photoURL || chat.otherUser?.photoBase64;

                    return (
                      <div
                        key={chat.id}
                        onClick={() => toggleChat(chat.id)}
                        className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                          isSelected
                            ? 'bg-amber-500/10 border-amber-500/40 text-white'
                            : 'bg-zinc-900/60 border-zinc-800 text-zinc-300 hover:bg-zinc-900'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {photo ? (
                            <img src={photo} alt={name} className="w-8 h-8 rounded-full object-cover shrink-0" />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-zinc-800 text-zinc-300 text-xs font-bold flex items-center justify-center shrink-0">
                              {name.charAt(0)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <span className="text-xs font-bold block truncate">{name}</span>
                            <span className="text-[10px] text-zinc-400 truncate block">{chat.lastMessage || 'Client'}</span>
                          </div>
                        </div>

                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          className="accent-amber-500 w-4 h-4 cursor-pointer"
                        />
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={loading || selectedChatIds.length === 0 || !messageText.trim()}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-extrabold text-xs shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send size={14} />
              <span>
                {loading ? 'Envoi en cours...' : `Envoyer à ${selectedChatIds.length} client(s)`}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
