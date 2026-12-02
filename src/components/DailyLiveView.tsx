import React, { useEffect, useRef, useState } from 'react';
import DailyIframe, { DailyCall, DailyParticipant } from '@daily-co/daily-js';
import { Volume2, VideoOff, Mic } from 'lucide-react';

const PERMISSION_DENIED_MSG = 'Permission refusée, clique à nouveau pour autoriser';

function isLivePermissionError(err: any): boolean {
  if (!err) return false;
  const type = String(err?.type || err?.error?.type || '').toLowerCase();
  const name = String(err?.name || err?.error?.name || '').toLowerCase();
  const msg = String(err?.errorMsg || err?.message || err?.error?.message || '').toLowerCase();
  return (
    type === 'permissions' ||
    type === 'not-allowed' ||
    name === 'notallowederror' ||
    name === 'permissiondeniederror' ||
    msg.includes('permission') ||
    msg.includes('denied') ||
    msg.includes('not allowed') ||
    msg.includes('notallowed')
  );
}

export interface DailyLiveViewProps {
  roomUrl: string;
  token?: string;
  role: 'host' | 'spectator';
  displayName: string;
  hostUserId?: string;
  isAudioAllowed?: boolean;
  isCameraEnabled?: boolean;
  isHostMicEnabled?: boolean;
  flipCameraTick?: number;
  onCameraError?: (msg: string) => void;
  onRoomJoined?: () => void;
  onRoomError?: (msg: string) => void;
  onRemoteCountChange?: (count: number) => void;
  onAppMessage?: (data: any, fromId: string) => void;
  onCallSenderReady?: (sendFn: ((data: any, to?: string) => void) | null) => void;
  onVideoElementReady?: (el: HTMLVideoElement | null) => void;
  onLocalAudioTrackReady?: (track: MediaStreamTrack | null) => void;
  className?: string;
}

interface RemoteAudioEntry {
  sessionId: string;
  track: MediaStreamTrack;
}

const RemoteAudioElement: React.FC<{ track: MediaStreamTrack; onAutoplayBlocked?: () => void }> = ({
  track,
  onAutoplayBlocked,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !track) return;
    const stream = new MediaStream([track]);
    el.srcObject = stream;
    el.play().catch((err) => {
      if (err?.name === 'NotAllowedError') {
        onAutoplayBlocked?.();
      }
    });
    return () => {
      if (el) el.srcObject = null;
    };
  }, [track]);

  return <audio ref={audioRef} autoPlay playsInline />;
};

