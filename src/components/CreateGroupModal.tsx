import React, { useState, useRef } from 'react';
import { 
  X, 
  Users, 
  Upload, 
  Plus, 
  Trash2, 
  Check, 
  AlertCircle,
  Sparkles,
  Camera
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { uploadMediaToWorker, resolveOwnerIdentity, resolveUserLocation } from '../services/r2StorageService';
import { db, collection, addDoc, serverTimestamp, query, where, getDocs } from '../firebase/firebase';

export interface CreateGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGroupCreated: (groupId: string) => void;
}

export const CreateGroupModal: React.FC<CreateGroupModalProps> = ({
  isOpen,
  onClose,
  onGroupCreated
}) => {
  const { currentUser, userProfile } = useAuth();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [participantEmail, setParticipantEmail] = useState('');
  const [participantEmails, setParticipantEmails] = useState<string[]>([]);
  const [groupPhoto, setGroupPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleAddEmail = () => {
    const clean = participantEmail.trim().toLowerCase();
    if (!clean) return;
    if (clean === currentUser?.email?.toLowerCase()) {
      setError("Vous faites déjà partie du groupe en tant qu'administrateur.");
      return;
    }
    if (participantEmails.includes(clean)) {
      setError('Cet email est déjà ajouté.');
      return;
    }
    setParticipantEmails([...participantEmails, clean]);
    setParticipantEmail('');
    setError(null);
  };

  const handleRemoveEmail = (emailToRemove: string) => {
    setParticipantEmails(participantEmails.filter((e) => e !== emailToRemove));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setGroupPhoto(file);
      setPhotoPreview(URL.createObjectURL(file));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !name.trim()) return;

    setLoading(true);
    setError(null);

    try {
      const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
      const { region, country } = resolveUserLocation(userProfile);

      let photoUrl = '';
      let photoKey = '';
      let mediaId = '';
      if (groupPhoto) {
        const r2 = await uploadMediaToWorker({
          file: groupPhoto,
          userId: currentUser.uid,
          kind: 'group-image',
          caption: name.trim(),
          title: name.trim(),
          region,
          country,
          ownerUsername,
          ownerDisplayName
        });
        photoUrl = r2.fileUrl;
        photoKey = r2.r2Key;
        mediaId = r2.mediaId;
      }

      // Resolve participant UIDs from emails
      const participants = [currentUser.uid];
      const participantDetails: Record<string, any> = {
        [currentUser.uid]: {
          displayName: userProfile?.displayName || currentUser.displayName || 'Admin',
          photoURL: userProfile?.photoURL || userProfile?.photoBase64 || currentUser.photoURL || '',
          isPro: !!userProfile?.isPro,
          badge: userProfile?.badge || '',
          email: currentUser.email || ''
        }
      };

      for (const email of participantEmails) {
        const uQuery = query(collection(db, 'users'), where('email', '==', email));
        const snap = await getDocs(uQuery);
        if (!snap.empty) {
          const docSnap = snap.docs[0];
          const data = docSnap.data();
          participants.push(docSnap.id);
          participantDetails[docSnap.id] = {
            displayName: data.displayName || email.split('@')[0],
            photoURL: data.photoURL || data.photoBase64 || '',
            isPro: !!data.isPro,
            badge: data.badge || '',
            email
          };
        }
      }

      const initialUnreadCounts: Record<string, number> = {};
      participants.forEach((uid) => {
        initialUnreadCounts[uid] = 0;
      });

      const inviteToken = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
      const newGroupDoc = await addDoc(collection(db, 'chats'), {
        type: 'group',
        name: name.trim(),
        description: description.trim(),
        photoUrl,
        ...(photoKey ? { photoKey, r2Key: photoKey } : {}),
        ...(mediaId ? { mediaId } : {}),
        ownerId: currentUser.uid,
        admins: [currentUser.uid],
        groupAdmins: [currentUser.uid],
        createdBy: currentUser.uid,
        groupCreatedBy: currentUser.uid,
        participants,
        participantDetails,
        unreadCounts: initialUnreadCounts,
        onlyAdminsCanPost: false,
        onlyAdminsCanEditInfo: false,
        onlyAdminsCanAddMembers: false,
        onlyAdminsCanStartCall: false,
        approveNewMembers: false,
        inviteLinkEnabled: true,
        inviteToken,
        ephemeralDuration: 0,
        hideMemberNumbers: false,
        mutedBy: [],
        pendingMemberIds: [],
        pendingMemberProfiles: [],
        lastMessage: `Groupe "${name.trim()}" créé par ${userProfile?.displayName || currentUser.displayName}`,
        lastSenderId: currentUser.uid,
        updatedAt: serverTimestamp(),
        createdAt: serverTimestamp()
      });

      setLoading(false);
      onGroupCreated(newGroupDoc.id);
      onClose();
    } catch (err: any) {
      console.error('Group create error:', err);
      setError(err.message || 'Erreur lors de la création du groupe.');
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in">
      <div className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-3xl overflow-hidden shadow-2xl space-y-4 p-5 max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-400 flex items-center justify-center">
              <Users size={16} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Nouveau Groupe AUDIS</h3>
              <p className="text-[10px] text-zinc-400">Collaboration et communauté par email</p>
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

        {error && (
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs flex items-center gap-1.5">
            <AlertCircle size={14} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleCreate} className="space-y-4 flex-1 overflow-y-auto pr-1">
          {/* Group Photo */}
          <div className="flex items-center gap-4">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <div
              onClick={() => fileInputRef.current?.click()}
              className="w-16 h-16 rounded-2xl bg-zinc-900 border-2 border-dashed border-zinc-700 hover:border-purple-500 flex flex-col items-center justify-center text-zinc-400 hover:text-white cursor-pointer overflow-hidden transition-all shrink-0"
            >
              {photoPreview ? (
                <img src={photoPreview} alt="Aperçu" className="w-full h-full object-cover" />
              ) : (
                <Camera size={20} />
              )}
            </div>

            <div className="min-w-0">
              <span className="text-xs font-bold text-white block">Photo du groupe</span>
              <span className="text-[10px] text-zinc-400">Optionnel • Image nette recommandée</span>
            </div>
          </div>

          {/* Group Name */}
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Nom du groupe *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ex: Étudiants L3 Informatique ou Vendeurs Goma"
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Règles et objectifs du groupe..."
              rows={2}
              className="w-full px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500 resize-none"
            />
          </div>

          {/* Add Members by Email */}
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">Ajouter des membres par email</label>
            <div className="flex gap-2">
              <input
                type="email"
                value={participantEmail}
                onChange={(e) => setParticipantEmail(e.target.value)}
                placeholder="email@domaine.com"
                className="flex-1 px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500"
              />
              <button
                type="button"
                onClick={handleAddEmail}
                className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus size={14} />
                <span>Ajouter</span>
              </button>
            </div>

            {/* Added emails chips */}
            {participantEmails.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {participantEmails.map((em) => (
                  <span
                    key={em}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-300 text-[10px] font-medium"
                  >
                    <span>{em}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveEmail(em)}
                      className="hover:text-white cursor-pointer ml-1"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Submit button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={loading || !name.trim()}
              className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-bold text-xs shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <span>Création du groupe...</span>
              ) : (
                <>
                  <Check size={15} />
                  <span>Créer le groupe</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
