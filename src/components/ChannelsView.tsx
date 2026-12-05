import React, { useState, useEffect, useRef } from 'react';
import {
  Radio,
  Plus,
  ShieldCheck,
  Send,
  X,
  ArrowLeft,
  Eye,
  Image as ImageIcon,
  Edit3,
  Trash2,
  Check,
  Lock,
  Loader2,
  WifiOff,
  RefreshCw
} from 'lucide-react';
import { ChannelItem, ChannelFollower, ChannelPostItem } from '../types';
import {
  db,
  collection,
  addDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  arrayUnion,
  arrayRemove,
  increment
} from '../firebase/firebase';
import { useAuth } from '../context/AuthContext';
import {
  uploadMediaToWorker,
  getWorkerMediaUrl,
  resolveOwnerIdentity,
  resolveUserLocation
} from '../services/r2StorageService';
import { ChannelBottomSheet } from './ChannelBottomSheet';
import { WhatsAppAudioPlayer } from './WhatsAppAudioPlayer';
import { ChatMediaViewerModal } from './ChatMediaViewerModal';
import {
  useNetworkStatus,
  checkRealInternetConnection,
  OFFLINE_ERROR_MESSAGE,
  isLikelyNetworkError
} from '../utils/network';

export interface ChannelsViewProps {
  onOpenPublicProfile?: (userId: string) => void;
  desktopLeftTopControls?: React.ReactNode;
  desktopSplitMode?: boolean;
}

const CHANNEL_REACTIONS = ['👍', '❤️', '🔥', '👏', '😂'];

