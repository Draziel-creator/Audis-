import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Users,
  ShieldCheck,
  Flag,
  LogOut,
  Edit3,
  Check,
  MessageSquare,
  UserPlus,
  Settings,
  Camera,
  Copy,
  RefreshCw,
  Link2,
  Clock,
  Eye,
  Lock,
  Ban,
  ArrowLeft,
  Search,
  UserCheck,
  AlertCircle,
  Loader2,
  Phone,
  Video
} from 'lucide-react';
import { ChatItem, UserProfile, PendingGroupMember } from '../types';
import { useAuth } from '../context/AuthContext';
import {
  db,
  doc,
  collection,
  getDocs,
  addDoc,
  updateDoc,
  onSnapshot,
  arrayRemove,
  arrayUnion,
  serverTimestamp
} from '../firebase/firebase';
import { formatPresenceStatus } from '../services/presenceService';
import { uploadMediaToWorker, resolveOwnerIdentity, resolveUserLocation } from '../services/r2StorageService';

interface GroupBottomSheetProps {
  chat: ChatItem;
  isOpen: boolean;
  onClose: () => void;
  onOpenChat: (userId: string) => void;
  onGroupUpdated?: (chat: ChatItem) => void;
  onLeftGroup?: (chatId: string) => void;
  onStartGroupCall?: (type: 'audio' | 'video') => void;
}

