import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Search,
  Play,
  Pause,
  Check,
  Music2,
  UploadCloud,
  Sparkles,
  Image as ImageIcon,
  Loader2,
  AudioLines
} from 'lucide-react';
import { ArtistMusicItem, MusicTrackItem } from '../types';
import {
  JAMENDO_CATEGORIES,
  JamendoCategory,
  fetchJamendoTracks,
  formatMusicDuration,
  subscribeGomaArtistMusics,
  uploadArtistMusicToR2AndFirestore
} from '../services/musicService';
import { useAuth } from '../context/AuthContext';

export interface SelectedStudioMusic {
  id?: string;
  musicId?: string;
  title: string;
  artist: string;
  audioUrl?: string;
  audioKey?: string;
  coverUrl?: string;
  artistId?: string;
  artistPhoto?: string;
  source?: 'jamendo' | 'goma' | 'custom' | 'original' | 'audis';
}

interface CapCutMusicDrawerProps {
  isOpen: boolean;
  selectedMusic: SelectedStudioMusic | null;
  onSelectMusic: (music: SelectedStudioMusic | null) => void;
  onClose: () => void;
  muteOriginalAudio?: boolean;
  onChangeMuteOriginal?: (mute: boolean) => void;
  originalVolume?: number;
  onChangeOriginalVolume?: (vol: number) => void;
  musicVolume?: number;
  onChangeMusicVolume?: (vol: number) => void;
}

