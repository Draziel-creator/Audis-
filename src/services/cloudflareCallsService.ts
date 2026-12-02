/**
 * AUDIS Call Service powered by Cloudflare RealtimeKit Worker
 *
 * Worker: https://audiscall.jokajoko141.workers.dev/
 * Endpoint: POST https://audiscall.jokajoko141.workers.dev/api/call/token
 * Secrets (CLOUDFLARE_TOKEN_ID, CLOUDFLARE_AP_ID) are managed strictly inside the Cloudflare Worker.
 * No hardcoded account tokens inside the client application.
 */

import RealtimeKitClient from '@cloudflare/realtimekit';

export const AUDIS_CALL_WORKER_URL = 'https://audiscall.jokajoko141.workers.dev';

export interface CallWorkerTokenResponse {
  token: string;
}

/**
 * Voice Constraints tuned to eliminate acoustic feedback loops & system hiss:
 * - autoGainControl: false (stops runaway loop amplification)
 * - echoCancellation: true + googEchoCancellation: true (breaks speaker->mic loop)
 * - Single-place noiseSuppression (here at capture only, disabled in SDK layer)
 * - 16 kHz mono (channelCount: 1), low latency
 */
export const STUDIO_AUDIO_CONSTRAINTS: MediaTrackConstraints & Record<string, any> = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: false,
  sampleRate: 16000,
  channelCount: 1,
  latency: 0,
  googEchoCancellation: true,
  googEchoCancellation2: true,
  googNoiseSuppression: true,
  googNoiseSuppression2: true,
  googAutoGainControl: false,
  googAutoGainControl2: false,
  googHighpassFilter: true,
  advanced: [
    { googEchoCancellation: true },
    { googEchoCancellation2: true },
    { googNoiseSuppression: true },
    { googAutoGainControl: false },
    { googAutoGainControl2: false },
    { googHighpassFilter: true }
  ] as unknown as MediaTrackConstraintSet[]
};

export const ADAPTIVE_VIDEO_720P = {
  width: { ideal: 1280 },
  height: { ideal: 720 },
  frameRate: { ideal: 30 }
};

export const ADAPTIVE_VIDEO_480P = {
  width: { ideal: 640 },
  height: { ideal: 480 },
  frameRate: { ideal: 24 }
};

export interface CleanVoiceProcessor {
  getTrack: () => MediaStreamTrack | null;
  getAnalyser: () => AnalyserNode | null;
  setSpeakerMode: (isSpeaker: boolean) => void;
  setMuted: (muted: boolean) => void;
  resumeContext: () => Promise<void>;
  dispose: () => void;
}

export function isPermissionDeniedError(err: any): boolean {
  const name = String(err?.name || '');
  const msg = String(err?.message || err || '');
  return (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    /permission denied|notallowederror|permission dismissed|not allowed/i.test(msg)
  );
}

/**
 * Requests microphone (and optionally camera) permission directly inside a user click gesture.
 * Single clean attempt — NEVER retries silently on permission denied.
 */
export async function requestCallMediaOnUserAction(includeVideo: boolean): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Votre navigateur ne prend pas en charge le microphone ou la caméra.');
  }

  return navigator.mediaDevices.getUserMedia({
    audio: STUDIO_AUDIO_CONSTRAINTS,
    video: includeVideo ? ADAPTIVE_VIDEO_720P : false
  });
}

/**
 * Wraps an already-captured MediaStream (with audio track) into the Web Audio DSP pipeline:
 * - High-Pass Filter (115 Hz) to remove rumble/wind/phone hum
 * - Low-Pass Filter (7.6 kHz) to remove electronic hiss ("zzzzz")
 * - Dynamics Compressor to normalize soft & loud speech
 * - Voice Activity Detection (VAD) Noise Gate to silence background noise between words
 * - Automatic mic gain ducking when speakerphone is active
 */
