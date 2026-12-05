import React, { useState } from 'react';
import {
  X,
  Bell,
  BellOff,
  Users,
  ShieldCheck,
  Flag,
  LogOut,
  Edit3,
  Check,
  Trash2,
  MessageSquare,
  ChevronRight
} from 'lucide-react';
import { ChannelItem, ChannelFollower } from '../types';
import { useAuth } from '../context/AuthContext';
import { doc, updateDoc, arrayUnion, arrayRemove, deleteDoc, increment } from 'firebase/firestore';
import { db } from '../firebase/firebase';

interface ChannelBottomSheetProps {
  channel: ChannelItem;
  isOpen: boolean;
  onClose: () => void;
  onOpenChat: (userId: string) => void;
  onChannelUpdated?: (channel: ChannelItem) => void;
  onChannelDeleted?: () => void;
}

export const ChannelBottomSheet: React.FC<ChannelBottomSheetProps> = ({
  channel,
  isOpen,
  onClose,
  onOpenChat,
  onChannelUpdated,
  onChannelDeleted
}) => {
  const { currentUser, userProfile } = useAuth();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(channel.name);
  const [description, setDescription] = useState(channel.description || '');
  const [saving, setSaving] = useState(false);
  const [notifMuted, setNotifMuted] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  if (!isOpen) return null;

  const isAudisOfficial = channel.id === 'audis_official_channel';
  const isPrimaryAdmin = currentUser?.email === 'jokajoko141@gmail.com';
  const isCreator = isAudisOfficial
    ? isPrimaryAdmin
    : (
        isPrimaryAdmin ||
        channel.createdBy === currentUser?.uid ||
        channel.adminId === currentUser?.uid
      );

  const isFollowing = channel.followerIds?.includes(currentUser?.uid || '') || false;
  const followersList: ChannelFollower[] = channel.followers || [];

  const handleToggleFollow = async () => {
    if (!currentUser) return;
    try {
      const channelRef = doc(db, 'channels', channel.id);
      const myFollowerObj: ChannelFollower = {
        uid: currentUser.uid,
        displayName: userProfile?.displayName || currentUser.displayName || 'Utilisateur AUDIS',
        photoURL: userProfile?.photoURL || currentUser.photoURL || undefined
      };

      if (isFollowing) {
        const nextCount = Math.max(0, (channel.subscribersCount || followersList.length || 1) - 1);
        await updateDoc(channelRef, {
          followerIds: arrayRemove(currentUser.uid),
          followers: followersList.filter((f) => f.uid !== currentUser.uid),
          subscribersCount: nextCount
        });
        if (onChannelUpdated) {
          onChannelUpdated({
            ...channel,
            subscribersCount: nextCount,
            followerIds: (channel.followerIds || []).filter((id) => id !== currentUser.uid),
            followers: followersList.filter((f) => f.uid !== currentUser.uid)
          });
        }
      } else {
        const updatedFollowers = [...followersList.filter((f) => f.uid !== currentUser.uid), myFollowerObj];
        await updateDoc(channelRef, {
          followerIds: arrayUnion(currentUser.uid),
          followers: updatedFollowers,
          subscribersCount: increment(1)
        });
        if (onChannelUpdated) {
          onChannelUpdated({
            ...channel,
            subscribersCount: (channel.subscribersCount || 0) + 1,
            followerIds: [...(channel.followerIds || []), currentUser.uid],
            followers: updatedFollowers
          });
        }
      }
    } catch (err) {
      console.error('Error toggling follow:', err);
    }
  };

  const handleSaveInfo = async () => {
    if (!name.trim() || !isCreator) return;
    setSaving(true);
    try {
      const channelRef = doc(db, 'channels', channel.id);
      await updateDoc(channelRef, {
        name: name.trim(),
        description: description.trim()
      });
      setEditing(false);
      if (onChannelUpdated) {
        onChannelUpdated({
          ...channel,
          name: name.trim(),
          description: description.trim()
        });
      }
    } catch (err) {
      console.error('Error saving channel:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteChannel = async () => {
    if (!isCreator || isAudisOfficial) return;
    try {
      await deleteDoc(doc(db, 'channels', channel.id));
      onClose();
      if (onChannelDeleted) onChannelDeleted();
    } catch (err) {
      console.error('Error deleting channel:', err);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-zinc-950 border-t border-zinc-800 rounded-t-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl animate-slide-up relative"
        onClick={(e) => e.stopPropagation()}
      >
        {feedbackToast && (
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full bg-zinc-900 border border-zinc-700 text-xs font-bold text-white shadow-xl">
            {feedbackToast}
          </div>
        )}

        {/* Top Drag Indicator & Header */}
        <div className="pt-3 pb-2 px-4 flex items-center justify-between border-b border-zinc-900 shrink-0 relative">
          <div className="w-10 h-1 bg-zinc-800 rounded-full mx-auto absolute left-1/2 -translate-x-1/2 top-2" />
          <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">
            Infos de la chaîne
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 py-5 space-y-5">
          {/* Channel Avatar & Info */}
          <div className="flex flex-col items-center text-center">
            <div className={`relative w-24 h-24 rounded-3xl overflow-hidden shadow-xl flex items-center justify-center text-white text-3xl font-bold mb-3 ${
              isAudisOfficial
                ? 'bg-black border-2 border-amber-500/60'
                : 'bg-gradient-to-br from-indigo-600 to-purple-800 border-2 border-zinc-700'
            }`}>
              {isAudisOfficial ? (
                <img src="/favicon.png" alt={channel.name} className="w-full h-full object-cover" />
              ) : channel.photoUrl ? (
                <img
                  src={channel.photoUrl}
                  alt={channel.name}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = '/favicon.png';
                  }}
                  className="w-full h-full object-cover"
                />
              ) : (
                channel.name.slice(0, 2).toUpperCase()
              )}
            </div>

            {editing ? (
              <div className="w-full space-y-2 mt-2">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full text-center font-bold text-sm bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-1.5 text-white"
                  placeholder="Nom de la chaîne"
                />
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full text-xs bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-1.5 text-zinc-300 resize-none"
                  rows={2}
                  placeholder="Description..."
                />
                <div className="flex gap-2 justify-center">
                  <button
                    type="button"
                    onClick={handleSaveInfo}
                    disabled={saving}
                    className="px-3 py-1 bg-blue-600 rounded-lg text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
                  >
                    <Check size={14} /> Enregistrer
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="px-3 py-1 bg-zinc-800 rounded-lg text-xs text-zinc-400 cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-center gap-1.5">
                  <h3 className="text-base font-bold text-white">{channel.name}</h3>
                  {(channel.isVerified || channel.verified) && (
                    <ShieldCheck size={16} className="text-blue-400 shrink-0" />
                  )}
                  {isCreator && (
                    <button
                      type="button"
                      onClick={() => setEditing(true)}
                      className="p-1 rounded-full text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      <Edit3 size={14} />
                    </button>
                  )}
                </div>
                <p className="text-xs text-zinc-400 mt-1 max-w-sm">
                  {channel.description || 'Chaîne officielle AUDIS'}
                </p>
              </>
            )}

            {/* Follow / Unfollow Button & Bell */}
            <div className="flex items-center gap-2 mt-4">
              <button
                type="button"
                onClick={handleToggleFollow}
                className={`px-5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-md ${
                  isFollowing
                    ? 'bg-zinc-800 hover:bg-zinc-700 text-emerald-400 border border-emerald-500/30'
                    : 'bg-blue-600 hover:bg-blue-500 text-white'
                }`}
              >
                {isFollowing ? 'Abonné ✓' : "S'abonner"}
              </button>

              <button
                type="button"
                onClick={() => setNotifMuted(!notifMuted)}
                className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                  notifMuted
                    ? 'bg-zinc-900 border-zinc-800 text-zinc-500'
                    : 'bg-zinc-900 border-zinc-700 text-yellow-400'
                }`}
                title={notifMuted ? 'Activer notifications' : 'Mettre en sourdine'}
              >
                {notifMuted ? <BellOff size={16} /> : <Bell size={16} />}
              </button>
            </div>
          </div>

          {/* Stats Box */}
          <div className="grid grid-cols-2 gap-3 py-3 px-4 bg-zinc-900/60 border border-zinc-800/80 rounded-2xl">
            <div className="text-center border-r border-zinc-800">
              <span className="text-lg font-black text-white">
                {Math.max(0, channel.subscribersCount ?? followersList.length ?? 0)}
              </span>
              <span className="block text-[10px] text-zinc-400 uppercase tracking-wider mt-0.5">
                Abonnés réels
              </span>
            </div>
            <div className="text-center">
              <span className="text-lg font-black text-white">
                {channel.isPublic !== false ? 'Public' : 'Privé'}
              </span>
              <span className="block text-[10px] text-zinc-400 uppercase tracking-wider mt-0.5">
                Statut chaîne
              </span>
            </div>
          </div>

          {/* Real Followers Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                <Users size={14} className="text-blue-400" />
                Liste des abonnés ({followersList.length})
              </span>
              <span className="text-[10px] text-zinc-500">Mise à jour en direct</span>
            </div>

            {followersList.length === 0 ? (
              <div className="text-center py-6 bg-zinc-900/30 rounded-2xl border border-zinc-800">
                <p className="text-xs text-zinc-500">Aucun abonné enregistré pour le moment</p>
                <p className="text-[10px] text-zinc-600 mt-0.5">Soyez le premier à suivre cette chaîne</p>
              </div>
            ) : (
              <div className="space-y-1 bg-zinc-900/40 border border-zinc-800 rounded-2xl p-2 max-h-56 overflow-y-auto divide-y divide-zinc-800">
                {followersList.map((follower) => (
                  <div
                    key={follower.uid}
                    onClick={() => {
                      if (follower.uid !== currentUser?.uid) {
                        onClose();
                        onOpenChat(follower.uid);
                      }
                    }}
                    className="flex items-center justify-between py-2 px-2.5 rounded-xl hover:bg-zinc-800/70 transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-blue-600/30 border border-blue-500/30 flex items-center justify-center text-white text-xs font-bold shrink-0 overflow-hidden">
                        {follower.photoURL ? (
                          <img src={follower.photoURL} alt="" className="w-full h-full object-cover" />
                        ) : (
                          follower.displayName.slice(0, 1).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-zinc-200 group-hover:text-blue-400 transition-colors block truncate">
                          {follower.displayName} {follower.uid === currentUser?.uid && '(Vous)'}
                        </span>
                        <span className="text-[10px] text-zinc-500 block">Abonné AUDIS</span>
                      </div>
                    </div>

                    {follower.uid !== currentUser?.uid && (
                      <div className="flex items-center gap-1 text-[11px] text-blue-400 opacity-80 group-hover:opacity-100">
                        <MessageSquare size={13} />
                        <span className="text-[10px] hidden sm:inline">Discuter</span>
                        <ChevronRight size={13} className="text-zinc-500" />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div className="space-y-2 pt-2 border-t border-zinc-900">
            {isCreator && !isAudisOfficial ? (
              confirmDelete ? (
                <div className="p-3 rounded-xl bg-red-950/50 border border-red-700/60 flex items-center justify-between gap-2 text-xs">
                  <span className="text-red-200 font-semibold">Es-tu sûr de supprimer ?</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDeleteChannel}
                      className="px-3 py-1 rounded-lg bg-red-600 text-white font-bold cursor-pointer"
                    >
                      Oui
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1 rounded-lg bg-zinc-800 text-zinc-300 cursor-pointer"
                    >
                      Non
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="w-full py-2.5 px-3 rounded-xl bg-red-950/40 hover:bg-red-900/60 border border-red-900/50 text-red-400 hover:text-red-300 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Trash2 size={15} /> Supprimer cette chaîne
                </button>
              )
            ) : !isCreator ? (
              <>
                <button
                  type="button"
                  onClick={handleToggleFollow}
                  className="w-full py-2.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <LogOut size={15} className="text-zinc-400" />
                  <span>{isFollowing ? 'Se désabonner de la chaîne' : "S'abonner à la chaîne"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFeedbackToast('Chaîne signalée à l’équipe de modération AUDIS.');
                    setTimeout(() => {
                      setFeedbackToast(null);
                      onClose();
                    }, 1200);
                  }}
                  className="w-full py-2 px-3 rounded-xl hover:bg-zinc-900 text-zinc-400 hover:text-yellow-400 text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Flag size={14} /> Signaler cette chaîne
                </button>
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};