export const GroupBottomSheet: React.FC<GroupBottomSheetProps> = ({
  chat,
  isOpen,
  onClose,
  onOpenChat,
  onGroupUpdated,
  onLeftGroup,
  onStartGroupCall
}) => {
  const { currentUser, userProfile } = useAuth();
  const [liveChat, setLiveChat] = useState<ChatItem>(chat);
  const [memberProfiles, setMemberProfiles] = useState<Record<string, UserProfile>>({});
  const [viewMode, setViewMode] = useState<'info' | 'settings' | 'add_member'>('info');

  const [editing, setEditing] = useState(false);
  const [groupName, setGroupName] = useState<string>(chat.groupName || chat.name || chat.contactName || 'Groupe AUDIS');
  const [groupDesc, setGroupDesc] = useState<string>(chat.groupDescription || chat.description || '');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  // Add Member Picker state
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');

  // In-app confirmation state (never window.confirm)
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const photoInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    setFeedbackToast(msg);
    setTimeout(() => setFeedbackToast(null), 2600);
  };

  useEffect(() => {
    setLiveChat(chat);
    setGroupName(chat.groupName || chat.name || chat.contactName || 'Groupe AUDIS');
    setGroupDesc(chat.groupDescription || chat.description || '');
    setViewMode('info');
    setConfirmAction(null);
  }, [chat.id, isOpen]);

  // Live subscription to the group document
  useEffect(() => {
    if (!isOpen || !chat.id) return;
    const unsub = onSnapshot(doc(db, 'chats', chat.id), (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as any;
      const updated: ChatItem = {
        ...liveChat,
        ...data,
        id: snap.id
      };
      setLiveChat(updated);
      if (!editing) {
        setGroupName(updated.groupName || updated.name || updated.contactName || 'Groupe AUDIS');
        setGroupDesc(updated.groupDescription || updated.description || '');
      }
      if (onGroupUpdated) onGroupUpdated(updated);
    });
    return () => unsub();
  }, [isOpen, chat.id]);

  // Live subscription to each group member's user profile for real names, photos, and online counts
  useEffect(() => {
    if (!isOpen) return;
    const uids = Array.from(new Set(liveChat.participants || [])).filter(Boolean);
    if (uids.length === 0) return;

    const unsubs = uids.slice(0, 60).map((uid) =>
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            setMemberProfiles((prev) => ({
              ...prev,
              [uid]: { id: snap.id, uid: snap.id, ...snap.data() } as UserProfile
            }));
          }
        },
        () => {}
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [isOpen, (liveChat.participants || []).join(',')]);

  if (!isOpen) return null;

  const isSuperAdmin = currentUser?.email === 'jokajoko141@gmail.com';
  const adminUids = Array.from(new Set([...(liveChat.groupAdmins || []), ...(liveChat.admins || [])]));
  const creatorUid = liveChat.groupCreatedBy || liveChat.createdBy || '';
  const isCreator = Boolean(currentUser?.uid && (creatorUid === currentUser.uid || (liveChat.id === 'audis_official_group' && isSuperAdmin)));
  const isAdmin = Boolean(
    isCreator ||
    (currentUser?.uid && adminUids.includes(currentUser.uid)) ||
    (liveChat.id === 'audis_official_group' && isSuperAdmin)
  );

  const canEditInfo = isAdmin || !liveChat.onlyAdminsCanEditInfo;
  const canAddMembers = isAdmin || !liveChat.onlyAdminsCanAddMembers;
  const canSeeMembers = isAdmin || !liveChat.onlyAdminsCanSeeMembers;

  const participantUids = Array.from(new Set(liveChat.participants || [])).filter(Boolean);

  const resolvedMembers = participantUids.map((uid) => {
    const u = memberProfiles[uid];
    const details = liveChat.participantDetails?.[uid];
    const storedMember = liveChat.groupMembersList?.find((m) => m.uid === uid);
    const displayName =
      u?.displayName ||
      (u as any)?.name ||
      details?.displayName ||
      storedMember?.displayName ||
      (uid === currentUser?.uid ? userProfile?.displayName || currentUser?.displayName : '') ||
      'Membre AUDIS';
    const photoURL =
      u?.photoURL ||
      u?.photoBase64 ||
      details?.photoURL ||
      storedMember?.photoURL ||
      '';
    const pres = formatPresenceStatus(u?.isOnline, u?.lastSeen);
    const role: 'creator' | 'admin' | 'member' =
      uid === creatorUid || (liveChat.id === 'audis_official_group' && u?.email === 'jokajoko141@gmail.com')
        ? 'creator'
        : adminUids.includes(uid)
        ? 'admin'
        : 'member';

    return {
      uid,
      displayName,
      photoURL,
      isOnline: pres.isOnline,
      presenceText: pres.text,
      isPro: Boolean(u?.isPro || details?.isPro),
      role
    };
  });

  // Sort Creator -> Admin -> Online -> Name
  resolvedMembers.sort((a, b) => {
    const rank = { creator: 0, admin: 1, member: 2 };
    if (rank[a.role] !== rank[b.role]) return rank[a.role] - rank[b.role];
    if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
    return a.displayName.localeCompare(b.displayName);
  });

  const onlineMembersCount = resolvedMembers.filter((m) => m.isOnline).length;
  const pendingMembers: PendingGroupMember[] = liveChat.pendingMemberProfiles || [];
  const groupPhoto = liveChat.photoUrl || liveChat.contactAvatar || '';

  const postSystemMessage = async (text: string) => {
    if (!currentUser) return;
    try {
      await addDoc(collection(db, 'chats', liveChat.id, 'messages'), {
        chatId: liveChat.id,
        senderId: currentUser.uid,
        senderName: userProfile?.displayName || currentUser.displayName || 'Système',
        text,
        type: 'system',
        isSystem: true,
        read: true,
        isRead: true,
        delivered: true,
        createdAt: serverTimestamp()
      });
      await updateDoc(doc(db, 'chats', liveChat.id), {
        lastMessage: text,
        lastMessageType: 'system',
        updatedAt: serverTimestamp()
      });
    } catch {}
  };

  const handleGroupPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser || !canEditInfo) return;
    setUploadingPhoto(true);
    try {
      const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
      const { region, country } = resolveUserLocation(userProfile);
      const res = await uploadMediaToWorker({
        file,
        userId: currentUser.uid,
        groupId: liveChat.id,
        kind: 'group-image',
        caption: groupName.trim(),
        region,
        country,
        ownerUsername,
        ownerDisplayName
      });
      await updateDoc(doc(db, 'chats', liveChat.id), {
        photoUrl: res.fileUrl,
        contactAvatar: res.fileUrl,
        photoKey: res.r2Key
      });
      showToast('Photo du groupe mise à jour');
    } catch (err: any) {
      showToast(err?.message || 'Erreur lors de la mise à jour de la photo');
    } finally {
      setUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleSaveInfo = async () => {
    if (!groupName.trim() || !canEditInfo) return;
    setSaving(true);
    try {
      const cleanName = groupName.trim();
      const cleanDesc = groupDesc.trim();
      await updateDoc(doc(db, 'chats', liveChat.id), {
        name: cleanName,
        groupName: cleanName,
        contactName: cleanName,
        description: cleanDesc,
        groupDescription: cleanDesc
      });
      setEditing(false);
      showToast('Informations du groupe enregistrées');
    } catch (err) {
      console.error('Error updating group info:', err);
      showToast('Impossible de modifier les infos');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateSetting = async (patch: Record<string, any>, toastMsg?: string) => {
    if (!isAdmin) {
      showToast("Seul l'admin peut modifier");
      return;
    }
    try {
      await updateDoc(doc(db, 'chats', liveChat.id), patch);
      if (toastMsg) showToast(toastMsg);
    } catch (err) {
      console.error('Group setting update error:', err);
      showToast('Erreur de sauvegarde');
    }
  };

  const handleGenerateInviteLink = async (forceReset = false) => {
    if (!isAdmin) {
      showToast("Seul l'admin peut modifier");
      return;
    }
    const token =
      !forceReset && liveChat.inviteToken
        ? liveChat.inviteToken
        : Math.random().toString(36).substring(2, 10).toUpperCase();
    await handleUpdateSetting(
      { inviteLinkEnabled: true, inviteToken: token },
      forceReset ? 'Nouveau lien généré' : 'Lien d’invitation activé'
    );
    return token;
  };

  const getInviteUrl = () => {
    const token = liveChat.inviteToken || 'INVITE';
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://audis.app';
    return `${origin}/#/join-group/${liveChat.id}?token=${token}`;
  };

  const handleCopyInviteLink = async () => {
    let token = liveChat.inviteToken;
    if (!liveChat.inviteLinkEnabled || !token) {
      if (!isAdmin) return;
      token = await handleGenerateInviteLink(false);
    }
    const url = `${typeof window !== 'undefined' ? window.location.origin : ''}/#/join-group/${liveChat.id}?token=${token || liveChat.inviteToken}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Lien d’invitation copié');
    } catch {
      showToast('Copiez le lien affiché ci-dessous');
    }
  };

  const handleOpenAddMembers = async () => {
    if (!canAddMembers) {
      showToast("Seul l'admin peut ajouter des membres");
      return;
    }
    setViewMode('add_member');
    setLoadingUsers(true);
    try {
      const snap = await getDocs(collection(db, 'users'));
      const list: UserProfile[] = [];
      snap.forEach((d) => {
        if (!participantUids.includes(d.id)) {
          list.push({ id: d.id, uid: d.id, ...d.data() } as UserProfile);
        }
      });
      setAllUsers(list);
    } catch {} finally {
      setLoadingUsers(false);
    }
  };

  const handleAddMemberToGroup = async (target: UserProfile) => {
    if (!canAddMembers || !currentUser) return;
    const targetUid = target.id || (target as any).uid;
    if (!targetUid) return;
    const targetName = target.displayName || 'Membre AUDIS';
    try {
      await updateDoc(doc(db, 'chats', liveChat.id), {
        participants: arrayUnion(targetUid),
        [`participantDetails.${targetUid}`]: {
          displayName: targetName,
          photoURL: target.photoURL || target.photoBase64 || '',
          isPro: Boolean(target.isPro),
          email: target.email || ''
        },
        [`unreadCounts.${targetUid}`]: 0
      });
      const actorName = userProfile?.displayName || currentUser.displayName || 'Un membre';
      await postSystemMessage(`${actorName} a ajouté ${targetName}`);
      setAllUsers((prev) => prev.filter((u) => (u.id || (u as any).uid) !== targetUid));
      showToast(`${targetName} ajouté au groupe`);
    } catch (err) {
      console.error('Add member error:', err);
      showToast("Erreur lors de l'ajout");
    }
  };

  const handleApprovePending = async (pending: PendingGroupMember, approve: boolean) => {
    if (!isAdmin) return;
    const nextProfiles = pendingMembers.filter((p) => p.uid !== pending.uid);
    const updatePayload: Record<string, any> = {
      pendingMemberIds: arrayRemove(pending.uid),
      pendingMemberProfiles: nextProfiles
    };
    if (approve) {
      updatePayload.participants = arrayUnion(pending.uid);
      updatePayload[`participantDetails.${pending.uid}`] = {
        displayName: pending.displayName,
        photoURL: pending.photoURL || ''
      };
    }
    await updateDoc(doc(db, 'chats', liveChat.id), updatePayload);
    if (approve) {
      await postSystemMessage(`${pending.displayName} a rejoint le groupe`);
      showToast(`${pending.displayName} approuvé`);
    } else {
      showToast('Demande refusée');
    }
  };

  const handlePromoteAdmin = async (targetUid: string, targetName: string) => {
    if (!isAdmin) return;
    await updateDoc(doc(db, 'chats', liveChat.id), {
      groupAdmins: arrayUnion(targetUid),
      admins: arrayUnion(targetUid)
    });
    showToast(`${targetName} nommé admin`);
  };

  const handleDemoteAdmin = async (targetUid: string, targetName: string) => {
    if (!isAdmin) return;
    await updateDoc(doc(db, 'chats', liveChat.id), {
      groupAdmins: arrayRemove(targetUid),
      admins: arrayRemove(targetUid)
    });
    showToast(`${targetName} n'est plus admin`);
  };

  const handleRemoveMember = (targetUid: string, targetName: string) => {
    if (!isAdmin) return;
    setConfirmAction({
      title: 'Retirer ce membre ?',
      message: `Es-tu sûr de vouloir retirer ${targetName} du groupe ?`,
      onConfirm: async () => {
        await updateDoc(doc(db, 'chats', liveChat.id), {
          participants: arrayRemove(targetUid),
          groupAdmins: arrayRemove(targetUid),
          admins: arrayRemove(targetUid)
        });
        await postSystemMessage(`${targetName} a été retiré par l'admin`);
        showToast(`${targetName} retiré`);
      }
    });
  };

  const handleLeaveGroup = () => {
    if (!currentUser) return;
    const myName = userProfile?.displayName || currentUser.displayName || 'Un membre';
    setConfirmAction({
      title: 'Quitter le groupe ?',
      message: `Es-tu sûr de vouloir quitter "${groupName}" ?`,
      onConfirm: async () => {
        await postSystemMessage(`${myName} a quitté le groupe`);
        await updateDoc(doc(db, 'chats', liveChat.id), {
          participants: arrayRemove(currentUser.uid),
          groupAdmins: arrayRemove(currentUser.uid),
          admins: arrayRemove(currentUser.uid)
        });
        onClose();
        if (onLeftGroup) onLeftGroup(liveChat.id);
      }
    });
  };

  const handleReportAndBlockGroup = (blockAlso: boolean) => {
    if (!currentUser) return;
    setConfirmAction({
      title: blockAlso ? 'Signaler et bloquer ce groupe ?' : 'Signaler ce groupe ?',
      message: blockAlso
        ? 'Ce groupe sera signalé à la modération AUDIS et masqué de votre compte.'
        : 'Signaler ce groupe à l’équipe de modération AUDIS ?',
      onConfirm: async () => {
        try {
          await addDoc(collection(db, 'live_reports'), {
            reporterId: currentUser.uid,
            targetType: 'group',
            targetId: liveChat.id,
            targetName: groupName,
            reason: blockAlso ? 'blocked_and_reported' : 'reported',
            createdAt: serverTimestamp()
          });
          if (blockAlso) {
            await updateDoc(doc(db, 'chats', liveChat.id), {
              blockedByUsers: arrayUnion(currentUser.uid),
              [`isArchived.${currentUser.uid}`]: true
            });
          }
          showToast(blockAlso ? 'Groupe signalé et bloqué' : 'Signalement envoyé');
        } catch {}
      }
    });
  };

  const filteredCandidateUsers = allUsers.filter((u) => {
    if (!memberSearch.trim()) return true;
    const q = memberSearch.toLowerCase();
    return (
      (u.displayName || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q)
    );
  });

  const ephemeralLabels: Record<number, string> = {
    0: 'Désactivé',
    86400: '24 heures',
    604800: '7 jours',
    7776000: '90 jours'
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-zinc-950 border-t sm:border border-zinc-800 rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl relative"
      >
        {/* Hidden photo uploader */}
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          onChange={handleGroupPhotoUpload}
          className="hidden"
        />

        {/* Header Bar */}
        <div className="pt-3 pb-2.5 px-4 flex items-center justify-between border-b border-zinc-900 shrink-0 bg-zinc-950/95">
          <div className="flex items-center gap-2">
            {viewMode !== 'info' && (
              <button
                type="button"
                onClick={() => setViewMode('info')}
                className="p-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
              >
                <ArrowLeft size={16} />
              </button>
            )}
            <span className="text-xs font-bold text-zinc-300 uppercase tracking-wider">
              {viewMode === 'settings'
                ? 'Paramètres du groupe'
                : viewMode === 'add_member'
                ? 'Ajouter des membres'
                : 'Infos du groupe'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {viewMode === 'info' && (
              <button
                type="button"
                onClick={() => setViewMode('settings')}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 hover:text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                title="Paramètres du groupe"
              >
                <Settings size={14} className="text-purple-400" />
                <span>Paramètres</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
              title="Fermer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Non-intrusive Feedback Toast */}
        {feedbackToast && (
          <div className="mx-4 mt-2 px-3 py-2 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-2 shrink-0">
            <Check size={14} />
            <span>{feedbackToast}</span>
          </div>
        )}

        {/* VIEW 1: GROUP INFO & MEMBERS */}
        {viewMode === 'info' && (
          <div className="flex-1 overflow-y-auto px-4 py-5 space-y-5">
            {/* Avatar, Name, Description & Live Online Count */}
            <div className="flex flex-col items-center text-center">
              <div className="relative mb-3">
                <div className="w-24 h-24 rounded-3xl overflow-hidden bg-gradient-to-br from-purple-700 to-indigo-900 border-2 border-zinc-700 shadow-xl flex items-center justify-center text-white text-3xl font-bold">
                  {groupPhoto ? (
                    <img src={groupPhoto} alt={groupName} className="w-full h-full object-cover" />
                  ) : (
                    groupName.slice(0, 2).toUpperCase()
                  )}
                </div>
                {canEditInfo && (
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-full bg-purple-600 hover:bg-purple-500 text-white border-2 border-zinc-950 flex items-center justify-center shadow-lg cursor-pointer"
                    title="Changer la photo du groupe"
                  >
                    {uploadingPhoto ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />}
                  </button>
                )}
              </div>

              {editing ? (
                <div className="w-full space-y-2 mt-1">
                  <input
                    type="text"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    className="w-full text-center font-bold text-sm bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-purple-500"
                    placeholder="Nom du groupe"
                  />
                  <textarea
                    value={groupDesc}
                    onChange={(e) => setGroupDesc(e.target.value)}
                    className="w-full text-xs bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-zinc-300 resize-none focus:outline-none focus:border-purple-500"
                    rows={2}
                    placeholder="Description du groupe..."
                  />
                  <div className="flex gap-2 justify-center">
                    <button
                      type="button"
                      onClick={handleSaveInfo}
                      disabled={saving}
                      className="px-4 py-1.5 bg-purple-600 hover:bg-purple-500 rounded-xl text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
                    >
                      <Check size={14} /> Enregistrer
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="px-4 py-1.5 bg-zinc-800 rounded-xl text-xs text-zinc-300 cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-center gap-1.5">
                    <h3 className="text-base font-black text-white">{groupName}</h3>
                    {canEditInfo && (
                      <button
                        type="button"
                        onClick={() => setEditing(true)}
                        className="p-1 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                        title="Modifier nom & description"
                      >
                        <Edit3 size={14} />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400 mt-1 max-w-sm leading-relaxed">
                    {groupDesc || 'Groupe de discussion AUDIS'}
                  </p>
                  <div className="flex items-center justify-center gap-2 mt-2 text-[11px] font-semibold">
                    <span className="text-zinc-400">
                      Groupe • {resolvedMembers.length} membre{resolvedMembers.length > 1 ? 's' : ''}
                    </span>
                    <span className="text-zinc-600">•</span>
                    <span className="text-emerald-400 flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      {onlineMembersCount} {onlineMembersCount > 1 ? 'personnes en ligne' : 'en ligne'}
                    </span>
                  </div>
                </>
              )}

              {/* Quick Actions Row: Audio Call, Video Call, Add Member, Settings */}
              <div className="grid grid-cols-4 gap-2 w-full mt-4">
                {onStartGroupCall && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onStartGroupCall('audio');
                      }}
                      className="py-2.5 px-2 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex flex-col items-center gap-1 text-[10px] font-bold text-emerald-400 cursor-pointer"
                    >
                      <Phone size={16} />
                      <span>Audio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onStartGroupCall('video');
                      }}
                      className="py-2.5 px-2 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex flex-col items-center gap-1 text-[10px] font-bold text-purple-400 cursor-pointer"
                    >
                      <Video size={16} />
                      <span>Vidéo</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleOpenAddMembers}
                  className="py-2.5 px-2 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex flex-col items-center gap-1 text-[10px] font-bold text-blue-400 cursor-pointer"
                >
                  <UserPlus size={16} />
                  <span>Ajouter</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('settings')}
                  className="py-2.5 px-2 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex flex-col items-center gap-1 text-[10px] font-bold text-zinc-200 cursor-pointer"
                >
                  <Settings size={16} className="text-amber-400" />
                  <span>Paramètres</span>
                </button>
              </div>
            </div>

            {/* Pending Join Requests (Admin Only when Approval Enabled) */}
            {isAdmin && pendingMembers.length > 0 && (
              <div className="p-3 rounded-2xl bg-amber-950/25 border border-amber-500/30 space-y-2">
                <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                  <UserCheck size={14} />
                  Demandes d&apos;adhésion ({pendingMembers.length})
                </span>
                <div className="space-y-1.5">
                  {pendingMembers.map((pending) => (
                    <div key={pending.uid} className="flex items-center justify-between gap-2 py-1.5">
                      <span className="text-xs font-semibold text-white truncate">{pending.displayName}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleApprovePending(pending, true)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                        >
                          Accepter
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApprovePending(pending, false)}
                          className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] font-bold cursor-pointer"
                        >
                          Refuser
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Real Members List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                  <Users size={14} className="text-purple-400" />
                  Membres ({resolvedMembers.length})
                </span>
                {canAddMembers && (
                  <button
                    type="button"
                    onClick={handleOpenAddMembers}
                    className="text-[11px] font-bold text-blue-400 hover:text-blue-300 flex items-center gap-1 cursor-pointer"
                  >
                    <UserPlus size={13} />
                    <span>+ Ajouter un membre</span>
                  </button>
                )}
              </div>

              {!canSeeMembers ? (
                <div className="p-4 rounded-2xl bg-zinc-900/50 text-center text-xs text-zinc-400 flex flex-col items-center gap-1.5">
                  <Lock size={18} className="text-zinc-500" />
                  <span>Seuls les administrateurs peuvent voir la liste complète des membres.</span>
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto">
                  {resolvedMembers.map((member, idx) => {
                    const isMemberMe = member.uid === currentUser?.uid;
                    const isMemberCreator = member.role === 'creator';
                    const isMemberAdmin = member.role === 'admin' || isMemberCreator;

                    return (
                      <React.Fragment key={member.uid}>
                        <div className="flex items-center justify-between py-2.5 px-1.5 hover:bg-zinc-900/60 rounded-xl transition-colors group">
                          <div
                            onClick={() => {
                              if (!isMemberMe) {
                                onClose();
                                onOpenChat(member.uid);
                              }
                            }}
                            className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1"
                          >
                            <div className="relative w-9 h-9 rounded-full bg-purple-600/30 border border-purple-500/30 flex items-center justify-center text-white text-xs font-bold shrink-0">
                              {member.photoURL ? (
                                <img src={member.photoURL} alt={member.displayName} className="w-full h-full rounded-full object-cover" />
                              ) : (
                                member.displayName.slice(0, 1).toUpperCase()
                              )}
                              {member.isOnline && (
                                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-zinc-950" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold text-zinc-100 group-hover:text-purple-300 transition-colors truncate">
                                  {member.displayName} {isMemberMe && '(Vous)'}
                                </span>
                                {member.isPro && (
                                  <ShieldCheck size={11} className="text-blue-400 shrink-0" />
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                {isMemberCreator ? (
                                  <span className="text-[9px] px-1.5 py-0.2 rounded-md bg-yellow-500/20 text-yellow-400 border border-yellow-500/30 font-bold">
                                    Créateur
                                  </span>
                                ) : isMemberAdmin ? (
                                  <span className="text-[9px] px-1.5 py-0.2 rounded-md bg-purple-500/20 text-purple-400 border border-purple-500/30 font-bold">
                                    Admin
                                  </span>
                                ) : (
                                  <span className="text-[9px] text-zinc-500">Membre</span>
                                )}
                                <span className={`text-[9px] ${member.isOnline ? 'text-emerald-400 font-semibold' : 'text-zinc-500'}`}>
                                  • {member.presenceText}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {!isMemberMe && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenChat(member.uid);
                                }}
                                className="p-1.5 rounded-lg text-zinc-400 hover:text-purple-400 hover:bg-zinc-800 transition-colors cursor-pointer"
                                title="Envoyer un message privé"
                              >
                                <MessageSquare size={14} />
                              </button>
                            )}

                            {isAdmin && !isMemberMe && !isMemberCreator && (
                              <>
                                {isMemberAdmin ? (
                                  <button
                                    type="button"
                                    onClick={() => handleDemoteAdmin(member.uid, member.displayName)}
                                    className="px-2 py-0.5 rounded text-[10px] text-zinc-400 hover:text-white bg-zinc-800 cursor-pointer"
                                  >
                                    Retirer admin
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handlePromoteAdmin(member.uid, member.displayName)}
                                    className="px-2 py-0.5 rounded text-[10px] text-purple-400 hover:text-purple-300 bg-purple-950/40 border border-purple-800/40 cursor-pointer"
                                  >
                                    Nommer admin
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => handleRemoveMember(member.uid, member.displayName)}
                                  className="p-1.5 rounded-lg text-red-400 hover:text-red-300 hover:bg-red-950/30 cursor-pointer"
                                  title="Retirer du groupe"
                                >
                                  <X size={14} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                        {idx < resolvedMembers.length - 1 && (
                          <div className="h-[1px] ml-12 mr-2 rounded-full bg-gradient-to-r from-zinc-800/20 via-zinc-700/60 to-transparent" />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Leave & Report */}
            <div className="space-y-1.5 pt-2">
              <button
                type="button"
                onClick={handleLeaveGroup}
                className="w-full py-2.5 px-3 rounded-xl bg-red-950/40 hover:bg-red-900/60 border border-red-900/50 text-red-400 hover:text-red-300 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogOut size={15} /> Quitter le groupe
              </button>
              <button
                type="button"
                onClick={() => handleReportAndBlockGroup(false)}
                className="w-full py-2 px-3 rounded-xl hover:bg-zinc-900 text-zinc-400 hover:text-yellow-400 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Flag size={14} /> Signaler ce groupe
              </button>
            </div>
          </div>
        )}

        {/* VIEW 2: FULL 12 GROUP SETTINGS (WhatsApp Style) */}
        {viewMode === 'settings' && (
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
            {!isAdmin && (
              <div className="p-3 rounded-2xl bg-amber-950/40 border border-amber-500/40 text-amber-200 text-xs font-semibold flex items-center gap-2">
                <Lock size={15} className="text-amber-400 shrink-0" />
                <span>Seul l&apos;admin peut modifier les paramètres de ce groupe.</span>
              </div>
            )}

            {/* 1, 2, 3: Nom, Description, Photo */}
            <div className="p-3.5 rounded-2xl bg-zinc-900/70 border border-zinc-800/80 space-y-3">
              <p className="text-[11px] font-bold text-purple-400 uppercase tracking-wider">
                1–3. Identité du groupe
              </p>

              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl overflow-hidden bg-purple-700/40 border border-zinc-700 flex items-center justify-center text-white font-bold shrink-0">
                  {groupPhoto ? (
                    <img src={groupPhoto} alt="" className="w-full h-full object-cover" />
                  ) : (
                    groupName.slice(0, 2).toUpperCase()
                  )}
                </div>
                <button
                  type="button"
                  disabled={!canEditInfo || uploadingPhoto}
                  onClick={() => photoInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Camera size={13} />
                  <span>{uploadingPhoto ? 'Envoi...' : 'Changer la photo'}</span>
                </button>
              </div>

              <div>
                <label className="text-[10px] text-zinc-400 block mb-1">Nom du groupe</label>
                <input
                  type="text"
                  disabled={!canEditInfo}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white disabled:opacity-50"
                />
              </div>

              <div>
                <label className="text-[10px] text-zinc-400 block mb-1">Description du groupe</label>
                <textarea
                  rows={2}
                  disabled={!canEditInfo}
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 resize-none disabled:opacity-50"
                />
              </div>

              {canEditInfo && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveInfo}
                  className="w-full py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold cursor-pointer"
                >
                  {saving ? 'Enregistrement...' : 'Enregistrer nom & description'}
                </button>
              )}
            </div>

            {/* 4, 5, 6, 7: Permissions */}
            <div className="p-3.5 rounded-2xl bg-zinc-900/70 border border-zinc-800/80 space-y-3">
              <p className="text-[11px] font-bold text-purple-400 uppercase tracking-wider">
                4–7. Permissions & Accès
              </p>

              {[
                {
                  key: 'onlyAdminsCanEditInfo',
                  label: 'Qui peut modifier les infos du groupe',
                  value: Boolean(liveChat.onlyAdminsCanEditInfo)
                },
                {
                  key: 'onlyAdminsCanPost',
                  label: 'Qui peut envoyer des messages',
                  value: Boolean(liveChat.onlyAdminsCanPost)
                },
                {
                  key: 'onlyAdminsCanAddMembers',
                  label: 'Qui peut ajouter des membres',
                  value: Boolean(liveChat.onlyAdminsCanAddMembers)
                },
                {
                  key: 'onlyAdminsCanSeeMembers',
                  label: 'Qui peut voir les membres',
                  value: Boolean(liveChat.onlyAdminsCanSeeMembers)
                }
              ].map((perm, idx) => (
                <div
                  key={perm.key}
                  className={`flex items-center justify-between gap-2 ${idx > 0 ? 'pt-2.5 border-t border-zinc-800/70' : ''}`}
                >
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-zinc-200 block">{perm.label}</span>
                    <span className="text-[10px] text-zinc-500">
                      {perm.value ? 'Seulement les admins' : 'Tout le monde'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 bg-zinc-950 p-1 rounded-xl border border-zinc-800 shrink-0">
                    <button
                      type="button"
                      disabled={!isAdmin}
                      onClick={() => handleUpdateSetting({ [perm.key]: false }, 'Réglé sur Tout le monde')}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer disabled:opacity-50 ${
                        !perm.value ? 'bg-blue-600 text-white' : 'text-zinc-400'
                      }`}
                    >
                      Tous
                    </button>
                    <button
                      type="button"
                      disabled={!isAdmin}
                      onClick={() => handleUpdateSetting({ [perm.key]: true }, 'Réglé sur Admins uniquement')}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer disabled:opacity-50 ${
                        perm.value ? 'bg-purple-600 text-white' : 'text-zinc-400'
                      }`}
                    >
                      Admins
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* 8. Messages éphémères */}
            <div className="p-3.5 rounded-2xl bg-zinc-900/70 border border-zinc-800/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Clock size={14} className="text-blue-400" />
                  8. Messages éphémères
                </span>
                <span className="text-[10px] font-bold text-blue-400">
                  {ephemeralLabels[liveChat.ephemeralDuration || 0] || 'Désactivé'}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { val: 0, label: 'Off' },
                  { val: 86400, label: '24h' },
                  { val: 604800, label: '7 jours' },
                  { val: 7776000, label: '90 jours' }
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    disabled={!isAdmin}
                    onClick={() =>
                      handleUpdateSetting(
                        { ephemeralDuration: opt.val },
                        `Messages éphémères : ${opt.label}`
                      )
                    }
                    className={`py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                      (liveChat.ephemeralDuration || 0) === opt.val
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 9. Inviter par lien */}
            <div className="p-3.5 rounded-2xl bg-zinc-900/70 border border-zinc-800/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Link2 size={14} className="text-emerald-400" />
                  9. Inviter par lien
                </span>
                <button
                  type="button"
                  disabled={!isAdmin}
                  onClick={() => {
                    const nextEnabled = !liveChat.inviteLinkEnabled;
                    const token = liveChat.inviteToken || Math.random().toString(36).substring(2, 10).toUpperCase();
                    handleUpdateSetting(
                      { inviteLinkEnabled: nextEnabled, inviteToken: token },
                      nextEnabled ? 'Lien activé' : 'Lien désactivé'
                    );
                  }}
                  className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors disabled:opacity-50 ${
                    liveChat.inviteLinkEnabled ? 'bg-emerald-600 justify-end' : 'bg-zinc-800 justify-start'
                  }`}
                >
                  <div className="w-4 h-4 rounded-full bg-white shadow" />
                </button>
              </div>

              {liveChat.inviteLinkEnabled && (
                <>
                  <div className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-[10px] text-zinc-300 font-mono truncate">
                    {getInviteUrl()}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleCopyInviteLink}
                      className="flex-1 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Copy size={13} />
                      <span>Copier le lien</span>
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleGenerateInviteLink(true)}
                        className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw size={13} />
                        <span>Réinitialiser</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* 10. Approuver les nouveaux membres */}
            <div className="p-3.5 rounded-2xl bg-zinc-900/70 border border-zinc-800/80 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Eye size={14} className="text-amber-400" />
                  10. Approuver les nouveaux membres
                </span>
                <span className="text-[10px] text-zinc-500 block mt-0.5">
                  {liveChat.approveNewMembers
                    ? 'Validation admin requise via lien'
                    : 'Entrée directe sans validation'}
                </span>
              </div>
              <button
                type="button"
                disabled={!isAdmin}
                onClick={() =>
                  handleUpdateSetting(
                    { approveNewMembers: !liveChat.approveNewMembers },
                    !liveChat.approveNewMembers ? 'Approbation activée' : 'Approbation désactivée'
                  )
                }
                className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors disabled:opacity-50 ${
                  liveChat.approveNewMembers ? 'bg-amber-600 justify-end' : 'bg-zinc-800 justify-start'
                }`}
              >
                <div className="w-4 h-4 rounded-full bg-white shadow" />
              </button>
            </div>

            {/* 11 & 12: Quitter / Signaler / Bloquer */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={handleLeaveGroup}
                className="w-full py-2.5 px-3 rounded-xl bg-red-950/40 hover:bg-red-900/60 border border-red-900/50 text-red-400 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut size={15} /> 11. Quitter le groupe
              </button>
              <button
                type="button"
                onClick={() => handleReportAndBlockGroup(true)}
                className="w-full py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-amber-400 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Ban size={14} /> 12. Signaler &amp; Bloquer le groupe
              </button>
            </div>
          </div>
        )}

        {/* VIEW 3: ADD MEMBER PICKER */}
        {viewMode === 'add_member' && (
          <div className="flex-1 flex flex-col overflow-hidden p-4 space-y-3">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Rechercher un membre par nom ou email..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-1">
              {loadingUsers ? (
                <div className="py-10 text-center text-xs text-zinc-400">Chargement des membres...</div>
              ) : filteredCandidateUsers.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-500">Aucun nouveau membre disponible.</div>
              ) : (
                filteredCandidateUsers.map((u) => {
                  const uPhoto = u.photoURL || u.photoBase64 || '';
                  return (
                    <div
                      key={u.id}
                      className="flex items-center justify-between p-2.5 rounded-2xl hover:bg-zinc-900/80 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {uPhoto ? (
                          <img src={uPhoto} alt={u.displayName} className="w-9 h-9 rounded-full object-cover border border-zinc-700" />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-purple-600/30 text-purple-200 font-bold flex items-center justify-center text-xs">
                            {(u.displayName || 'U').charAt(0)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{u.displayName || 'Membre AUDIS'}</p>
                          <p className="text-[10px] text-zinc-400 truncate">{u.email || 'Membre vérifié'}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddMemberToGroup(u)}
                        className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold cursor-pointer shrink-0"
                      >
                        Ajouter
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* IN-APP CONFIRMATION DIALOG (Es-tu sûr ? Oui / Non) */}
        {confirmAction && (
          <div className="absolute inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-5 animate-in fade-in">
            <div className="w-full max-w-xs rounded-2xl bg-zinc-900 border border-zinc-700 p-4 space-y-3 shadow-2xl">
              <div className="flex items-center gap-2 text-amber-400">
                <AlertCircle size={18} />
                <h4 className="text-sm font-bold text-white">{confirmAction.title}</h4>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">{confirmAction.message}</p>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="flex-1 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold cursor-pointer"
                >
                  Non
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const fn = confirmAction.onConfirm;
                    setConfirmAction(null);
                    await fn();
                  }}
                  className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                >
                  Oui
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