export async function createCleanVoiceProcessorFromStream(
  rawStream: MediaStream,
  initialSpeakerMode: boolean
): Promise<CleanVoiceProcessor> {
  const rawTrack = rawStream.getAudioTracks()[0] || null;
  if (!rawTrack) {
    return {
      getTrack: () => null,
      getAnalyser: () => null,
      setSpeakerMode: () => {},
      setMuted: () => {},
      resumeContext: async () => {},
      dispose: () => {
        rawStream.getAudioTracks().forEach((t) => {
          try { t.stop(); } catch {}
        });
      }
    };
  }

  // Enforce constraints on raw track if supported
  try {
    await rawTrack.applyConstraints({
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
      channelCount: 1,
      sampleRate: 16000
    });
  } catch {}

  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtx) {
    return {
      getTrack: () => rawTrack,
      getAnalyser: () => null,
      setSpeakerMode: () => {},
      setMuted: (muted) => {
        rawTrack.enabled = !muted;
      },
      resumeContext: async () => {},
      dispose: () => {
        rawStream?.getTracks().forEach((t) => {
          try { t.stop(); } catch {}
        });
      }
    };
  }

  let ctx: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let destination: MediaStreamAudioDestinationNode | null = null;
  let analyser: AnalyserNode | null = null;
  let vadInterval: any = null;
  let speakerMode = initialSpeakerMode;
  let isMutedState = false;
  let gateGainNode: GainNode | null = null;
  let micLevelGainNode: GainNode | null = null;

  try {
    try {
      ctx = new AudioCtx({ sampleRate: 16000, latencyHint: 'interactive' });
    } catch {
      ctx = new AudioCtx({ latencyHint: 'interactive' });
    }
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }

    source = ctx.createMediaStreamSource(rawStream);

    // 1. High-Pass Filter: eliminates phone electrical hum, wind, fan & low rumble
    const highPass = ctx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = 150;
    highPass.Q.value = 0.707;

    // 2. Low-Pass Filter (under 16 kHz Nyquist): removes high-frequency hiss & system whistle
    const lowPass = ctx.createBiquadFilter();
    lowPass.type = 'lowpass';
    lowPass.frequency.value = 6500;
    lowPass.Q.value = 0.707;

    // 3. Fixed Mic Gain = 0.6 (NO DynamicsCompressor makeup gain so noise floor never rises!)
    micLevelGainNode = ctx.createGain();
    micLevelGainNode.gain.value = 0.6;

    // 4. VAD Noise Gate Gain Node (starts closed at 0 until speech is detected; cuts cleanly to 0 after 1s silence)
    gateGainNode = ctx.createGain();
    gateGainNode.gain.value = 0.0;

    // 5. Analyser for Voice Activity Detection (VAD) + UI Visualizer
    analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.35;

    destination = ctx.createMediaStreamDestination();

    source.connect(highPass);
    highPass.connect(lowPass);
    lowPass.connect(micLevelGainNode);
    micLevelGainNode.connect(analyser);
    micLevelGainNode.connect(gateGainNode);
    gateGainNode.connect(destination);

    // Real-time Voice Activity Detection (VAD): cuts mic to 0 if nobody speaks for 1 second
    const freqBins = new Uint8Array(analyser.frequencyBinCount);
    const sampleRate = ctx.sampleRate || 16000;
    const binHz = sampleRate / analyser.fftSize;
    const minVoiceBin = Math.max(1, Math.floor(220 / binHz));
    const maxVoiceBin = Math.min(freqBins.length - 1, Math.ceil(3400 / binHz));
    let lastVoiceDetectedAt = 0;
    const SILENCE_CUT_MS = 1000; // 1 second without speech -> cut mic to 0

    vadInterval = setInterval(() => {
      if (!ctx || ctx.state === 'closed' || !analyser || !gateGainNode) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      analyser.getByteFrequencyData(freqBins);

      let voiceSum = 0;
      let count = 0;
      let activeBins = 0;
      const binEnergyFloor = speakerMode ? 22 : 16;
      for (let i = minVoiceBin; i <= maxVoiceBin; i++) {
        const val = freqBins[i];
        voiceSum += val;
        if (val >= binEnergyFloor) {
          activeBins++;
        }
        count++;
      }
      const avgVoiceEnergy = count > 0 ? voiceSum / count : 0;
      const now = Date.now();

      // Require broadband speech energy (prevents single-frequency whistle/hum from holding gate open)
      const vadThreshold = speakerMode ? 14 : 10;
      if (avgVoiceEnergy >= vadThreshold && activeBins >= 3) {
        lastVoiceDetectedAt = now;
      }

      const isVoiceActive = !isMutedState && (now - lastVoiceDetectedAt <= SILENCE_CUT_MS);
      const targetGate = isVoiceActive ? 1.0 : 0.0;
      const timeConst = isVoiceActive ? 0.01 : 0.03;
      gateGainNode.gain.setTargetAtTime(targetGate, ctx.currentTime, timeConst);
    }, 35);

    const processedTrack = destination.stream.getAudioTracks()[0] || rawTrack;
    return {
      getTrack: () => processedTrack,
      getAnalyser: () => analyser,
      setSpeakerMode: (enabled: boolean) => {
        speakerMode = enabled;
        if (micLevelGainNode && ctx && ctx.state !== 'closed') {
          micLevelGainNode.gain.setTargetAtTime(0.6, ctx.currentTime, 0.04);
        }
      },
      setMuted: (muted: boolean) => {
        isMutedState = muted;
        rawTrack.enabled = !muted;
        if (processedTrack !== rawTrack) {
          processedTrack.enabled = !muted;
        }
        if (gateGainNode && ctx && ctx.state !== 'closed') {
          gateGainNode.gain.setTargetAtTime(muted ? 0 : 1.0, ctx.currentTime, 0.01);
        }
      },
      resumeContext: async () => {
        if (ctx && ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }
      },
      dispose: () => {
        if (vadInterval) clearInterval(vadInterval);
        try { source?.disconnect(); } catch {}
        try { gateGainNode?.disconnect(); } catch {}
        try { micLevelGainNode?.disconnect(); } catch {}
        if (ctx && ctx.state !== 'closed') {
          ctx.close().catch(() => {});
        }
        rawStream?.getTracks().forEach((t) => {
          try { t.stop(); } catch {}
        });
        destination?.stream.getTracks().forEach((t) => {
          try { t.stop(); } catch {}
        });
      }
    };
  } catch (dspErr) {
    console.warn('[AUDIS Audio] DSP fallback to raw constrained mic:', dspErr);
    if (ctx && ctx.state !== 'closed') {
      ctx.close().catch(() => {});
    }
    return {
      getTrack: () => rawTrack,
      getAnalyser: () => null,
      setSpeakerMode: () => {},
      setMuted: (muted) => {
        rawTrack.enabled = !muted;
      },
      resumeContext: async () => {},
      dispose: () => {
        rawStream?.getTracks().forEach((t) => {
          try { t.stop(); } catch {}
        });
      }
    };
  }
}