export const DailyLiveView: React.FC<DailyLiveViewProps> = ({
  roomUrl,
  token,
  role,
  displayName,
  hostUserId,
  isAudioAllowed = false,
  isCameraEnabled = true,
  isHostMicEnabled = true,
  flipCameraTick = 0,
  onCameraError,
  onRoomJoined,
  onRoomError,
  onRemoteCountChange,
  onAppMessage,
  onCallSenderReady,
  onVideoElementReady,
  onLocalAudioTrackReady,
  className = 'w-full h-full bg-black',
}) => {
  const isHost = role === 'host';
  const callRef = useRef<DailyCall | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const spectatorMicStreamRef = useRef<MediaStream | null>(null);

  const onAppMessageRef = useRef(onAppMessage);
  const onRemoteCountChangeRef = useRef(onRemoteCountChange);
  const onCallSenderReadyRef = useRef(onCallSenderReady);
  const onVideoElementReadyRef = useRef(onVideoElementReady);
  const onLocalAudioTrackReadyRef = useRef(onLocalAudioTrackReady);
  onAppMessageRef.current = onAppMessage;
  onRemoteCountChangeRef.current = onRemoteCountChange;
  onCallSenderReadyRef.current = onCallSenderReady;
  onVideoElementReadyRef.current = onVideoElementReady;
  onLocalAudioTrackReadyRef.current = onLocalAudioTrackReady;

  const [videoTrack, setVideoTrack] = useState<MediaStreamTrack | null>(null);
  const [remoteAudioTracks, setRemoteAudioTracks] = useState<RemoteAudioEntry[]>([]);
  const [statusMsg, setStatusMsg] = useState<string>(
    isHost ? 'Connexion...' : 'Connexion au direct...'
  );
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [permissionDeniedMsg, setPermissionDeniedMsg] = useState<string | null>(null);
  const [spectatorMicDenied, setSpectatorMicDenied] = useState(false);

  const stopSpectatorMicStream = () => {
    if (spectatorMicStreamRef.current) {
      spectatorMicStreamRef.current.getTracks().forEach((t) => t.stop());
      spectatorMicStreamRef.current = null;
    }
  };

  const syncParticipants = (call: DailyCall) => {
    const all = call.participants();
    const list: DailyParticipant[] = Object.values(all || {});
    const remoteCandidates = list.filter((p) => !p.local);
    onRemoteCountChangeRef.current?.(remoteCandidates.length);

    if (isHost) {
      const localP = all?.local;
      const localTrack =
        localP?.tracks?.video?.state === 'playable' || localP?.tracks?.video?.persistentTrack
          ? localP.tracks.video.persistentTrack || null
          : null;
      setVideoTrack(localTrack && isCameraEnabled ? localTrack : null);
      const localAudioTrack = localP?.tracks?.audio?.persistentTrack || null;
      onLocalAudioTrackReadyRef.current?.(localAudioTrack);
    } else {
      // Host is strictly the broadcaster sending video (spectators never send video)
      const hostP =
        remoteCandidates.find((p) => Boolean(p.tracks?.video?.persistentTrack)) ||
        remoteCandidates.find((p) => p.owner) ||
        (hostUserId ? remoteCandidates.find((p) => p.user_id === hostUserId) : undefined) ||
        remoteCandidates[0];

      const hostTrack =
        hostP?.tracks?.video?.state === 'playable' || hostP?.tracks?.video?.persistentTrack
          ? hostP.tracks.video.persistentTrack || null
          : null;
      setVideoTrack(hostTrack);
    }

    const audioEntries: RemoteAudioEntry[] = [];
    for (const p of remoteCandidates) {
      const audioTrack = p.tracks?.audio?.persistentTrack;
      const audioState = p.tracks?.audio?.state;
      if (audioTrack && (audioState === 'playable' || audioState === 'sendable')) {
        audioEntries.push({ sessionId: p.session_id, track: audioTrack });
      }
    }
    setRemoteAudioTracks(audioEntries);
  };

  useEffect(() => {
    if (!roomUrl) return;

    let disposed = false;
    let permDenied = false;
    let silentRetryTimer: ReturnType<typeof setTimeout> | null = null;
    setStatusMsg(isHost ? 'Démarrage...' : 'Connexion au direct...');
    setPermissionDeniedMsg(null);

    // Host joins with camera & mic ON; Spectator joins with camera OFF & mic OFF (no mic popup on watch)
    const call = DailyIframe.createCallObject({
      strictMode: false,
      audioSource: isHost ? true : false,
      videoSource: isHost ? true : false,
    });
    callRef.current = call;

    const scheduleSilentRetry = () => {
      if (disposed || permDenied || silentRetryTimer) return;
      silentRetryTimer = setTimeout(() => {
        if (!disposed && !permDenied) setRetryNonce((n) => n + 1);
      }, 3000);
    };

    const refresh = () => {
      if (!disposed) syncParticipants(call);
    };

    call.on('started-camera', refresh);
    call.on('joined-meeting', () => {
      if (disposed) return;
      setStatusMsg('');
      if (!isHost) {
        call.setLocalVideo(false);
        call.setLocalAudio(false);
      } else {
        call.setLocalVideo(Boolean(isCameraEnabled));
        call.setLocalAudio(Boolean(isHostMicEnabled));
      }
      onCallSenderReadyRef.current?.((data: any, to = '*') => {
        try {
          call.sendAppMessage(data, to);
        } catch {}
      });
      refresh();
      onRoomJoined?.();
    });
    call.on('participant-joined', refresh);
    call.on('participant-updated', refresh);
    call.on('participant-left', refresh);
    call.on('track-started', refresh);
    call.on('track-stopped', refresh);
    call.on('app-message', (ev: any) => {
      if (disposed) return;
      if (ev?.data) {
        onAppMessageRef.current?.(ev.data, String(ev.fromId || ''));
      }
    });

    call.on('camera-error', (ev: any) => {
      if (disposed || !isHost) return;
      console.warn('[DailyLiveView] camera-error:', ev);
      permDenied = true;
      if (silentRetryTimer) {
        clearTimeout(silentRetryTimer);
        silentRetryTimer = null;
      }
      setStatusMsg('');
      setPermissionDeniedMsg(PERMISSION_DENIED_MSG);
      onCameraError?.(PERMISSION_DENIED_MSG);
    });

    call.on('error', (ev: any) => {
      if (disposed) return;
      console.warn('[DailyLiveView] room-error:', ev);
      if (isLivePermissionError(ev)) {
        permDenied = true;
        setStatusMsg('');
        setPermissionDeniedMsg(PERMISSION_DENIED_MSG);
        onRoomError?.(PERMISSION_DENIED_MSG);
        return;
      }
      if (permDenied) return;
      setStatusMsg('Reconnexion en cours...');
      scheduleSilentRetry();
      onRoomError?.('');
    });

    const joinOptions: Record<string, any> = {
      url: roomUrl,
      userName: displayName || (isHost ? 'Vendeur' : 'Spectateur'),
      startVideoOff: isHost ? !isCameraEnabled : true,
      startAudioOff: isHost ? !isHostMicEnabled : true,
    };
    if (token) {
      joinOptions.token = token;
    }

    call
      .join(joinOptions)
      .then(() => {
        if (disposed) return;
        if (!isHost) {
          call.setLocalVideo(false);
          call.setLocalAudio(false);
        }
        refresh();
      })
      .catch((err: any) => {
        if (disposed) return;
        console.warn('[DailyLiveView] join fallback:', err);
        if (isLivePermissionError(err)) {
          permDenied = true;
          setStatusMsg('');
          setPermissionDeniedMsg(PERMISSION_DENIED_MSG);
          onRoomError?.(PERMISSION_DENIED_MSG);
          return;
        }
        if (permDenied) return;
        setStatusMsg('Reconnexion en cours...');
        scheduleSilentRetry();
        onRoomError?.('');
      });

    return () => {
      disposed = true;
      if (silentRetryTimer) clearTimeout(silentRetryTimer);
      onCallSenderReadyRef.current?.(null);
      onVideoElementReadyRef.current?.(null);
      onLocalAudioTrackReadyRef.current?.(null);
      stopSpectatorMicStream();
      setVideoTrack(null);
      setRemoteAudioTracks([]);
      callRef.current = null;
      call
        .leave()
        .catch(() => {})
        .finally(() => {
          call.destroy().catch(() => {});
        });
    };
  }, [roomUrl, token, role, retryNonce]);

  // Attach active MediaStreamTrack to fullscreen <video>
  useEffect(() => {
    const el = videoRef.current;
    if (!el) {
      onVideoElementReadyRef.current?.(null);
      return;
    }
    if (!videoTrack) {
      el.srcObject = null;
      onVideoElementReadyRef.current?.(null);
      return;
    }
    const stream = new MediaStream([videoTrack]);
    el.srcObject = stream;
    el.play().catch(() => {});
    onVideoElementReadyRef.current?.(el);
    return () => {
      if (el) el.srcObject = null;
      onVideoElementReadyRef.current?.(null);
    };
  }, [videoTrack]);

  // Sync host camera toggle
  useEffect(() => {
    const call = callRef.current;
    if (!call || !isHost) return;
    call.setLocalVideo(Boolean(isCameraEnabled));
    syncParticipants(call);
  }, [isCameraEnabled, isHost]);

  // Sync host microphone toggle
  useEffect(() => {
    const call = callRef.current;
    if (!call || !isHost) return;
    call.setLocalAudio(Boolean(isHostMicEnabled));
  }, [isHostMicEnabled, isHost]);

  // Flip host camera when triggered
  useEffect(() => {
    const call = callRef.current;
    if (!call || !isHost || flipCameraTick === 0) return;
    call.cycleCamera().catch(() => {});
  }, [flipCameraTick, isHost]);

  // Sync spectator microphone permission (60s Demander la parole -> ON/OFF, camera ALWAYS OFF)
  useEffect(() => {
    const call = callRef.current;
    if (!call || isHost) return;
    let cancelled = false;

    const syncSpectatorMic = async () => {
      call.setLocalVideo(false);
      if (isAudioAllowed) {
        try {
          if (!spectatorMicStreamRef.current) {
            const stream = await navigator.mediaDevices.getUserMedia({
              audio: true,
              video: false,
            });
            if (cancelled) {
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            spectatorMicStreamRef.current = stream;
          }
          const track = spectatorMicStreamRef.current.getAudioTracks()[0];
          if (track) {
            await call.setInputDevicesAsync({ audioSource: track });
          }
          if (!cancelled) {
            setSpectatorMicDenied(false);
            call.setLocalVideo(false);
            call.setLocalAudio(true);
          }
        } catch {
          if (!cancelled) {
            setSpectatorMicDenied(true);
            onRoomError?.(PERMISSION_DENIED_MSG);
          }
        }
      } else {
        setSpectatorMicDenied(false);
        try {
          call.setLocalAudio(false);
          await call.setInputDevicesAsync({ audioSource: false }).catch(() => {});
        } finally {
          stopSpectatorMicStream();
        }
      }
    };

    syncSpectatorMic();
    return () => {
      cancelled = true;
    };
  }, [isAudioAllowed, isHost]);

  const handleUnlockAudio = () => {
    setNeedsAudioUnlock(false);
    const audios = document.querySelectorAll('audio');
    audios.forEach((a) => a.play().catch(() => {}));
  };

  const handleRetryHostPermission = () => {
    setPermissionDeniedMsg(null);
    setRetryNonce((n) => n + 1);
  };

  const handleRetrySpectatorMic = async () => {
    const call = callRef.current;
    if (!call || isHost) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      stopSpectatorMicStream();
      spectatorMicStreamRef.current = stream;
      const track = stream.getAudioTracks()[0];
      if (track) {
        await call.setInputDevicesAsync({ audioSource: track });
      }
      call.setLocalVideo(false);
      call.setLocalAudio(true);
      setSpectatorMicDenied(false);
    } catch {
      setSpectatorMicDenied(true);
      onRoomError?.(PERMISSION_DENIED_MSG);
    }
  };

  return (
    <div className={`relative w-full h-full bg-black overflow-hidden ${className}`}>
      {videoTrack ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover bg-black ${isHost ? '-scale-x-100' : ''}`}
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center bg-black text-zinc-300 p-6 text-center gap-3">
          {permissionDeniedMsg ? (
            <button
              type="button"
              onClick={handleRetryHostPermission}
              className="px-4 py-3 rounded-2xl bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-2 shadow-xl cursor-pointer"
            >
              <VideoOff size={18} />
              <span>{permissionDeniedMsg}</span>
            </button>
          ) : isHost && !isCameraEnabled ? (
            <>
              <VideoOff size={40} className="text-zinc-400" />
              <span className="text-xs font-bold text-zinc-300">Caméra coupée</span>
            </>
          ) : (
            <span className="text-xs font-bold text-zinc-400 animate-pulse">
              {statusMsg || (isHost ? 'Chargement...' : 'En attente de la vidéo...')}
            </span>
          )}
        </div>
      )}

      {remoteAudioTracks.map((entry) => (
        <RemoteAudioElement
          key={`${entry.sessionId}_${entry.track.id}`}
          track={entry.track}
          onAutoplayBlocked={() => setNeedsAudioUnlock(true)}
        />
      ))}

      {needsAudioUnlock && !isHost && (
        <button
          type="button"
          onClick={handleUnlockAudio}
          className="absolute top-20 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-amber-500 text-black text-xs font-black flex items-center gap-1.5 shadow-2xl cursor-pointer"
        >
          <Volume2 size={15} />
          <span>Activer le son du live</span>
        </button>
      )}

      {spectatorMicDenied && isAudioAllowed && !isHost && (
        <button
          type="button"
          onClick={() => void handleRetrySpectatorMic()}
          className="absolute bottom-24 left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xl cursor-pointer"
        >
          <Mic size={15} />
          <span>{PERMISSION_DENIED_MSG}</span>
        </button>
      )}
    </div>
  );
};
