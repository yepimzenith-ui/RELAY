import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  HeadphoneOff,
  Headphones,
  Info,
  Mic,
  MicOff,
  PhoneOff,
  Play,
  Radio,
  Search,
  Square,
  Star,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api, playSynthSound, stopAllSounds } from '../lib/api';
import type { AuthUser, CustomAsset, VoiceParticipant } from '../types';

const SOUNDBOARD_CATEGORIES = [
  'All',
  'Favorites',
  'Recent',
  'UI & Chimes',
  'Reactions',
  'Comedy',
  'Gaming',
  'Alert & Horns',
  'Musical',
  'Sci-Fi & Synth',
  'Celebration',
  'Ambient',
] as const;

export function VoiceRoom({
  roomKey,
  roomLabel,
  currentUser,
  participants,
  assets,
  isMuted,
  isDeafened,
  soundboardMuted = false,
  onToggleSoundboardMute,
  onAssetsUpdated,
  onToggleMute,
  onToggleDeafen,
  onLeave,
  onSendWs,
  incomingSignalsRef,
  onOpenProfile,
  callStatusText,
  ringingActive = false,
  onStopRingtone,
}: {
  roomKey: string;
  roomLabel: string;
  currentUser: AuthUser;
  participants: VoiceParticipant[];
  assets: CustomAsset[];
  isMuted: boolean;
  isDeafened: boolean;
  soundboardMuted?: boolean;
  onToggleSoundboardMute?: () => void;
  onAssetsUpdated?: () => Promise<void>;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onLeave: () => void;
  onSendWs: (msg: any) => void;
  incomingSignalsRef: React.MutableRefObject<((fromUserId: number, signal: any) => void) | null>;
  onOpenProfile?: (userId: number) => void;
  callStatusText?: string | null;
  ringingActive?: boolean;
  onStopRingtone?: () => void;
}) {
  const [micStatus, setMicStatus] = useState<'connecting' | 'connected' | 'mic-unavailable'>('connecting');
  const [speakerVolume, setSpeakerVolume] = useState(80);
  const [soundboardVolume, setSoundboardVolume] = useState(75);
  const [showInfraNote, setShowInfraNote] = useState(false);

  const [sbCategory, setSbCategory] = useState<string>('All');
  const [sbQuery, setSbQuery] = useState('');
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [recentIds, setRecentIds] = useState<number[]>([]);
  const [uploadCategory, setUploadCategory] = useState<string>('Reactions');
  const [uploadName, setUploadName] = useState('');
  const [uploadingSound, setUploadingSound] = useState(false);
  const [sbNotice, setSbNotice] = useState<string | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<number, RTCPeerConnection>>(new Map());
  const remoteAudiosRef = useRef<Map<number, HTMLAudioElement>>(new Map());
  const soundUploadRef = useRef<HTMLInputElement>(null);

  const soundboardAssets = useMemo(() => assets.filter((a) => a.type === 'sound'), [assets]);

  useEffect(() => {
    api<{ favoriteIds: number[] }>('/soundboard/favorites')
      .then((r) => setFavoriteIds(r.favoriteIds || []))
      .catch(() => {});
  }, []);

  // Setup local microphone + Web Audio speaking detector
  useEffect(() => {
    let active = true;
    let rafId = 0;
    let audioCtx: AudioContext | null = null;

    async function initMic() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        stream.getAudioTracks().forEach((t) => {
          t.enabled = !isMuted && !isDeafened;
        });
        setMicStatus('connected');

        const Ctx = window.AudioContext || (window as any).webkitAudioContext;
        if (Ctx) {
          audioCtx = new Ctx();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          let lastSpeaking = false;

          const tick = () => {
            if (!active) return;
            analyser.getByteFrequencyData(data);
            const avg = data.reduce((a, b) => a + b, 0) / data.length;
            const speaking = avg > 18 && !isMuted && !isDeafened;
            if (speaking !== lastSpeaking) {
              lastSpeaking = speaking;
              onSendWs({ type: 'voice:update', is_speaking: speaking });
            }
            rafId = requestAnimationFrame(tick);
          };
          tick();
        }
      } catch {
        if (active) setMicStatus('mic-unavailable');
      }
    }

    initMic();

    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (audioCtx) audioCtx.close().catch(() => {});
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      for (const pc of peersRef.current.values()) pc.close();
      peersRef.current.clear();
      for (const el of remoteAudiosRef.current.values()) {
        el.srcObject = null;
        el.remove();
      }
      remoteAudiosRef.current.clear();
      stopAllSounds();
    };
  }, [roomKey]);

  // Apply mute/deafen changes to mic tracks & remote audio elements
  useEffect(() => {
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !isMuted && !isDeafened;
    });
    for (const el of remoteAudiosRef.current.values()) {
      el.muted = isDeafened;
      el.volume = speakerVolume / 100;
    }
  }, [isMuted, isDeafened, speakerVolume]);

  // Create WebRTC peer connections with free STUN server
  const createPeer = (targetUserId: number, initiator: boolean) => {
    if (peersRef.current.has(targetUserId)) return peersRef.current.get(targetUserId)!;

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    peersRef.current.set(targetUserId, pc);

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => pc.addTrack(track, localStreamRef.current!));
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        onSendWs({
          type: 'webrtc:signal',
          room: roomKey,
          targetUserId,
          signal: { candidate: e.candidate },
        });
      }
    };

    pc.ontrack = (e) => {
      let audio = remoteAudiosRef.current.get(targetUserId);
      if (!audio) {
        audio = document.createElement('audio');
        audio.autoplay = true;
        remoteAudiosRef.current.set(targetUserId, audio);
      }
      audio.srcObject = e.streams[0];
      audio.muted = isDeafened;
      audio.volume = speakerVolume / 100;
    };

    if (initiator) {
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .then(() => {
          onSendWs({
            type: 'webrtc:signal',
            room: roomKey,
            targetUserId,
            signal: { sdp: pc.localDescription },
          });
        })
        .catch(() => {});
    }

    return pc;
  };

  // Connect to peers already in room (deterministic initiator: higher user_id initiates)
  useEffect(() => {
    for (const p of participants) {
      if (p.user_id !== currentUser.id && !peersRef.current.has(p.user_id)) {
        if (currentUser.id > p.user_id) {
          createPeer(p.user_id, true);
        }
      }
    }
  }, [participants, currentUser.id]);

  // Handle incoming WebRTC signals
  useEffect(() => {
    incomingSignalsRef.current = async (fromUserId: number, signal: any) => {
      const pc = createPeer(fromUserId, false);
      try {
        if (signal.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          if (signal.sdp.type === 'offer') {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            onSendWs({
              type: 'webrtc:signal',
              room: roomKey,
              targetUserId: fromUserId,
              signal: { sdp: pc.localDescription },
            });
          }
        } else if (signal.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        }
      } catch {}
    };
    return () => {
      incomingSignalsRef.current = null;
    };
  }, [roomKey]);

  const markRecentSound = (id: number) => {
    setRecentIds((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 12));
  };

  const previewSound = (asset: CustomAsset) => {
    markRecentSound(asset.id);
    playSynthSound(asset.asset_url, (soundboardVolume / 100) * 0.4);
  };

  const triggerSoundboard = (asset: CustomAsset) => {
    markRecentSound(asset.id);
    if (!soundboardMuted && !isDeafened) {
      playSynthSound(asset.asset_url, (soundboardVolume / 100) * 0.4);
    }
    onSendWs({ type: 'voice:soundboard', shortcode: asset.asset_url });
  };

  const toggleFavorite = async (assetId: number) => {
    try {
      const res = await api<{ favorited: boolean }>(`/soundboard/favorites/${assetId}`, { method: 'POST' });
      setFavoriteIds((prev) => (res.favorited ? [...prev, assetId] : prev.filter((id) => id !== assetId)));
    } catch {}
  };

  const handleUploadSound = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSound(true);
    setSbNotice(null);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('kind', 'sound');
      const up = await api<{ file: { url: string; name: string } }>('/upload', { method: 'POST', body: form });
      const title = uploadName.trim() || up.file.name.replace(/\.[^.]+$/, '').slice(0, 28) || 'Custom Sound';
      await api('/assets', {
        method: 'POST',
        body: JSON.stringify({
          type: 'sound',
          name: title,
          asset_url: up.file.url,
          category: uploadCategory,
        }),
      });
      setUploadName('');
      setSbNotice(`Added "${title}" to ${uploadCategory}.`);
      if (onAssetsUpdated) await onAssetsUpdated();
    } catch (err: any) {
      setSbNotice(err.message || 'Sound upload failed.');
    } finally {
      setUploadingSound(false);
      e.target.value = '';
    }
  };

  const filteredSounds = useMemo(() => {
    const q = sbQuery.toLowerCase().trim();
    return soundboardAssets.filter((s) => {
      if (q && !s.name.toLowerCase().includes(q) && !(s.category || '').toLowerCase().includes(q)) {
        return false;
      }
      if (sbCategory === 'All') return true;
      if (sbCategory === 'Favorites') return favoriteIds.includes(s.id);
      if (sbCategory === 'Recent') return recentIds.includes(s.id);
      return (s.category || 'UI & Chimes') === sbCategory;
    });
  }, [soundboardAssets, sbQuery, sbCategory, favoriteIds, recentIds]);

  return (
    <div className="flex flex-1 flex-col bg-[#0A0D14] min-h-0">
      <div className="flex items-center justify-between gap-4 border-b border-white/10 px-6 py-3.5 bg-[#10131C]">
        <div className="flex items-center gap-3">
          <Radio className={`w-4 h-4 ${ringingActive ? 'text-amber-400 animate-pulse' : 'text-emerald-400'}`} />
          <div>
            <h2 className="font-display text-sm font-semibold text-white">{roomLabel}</h2>
            <p className="text-xs text-slate-400">
              {callStatusText ? (
                <span className="text-amber-300 font-medium">{callStatusText} · </span>
              ) : null}
              WebRTC Voice ·{' '}
              {micStatus === 'connected'
                ? 'Microphone active'
                : micStatus === 'mic-unavailable'
                ? 'Listen-only mode (grant mic permission to speak)'
                : 'Connecting audio...'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {ringingActive && onStopRingtone && (
            <button
              type="button"
              onClick={onStopRingtone}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/25"
            >
              <VolumeX className="w-3.5 h-3.5" />
              Mute Ring
            </button>
          )}
          <button
            onClick={() => setShowInfraNote((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10"
          >
            <Info className="w-3.5 h-3.5 text-blue-400" />
            Audio Connection Info
          </button>
        </div>
      </div>

      {showInfraNote && (
        <div className="border-b border-white/10 bg-[#131722] px-6 py-3 text-xs text-slate-300 leading-relaxed">
          Relay Voice uses peer-to-peer <strong>WebRTC</strong> with WebSocket signaling and Google’s free public STUN
          server. P2P mesh works best for 1-on-1 calls and small group rooms.
        </div>
      )}

      {/* Participant Grid */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 max-w-4xl mx-auto">
          {participants.map((p) => (
            <button
              key={p.user_id}
              type="button"
              onClick={() => onOpenProfile?.(p.user_id)}
              title={`View @${p.username}'s profile`}
              className={`flex flex-col items-center justify-center rounded-xl border p-6 transition-colors ${
                p.is_speaking && !p.is_muted
                  ? 'border-emerald-500/60 bg-emerald-500/[0.06]'
                  : 'border-white/10 bg-[#10131C] hover:border-blue-500/40'
              }`}
            >
              <div
                className={`w-16 h-16 rounded-full flex items-center justify-center font-display text-xl font-bold text-white border-2 ${
                  p.is_speaking && !p.is_muted ? 'border-emerald-400' : 'border-white/10'
                } bg-blue-600/30 overflow-hidden`}
              >
                {p.avatar_url ? (
                  <img src={p.avatar_url} alt={p.display_name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                ) : (
                  p.display_name.slice(0, 2).toUpperCase()
                )}
              </div>
              <div className="mt-3 text-sm font-semibold text-white">{p.display_name}</div>
              <div className="text-xs text-slate-400">@{p.username}</div>
              <div className="mt-3 flex items-center gap-2 text-xs">
                {p.is_muted ? (
                  <span className="inline-flex items-center gap-1 text-red-400">
                    <MicOff className="w-3.5 h-3.5" /> Muted
                  </span>
                ) : p.is_speaking ? (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <Mic className="w-3.5 h-3.5" /> Speaking
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <Mic className="w-3.5 h-3.5" /> Connected
                  </span>
                )}
                {p.is_deafened && (
                  <span className="inline-flex items-center gap-1 text-amber-400">
                    · <HeadphoneOff className="w-3.5 h-3.5" /> Deafened
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>

        {/* Relay Boost 9-Category Soundboard */}
        <div className="mt-8 max-w-4xl mx-auto border-t border-white/10 pt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-white">Relay Boost Soundboard</h3>
              <p className="text-xs text-slate-400">Click a sound to broadcast live, or preview privately</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#10131C] px-2.5 py-1.5">
                <Volume2 className="w-3.5 h-3.5 text-blue-400" />
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={soundboardVolume}
                  onChange={(e) => setSoundboardVolume(Number(e.target.value))}
                  title="Soundboard volume"
                  className="w-20 accent-blue-500"
                />
                <span className="font-mono tabular-nums text-[11px] text-slate-300">{soundboardVolume}%</span>
              </div>

              <button
                type="button"
                onClick={stopAllSounds}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#10131C] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-red-500/40 hover:text-red-300"
              >
                <Square className="w-3 h-3 fill-current" /> Stop
              </button>

              {onToggleSoundboardMute && (
                <button
                  type="button"
                  onClick={onToggleSoundboardMute}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    soundboardMuted
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                      : 'border-white/10 bg-[#10131C] text-slate-200 hover:bg-white/5'
                  }`}
                >
                  <VolumeX className="w-3.5 h-3.5" />
                  {soundboardMuted ? 'Soundboard Muted' : 'Mute Incoming'}
                </button>
              )}
            </div>
          </div>

          {/* Search & Category Filter Bar */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative sm:w-64 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={sbQuery}
                onChange={(e) => setSbQuery(e.target.value)}
                placeholder="Search sounds..."
                className="w-full rounded-lg border border-white/10 bg-[#10131C] pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {SOUNDBOARD_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSbCategory(cat)}
                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    sbCategory === cat
                      ? 'bg-blue-600 text-white'
                      : 'border border-white/10 bg-[#10131C] text-slate-400 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Sound Grid */}
          {filteredSounds.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#10131C] p-6 text-center text-xs text-slate-400">
              No sounds in this filter yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              {filteredSounds.map((s) => {
                const isFav = favoriteIds.includes(s.id);
                return (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#10131C] p-2.5 hover:border-blue-500/40 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => triggerSoundboard(s)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                      title="Broadcast to voice room"
                    >
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600/15 text-blue-400 shrink-0">
                        <Volume2 className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-white truncate">{s.name}</div>
                        <div className="text-[10px] text-slate-500 truncate">{s.category || 'UI & Chimes'}</div>
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => previewSound(s)}
                        title="Preview locally"
                        className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-emerald-300"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleFavorite(s.id)}
                        title={isFav ? 'Remove favorite' : 'Favorite sound'}
                        className={`rounded-md p-1.5 hover:bg-white/10 ${
                          isFav ? 'text-amber-400' : 'text-slate-500 hover:text-amber-300'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400' : ''}`} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Custom Sound Upload (.mp3, .wav, .ogg, .webm) */}
          <div className="rounded-xl border border-white/10 bg-[#10131C] p-3.5 flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={uploadName}
              onChange={(e) => setUploadName(e.target.value)}
              placeholder="Custom sound name (optional)"
              className="flex-1 min-w-[160px] rounded-lg border border-white/10 bg-[#090B10] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
            />
            <select
              value={uploadCategory}
              onChange={(e) => setUploadCategory(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-1.5 text-xs text-white"
            >
              {SOUNDBOARD_CATEGORIES.slice(3).map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <input
              ref={soundUploadRef}
              type="file"
              accept=".mp3,.wav,.ogg,.webm,audio/*"
              onChange={handleUploadSound}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingSound}
              onClick={() => soundUploadRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploadingSound ? 'Uploading...' : 'Upload Audio'}
            </button>
            {sbNotice && <span className="text-xs text-emerald-300">{sbNotice}</span>}
          </div>
        </div>
      </div>

      {/* Bottom Voice Control Dock */}
      <div className="border-t border-white/10 bg-[#10131C] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Volume2 className="w-4 h-4 text-slate-400" />
          <label className="text-xs text-slate-400">Speaker</label>
          <input
            type="range"
            min={0}
            max={100}
            value={speakerVolume}
            onChange={(e) => setSpeakerVolume(Number(e.target.value))}
            className="w-28 accent-blue-500"
          />
          <span className="font-mono tabular-nums text-xs text-slate-300">{speakerVolume}%</span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={onToggleMute}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
              isMuted ? 'bg-red-500/20 text-red-300 border border-red-500/30' : 'bg-white/10 text-white hover:bg-white/15'
            }`}
          >
            {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            {isMuted ? 'Unmute' : 'Mute'}
          </button>
          <button
            onClick={onToggleDeafen}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
              isDeafened ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'bg-white/10 text-white hover:bg-white/15'
            }`}
          >
            {isDeafened ? <HeadphoneOff className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
            {isDeafened ? 'Undeafen' : 'Deafen'}
          </button>
          <button
            onClick={onLeave}
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-500 transition-colors"
          >
            <PhoneOff className="w-4 h-4" />
            Disconnect
          </button>
        </div>
      </div>
    </div>
  );
}