/**
 * Switches audio output between Loudspeaker (Haut-parleur = true) and Earpiece (Oreille = false).
 * Works across Android native WebView bridges, WebRTC setSinkId audiooutput routing, and acoustic volume profiling.
 */
export async function setSpeakerphoneOn(
  enabled: boolean,
  audioElement?: HTMLAudioElement | null,
  rtkClient?: any
): Promise<void> {
  // 1. Native Android / Capacitor / Cordova WebView bridges (if hosted inside Android wrapper)
  try {
    const win = window as any;
    if (typeof win.Android?.setSpeakerphoneOn === 'function') {
      win.Android.setSpeakerphoneOn(enabled);
    } else if (typeof win.AndroidAudio?.setSpeakerphoneOn === 'function') {
      win.AndroidAudio.setSpeakerphoneOn(enabled);
    } else if (typeof win.AudioToggle?.setAudioMode === 'function') {
      win.AudioToggle.setAudioMode(enabled ? 'speaker' : 'earpiece');
    } else if (typeof win.Capacitor?.Plugins?.AudioToggle?.setSpeakerphoneOn === 'function') {
      await win.Capacitor.Plugins.AudioToggle.setSpeakerphoneOn({ enabled });
    }
  } catch (bridgeErr) {
    console.warn('[Speakerphone] Native bridge note:', bridgeErr);
  }

  // 2. Web Audio output device routing (setSinkId) when browser exposes speaker/earpiece outputs
  try {
    if (navigator.mediaDevices?.enumerateDevices) {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices.filter((d) => d.kind === 'audiooutput' && d.deviceId);
      if (outputs.length > 1) {
        const speakerDevice = outputs.find((d) =>
          /speaker|haut|loudspeaker|external/i.test(d.label || '')
        ) || outputs[0];
        const earpieceDevice = outputs.find((d) =>
          /earpiece|receiver|handset|écouteur|ecouteur|communications/i.test(d.label || '')
        ) || outputs.find((d) => d.deviceId === 'communications') || outputs[0];

        const chosen = enabled ? speakerDevice : earpieceDevice;
        if (chosen?.deviceId) {
          if (audioElement && typeof (audioElement as any).setSinkId === 'function') {
            await (audioElement as any).setSinkId(chosen.deviceId).catch(() => {});
          }
          document.querySelectorAll('audio').forEach((el) => {
            if (typeof (el as any).setSinkId === 'function') {
              (el as any).setSinkId(chosen.deviceId).catch(() => {});
            }
          });
          try {
            rtkClient?.audio?.setSpeakerDevice?.(chosen.deviceId);
          } catch {}
        }
      }
    }
  } catch (sinkErr) {
    console.warn('[Speakerphone] setSinkId note:', sinkErr);
  }

  // 3. Acoustic level profile so switching Loud <-> Soft (Oreille) is always immediate & audible
  if (audioElement) {
    audioElement.volume = enabled ? 1.0 : 0.42;
  }
}