export const ChannelsView: React.FC<ChannelsViewProps> = ({
  onOpenPublicProfile,
  desktopLeftTopControls,
  desktopSplitMode = false
}) => {
  const { currentUser, userProfile } = useAuth();
  const { isOnline, checking: checkingNetwork, recheck: recheckNetwork } = useNetworkStatus();
  const [channelsLoadError, setChannelsLoadError] = useState<string | null>(null);
  const [channels, setChannels] = useState<ChannelItem[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [showChannelSheet, setShowChannelSheet] = useState(false);
  const [channelPosts, setChannelPosts] = useState<ChannelPostItem[]>([]);

  // Composer state
  const [postTitle, setPostTitle] = useState('');
  const [postText, setPostText] = useState('');
  const [postImageFile, setPostImageFile] = useState<File | null>(null);
  const [postImagePreview, setPostImagePreview] = useState<string | null>(null);
  const [publishingPost, setPublishingPost] = useState(false);
  const postImageInputRef = useRef<HTMLInputElement>(null);

  // Edit / Delete inline state
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editText, setEditText] = useState('');
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(null);

  // Create channel modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelDesc, setNewChannelDesc] = useState('');
  const [newChannelPhoto, setNewChannelPhoto] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);

  // Fullscreen image viewer & non-intrusive toast
  const [viewerImages, setViewerImages] = useState<Array<{ id: string; url: string; caption?: string; fileName?: string }>>([]);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const viewedPostsRef = useRef<Set<string>>(new Set());

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 2600);
  };

  // Ensure Official AUDIS Channel exists in Firestore & subscribe in real-time
  useEffect(() => {
    const officialRef = doc(db, 'channels', 'audis_official_channel');
    getDoc(officialRef)
      .then((snap) => {
        if (!snap.exists()) {
          return setDoc(
            officialRef,
            {
              id: 'audis_official_channel',
              name: 'AUDIS Actualités Officielles',
              description:
                'Annonces majeures, mises à jour et nouveautés officielles de la plateforme AUDIS.',
              adminId: 'audis_admin',
              adminName: 'Équipe AUDIS',
              adminEmail: 'jokajoko141@gmail.com',
              subscribersCount: 0,
              followerIds: [],
              followers: [],
              isVerified: true,
              isPublic: true,
              photoUrl: '/favicon.png',
              createdAt: serverTimestamp()
            },
            { merge: true }
          );
        }
      })
      .catch(() => {});

    const channelsRef = collection(db, 'channels');
    const unsub = onSnapshot(
      channelsRef,
      (snapshot) => {
        setChannelsLoadError(null);
        const items: ChannelItem[] = [];
        snapshot.forEach((d) => {
          items.push({ id: d.id, ...d.data() } as ChannelItem);
        });

        // Official channel first, then by subscribersCount desc
        items.sort((a, b) => {
          if (a.id === 'audis_official_channel') return -1;
          if (b.id === 'audis_official_channel') return 1;
          return (b.subscribersCount || 0) - (a.subscribersCount || 0);
        });

        setChannels(items);
      },
      async (err) => {
        const online = await checkRealInternetConnection(2500, true);
        if (!online || isLikelyNetworkError(err)) {
          setChannelsLoadError(OFFLINE_ERROR_MESSAGE);
        }
      }
    );

    return () => unsub();
  }, []);

  const activeChannel = channels.find((c) => c.id === activeChannelId) || null;

  // Load posts for active channel (Firestore channels/{id}/posts + Worker channel_messages)
  useEffect(() => {
    if (!activeChannelId) {
      setChannelPosts([]);
      return;
    }

    let firestorePosts: ChannelPostItem[] = [];
    let workerPosts: ChannelPostItem[] = [];

    const syncMerged = () => {
      const seen = new Set<string>();
      const merged: ChannelPostItem[] = [];
      for (const p of [...firestorePosts, ...workerPosts]) {
        const key = p.mediaId || p.id;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(p);
      }
      merged.sort((a, b) => {
        const tA = a.createdAt?.toMillis ? a.createdAt.toMillis() : Date.parse(a.createdAt || '') || 0;
        const tB = b.createdAt?.toMillis ? b.createdAt.toMillis() : Date.parse(b.createdAt || '') || 0;
        return tA - tB;
      });
      setChannelPosts(merged);
    };

    const postsRef = collection(db, 'channels', activeChannelId, 'posts');
    const unsubPosts = onSnapshot(postsRef, (snap) => {
      firestorePosts = [];
      snap.forEach((d) => firestorePosts.push({ id: d.id, ...d.data() } as ChannelPostItem));
      syncMerged();
    });

    const workerChanQ = query(
      collection(db, 'channel_messages'),
      where('channelId', '==', activeChannelId)
    );
    const unsubWorker = onSnapshot(
      workerChanQ,
      (snap) => {
        workerPosts = [];
        snap.forEach((d) => workerPosts.push({ id: d.id, ...d.data() } as ChannelPostItem));
        syncMerged();
      },
      () => {}
    );

    return () => {
      unsubPosts();
      unsubWorker();
    };
  }, [activeChannelId]);

  // Increment real views count once per logged-in user when viewing channel posts
  useEffect(() => {
    if (!activeChannelId || !currentUser?.uid || channelPosts.length === 0) return;
    for (const post of channelPosts) {
      const cacheKey = `${activeChannelId}_${post.id}_${currentUser.uid}`;
      if (viewedPostsRef.current.has(cacheKey)) continue;
      if (Array.isArray(post.viewedBy) && post.viewedBy.includes(currentUser.uid)) {
        viewedPostsRef.current.add(cacheKey);
        continue;
      }
      // Only increment Firestore subcollection posts (which live in channels/{id}/posts)
      if (!post.kind || post.authorId) {
        viewedPostsRef.current.add(cacheKey);
        updateDoc(doc(db, 'channels', activeChannelId, 'posts', post.id), {
          viewedBy: arrayUnion(currentUser.uid),
          viewsCount: increment(1)
        }).catch(() => {});
      }
    }
  }, [activeChannelId, channelPosts, currentUser?.uid]);

  const checkIsChannelAdmin = (ch: ChannelItem): boolean => {
    if (!currentUser) return false;
    const isPrimaryAdmin = currentUser.email === 'jokajoko141@gmail.com';
    const isAudisOfficial = ch.id === 'audis_official_channel';
    if (isAudisOfficial) {
      return isPrimaryAdmin;
    }
    return (
      isPrimaryAdmin ||
      currentUser.uid === ch.adminId ||
      currentUser.uid === ch.createdBy
    );
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !newChannelName.trim()) return;
    if (!(await checkRealInternetConnection(3000))) {
      showToast(OFFLINE_ERROR_MESSAGE);
      return;
    }

    setLoading(true);
    try {
      const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
      const { region, country } = resolveUserLocation(userProfile);

      let photoUrl = '';
      let photoKey = '';
      let mediaId = '';
      if (newChannelPhoto) {
        const r2 = await uploadMediaToWorker({
          file: newChannelPhoto,
          userId: currentUser.uid,
          kind: 'channel-image',
          caption: newChannelName.trim(),
          title: newChannelName.trim(),
          region,
          country,
          ownerUsername,
          ownerDisplayName
        });
        photoUrl = r2.fileUrl;
        photoKey = r2.r2Key;
        mediaId = r2.mediaId;
      }

      const myFollower: ChannelFollower = {
        uid: currentUser.uid,
        displayName: ownerDisplayName || 'Admin',
        photoURL: userProfile?.photoURL || currentUser.photoURL || undefined
      };

      const created = await addDoc(collection(db, 'channels'), {
        name: newChannelName.trim(),
        description: newChannelDesc.trim(),
        photoUrl,
        ...(photoKey ? { photoKey, r2Key: photoKey } : {}),
        ...(mediaId ? { mediaId } : {}),
        ownerId: currentUser.uid,
        ownerUsername,
        ownerDisplayName,
        adminId: currentUser.uid,
        adminName: ownerDisplayName || 'Admin',
        adminEmail: currentUser.email || '',
        createdBy: currentUser.uid,
        subscribersCount: 1,
        followerIds: [currentUser.uid],
        followers: [myFollower],
        isPublic: true,
        isVerified: currentUser.email === 'jokajoko141@gmail.com',
        createdAt: serverTimestamp()
      });

      setShowCreateModal(false);
      setNewChannelName('');
      setNewChannelDesc('');
      setNewChannelPhoto(null);
      setActiveChannelId(created.id);
      showToast('Chaîne créée avec succès');
    } catch (err) {
      console.error('Channel creation error:', err);
      const online = await checkRealInternetConnection(2500, true);
      showToast(!online || isLikelyNetworkError(err) ? OFFLINE_ERROR_MESSAGE : 'Erreur lors de la création de la chaîne');
    } finally {
      setLoading(false);
    }
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannel || !currentUser) return;
    if (!checkIsChannelAdmin(activeChannel)) return;
    if (!postText.trim() && !postTitle.trim() && !postImageFile) return;
    if (!(await checkRealInternetConnection(3000))) {
      showToast(OFFLINE_ERROR_MESSAGE);
      return;
    }

    setPublishingPost(true);
    try {
      let imageUrl = '';
      let r2Key = '';
      let mediaId = '';
      if (postImageFile) {
        const { ownerUsername, ownerDisplayName } = resolveOwnerIdentity(userProfile, currentUser);
        const { region, country } = resolveUserLocation(userProfile);
        const res = await uploadMediaToWorker({
          file: postImageFile,
          userId: currentUser.uid,
          channelId: activeChannel.id,
          kind: 'channel-image',
          caption: postText.trim() || postTitle.trim(),
          title: postTitle.trim(),
          region,
          country,
          ownerUsername,
          ownerDisplayName
        });
        imageUrl = res.fileUrl;
        r2Key = res.r2Key;
        mediaId = res.mediaId;
      }

      await addDoc(collection(db, 'channels', activeChannel.id, 'posts'), {
        channelId: activeChannel.id,
        authorId: currentUser.uid,
        authorEmail: currentUser.email || '',
        authorName: userProfile?.displayName || currentUser.displayName || 'Équipe AUDIS',
        title: postTitle.trim() || null,
        text: postText.trim(),
        ...(imageUrl ? { url: imageUrl, fileUrl: imageUrl } : {}),
        ...(r2Key ? { r2Key, mediaKey: r2Key } : {}),
        ...(mediaId ? { mediaId } : {}),
        viewsCount: 1,
        viewedBy: [currentUser.uid],
        reactions: {},
        createdAt: serverTimestamp()
      });

      setPostTitle('');
      setPostText('');
      if (postImagePreview) URL.revokeObjectURL(postImagePreview);
      setPostImageFile(null);
      setPostImagePreview(null);
      if (postImageInputRef.current) postImageInputRef.current.value = '';
      showToast('Annonce publiée');
    } catch (err) {
      console.error('Post publish error:', err);
      const online = await checkRealInternetConnection(2500, true);
      showToast(!online || isLikelyNetworkError(err) ? OFFLINE_ERROR_MESSAGE : "Erreur lors de la publication de l'annonce");
    } finally {
      setPublishingPost(false);
    }
  };

  const handleSaveEditPost = async (postId: string) => {
    if (!activeChannel || !currentUser || !checkIsChannelAdmin(activeChannel)) return;
    if (!editText.trim() && !editTitle.trim()) return;
    try {
      await updateDoc(doc(db, 'channels', activeChannel.id, 'posts', postId), {
        title: editTitle.trim() || null,
        text: editText.trim(),
        editedAt: serverTimestamp()
      });
      setEditingPostId(null);
      showToast('Annonce mise à jour');
    } catch (err) {
      console.error('Edit post error:', err);
      showToast('Impossible de modifier cette annonce');
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (!activeChannel || !currentUser || !checkIsChannelAdmin(activeChannel)) return;
    try {
      await deleteDoc(doc(db, 'channels', activeChannel.id, 'posts', postId));
      setConfirmDeletePostId(null);
      showToast('Annonce supprimée');
    } catch (err) {
      console.error('Delete post error:', err);
      showToast('Impossible de supprimer cette annonce');
    }
  };

  const handleTogglePostReaction = async (post: ChannelPostItem, emoji: string) => {
    if (!activeChannel || !currentUser) return;
    const reacted = post.reactions?.[emoji]?.includes(currentUser.uid);
    try {
      await updateDoc(doc(db, 'channels', activeChannel.id, 'posts', post.id), {
        [`reactions.${emoji}`]: reacted ? arrayRemove(currentUser.uid) : arrayUnion(currentUser.uid)
      });
    } catch (err) {
      console.warn('Channel reaction note:', err);
    }
  };

  const toggleSubscribe = async (channel: ChannelItem) => {
    if (!currentUser) {
      showToast('Connectez-vous pour suivre cette chaîne');
      return;
    }

    const followerIds = Array.isArray(channel.followerIds) ? channel.followerIds : [];
    const followers = Array.isArray(channel.followers) ? channel.followers : [];
    const isSub = followerIds.includes(currentUser.uid);
    const channelRef = doc(db, 'channels', channel.id);

    const myFollower: ChannelFollower = {
      uid: currentUser.uid,
      displayName: userProfile?.displayName || currentUser.displayName || 'Membre AUDIS',
      photoURL: userProfile?.photoURL || currentUser.photoURL || undefined
    };

    try {
      // Ensure official channel document exists before updating
      if (channel.id === 'audis_official_channel') {
        const snap = await getDoc(channelRef);
        if (!snap.exists()) {
          await setDoc(channelRef, {
            id: 'audis_official_channel',
            name: channel.name,
            description: channel.description,
            adminId: 'audis_admin',
            adminName: 'Équipe AUDIS',
            adminEmail: 'jokajoko141@gmail.com',
            subscribersCount: 0,
            followerIds: [],
            followers: [],
            isVerified: true,
            isPublic: true,
            photoUrl: '/favicon.png',
            createdAt: serverTimestamp()
          });
        }
      }

      if (isSub) {
        await updateDoc(channelRef, {
          followerIds: arrayRemove(currentUser.uid),
          followers: followers.filter((f) => f.uid !== currentUser.uid),
          subscribersCount: Math.max(0, (channel.subscribersCount || followerIds.length || 1) - 1)
        });
        showToast('Désabonné de la chaîne');
      } else {
        await updateDoc(channelRef, {
          followerIds: arrayUnion(currentUser.uid),
          followers: [...followers.filter((f) => f.uid !== currentUser.uid), myFollower],
          subscribersCount: increment(1)
        });
        showToast('Abonné à la chaîne ✓');
      }
    } catch (err) {
      console.error('Toggle subscribe error:', err);
      showToast('Erreur de mise à jour de l’abonnement');
    }
  };

  const formatPostDate = (createdAt: any): string => {
    const d = createdAt?.toDate ? createdAt.toDate() : (typeof createdAt === 'string' ? new Date(createdAt) : null);
    if (!d || Number.isNaN(d.getTime())) return '';
    return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} • ${d.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    })}`;
  };

  const openChannelImageFullscreen = (clickedUrl: string) => {
    const imgs: Array<{ id: string; url: string; caption?: string }> = [];
    for (const p of channelPosts) {
      const url = p.url || (p.r2Key ? getWorkerMediaUrl(p.r2Key, currentUser?.uid) : p.fileUrl || '');
      const isVideo = p.kind?.includes('video') || p.fileType?.startsWith?.('video/');
      const isAudio = p.kind?.includes('audio') || p.fileType?.startsWith?.('audio/');
      if (!url || isVideo || isAudio) continue;
      imgs.push({ id: p.id, url, caption: p.title || p.text || p.caption });
    }

    const idx = imgs.findIndex((item) => item.url === clickedUrl);
    setViewerImages(imgs.length > 0 ? imgs : [{ id: 'img_0', url: clickedUrl }]);
    setViewerIndex(idx >= 0 ? idx : 0);
  };

  const activeChannelViewNode = activeChannel ? (() => {
    const isAudisOfficial = activeChannel.id === 'audis_official_channel';
    const isAdmin = checkIsChannelAdmin(activeChannel);
    const isSubscribed = Boolean(currentUser?.uid && activeChannel.followerIds?.includes(currentUser.uid));
    const subCount = Math.max(0, activeChannel.subscribersCount ?? activeChannel.followerIds?.length ?? 0);

    return (
      <div className={`flex-1 flex flex-col bg-zinc-950 text-white relative ${desktopSplitMode ? 'h-full overflow-hidden' : 'min-h-[75vh]'}`}>
        {toastMsg && (
          <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-full bg-zinc-900 border border-zinc-700 text-white text-xs font-bold shadow-2xl">
            {toastMsg}
          </div>
        )}

        {/* Channel Header */}
        <div
          className="p-3.5 border-b border-zinc-800 bg-zinc-900/85 backdrop-blur-md flex items-center justify-between"
          style={{ paddingTop: desktopSplitMode ? undefined : 'max(var(--safe-top, 0px), 12px)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setActiveChannelId(null)}
              className="md:hidden p-1.5 rounded-xl bg-zinc-800 text-zinc-300 hover:text-white cursor-pointer shrink-0"
            >
              <ArrowLeft size={16} />
            </button>

            <div
              onClick={() => setShowChannelSheet(true)}
              className="flex items-center gap-2.5 min-w-0 cursor-pointer hover:opacity-90 transition-opacity"
              title="Afficher les détails et abonnés réels de la chaîne"
            >
              {isAudisOfficial ? (
                <div className="w-9 h-9 rounded-full bg-black border-2 border-amber-500/50 overflow-hidden flex items-center justify-center shrink-0 shadow-md">
                  <img
                    src="/favicon.png"
                    alt={activeChannel.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : activeChannel.photoUrl ? (
                <img
                  src={getWorkerMediaUrl((activeChannel as any).photoKey || activeChannel.photoUrl, currentUser?.uid)}
                  alt={activeChannel.name}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = '/favicon.png';
                  }}
                  className="w-9 h-9 rounded-full object-cover border border-zinc-700 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-indigo-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                  {activeChannel.name.charAt(0)}
                </div>
              )}

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold text-white hover:text-blue-400 transition-colors truncate">
                    {activeChannel.name}
                  </span>
                  {(activeChannel.isVerified || activeChannel.verified) && (
                    <ShieldCheck size={13} className="text-blue-400 shrink-0" />
                  )}
                </div>
                <span className="text-[10px] text-zinc-400 block">
                  {subCount} abonné{subCount > 1 ? 's' : ''} • Appuyez pour infos
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => toggleSubscribe(activeChannel)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${
              isSubscribed
                ? 'bg-zinc-800 text-emerald-400 border border-emerald-500/30'
                : 'bg-blue-600 text-white hover:bg-blue-500 shadow-md'
            }`}
          >
            {isSubscribed ? 'Abonné ✓' : "S'abonner"}
          </button>
        </div>

        {/* Channel Description Banner */}
        <div className="px-4 py-2.5 bg-zinc-900/50 border-b border-zinc-800/80 text-xs text-zinc-400">
          <p>{activeChannel.description}</p>
        </div>

        {/* Posts Feed (Announcement Cards) */}
        <div className="flex-1 p-3 sm:p-4 overflow-y-auto space-y-4">
          {channelPosts.length === 0 ? (
            <div className="text-center py-12 text-zinc-500 space-y-1">
              <Radio size={28} className="mx-auto text-zinc-600 mb-2" />
              <p className="text-xs font-semibold">Aucune annonce dans cette chaîne pour l&apos;instant.</p>
              <p className="text-[11px]">
                {isAudisOfficial
                  ? 'Seule AUDIS publie ici les informations officielles.'
                  : 'Seuls les administrateurs peuvent publier.'}
              </p>
            </div>
          ) : (
            channelPosts.map((post) => {
              const postMediaUrl =
                post.url || (post.r2Key ? getWorkerMediaUrl(post.r2Key, currentUser?.uid) : post.fileUrl || '');
              const isPostVideo = post.kind?.includes('video') || post.fileType?.startsWith?.('video/');
              const isPostAudio = post.kind?.includes('audio') || post.fileType?.startsWith?.('audio/');
              const viewsTotal = Math.max(post.viewsCount || 0, post.viewedBy?.length || 0);
              const isEditingThis = editingPostId === post.id;

              return (
                <article
                  key={post.id}
                  className="rounded-3xl bg-zinc-900/95 border border-zinc-800 overflow-hidden shadow-lg"
                >
                  {/* Large Media Banner if present */}
                  {postMediaUrl && (
                    isPostVideo ? (
                      <video src={postMediaUrl} controls className="w-full max-h-72 bg-black object-contain" />
                    ) : isPostAudio ? (
                      <div className="p-3 bg-zinc-950/60">
                        <WhatsAppAudioPlayer src={postMediaUrl} senderName={post.authorName || activeChannel.name} compact />
                      </div>
                    ) : (
                      <div
                        onClick={() => openChannelImageFullscreen(postMediaUrl)}
                        className="cursor-pointer bg-black/50 overflow-hidden"
                      >
                        <img
                          src={postMediaUrl}
                          alt={post.title || 'Annonce AUDIS'}
                          className="w-full max-h-72 object-cover hover:scale-[1.01] transition-transform"
                        />
                      </div>
                    )
                  )}

                  <div className="p-4 space-y-2.5">
                    {/* Top meta row: Author + Date + Admin Edit/Delete */}
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-bold text-blue-400 truncate">
                          {post.authorName || activeChannel.name}
                        </span>
                        {(activeChannel.isVerified || activeChannel.verified) && (
                          <ShieldCheck size={12} className="text-blue-400 shrink-0" />
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] text-zinc-500">
                          {formatPostDate(post.createdAt)}
                        </span>
                        {isAdmin && !isEditingThis && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPostId(post.id);
                                setEditTitle(post.title || '');
                                setEditText(post.text || post.caption || '');
                              }}
                              className="p-1 rounded-lg bg-zinc-800 text-zinc-300 hover:text-white cursor-pointer"
                              title="Modifier l'annonce"
                            >
                              <Edit3 size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePostId(post.id)}
                              className="p-1 rounded-lg bg-zinc-800 text-rose-400 hover:text-rose-300 cursor-pointer"
                              title="Supprimer l'annonce"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Inline Delete Confirm */}
                    {confirmDeletePostId === post.id && (
                      <div className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40 flex items-center justify-between gap-2 text-xs">
                        <span className="text-rose-200 font-semibold">Es-tu sûr de supprimer ?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeletePost(post.id)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                          >
                            Oui
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePostId(null)}
                            className="px-2.5 py-1 rounded-lg bg-zinc-800 text-zinc-300 cursor-pointer"
                          >
                            Non
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Inline Edit or Card Body */}
                    {isEditingThis ? (
                      <div className="space-y-2 pt-1">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          placeholder="Titre (optionnel)..."
                          className="w-full px-3 py-1.5 rounded-xl bg-zinc-950 border border-zinc-700 text-xs font-bold text-white"
                        />
                        <textarea
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          rows={3}
                          className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-zinc-200 resize-none"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingPostId(null)}
                            className="px-3 py-1 rounded-lg bg-zinc-800 text-xs text-zinc-300 cursor-pointer"
                          >
                            Annuler
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditPost(post.id)}
                            className="px-3 py-1 rounded-lg bg-blue-600 text-xs font-bold text-white flex items-center gap-1 cursor-pointer"
                          >
                            <Check size={12} /> Enregistrer
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {post.title && (
                          <h3 className="text-sm font-black text-white leading-snug">{post.title}</h3>
                        )}
                        {(post.text || post.caption) && (
                          <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
                            {post.text || post.caption}
                          </p>
                        )}
                      </>
                    )}

                    {/* Footer: Emoji Reactions + Real Views Counter */}
                    <div className="pt-2 border-t border-zinc-800/70 flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1 flex-wrap">
                        {CHANNEL_REACTIONS.map((emoji) => {
                          const uids = post.reactions?.[emoji] || [];
                          const reacted = Boolean(currentUser?.uid && uids.includes(currentUser.uid));
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => handleTogglePostReaction(post, emoji)}
                              className={`px-2 py-0.5 rounded-full text-[11px] flex items-center gap-1 transition-all cursor-pointer ${
                                reacted
                                  ? 'bg-blue-600/25 border border-blue-500/60 text-white'
                                  : 'bg-zinc-950/70 border border-zinc-800 text-zinc-400 hover:border-zinc-700'
                              }`}
                            >
                              <span>{emoji}</span>
                              {uids.length > 0 && <span className="font-bold text-[10px]">{uids.length}</span>}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-1 text-[10px] text-zinc-500 font-medium">
                        <Eye size={12} />
                        <span>{viewsTotal} vue{viewsTotal > 1 ? 's' : ''}</span>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Rich Broadcast Composer (ONLY admin/creator) */}
        {isAdmin ? (
          <form onSubmit={handlePublishPost} className="p-3 border-t border-zinc-800 bg-zinc-900/90 space-y-2">
            {postImagePreview && (
              <div className="relative inline-block">
                <img src={postImagePreview} alt="Aperçu" className="h-20 rounded-xl object-cover border border-zinc-700" />
                <button
                  type="button"
                  onClick={() => {
                    if (postImagePreview) URL.revokeObjectURL(postImagePreview);
                    setPostImageFile(null);
                    setPostImagePreview(null);
                  }}
                  className="absolute -top-1.5 -right-1.5 p-1 rounded-full bg-rose-600 text-white shadow cursor-pointer"
                >
                  <X size={11} />
                </button>
              </div>
            )}

            <input
              type="text"
              value={postTitle}
              onChange={(e) => setPostTitle(e.target.value)}
              placeholder="Titre de l'annonce (optionnel)..."
              className="w-full px-3.5 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-bold text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
            />

            <div className="flex items-center gap-2">
              <input
                ref={postImageInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    if (postImagePreview) URL.revokeObjectURL(postImagePreview);
                    setPostImageFile(file);
                    setPostImagePreview(URL.createObjectURL(file));
                  }
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => postImageInputRef.current?.click()}
                className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white cursor-pointer shrink-0"
                title="Ajouter une image à l'annonce"
              >
                <ImageIcon size={16} />
              </button>

              <input
                type="text"
                value={postText}
                onChange={(e) => setPostText(e.target.value)}
                placeholder="Diffuser une annonce à vos abonnés..."
                className="flex-1 px-4 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                disabled={publishingPost || (!postText.trim() && !postTitle.trim() && !postImageFile)}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {publishingPost ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                <span>Publier</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="p-3 border-t border-zinc-800 bg-zinc-900/70 text-center text-xs text-zinc-400 font-medium flex items-center justify-center gap-1.5 select-none">
            <Lock size={13} className="text-amber-400" />
            <span>
              {isAudisOfficial
                ? "Seule AUDIS peut publier dans cette chaîne — Réagissez aux annonces ci-dessus."
                : "Chaîne en lecture seule — Réagissez aux annonces ci-dessus."}
            </span>
          </div>
        )}

        {/* Channel Bottom Sheet */}
        {showChannelSheet && (
          <ChannelBottomSheet
            channel={activeChannel}
            isOpen={true}
            onClose={() => setShowChannelSheet(false)}
            onOpenChat={(userId) => {
              if (onOpenPublicProfile) onOpenPublicProfile(userId);
            }}
            onChannelUpdated={(updated) => {
              setChannels((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
            }}
            onChannelDeleted={() => {
              setActiveChannelId(null);
              setShowChannelSheet(false);
            }}
          />
        )}

        {/* Fullscreen Image Viewer */}
        {viewerIndex !== null && viewerImages.length > 0 && (
          <ChatMediaViewerModal
            isOpen={true}
            images={viewerImages}
            initialIndex={viewerIndex}
            onClose={() => setViewerIndex(null)}
            onDownloaded={(_ok: boolean, msg: string) => showToast(msg)}
          />
        )}
      </div>
    );
  })() : null;

  if (!desktopSplitMode && activeChannelViewNode) {
    return activeChannelViewNode;
  }

  const channelsListBodyNode = (
    <>
      {toastMsg && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-full bg-zinc-900 border border-zinc-700 text-white text-xs font-bold shadow-2xl">
          {toastMsg}
        </div>
      )}

      {/* Top Banner with Create Channel Button */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-950/40 via-zinc-900 to-zinc-900 border border-indigo-500/20 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
            <Radio size={14} className="text-indigo-400" />
            <span>Chaînes de Diffusion AUDIS</span>
          </h3>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            Suivez les actualités officielles et de vos marques préférées
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shadow-md transition-all flex items-center gap-1 cursor-pointer shrink-0"
        >
          <Plus size={14} />
          <span>Créer</span>
        </button>
      </div>

      {(!isOnline || channelsLoadError) && (
        <div className="p-3 rounded-2xl bg-amber-950/40 border border-amber-500/40 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-200 min-w-0">
            <WifiOff size={15} className="shrink-0 text-amber-400" />
            <span className="font-semibold truncate">{channelsLoadError || OFFLINE_ERROR_MESSAGE}</span>
          </div>
          <button
            type="button"
            disabled={checkingNetwork}
            onClick={async () => {
              const ok = await recheckNetwork();
              if (ok) setChannelsLoadError(null);
            }}
            className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-200 font-bold text-[11px] flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw size={12} className={checkingNetwork ? 'animate-spin' : ''} />
            <span>Réessayer</span>
          </button>
        </div>
      )}

      {/* Channels List (Frameless with sleek curved hairline separator) */}
      <div>
        {channels.map((ch, idx) => {
          const isSubscribed = Boolean(currentUser?.uid && ch.followerIds?.includes(currentUser.uid));
          const subCount = Math.max(0, ch.subscribersCount ?? ch.followerIds?.length ?? 0);

          return (
            <React.Fragment key={ch.id}>
              <div
                onClick={() => setActiveChannelId(ch.id)}
                className={`py-3 px-2.5 rounded-xl transition-all flex items-center justify-between cursor-pointer group border ${
                  activeChannelId === ch.id
                    ? 'bg-indigo-600/15 border-indigo-500/40'
                    : 'hover:bg-zinc-900/50 border-transparent'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {ch.id === 'audis_official_channel' ? (
                    <div className="w-12 h-12 rounded-full bg-black border-2 border-amber-500/50 overflow-hidden flex items-center justify-center shrink-0 shadow-md">
                      <img
                        src="/favicon.png"
                        alt={ch.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : ch.photoUrl ? (
                    <img
                      src={getWorkerMediaUrl((ch as any).photoKey || ch.photoUrl, currentUser?.uid)}
                      alt={ch.name}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = '/favicon.png';
                      }}
                      className="w-12 h-12 rounded-full object-cover border border-zinc-700 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-gradient-to-br from-indigo-600 to-blue-600 text-white font-black flex items-center justify-center shrink-0">
                      {ch.name.charAt(0)}
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-xs font-bold text-white group-hover:text-blue-400 transition-colors truncate">
                        {ch.name}
                      </h4>
                      {(ch.isVerified || ch.verified) && (
                        <ShieldCheck size={12} className="text-blue-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">{ch.description}</p>
                    <span className="text-[10px] text-zinc-500 font-medium">
                      {subCount} abonné{subCount > 1 ? 's' : ''}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleSubscribe(ch);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${
                    isSubscribed
                      ? 'bg-zinc-800 text-emerald-400 border border-emerald-500/30'
                      : 'bg-blue-600 hover:bg-blue-500 text-white shadow-sm'
                  }`}
                >
                  {isSubscribed ? 'Abonné ✓' : "S'abonner"}
                </button>
              </div>
              {idx < channels.length - 1 && (
                <div className="h-[1px] ml-16 mr-4 rounded-full bg-gradient-to-r from-zinc-800/30 via-zinc-700/70 to-zinc-800/10" />
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Modal: Create Channel */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 backdrop-blur-sm animate-in fade-in"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-3xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <Radio size={16} className="text-indigo-400" />
                <span>Créer une Chaîne de Diffusion</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-zinc-400 hover:text-white cursor-pointer p-1"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateChannel} className="space-y-3.5">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Nom de la chaîne *</label>
                <input
                  type="text"
                  value={newChannelName}
                  onChange={(e) => setNewChannelName(e.target.value)}
                  placeholder="ex: Bons Plans Goma ou Boutique Mode"
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Description *</label>
                <textarea
                  value={newChannelDesc}
                  onChange={(e) => setNewChannelDesc(e.target.value)}
                  placeholder="De quoi parle votre chaîne..."
                  required
                  rows={3}
                  className="w-full px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white resize-none"
                />
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Photo / Logo de la chaîne</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setNewChannelPhoto(e.target.files?.[0] || null)}
                  className="w-full text-xs text-zinc-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:bg-zinc-800 file:text-white file:text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={loading || !newChannelName.trim()}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs shadow-md transition-all cursor-pointer"
              >
                {loading ? 'Création...' : 'Créer ma chaîne'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );

  if (desktopSplitMode) {
    return (
      <div className="flex-1 flex h-screen overflow-hidden w-full">
        {/* LEFT PANE: Top controls + Channels directory */}
        <div className="w-[340px] lg:w-[390px] xl:w-[410px] shrink-0 h-screen overflow-y-auto border-r border-zinc-800/80 px-3.5 py-4 space-y-4">
          {desktopLeftTopControls}
          {channelsListBodyNode}
        </div>

        {/* RIGHT PANE: Opened Channel feed OR empty placeholder */}
        <div className="flex-1 flex flex-col h-screen overflow-hidden min-w-0 bg-zinc-950">
          {activeChannelViewNode || (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div className="w-20 h-20 rounded-3xl bg-indigo-600/10 border border-indigo-500/25 flex items-center justify-center text-indigo-400 shadow-xl">
                <Radio size={36} />
              </div>
              <div className="space-y-1.5 max-w-sm">
                <h2 className="text-lg font-black text-white">Sélectionnez une chaîne</h2>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Choisissez une chaîne officielle ou créateur à gauche pour lire ses annonces, réagir ou publier si vous êtes administrateur.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={14} />
                <span>Créer ma chaîne</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return <div className="p-2 sm:p-4 space-y-4">{channelsListBodyNode}</div>;
};