export const CapCutMusicDrawer: React.FC<CapCutMusicDrawerProps> = ({
  isOpen,
  selectedMusic,
  onSelectMusic,
  onClose,
  muteOriginalAudio,
  onChangeMuteOriginal,
  originalVolume = 0.5,
  onChangeOriginalVolume,
  musicVolume = 0.9,
  onChangeMusicVolume,
}) => {
  const { currentUser, userProfile, openAuthModal } = useAuth();

  const [activeTab, setActiveTab] = useState<'jamendo' | 'goma'>('jamendo');
  const [selectedCategory, setSelectedCategory] = useState<JamendoCategory>('Tendance');
  const [searchText, setSearchText] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  // Jamendo state (100% live streaming + infinite scroll pagination)
  const [jamendoTracks, setJamendoTracks] = useState<MusicTrackItem[]>([]);
  const [jamendoOffset, setJamendoOffset] = useState<number>(0);
  const [hasMoreJamendo, setHasMoreJamendo] = useState<boolean>(true);
  const [loadingJamendo, setLoadingJamendo] = useState<boolean>(false);
  const [loadingMoreJamendo, setLoadingMoreJamendo] = useState<boolean>(false);
  const [jamendoError, setJamendoError] = useState<string | null>(null);

  // Musiques de Goma state
  const [gomaMusics, setGomaMusics] = useState<ArtistMusicItem[]>([]);
  const [gomaSearch, setGomaSearch] = useState<string>('');
  const [showUploadForm, setShowUploadForm] = useState<boolean>(false);
  const [upTitle, setUpTitle] = useState<string>('');
  const [upArtist, setUpArtist] = useState<string>(userProfile?.displayName || '');
  const [upMp3File, setUpMp3File] = useState<File | null>(null);
  const [upCoverFile, setUpCoverFile] = useState<File | null>(null);
  const [upCoverPreview, setUpCoverPreview] = useState<string>('');
  const [upAuthorized, setUpAuthorized] = useState<boolean>(false);
  const [uploadingMusic, setUploadingMusic] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  // Live streaming audio preview
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);

  // Debounce search input
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchText.trim());
    }, 380);
    return () => clearTimeout(t);
  }, [searchText]);

  // Stop preview playback when drawer closes
  useEffect(() => {
    if (!isOpen && previewAudioRef.current) {
      previewAudioRef.current.pause();
      setPlayingTrackId(null);
    }
  }, [isOpen]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.src = '';
      }
    };
  }, []);

  // Load initial Jamendo page whenever drawer opens or filter/search changes
  const loadJamendoPage = useCallback(
    async (offsetVal: number, append: boolean) => {
      if (append) setLoadingMoreJamendo(true);
      else setLoadingJamendo(true);
      setJamendoError(null);

      try {
        const res = await fetchJamendoTracks({
          query: debouncedSearch,
          category: selectedCategory,
          offset: offsetVal,
          limit: 20
        });
        setJamendoTracks((prev) => {
          if (!append) return res.tracks;
          const seen = new Set(prev.map((t) => t.id));
          return [...prev, ...res.tracks.filter((t) => !seen.has(t.id))];
        });
        setJamendoOffset(offsetVal + res.tracks.length);
        setHasMoreJamendo(res.hasMore);
      } catch (err: any) {
        setJamendoError(err?.message || 'Impossible de charger Musiques AUDIS.');
      } finally {
        setLoadingJamendo(false);
        setLoadingMoreJamendo(false);
      }
    },
    [debouncedSearch, selectedCategory]
  );

  useEffect(() => {
    if (!isOpen || activeTab !== 'jamendo') return;
    loadJamendoPage(0, false);
  }, [isOpen, activeTab, selectedCategory, debouncedSearch, loadJamendoPage]);

  // Subscribe real-time Goma artist musics
  useEffect(() => {
    if (!isOpen) return;
    return subscribeGomaArtistMusics(setGomaMusics);
  }, [isOpen]);

  const handleTogglePreview = async (trackId: string, audioUrl?: string) => {
    if (!audioUrl) return;
    const audio = previewAudioRef.current;
    if (!audio) return;

    if (playingTrackId === trackId) {
      audio.pause();
      setPlayingTrackId(null);
      return;
    }

    try {
      setPreviewLoadingId(trackId);
      audio.pause();
      audio.src = audioUrl;
      audio.currentTime = 0;
      await audio.play();
      setPlayingTrackId(trackId);
    } catch {
      setPlayingTrackId(null);
    } finally {
      setPreviewLoadingId(null);
    }
  };

  const handleScrollList = (e: React.UIEvent<HTMLDivElement>) => {
    if (activeTab !== 'jamendo' || !hasMoreJamendo || loadingJamendo || loadingMoreJamendo) return;
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 180) {
      loadJamendoPage(jamendoOffset, true);
    }
  };

  const handleSelectAndClose = (music: SelectedStudioMusic) => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    setPlayingTrackId(null);
    onSelectMusic(music);
    onClose();
  };

  const handleUploadGomaMusic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      openAuthModal('Connectez-vous pour publier votre musique sur AUDIS');
      return;
    }
    if (!upMp3File) {
      setUploadError('Veuillez sélectionner un fichier audio MP3/WAV/M4A.');
      return;
    }
    if (!upTitle.trim() || !upArtist.trim()) {
      setUploadError("Veuillez entrer le titre et le nom d'artiste.");
      return;
    }
    if (!upAuthorized) {
      setUploadError("Cochez l'autorisation pour permettre à tout le monde dans AUDIS d'utiliser votre musique.");
      return;
    }

    setUploadingMusic(true);
    setUploadError(null);
    setUploadSuccess(null);

    try {
      const saved = await uploadArtistMusicToR2AndFirestore({
        mp3File: upMp3File,
        coverFile: upCoverFile,
        title: upTitle,
        artistName: upArtist,
        userId: currentUser.uid,
        userProfile,
        currentUser,
        authorizedForAll: upAuthorized
      });
      setUploadSuccess(`« ${saved.title} » publiée dans Musiques approuvées !`);
      setUpTitle('');
      setUpMp3File(null);
      setUpCoverFile(null);
      setUpCoverPreview('');
      setUpAuthorized(false);
      setShowUploadForm(false);
    } catch (err: any) {
      setUploadError(err?.message || "Erreur lors de l'envoi de la musique.");
    } finally {
      setUploadingMusic(false);
    }
  };

  if (!isOpen) return null;

  const filteredGoma = gomaSearch.trim()
    ? gomaMusics.filter(
        (m) =>
          m.title.toLowerCase().includes(gomaSearch.trim().toLowerCase()) ||
          m.artistName.toLowerCase().includes(gomaSearch.trim().toLowerCase())
      )
    : gomaMusics;

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/65 backdrop-blur-xs flex flex-col justify-end"
      onClick={onClose}
    >
      <audio
        ref={previewAudioRef}
        onEnded={() => setPlayingTrackId(null)}
        onError={() => setPlayingTrackId(null)}
        className="hidden"
      />

      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl mx-auto h-[78vh] bg-zinc-950 border-t border-zinc-800 rounded-t-3xl flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom duration-200"
      >
        {/* Handle bar */}
        <div className="pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        {/* Header */}
        <div className="px-4 py-2 border-b border-zinc-800/80 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-500 to-blue-600 flex items-center justify-center text-white">
              <Music2 size={16} />
            </div>
            <div>
              <h3 className="text-sm font-black text-white leading-tight">Musique Studio AUDIS</h3>
              <p className="text-[10px] text-zinc-400">Streaming illimité &bull; Musiques AUDIS &amp; Musiques approuvées</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {selectedMusic && (
              <button
                type="button"
                onClick={() => {
                  onSelectMusic(null);
                  onClose();
                }}
                className="px-2.5 py-1 rounded-full bg-zinc-800 hover:bg-rose-600/20 text-zinc-300 hover:text-rose-300 text-[10px] font-bold cursor-pointer"
              >
                Retirer le son
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full bg-zinc-900 text-zinc-400 hover:text-white cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Audio mix choice (Couper le son original ? Oui / Non + Volumes) */}
        {(onChangeMuteOriginal || onChangeMusicVolume || onChangeOriginalVolume) && (
          <div className="px-4 pt-2.5 pb-2 border-b border-zinc-900 bg-zinc-900/50 space-y-2 shrink-0">
            {onChangeMuteOriginal && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-zinc-200">
                  Couper le son original ?
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeMuteOriginal(true)}
                    className={`px-3 py-1 rounded-full text-[11px] font-extrabold cursor-pointer transition-colors ${
                      muteOriginalAudio
                        ? 'bg-cyan-500 text-black'
                        : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                    }`}
                  >
                    Oui
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeMuteOriginal(false)}
                    className={`px-3 py-1 rounded-full text-[11px] font-extrabold cursor-pointer transition-colors ${
                      !muteOriginalAudio
                        ? 'bg-emerald-500 text-black'
                        : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                    }`}
                  >
                    Non
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              {onChangeMusicVolume && (
                <label className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-400">
                    <span>Volume musique</span>
                    <span className="text-cyan-400 font-bold">{Math.round(musicVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(musicVolume * 100)}
                    onChange={(e) => onChangeMusicVolume(Number(e.target.value) / 100)}
                    className="w-full accent-cyan-400 cursor-pointer"
                  />
                </label>
              )}
              {onChangeOriginalVolume && (
                <label className={`space-y-1 ${muteOriginalAudio ? 'opacity-45' : ''}`}>
                  <div className="flex items-center justify-between text-[10px] font-semibold text-zinc-400">
                    <span>Son original</span>
                    <span className="text-emerald-400 font-bold">
                      {muteOriginalAudio ? 'Coupé' : `${Math.round(originalVolume * 100)}%`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    disabled={Boolean(muteOriginalAudio)}
                    value={muteOriginalAudio ? 0 : Math.round(originalVolume * 100)}
                    onChange={(e) => onChangeOriginalVolume(Number(e.target.value) / 100)}
                    className="w-full accent-emerald-400 cursor-pointer"
                  />
                </label>
              )}
            </div>
          </div>
        )}

        {/* Top Source Switcher: Musiques AUDIS vs Musiques approuvées */}
        <div className="px-4 pt-3 pb-2 shrink-0">
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-zinc-900 rounded-2xl border border-zinc-800">
            <button
              type="button"
              onClick={() => setActiveTab('jamendo')}
              className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'jamendo'
                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <AudioLines size={14} />
              <span>Musiques AUDIS</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('goma')}
              className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'goma'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-black shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Sparkles size={14} />
              <span>Musiques approuvées ({gomaMusics.length})</span>
            </button>
          </div>
        </div>

        {/* =====================================================================
            TAB 1 : MUSIQUES AUDIS (INFINITE SCROLL + CATEGORIES)
           ===================================================================== */}
        {activeTab === 'jamendo' && (
          <>
            {/* Search bar */}
            <div className="px-4 pb-2 shrink-0 space-y-2.5">
              <div className="relative">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Rechercher un titre, artiste, ambiance AUDIS..."
                  className="w-full pl-9 pr-8 py-2.5 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-500"
                />
                {searchText && (
                  <button
                    type="button"
                    onClick={() => setSearchText('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Categories */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {JAMENDO_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-bold shrink-0 transition-all cursor-pointer border ${
                      selectedCategory === cat && !debouncedSearch
                        ? 'bg-white text-black border-white'
                        : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Infinite Scroll Track List */}
            <div
              onScroll={handleScrollList}
              className="flex-1 overflow-y-auto px-4 pb-6 space-y-2"
            >
              {selectedCategory === 'AUDIS Afro' && !debouncedSearch && gomaMusics.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('goma')}
                  className="w-full p-2.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center justify-between cursor-pointer mb-1"
                >
                  <span>Découvrir {gomaMusics.length} musique(s) des artistes AUDIS</span>
                  <span className="underline">Ouvrir &rarr;</span>
                </button>
              )}

              {loadingJamendo ? (
                <div className="space-y-2 py-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <div key={n} className="h-16 rounded-2xl bg-zinc-900 animate-pulse border border-zinc-800/80" />
                  ))}
                </div>
              ) : jamendoError ? (
                <div className="p-6 rounded-2xl bg-rose-950/30 border border-rose-500/30 text-center space-y-2">
                  <p className="text-xs text-rose-300 font-semibold">{jamendoError}</p>
                  <button
                    type="button"
                    onClick={() => loadJamendoPage(0, false)}
                    className="px-4 py-2 rounded-xl bg-zinc-800 text-white text-xs font-bold cursor-pointer"
                  >
                    Réessayer
                  </button>
                </div>
              ) : jamendoTracks.length === 0 ? (
                <div className="py-12 text-center text-xs text-zinc-500">
                  Aucune piste trouvée dans Musiques AUDIS pour cette recherche.
                </div>
              ) : (
                <>
                  {jamendoTracks.map((track) => {
                    const isCurrentPlaying = playingTrackId === track.id;
                    const isSelected = selectedMusic?.title === track.title && selectedMusic?.artist === track.artist;

                    return (
                      <div
                        key={track.id}
                        className={`p-2.5 rounded-2xl border flex items-center gap-3 transition-all ${
                          isSelected
                            ? 'bg-blue-600/20 border-blue-500/70'
                            : 'bg-zinc-900/80 border-zinc-800/90 hover:border-zinc-700'
                        }`}
                      >
                        {/* Cover + Play overlay */}
                        <button
                          type="button"
                          onClick={() => handleTogglePreview(track.id, track.url)}
                          className="relative w-12 h-12 rounded-xl overflow-hidden bg-zinc-800 shrink-0 cursor-pointer group"
                          title="Écouter en streaming"
                        >
                          {track.coverUrl ? (
                            <img
                              src={track.coverUrl}
                              alt={track.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-zinc-500">
                              <Music2 size={18} />
                            </div>
                          )}
                          <div className="absolute inset-0 bg-black/45 flex items-center justify-center text-white">
                            {previewLoadingId === track.id ? (
                              <Loader2 size={16} className="animate-spin" />
                            ) : isCurrentPlaying ? (
                              <Pause size={17} className="fill-white" />
                            ) : (
                              <Play size={17} className="translate-x-0.5 fill-white" />
                            )}
                          </div>
                        </button>

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-white truncate">{track.title}</p>
                          <p className="text-[11px] text-zinc-400 truncate">{track.artist}</p>
                          <span className="text-[10px] font-mono text-zinc-500">
                            {formatMusicDuration(track.duration)}
                          </span>
                        </div>

                        {/* Play + Utiliser */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleTogglePreview(track.id, track.url)}
                            className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                              isCurrentPlaying
                                ? 'bg-cyan-500 text-black'
                                : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
                            }`}
                            title={isCurrentPlaying ? 'Pause' : 'Play'}
                          >
                            {isCurrentPlaying ? <Pause size={14} /> : <Play size={14} className="translate-x-0.5" />}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleSelectAndClose({
                                id: track.id,
                                title: track.title,
                                artist: track.artist,
                                audioUrl: track.url,
                                coverUrl: track.coverUrl,
                                artistPhoto: track.artistPhoto || track.coverUrl,
                                source: 'jamendo'
                              })
                            }
                            className={`px-3 py-1.5 rounded-full text-[11px] font-black cursor-pointer transition-all flex items-center gap-1 ${
                              isSelected
                                ? 'bg-emerald-500 text-black'
                                : 'bg-cyan-500 hover:bg-cyan-400 text-black'
                            }`}
                          >
                            {isSelected && <Check size={12} strokeWidth={3} />}
                            <span>{isSelected ? 'Sélectionné' : 'Utiliser'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {loadingMoreJamendo && (
                    <div className="py-4 flex items-center justify-center gap-2 text-xs text-zinc-400">
                      <Loader2 size={15} className="animate-spin text-cyan-400" />
                      <span>Chargement de plus de musiques...</span>
                    </div>
                  )}

                  {!hasMoreJamendo && jamendoTracks.length > 0 && (
                    <p className="text-center text-[10px] text-zinc-500 py-3">
                      Fin de cette sélection ({jamendoTracks.length} musiques chargées)
                    </p>
                  )}
                </>
              )}
            </div>
          </>
        )}

        {/* =====================================================================
            TAB 2 : MUSIQUES DE GOMA (ARTISTES COMMUNAUTÉ + UPLOAD R2)
           ===================================================================== */}
        {activeTab === 'goma' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="px-4 pb-2.5 flex items-center justify-between gap-2 shrink-0">
              <div>
                <h4 className="text-xs font-black text-white uppercase tracking-wider">
                  Musiques des artistes
                </h4>
                <p className="text-[10px] text-zinc-400">
                  Sons originaux autorisés pour toutes les vidéos AUDIS
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowUploadForm((v) => !v);
                  setUploadError(null);
                }}
                className="px-3 py-1.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-black font-black text-[11px] flex items-center gap-1.5 shadow cursor-pointer shrink-0"
              >
                <UploadCloud size={13} />
                <span>{showUploadForm ? 'Voir la liste' : 'Uploader ma musique'}</span>
              </button>
            </div>

            {uploadSuccess && (
              <div className="mx-4 mb-2 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center justify-between">
                <span>{uploadSuccess}</span>
                <button type="button" onClick={() => setUploadSuccess(null)}>
                  <X size={13} />
                </button>
              </div>
            )}

            {showUploadForm ? (
              <form onSubmit={handleUploadGomaMusic} className="flex-1 overflow-y-auto px-4 pb-6 space-y-3">
                {uploadError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">
                    {uploadError}
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-bold text-zinc-300 block mb-1">
                    Fichier audio (MP3, WAV, M4A) *
                  </label>
                  <label className="w-full p-3 rounded-2xl border border-dashed border-amber-500/50 bg-amber-500/10 hover:bg-amber-500/15 flex items-center justify-between cursor-pointer text-xs text-amber-200">
                    <span className="truncate font-semibold">
                      {upMp3File ? upMp3File.name : '+ Choisir un fichier MP3 / Audio'}
                    </span>
                    <UploadCloud size={16} className="shrink-0" />
                    <input
                      type="file"
                      accept="audio/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          setUpMp3File(f);
                          if (!upTitle.trim()) {
                            setUpTitle(f.name.replace(/\.[^/.]+$/, ''));
                          }
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-zinc-300 block mb-1">
                    Titre de la musique *
                  </label>
                  <input
                    type="text"
                    value={upTitle}
                    onChange={(e) => setUpTitle(e.target.value)}
                    placeholder="Ex: Afro Studio 2026"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-zinc-300 block mb-1">
                    Nom de l&apos;artiste *
                  </label>
                  <input
                    type="text"
                    value={upArtist}
                    onChange={(e) => setUpArtist(e.target.value)}
                    placeholder="Votre nom d'artiste"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-zinc-300 block mb-1">
                    Photo / Pochette de l&apos;artiste
                  </label>
                  <label className="flex items-center gap-3 p-2.5 rounded-2xl bg-zinc-900 border border-zinc-800 cursor-pointer hover:border-zinc-700">
                    {upCoverPreview ? (
                      <img src={upCoverPreview} alt="Pochette" className="w-12 h-12 rounded-xl object-cover" />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-zinc-800 flex items-center justify-center text-zinc-400">
                        <ImageIcon size={18} />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <span className="text-xs font-bold text-white block truncate">
                        {upCoverFile ? upCoverFile.name : 'Choisir la photo de l’artiste / pochette'}
                      </span>
                      <span className="text-[10px] text-zinc-400">
                        S&apos;affichera dans le disque tournant des vidéos utilisant votre son
                      </span>
                    </div>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          setUpCoverFile(f);
                          setUpCoverPreview(URL.createObjectURL(f));
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-zinc-900/90 border border-zinc-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={upAuthorized}
                    onChange={(e) => setUpAuthorized(e.target.checked)}
                    className="mt-0.5 rounded accent-amber-500"
                  />
                  <span className="text-xs text-zinc-200 font-semibold leading-snug">
                    J&apos;autorise tout le monde dans AUDIS à utiliser ma musique.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={uploadingMusic}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-black font-black text-xs shadow-lg cursor-pointer flex items-center justify-center gap-2"
                >
                  {uploadingMusic ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Publication en cours...</span>
                    </>
                  ) : (
                    <>
                      <UploadCloud size={15} />
                      <span>Publier dans Musiques approuvées</span>
                    </>
                  )}
                </button>
              </form>
            ) : (
              <div className="flex-1 flex flex-col overflow-hidden px-4">
                <div className="relative mb-2.5 shrink-0">
                  <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    value={gomaSearch}
                    onChange={(e) => setGomaSearch(e.target.value)}
                    placeholder="Filtrer les musiques des artistes..."
                    className="w-full pl-9 pr-4 py-2 rounded-2xl bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="flex-1 overflow-y-auto pb-6 space-y-2">
                  {filteredGoma.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-zinc-900/50 border border-zinc-800/80 text-center space-y-2">
                      <Music2 size={24} className="mx-auto text-amber-400" />
                      <p className="text-xs font-bold text-white">Aucune musique d&apos;artiste pour l&apos;instant</p>
                      <p className="text-[11px] text-zinc-400">
                        Soyez le premier artiste AUDIS à uploader votre son !
                      </p>
                    </div>
                  ) : (
                    filteredGoma.map((m) => {
                      const isPlayingItem = playingTrackId === m.id;
                      const isSelected = selectedMusic?.musicId === m.id || selectedMusic?.id === m.id;

                      return (
                        <div
                          key={m.id}
                          className={`p-2.5 rounded-2xl border flex items-center gap-3 ${
                            isSelected
                              ? 'bg-amber-500/15 border-amber-400/60'
                              : 'bg-zinc-900/80 border-zinc-800'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleTogglePreview(m.id, m.audioUrl)}
                            className="relative w-12 h-12 rounded-xl overflow-hidden bg-zinc-800 shrink-0 cursor-pointer"
                          >
                            {m.photoUrl ? (
                              <img src={m.photoUrl} alt={m.artistName} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-amber-400 font-black text-sm">
                                {m.artistName?.charAt(0)?.toUpperCase() || 'A'}
                              </div>
                            )}
                            <div className="absolute inset-0 bg-black/45 flex items-center justify-center text-white">
                              {isPlayingItem ? <Pause size={16} className="fill-white" /> : <Play size={16} className="translate-x-0.5 fill-white" />}
                            </div>
                          </button>

                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-white truncate">{m.title}</p>
                            <p className="text-[11px] text-amber-300 font-semibold truncate">{m.artistName}</p>
                            <span className="text-[10px] font-mono text-zinc-500">
                              {m.duration ? formatMusicDuration(m.duration) : 'Audio R2'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleTogglePreview(m.id, m.audioUrl)}
                              className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                                isPlayingItem ? 'bg-amber-500 text-black' : 'bg-zinc-800 text-zinc-200'
                              }`}
                            >
                              {isPlayingItem ? <Pause size={14} /> : <Play size={14} className="translate-x-0.5" />}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleSelectAndClose({
                                  id: m.id,
                                  musicId: m.id,
                                  title: m.title,
                                  artist: m.artistName,
                                  audioUrl: m.audioUrl,
                                  audioKey: m.audioKey,
                                  coverUrl: m.photoUrl,
                                  artistId: m.ownerId,
                                  artistPhoto: m.photoUrl || m.ownerPhoto,
                                  source: 'goma'
                                })
                              }
                              className={`px-3 py-1.5 rounded-full text-[11px] font-black cursor-pointer flex items-center gap-1 ${
                                isSelected
                                  ? 'bg-emerald-500 text-black'
                                  : 'bg-amber-500 hover:bg-amber-400 text-black'
                              }`}
                            >
                              {isSelected && <Check size={12} strokeWidth={3} />}
                              <span>{isSelected ? 'Sélectionné' : 'Utiliser'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