/**
 * Applies bitrate caps & DTX tuning directly on RealtimeKit WebRTC producers:
 * - Audio: 48 kbps (inside 32–64 kbps) + DTX silence suppression
 * - Video: 800 kbps – 1.2 Mbps (1.0 Mbps max in HD, ~520 kbps in adaptive 480p), max 30 fps
 */
export async function applyBitrateAndCodecTuning(
  client: any,
  options: { videoTier?: '720p' | '480p' } = {}
): Promise<void> {
  if (!client?.self?.producers) return;
  const videoTier = options.videoTier || '720p';
  const targetVideoBitrate = videoTier === '720p' ? 1_000_000 : 520_000;
  const targetVideoFramerate = videoTier === '720p' ? 30 : 24;

  try {
    const producers: any[] = Array.isArray(client.self.producers) ? client.self.producers : [];
    for (const producer of producers) {
      if (!producer || producer.closed) continue;

      if (producer.kind === 'audio') {
        try {
          if (typeof producer.setRtpEncodingParameters === 'function') {
            await producer.setRtpEncodingParameters({ maxBitrate: 24_000 });
          } else if (producer.rtpSender?.getParameters && producer.rtpSender?.setParameters) {
            const params = producer.rtpSender.getParameters();
            if (params?.encodings?.length) {
              params.encodings[0].maxBitrate = 24_000;
              (params.encodings[0] as any).dtx = 'enabled';
              await producer.rtpSender.setParameters(params);
            }
          }
        } catch {}
      } else if (producer.kind === 'video') {
        try {
          if (producer.rtpSender?.getParameters && producer.rtpSender?.setParameters) {
            const params = producer.rtpSender.getParameters();
            if (params?.encodings?.length) {
              params.degradationPreference = 'maintain-framerate';
              params.encodings.forEach((enc: any) => {
                if (enc.rid === 'q') {
                  enc.maxBitrate = 180_000;
                  enc.maxFramerate = 15;
                } else if (enc.rid === 'h') {
                  enc.maxBitrate = 450_000;
                  enc.maxFramerate = 24;
                } else {
                  enc.maxBitrate = targetVideoBitrate;
                  enc.maxFramerate = targetVideoFramerate;
                }
              });
              await producer.rtpSender.setParameters(params);
            }
          } else if (typeof producer.setRtpEncodingParameters === 'function') {
            await producer.setRtpEncodingParameters({
              maxBitrate: targetVideoBitrate,
              maxFramerate: targetVideoFramerate
            });
          }
        } catch {}
      }
    }
  } catch (e) {
    console.warn('[AUDIS Bitrate] Tuning note:', e);
  }
}

/**
 * Requests a session token from the Worker for voice/video connection
 * POST https://audiscall.jokajoko141.workers.dev/api/call/token
 */
export async function getCallSessionTokenFromWorker(params: {
  channelName: string;
  userId: string;
  meetingId?: string;
}): Promise<{ token: string; meetingId?: string }> {
  const { channelName, userId, meetingId } = params;
  const endpoint = `${AUDIS_CALL_WORKER_URL}/api/call/token`;

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        channelName,
        userId,
        ...(meetingId ? { meetingId } : {})
      })
    });
  } catch (netErr: any) {
    throw new Error(`Erreur réseau Worker (${AUDIS_CALL_WORKER_URL}): ${netErr?.message || netErr}`);
  }

  const rawText = await res.text().catch(() => '');

  if (!res.ok) {
    let errDetail = rawText;
    try {
      const errJson = JSON.parse(rawText);
      errDetail = errJson?.error || errJson?.message || rawText;
    } catch {}
    console.error(`[Worker Call Error] HTTP ${res.status}:`, errDetail);
    throw new Error(`Erreur Worker (${AUDIS_CALL_WORKER_URL}) HTTP ${res.status}: ${errDetail}`);
  }

  let json: any = {};
  try {
    json = JSON.parse(rawText);
  } catch {}

  const token = json?.token || json?.authToken || json?.auth_token || json?.data?.token || json?.data?.authToken || json?.data?.auth_token;
  if (!token) {
    throw new Error(`Réponse Worker invalide (token manquant): ${rawText}`);
  }

  const returnedMeetingId = json?.meetingId || json?.data?.meetingId || meetingId;

  return { token, meetingId: returnedMeetingId };
}

/**
 * Pre-initializes RealtimeKit client WITHOUT capturing mic/camera or joining yet.
 * Lets Callee B pre-warm room auth & ICE config while ringing so joining on answer takes ~1s!
 */
export async function prepareRealtimeKitClient(authToken: string) {
  if (!authToken) {
    throw new Error("Erreur Cloudflare Realtime: clé de session (authToken) manquante.");
  }

  const client = await RealtimeKitClient.init({
    authToken,
    defaults: {
      audio: false,
      video: false,
      mediaConfiguration: {
        audio: {
          echoCancellation: true,
          noiseSupression: false,
          autoGainControl: false,
          enableStereo: false,
          enableHighBitrate: false
        },
        video: ADAPTIVE_VIDEO_720P
      }
    },
    overrides: {
      forceRelay: false, // Trickle / direct ICE enabled (no forced TURN relay latency)
      disableSimulcast: false,
      simulcastConfig: {
        disable: false,
        encodings: [
          { rid: 'f', maxBitrate: 1_000_000, maxFramerate: 30, scaleResolutionDownBy: 1 },
          { rid: 'h', maxBitrate: 450_000, maxFramerate: 24, scaleResolutionDownBy: 2 },
          { rid: 'q', maxBitrate: 180_000, maxFramerate: 15, scaleResolutionDownBy: 4 }
        ]
      }
    }
  });

  return client;
}

/**
 * Joins a pre-warmed (or fresh) RealtimeKit client and publishes clean studio audio + adaptive 720p video.
 */
export async function joinPreparedRealtimeKitMeeting(
  client: any,
  options: {
    audio?: boolean;
    video?: boolean;
    customAudioTrack?: MediaStreamTrack | null;
    customVideoTrack?: MediaStreamTrack | null;
  } = {}
) {
  await client.join();

  // Publish clean studio voice track (already captured on user gesture)
  try {
    if (options.audio !== false && client.self && typeof client.self.enableAudio === 'function') {
      if (options.customAudioTrack) {
        await client.self.enableAudio(options.customAudioTrack);
      } else {
        await client.self.enableAudio();
      }
    }
  } catch (e) {
    console.warn('RealtimeKit enableAudio note:', e);
  }

  // Publish 720p @ 30fps adaptive video if video call (reuse user-gesture video track if provided)
  try {
    if (options.video && client.self && typeof client.self.enableVideo === 'function') {
      if (options.customVideoTrack) {
        await client.self.enableVideo(options.customVideoTrack);
      } else {
        await client.self.enableVideo();
      }
      if (typeof client.self.updateVideoConstraints === 'function') {
        await client.self.updateVideoConstraints(ADAPTIVE_VIDEO_720P).catch(() => {});
      }
    }
  } catch (e) {
    console.warn('RealtimeKit enableVideo note:', e);
  }

  // Apply 48 kbps audio & 1 Mbps simulcast video bitrate caps
  await applyBitrateAndCodecTuning(client, { videoTier: '720p' });

  return client;
}

/**
 * Convenience wrapper to initialize & join in one step
 */
export async function joinRealtimeKitMeeting(
  authToken: string,
  options: {
    audio?: boolean;
    video?: boolean;
    customAudioTrack?: MediaStreamTrack | null;
    customVideoTrack?: MediaStreamTrack | null;
  } = {}
) {
  const client = await prepareRealtimeKitClient(authToken);
  return joinPreparedRealtimeKitMeeting(client, options);
}
