import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Compass,
  Crown,
  Hash,
  HeadphoneOff,
  Headphones,
  MailCheck,
  Megaphone,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Plus,
  Search,
  Settings,
  Shield,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  api,
  getMemoryToken,
  getWsUrl,
  playSynthSound,
  setMemoryToken,
  startIncomingRingtone,
  startOutgoingRingtone,
  stopAllRingtones,
} from './lib/api';
import { formatLocalizedDateTime } from './lib/time';
import { applyViewerUserOverride, BadgeStrip, RelayAvatar, UserProfileModal } from './components/AvatarAndBadge';
import { LandingAuth } from './components/LandingAuth';
import { OnboardingModal } from './components/OnboardingModal';
import { RelayLogo } from './components/RelayLogo';
import { ChatWorkspace } from './components/ChatWorkspace';
import { VoiceRoom } from './components/VoiceRoom';
import { DiscoverView, FriendsView } from './components/FriendsAndDiscover';
import { RelayBoostModal, type BoostStudioMode } from './components/RelayBoostModal';
import { SettingsModal } from './components/SettingsModal';
import { CommunitySettingsModal, CreateCommunityModal } from './components/CommunityModals';
import { ModerationDashboard } from './components/ModerationDashboard';
import { OwnerControlPanel } from './components/OwnerControlPanel';
import { CommandPalette, ReportModal } from './components/CommandPalette';
import type {
  AuthUser,
  Community,
  CommunityMember,
  Conversation,
  CustomAsset,
  Enforcement,
  FriendRequest,
  Message,
  PublicUser,
  RelayNotification,
  ViewerAccessInfo,
  VoiceParticipant,
} from './types';

type MainView =
  | { type: 'friends' }
  | { type: 'discover' }
  | { type: 'channel'; communityId: number; channelId: number }
  | { type: 'dm'; conversationId: number }
  | { type: 'voice'; roomKey: string; label: string }
  | { type: 'moderation'; focusUserId?: number | null }
  | { type: 'owner' };

export default function App() {
  const [booting, setBooting] = useState(true);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [requireEmailVerification, setRequireEmailVerification] = useState(false);
  const [emailProviderConfigured, setEmailProviderConfigured] = useState(false);
  const [gateVerifyCode, setGateVerifyCode] = useState('');
  const [gateNewEmail, setGateNewEmail] = useState('');
  const [gateShowChangeEmail, setGateShowChangeEmail] = useState(false);
  const [gateBusy, setGateBusy] = useState(false);
  const [gateFeedback, setGateFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [bootAuthBanner, setBootAuthBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [oneTimeRecoveryNotice, setOneTimeRecoveryNotice] = useState<string | null>(null);
  const [isDarkTheme, setIsDarkTheme] = useState(true);

  const [globalAnnouncement, setGlobalAnnouncement] = useState('');
  const [communities, setCommunities] = useState<Community[]>([]);
  const [discoverCommunities, setDiscoverCommunities] = useState<Community[]>([]);
  const [friends, setFriends] = useState<PublicUser[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequest[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<PublicUser[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [assets, setAssets] = useState<CustomAsset[]>([]);
  const [notifications, setNotifications] = useState<RelayNotification[]>([]);
  const [voiceRooms, setVoiceRooms] = useState<Record<string, VoiceParticipant[]>>({});

  const [sidebarMode, setSidebarMode] = useState<'home' | number>('home');
  const [mainView, setMainView] = useState<MainView>({ type: 'friends' });
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingMoreMessages, setLoadingMoreMessages] = useState(false);
  const [typingUsers, setTypingUsers] = useState<{ user_id: number; display_name: string }[]>([]);
  const [communityMembers, setCommunityMembers] = useState<CommunityMember[]>([]);
  const [showMemberList, setShowMemberList] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Voice & call ringtone state
  const [activeVoiceRoom, setActiveVoiceRoom] = useState<{ roomKey: string; label: string } | null>(null);
  const activeVoiceRoomRef = useRef<{ roomKey: string; label: string } | null>(null);
  activeVoiceRoomRef.current = activeVoiceRoom;
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [soundboardMuted, setSoundboardMuted] = useState(false);
  const soundboardMutedRef = useRef(false);
  soundboardMutedRef.current = soundboardMuted;
  const [incomingCall, setIncomingCall] = useState<{ fromUser: PublicUser; roomKey: string } | null>(null);
  const [outgoingCall, setOutgoingCall] = useState<{
    targetUser: PublicUser;
    roomKey: string;
    ringing: boolean;
    statusText: string | null;
  } | null>(null);
  const outgoingCallRef = useRef(outgoingCall);
  outgoingCallRef.current = outgoingCall;
  const incomingRingStopRef = useRef<(() => void) | null>(null);
  const outgoingRingStopRef = useRef<(() => void) | null>(null);

  // Modals & Popovers
  const [showNotifications, setShowNotifications] = useState(false);
  const [showRelayBoost, setShowRelayBoost] = useState(false);
  const [relayBoostMode, setRelayBoostMode] = useState<BoostStudioMode>('presets');
  const [showSettings, setShowSettings] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<'account' | 'language' | 'privacy' | 'notifications' | 'security'>('account');
  const [showCreateCommunity, setShowCreateCommunity] = useState(false);
  const [showCommunitySettings, setShowCommunitySettings] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [profileInspect, setProfileInspect] = useState<{
    user: PublicUser;
    isFriend: boolean;
    isBlocked: boolean;
    mutualCommunities: any[];
    viewerAccess?: ViewerAccessInfo;
  } | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    userId?: number | null;
    messageId?: number | null;
    communityId?: number | null;
  } | null>(null);

  // Appeals state when suspended/banned
  const [myEnforcements, setMyEnforcements] = useState<Enforcement[]>([]);
  const [appealReason, setAppealReason] = useState('');
  const [appealSent, setAppealSent] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const currentRoomRef = useRef<string | null>(null);
  const incomingWebRtcSignalRef = useRef<((fromUserId: number, signal: any) => void) | null>(null);
  const currentUserRef = useRef<AuthUser | null>(null);
  currentUserRef.current = currentUser;

  const toggleTheme = () => {
    setIsDarkTheme((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      return next;
    });
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkTheme);
  }, [isDarkTheme]);

  const prefsRestoredForUserRef = useRef<number | null>(null);

  useEffect(() => {
    if (!currentUser) {
      prefsRestoredForUserRef.current = null;
      return;
    }
    if (prefsRestoredForUserRef.current === currentUser.id) return;
    try {
      const raw = localStorage.getItem(`relay_ui_prefs_${currentUser.id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.isDarkTheme === 'boolean') setIsDarkTheme(parsed.isDarkTheme);
        if (typeof parsed.showMemberList === 'boolean') setShowMemberList(parsed.showMemberList);
      }
    } catch {}
  }, [currentUser?.id]);

  const refreshAllData = useCallback(async () => {
    try {
      const [commRes, discRes, friendRes, convRes, assetRes, notifRes, platRes] = await Promise.all([
        api<{ communities: Community[] }>('/communities'),
        api<{ communities: Community[] }>('/communities/discover'),
        api<{ friends: PublicUser[]; requests: FriendRequest[]; blocked: PublicUser[] }>('/friends'),
        api<{ conversations: Conversation[] }>('/conversations'),
        api<{ assets: CustomAsset[] }>('/assets'),
        api<{ notifications: RelayNotification[] }>('/notifications'),
        api<{ global_announcement: string; voice_rooms: Record<string, VoiceParticipant[]> }>('/platform-info'),
      ]);
      setCommunities(commRes.communities);
      setDiscoverCommunities(discRes.communities);
      setFriends(friendRes.friends);
      setFriendRequests(friendRes.requests);
      setBlockedUsers(friendRes.blocked);
      setConversations(convRes.conversations);
      setAssets(assetRes.assets);
      setNotifications(notifRes.notifications);
      setGlobalAnnouncement(platRes.global_announcement || '');
      setVoiceRooms(platRes.voice_rooms || {});

      const uid = currentUserRef.current?.id;
      if (uid && prefsRestoredForUserRef.current !== uid) {
        prefsRestoredForUserRef.current = uid;
        try {
          const raw = localStorage.getItem(`relay_ui_prefs_${uid}`);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed.mainView?.type === 'channel') {
              const c = commRes.communities.find((x) => x.id === parsed.mainView.communityId);
              const ch = c?.channels?.find((x) => x.id === parsed.mainView.channelId);
              if (c && ch) {
                setSidebarMode(c.id);
                setMainView({ type: 'channel', communityId: c.id, channelId: ch.id });
              }
            } else if (parsed.mainView?.type === 'dm') {
              const conv = convRes.conversations.find((x) => x.id === parsed.mainView.conversationId);
              if (conv) {
                setSidebarMode('home');
                setMainView({ type: 'dm', conversationId: conv.id });
              }
            } else if (parsed.mainView?.type === 'discover') {
              setSidebarMode('home');
              setMainView({ type: 'discover' });
            }
          }
        } catch {}
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!currentUser || prefsRestoredForUserRef.current !== currentUser.id) return;
    if (mainView.type === 'voice') return;
    try {
      const safeView =
        mainView.type === 'channel' || mainView.type === 'dm' || mainView.type === 'discover' || mainView.type === 'friends'
          ? mainView
          : { type: 'friends' };
      localStorage.setItem(
        `relay_ui_prefs_${currentUser.id}`,
        JSON.stringify({
          isDarkTheme,
          showMemberList,
          sidebarMode,
          mainView: safeView,
        })
      );
    } catch {}
  }, [currentUser?.id, isDarkTheme, showMemberList, sidebarMode, mainView]);

  const refreshMe = useCallback(async (): Promise<{ user: AuthUser; requireEmailVerification: boolean } | null> => {
    try {
      const res = await api<{
        user: AuthUser;
        requireEmailVerification?: boolean;
        emailProviderConfigured?: boolean;
      }>('/auth/me');
      const reqVer = Boolean(res.requireEmailVerification);
      setCurrentUser(res.user);
      setRequireEmailVerification(reqVer);
      setEmailProviderConfigured(Boolean(res.emailProviderConfigured));
      if (res.user.account_status === 'banned' || res.user.account_status === 'suspended') {
        const enf = await api<{ enforcements: Enforcement[] }>('/my-enforcements');
        setMyEnforcements(enf.enforcements);
      }
      return { user: res.user, requireEmailVerification: reqVer };
    } catch {
      setCurrentUser(null);
      setRequireEmailVerification(false);
      return null;
    }
  }, []);

  useEffect(() => {
    (async () => {
      const pathname = window.location.pathname;
      const params = new URLSearchParams(window.location.search);
      const urlToken = params.get('token');
      if (pathname === '/verify-email' && urlToken) {
        window.history.replaceState({}, '', '/');
        try {
          const res = await api<{ ok: boolean; alreadyVerified?: boolean; user: AuthUser }>('/auth/verify-email-link', {
            method: 'POST',
            body: JSON.stringify({ token: urlToken }),
          });
          setBootAuthBanner({
            type: 'ok',
            text: res.alreadyVerified
              ? `Email is already verified for @${res.user.username}.`
              : `Email verified for @${res.user.username}!`,
          });
        } catch (err: any) {
          setBootAuthBanner({
            type: 'err',
            text: err?.message || 'Verification link is invalid or expired.',
          });
        }
      }
      const me = await refreshMe();
      if (me && (me.user.email_verified === 1 || !me.requireEmailVerification)) {
        await refreshAllData();
      }
      setBooting(false);
    })();
  }, [refreshMe, refreshAllData]);

  // Keyboard Shortcut Ctrl+K / Cmd+K
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (currentUser) setShowCommandPalette((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentUser]);

  const sendWs = useCallback((payload: any) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const syncPublicUserEverywhere = useCallback((pub: PublicUser) => {
    if (!pub || !pub.id) return;
    setCurrentUser((prev) =>
      prev && prev.id === pub.id
        ? {
            ...prev,
            ...pub,
            email: prev.email,
            mfa_enabled: prev.mfa_enabled,
          }
        : prev
    );
    setFriends((prev) => prev.map((f) => (f.id === pub.id ? pub : f)));
    setBlockedUsers((prev) => prev.map((b) => (b.id === pub.id ? pub : b)));
    setFriendRequests((prev) =>
      prev.map((r) => (r.other_user?.id === pub.id ? { ...r, other_user: pub } : r))
    );
    setCommunityMembers((prev) =>
      prev.map((m) => (m.user_id === pub.id ? { ...m, user: pub } : m))
    );
    setConversations((prev) =>
      prev.map((c) =>
        c.participants.some((p) => p.id === pub.id)
          ? { ...c, participants: c.participants.map((p) => (p.id === pub.id ? pub : p)) }
          : c
      )
    );
    setMessages((prev) =>
      prev.map((m) => (m.author_id === pub.id ? { ...m, author: pub } : m))
    );
    setProfileInspect((prev) => (prev && prev.user.id === pub.id ? { ...prev, user: pub } : prev));
  }, []);

  const handleCurrentUserUpdated = useCallback(
    (updated: AuthUser) => {
      setCurrentUser(updated);
      syncPublicUserEverywhere(updated);
    },
    [syncPublicUserEverywhere]
  );

  // WebSocket Connection Lifecycle
  useEffect(() => {
    if (!currentUser) return;
    let closed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const ws = new WebSocket(getWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        const tok = getMemoryToken();
        if (tok) ws.send(JSON.stringify({ type: 'auth', token: tok }));
        if (currentRoomRef.current) {
          ws.send(JSON.stringify({ type: 'room:subscribe', room: currentRoomRef.current }));
        }
      };

      ws.onmessage = (ev) => {
        try {
          const { type, payload } = JSON.parse(ev.data);
          if (type === 'message:created') {
            if (payload.room === currentRoomRef.current) {
              setMessages((prev) => (prev.some((m) => m.id === payload.message.id) ? prev : [...prev, payload.message]));
              if (
                payload.room?.startsWith('conv:') &&
                payload.message?.author_id !== currentUserRef.current?.id
              ) {
                const cid = Number(payload.room.slice(5));
                if (Number.isFinite(cid)) {
                  api(`/conversations/${cid}/read`, { method: 'POST' }).catch(() => {});
                }
              }
            }
          } else if (type === 'read:updated') {
            setConversations((prev) =>
              prev.map((c) => {
                if (c.id !== payload.conversation_id) return c;
                const existing = c.read_states || [];
                const updated = existing.some((rs) => rs.user_id === payload.user_id)
                  ? existing.map((rs) =>
                      rs.user_id === payload.user_id
                        ? { ...rs, last_read_message_id: Math.max(rs.last_read_message_id, payload.last_read_message_id) }
                        : rs
                    )
                  : [...existing, { user_id: payload.user_id, last_read_message_id: payload.last_read_message_id }];
                return { ...c, read_states: updated };
              })
            );
          } else if (type === 'message:updated') {
            if (payload.room === currentRoomRef.current) {
              setMessages((prev) => prev.map((m) => (m.id === payload.message.id ? payload.message : m)));
            }
          } else if (type === 'message:deleted') {
            if (payload.room === currentRoomRef.current) {
              setMessages((prev) => prev.filter((m) => m.id !== payload.messageId));
            }
          } else if (type === 'typing:start') {
            if (payload.room === currentRoomRef.current && payload.user_id !== currentUserRef.current?.id) {
              setTypingUsers((prev) =>
                prev.some((u) => u.user_id === payload.user_id) ? prev : [...prev, payload]
              );
            }
          } else if (type === 'typing:stop') {
            if (payload.room === currentRoomRef.current) {
              setTypingUsers((prev) => prev.filter((u) => u.user_id !== payload.user_id));
            }
          } else if (type === 'profile:updated') {
            if (payload?.user) {
              syncPublicUserEverywhere(payload.user);
            }
          } else if (type === 'presence:update') {
            const applyPresence = (u: PublicUser): PublicUser => ({
              ...u,
              is_online: payload.is_online,
              status_presence: payload.status_presence ?? u.status_presence,
              profile:
                payload.custom_status !== undefined
                  ? { ...u.profile, custom_status: payload.custom_status }
                  : u.profile,
            });
            setFriends((prev) => prev.map((f) => (f.id === payload.user_id ? applyPresence(f) : f)));
            setCommunityMembers((prev) =>
              prev.map((m) => (m.user_id === payload.user_id ? { ...m, user: applyPresence(m.user) } : m))
            );
            setConversations((prev) =>
              prev.map((c) =>
                c.participants.some((p) => p.id === payload.user_id)
                  ? { ...c, participants: c.participants.map((p) => (p.id === payload.user_id ? applyPresence(p) : p)) }
                  : c
              )
            );
            setMessages((prev) =>
              prev.map((m) => (m.author_id === payload.user_id ? { ...m, author: applyPresence(m.author) } : m))
            );
            setProfileInspect((prev) =>
              prev && prev.user.id === payload.user_id ? { ...prev, user: applyPresence(prev.user) } : prev
            );
          } else if (type === 'notification:new') {
            api<{ notifications: RelayNotification[] }>('/notifications').then((r) => setNotifications(r.notifications)).catch(() => {});
            const u = currentUserRef.current;
            if (u && u.profile.sound_notifications !== 0 && u.profile.dnd_mode === 0) {
              playSynthSound('notify', 0.18);
            }
          } else if (type === 'conversation:updated' || type === 'conversation:message') {
            api<{ conversations: Conversation[] }>('/conversations').then((r) => setConversations(r.conversations)).catch(() => {});
          } else if (type === 'friend:updated') {
            api<{ friends: PublicUser[]; requests: FriendRequest[]; blocked: PublicUser[] }>('/friends')
              .then((r) => {
                setFriends(r.friends);
                setFriendRequests(r.requests);
                setBlockedUsers(r.blocked);
              })
              .catch(() => {});
          } else if (type === 'voice:state') {
            setVoiceRooms((prev) => ({ ...prev, [payload.room]: payload.participants }));
            const out = outgoingCallRef.current;
            if (
              out &&
              out.roomKey === payload.room &&
              Array.isArray(payload.participants) &&
              payload.participants.some((p: VoiceParticipant) => p.user_id === out.targetUser.id)
            ) {
              outgoingRingStopRef.current?.();
              outgoingRingStopRef.current = null;
              setOutgoingCall((prev) =>
                prev && prev.roomKey === payload.room ? { ...prev, ringing: false, statusText: 'Connected' } : prev
              );
            }
          } else if (type === 'voice:incoming_call') {
            if (payload?.caller && payload?.room) {
              incomingRingStopRef.current?.();
              incomingRingStopRef.current = null;
              setIncomingCall({ fromUser: payload.caller, roomKey: payload.room });
              const u = currentUserRef.current;
              if (u && u.profile.sound_notifications !== 0 && u.profile.dnd_mode === 0) {
                incomingRingStopRef.current = startIncomingRingtone();
              }
            }
          } else if (type === 'voice:call_cancelled') {
            incomingRingStopRef.current?.();
            incomingRingStopRef.current = null;
            setIncomingCall((prev) => (prev && prev.roomKey === payload?.room ? null : prev));
          } else if (type === 'voice:call_status') {
            if (payload?.status === 'offline' && payload?.room) {
              setOutgoingCall((prev) =>
                prev && prev.roomKey === payload.room
                  ? { ...prev, ringing: false, statusText: 'User is offline — waiting in room' }
                  : prev
              );
              outgoingRingStopRef.current?.();
              outgoingRingStopRef.current = null;
            }
          } else if (type === 'voice:call_response') {
            outgoingRingStopRef.current?.();
            outgoingRingStopRef.current = null;
            if (payload?.action === 'decline' || payload?.action === 'busy') {
              setOutgoingCall((prev) =>
                prev && prev.roomKey === payload?.room
                  ? { ...prev, ringing: false, statusText: payload.action === 'busy' ? 'User is busy' : 'Call declined' }
                  : prev
              );
              setActionToast(payload.action === 'busy' ? 'User is busy.' : 'Call was declined.');
            } else if (payload?.action === 'accept') {
              setOutgoingCall((prev) =>
                prev && prev.roomKey === payload?.room
                  ? { ...prev, ringing: false, statusText: 'Connected' }
                  : prev
              );
            }
          } else if (type === 'voice:call_error') {
            outgoingRingStopRef.current?.();
            outgoingRingStopRef.current = null;
            setActionToast(payload?.error || 'Could not place voice call.');
            if (outgoingCallRef.current && outgoingCallRef.current.roomKey === payload?.room) {
              setOutgoingCall(null);
              if (activeVoiceRoomRef.current?.roomKey === payload.room) {
                sendWs({ type: 'voice:leave' });
                setActiveVoiceRoom(null);
                setMainView((prev) => (prev.type === 'voice' ? { type: 'friends' } : prev));
              }
            }
          } else if (type === 'voice:soundboard') {
            if (!soundboardMutedRef.current && payload.user_id !== currentUserRef.current?.id) {
              playSynthSound(payload.shortcode, 0.3);
            }
          } else if (type === 'webrtc:signal') {
            incomingWebRtcSignalRef.current?.(payload.fromUserId, payload.signal);
          } else if (type === 'platform:announcement') {
            setGlobalAnnouncement(payload.announcement || '');
          } else if (type === 'enforcement:updated') {
            if (payload?.type === 'account_deleted') {
              setMemoryToken(null);
              wsRef.current?.close();
              setCurrentUser(null);
              setShowSettings(false);
            } else {
              refreshMe();
            }
          } else if (type === 'community:updated') {
            refreshAllData();
            if (payload?.action === 'kicked' || payload?.action === 'banned') {
              setSidebarMode((prev) => (prev === payload.communityId ? 'home' : prev));
              setMainView((prev) =>
                prev.type === 'channel' && prev.communityId === payload.communityId ? { type: 'friends' } : prev
              );
            }
          }
        } catch {}
      };

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      incomingRingStopRef.current?.();
      incomingRingStopRef.current = null;
      outgoingRingStopRef.current?.();
      outgoingRingStopRef.current = null;
      stopAllRingtones();
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [currentUser?.id, refreshMe, syncPublicUserEverywhere]);

  // Load room messages & subscribe when switching channel or DM
  useEffect(() => {
    if (!currentUser) return;
    if (currentRoomRef.current) {
      sendWs({ type: 'room:unsubscribe', room: currentRoomRef.current });
      currentRoomRef.current = null;
    }
    setTypingUsers([]);

    if (mainView.type === 'channel') {
      const room = `channel:${mainView.channelId}`;
      currentRoomRef.current = room;
      sendWs({ type: 'room:subscribe', room });
      setHasMoreMessages(false);
      api<{ messages: Message[]; hasMore?: boolean }>(`/messages?channelId=${mainView.channelId}`)
        .then((r) => {
          setMessages(r.messages);
          setHasMoreMessages(Boolean(r.hasMore));
        })
        .catch(() => {
          setMessages([]);
          setHasMoreMessages(false);
        });
    } else if (mainView.type === 'dm') {
      const room = `conv:${mainView.conversationId}`;
      currentRoomRef.current = room;
      sendWs({ type: 'room:subscribe', room });
      setHasMoreMessages(false);
      api<{ messages: Message[]; hasMore?: boolean }>(`/messages?conversationId=${mainView.conversationId}`)
        .then((r) => {
          setMessages(r.messages);
          setHasMoreMessages(Boolean(r.hasMore));
        })
        .catch(() => {
          setMessages([]);
          setHasMoreMessages(false);
        });
      api(`/conversations/${mainView.conversationId}/read`, { method: 'POST' })
        .then(() =>
          setConversations((prev) =>
            prev.map((c) => (c.id === mainView.conversationId ? { ...c, unread_count: 0 } : c))
          )
        )
        .catch(() => {});
    } else {
      setMessages([]);
      setHasMoreMessages(false);
    }
  }, [mainView, currentUser?.id, sendWs]);

  const loadOlderMessages = useCallback(async () => {
    if (loadingMoreMessages || messages.length === 0) return;
    const oldestId = messages[0].id;
    const queryParam =
      mainView.type === 'channel'
        ? `channelId=${mainView.channelId}`
        : mainView.type === 'dm'
        ? `conversationId=${mainView.conversationId}`
        : null;
    if (!queryParam) return;
    setLoadingMoreMessages(true);
    try {
      const res = await api<{ messages: Message[]; hasMore?: boolean }>(
        `/messages?${queryParam}&beforeId=${oldestId}`
      );
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const older = res.messages.filter((m) => !seen.has(m.id));
        return [...older, ...prev];
      });
      setHasMoreMessages(Boolean(res.hasMore));
    } catch {}
    setLoadingMoreMessages(false);
  }, [loadingMoreMessages, messages, mainView]);

  // Load community members when viewing a community
  const activeCommunity = useMemo(
    () => (typeof sidebarMode === 'number' ? communities.find((c) => c.id === sidebarMode) || null : null),
    [sidebarMode, communities]
  );

  const refreshCommunityMembers = useCallback(async (cid: number) => {
    try {
      const r = await api<{ members: CommunityMember[] }>(`/communities/${cid}/members`);
      setCommunityMembers(r.members);
    } catch {
      setCommunityMembers([]);
    }
  }, []);

  useEffect(() => {
    if (!activeCommunity) {
      setCommunityMembers([]);
      return;
    }
    refreshCommunityMembers(activeCommunity.id);
  }, [activeCommunity?.id, communities, refreshCommunityMembers]);

  const openCommunity = (communityId: number, specificChannelId?: number) => {
    setSidebarMode(communityId);
    const comm = communities.find((c) => c.id === communityId);
    const targetCh = specificChannelId
      ? comm?.channels?.find((ch) => ch.id === specificChannelId)
      : comm?.channels?.find((ch) => ch.type !== 'voice') || comm?.channels?.[0];
    if (targetCh) {
      if (targetCh.type === 'voice') {
        joinVoiceRoom(`channel:${targetCh.id}`, `${comm?.name} · ${targetCh.name}`);
      } else {
        setMainView({ type: 'channel', communityId, channelId: targetCh.id });
      }
    }
    setMobileNavOpen(false);
  };

  const joinVoiceRoom = (roomKey: string, label: string) => {
    setActiveVoiceRoom({ roomKey, label });
    sendWs({ type: 'voice:join', room: roomKey, is_muted: isMuted, is_deafened: isDeafened });
    setMainView({ type: 'voice', roomKey, label });
    setMobileNavOpen(false);
  };

  const leaveVoiceRoom = () => {
    if (outgoingCallRef.current?.ringing) {
      sendWs({
        type: 'voice:call_cancel',
        targetUserId: outgoingCallRef.current.targetUser.id,
        room: outgoingCallRef.current.roomKey,
      });
    }
    outgoingRingStopRef.current?.();
    outgoingRingStopRef.current = null;
    setOutgoingCall(null);
    sendWs({ type: 'voice:leave' });
    setActiveVoiceRoom(null);
    if (mainView.type === 'voice') {
      setMainView({ type: 'friends' });
    }
  };

  const startDmVoiceCall = (friend: PublicUser) => {
    if (!currentUser) return;
    const isBlockedByMe = blockedUsers.some((b) => b.id === friend.id);
    if (isBlockedByMe) {
      setActionToast(`You blocked @${friend.username}. Unblock them to place a voice call.`);
      return;
    }
    const pair = [currentUser.id, friend.id].sort((a, b) => a - b).join('-');
    const roomKey = `dm:${pair}`;
    const vo = currentUser.profile.theme_config?.viewerOverrides?.[String(friend.id)];
    const callLabelName = vo?.customDisplayName?.trim() || friend.profile.display_name;
    outgoingRingStopRef.current?.();
    outgoingRingStopRef.current = null;
    if (currentUser.profile.sound_notifications !== 0 && currentUser.profile.dnd_mode === 0) {
      outgoingRingStopRef.current = startOutgoingRingtone();
    }
    setOutgoingCall({
      targetUser: friend,
      roomKey,
      ringing: true,
      statusText: `Calling ${callLabelName}...`,
    });
    joinVoiceRoom(roomKey, `Call with ${callLabelName}`);
    sendWs({ type: 'voice:call_invite', targetUserId: friend.id, room: roomKey, label: `Call with ${currentUser.profile.display_name}` });
  };

  const startDmWithUser = async (userId: number) => {
    const res = await api<{ conversationId: number }>('/conversations/dm', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
    await refreshAllData();
    setSidebarMode('home');
    setMainView({ type: 'dm', conversationId: res.conversationId });
    setProfileInspect(null);
    setMobileNavOpen(false);
  };

  const openUserProfile = async (userId: number) => {
    try {
      const res = await api<{
        user: PublicUser;
        isFriend: boolean;
        isBlocked: boolean;
        mutualCommunities: any[];
        viewerAccess?: ViewerAccessInfo;
      }>(`/users/${userId}/profile`);
      setProfileInspect(res);
    } catch (err: any) {
      setActionToast(err?.message || 'Unable to load user profile.');
    }
  };

  const handleToggleBlock = async (uid: number, block: boolean) => {
    await api(`/users/${uid}/block`, { method: block ? 'POST' : 'DELETE' });
    await refreshAllData();
    if (profileInspect?.user.id === uid) {
      await openUserProfile(uid);
    }
  };

  const handleLogout = async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {}
    incomingRingStopRef.current?.();
    incomingRingStopRef.current = null;
    outgoingRingStopRef.current?.();
    outgoingRingStopRef.current = null;
    stopAllRingtones();
    setIncomingCall(null);
    setOutgoingCall(null);
    setMemoryToken(null);
    wsRef.current?.close();
    setCurrentUser(null);
    setShowSettings(false);
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#090B10] flex flex-col items-center justify-center gap-3 text-slate-300">
        <div className="w-8 h-8 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
        <p className="font-display text-sm font-medium tracking-wide text-slate-400">Connecting to RELAY...</p>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LandingAuth
        initialBanner={bootAuthBanner}
        onAuthenticated={async (user, token, extra) => {
          setMemoryToken(token);
          setCurrentUser(user);
          const reqVer = Boolean(extra?.requiresVerification);
          setRequireEmailVerification(reqVer);
          if (extra?.recoveryCode) setOneTimeRecoveryNotice(extra.recoveryCode);
          if (user.email_verified === 1 || !reqVer) {
            await refreshAllData();
          } else {
            await refreshMe();
          }
        }}
      />
    );
  }

  // Email Verification Gate (Blocks main workspace only when Platform Owner enables email verification)
  if (requireEmailVerification && currentUser.email_verified === 0) {
    return (
      <div className="min-h-screen bg-[#090B10] flex items-center justify-center p-6 text-slate-100">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#10131C] p-7 shadow-2xl space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/20 border border-blue-500/30 text-blue-400">
                <MailCheck className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-lg font-bold text-white">Verify your email address</h1>
                <p className="text-xs text-slate-400">Signed in as @{currentUser.username}</p>
              </div>
            </div>
            <button onClick={handleLogout} className="text-xs text-slate-400 hover:text-white">
              Log Out
            </button>
          </div>

          <p className="text-xs leading-relaxed text-slate-300">
            Before accessing Relay channels and direct messages, confirm your email address{' '}
            <span className="font-medium text-white">{currentUser.email}</span>.
          </p>

          {gateFeedback && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                gateFeedback.type === 'ok'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-red-500/30 bg-red-500/10 text-red-300'
              }`}
            >
              {gateFeedback.text}
            </div>
          )}

          {emailProviderConfigured ? (
            <div className="rounded-xl border border-blue-500/25 bg-blue-500/10 p-3.5 text-xs space-y-1">
              <div className="font-medium text-blue-300">Check your email inbox</div>
              <p className="text-slate-300">
                Enter the verification code sent to <span className="text-white">{currentUser.email}</span> or click the link in that email.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-xs space-y-1.5">
              <div className="font-medium text-amber-300">Email Provider Not Configured</div>
              <p className="text-slate-300 leading-relaxed">
                No external email service (SMTP or Resend) is configured on this server yet. For security, verification codes are never shown on screen — ask the Platform Owner to configure email secrets (or verify your account in the Owner Control Panel) and click Resend.
              </p>
            </div>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setGateBusy(true);
              setGateFeedback(null);
              try {
                const res = await api<{ ok: boolean; user: AuthUser }>('/auth/verify-email', {
                  method: 'POST',
                  body: JSON.stringify({ code: gateVerifyCode.trim() }),
                });
                setCurrentUser(res.user);
                setGateVerifyCode('');
                await refreshAllData();
              } catch (err: any) {
                setGateFeedback({ type: 'err', text: err.message || 'Invalid verification code.' });
              } finally {
                setGateBusy(false);
              }
            }}
            className="space-y-3"
          >
            <input
              type="text"
              required
              value={gateVerifyCode}
              onChange={(e) => setGateVerifyCode(e.target.value)}
              placeholder="Enter verification code from your email"
              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3.5 py-2.5 text-sm font-mono text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={gateBusy}
                className="flex-1 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
              >
                {gateBusy ? 'Verifying...' : 'Verify & Continue'}
              </button>
              <button
                type="button"
                disabled={gateBusy}
                onClick={async () => {
                  setGateBusy(true);
                  setGateFeedback(null);
                  try {
                    const res = await api<{
                      deliveredExternally?: boolean;
                      deliveryError?: string;
                      emailProviderConfigured?: boolean;
                    }>('/auth/resend-verification', { method: 'POST' });
                    if (res.emailProviderConfigured !== undefined) {
                      setEmailProviderConfigured(Boolean(res.emailProviderConfigured));
                    }
                    setGateFeedback({
                      type: res.deliveredExternally ? 'ok' : 'err',
                      text: res.deliveredExternally
                        ? `Sent a fresh verification email to ${currentUser.email}. Check your inbox.`
                        : res.deliveryError
                        ? `Email delivery failed: ${res.deliveryError}`
                        : 'External email delivery is not configured yet on this server. Configure SMTP or Resend secrets to send verification emails.',
                    });
                  } catch (err: any) {
                    setGateFeedback({ type: 'err', text: err.message });
                  } finally {
                    setGateBusy(false);
                  }
                }}
                className="rounded-lg border border-white/10 bg-white/5 px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                Resend
              </button>
            </div>
          </form>

          <div className="border-t border-white/10 pt-3 space-y-2.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setGateShowChangeEmail((v) => !v);
                setGateNewEmail(currentUser.email);
              }}
              className="text-blue-400 hover:text-blue-300 hover:underline"
            >
              {gateShowChangeEmail ? 'Cancel email update' : 'Entered the wrong email? Change it'}
            </button>
            {gateShowChangeEmail && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setGateBusy(true);
                  setGateFeedback(null);
                  try {
                    const res = await api<{
                      user: AuthUser;
                      deliveredExternally?: boolean;
                      deliveryError?: string;
                    }>('/auth/change-email', {
                      method: 'POST',
                      body: JSON.stringify({ newEmail: gateNewEmail.trim() }),
                    });
                    setCurrentUser(res.user);
                    setGateVerifyCode('');
                    setGateShowChangeEmail(false);
                    setGateFeedback({
                      type: res.deliveredExternally ? 'ok' : res.deliveryError ? 'err' : 'ok',
                      text: res.deliveredExternally
                        ? `Email updated to ${res.user.email}. Check your inbox for the verification email.`
                        : res.deliveryError
                        ? `Email updated to ${res.user.email}, but delivery failed: ${res.deliveryError}`
                        : `Email updated to ${res.user.email}.`,
                    });
                  } catch (err: any) {
                    setGateFeedback({ type: 'err', text: err.message });
                  } finally {
                    setGateBusy(false);
                  }
                }}
                className="flex gap-2"
              >
                <input
                  type="email"
                  required
                  value={gateNewEmail}
                  onChange={(e) => setGateNewEmail(e.target.value)}
                  className="flex-1 rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                />
                <button type="submit" disabled={gateBusy} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white">
                  Update
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Account Enforcement Gate (Banned or Suspended users see appeal portal)
  if (currentUser.account_status === 'banned' || currentUser.account_status === 'suspended') {
    const activeEnf = myEnforcements.find((e) => e.is_active === 1 && (e.type === 'ban' || e.type === 'suspension')) || myEnforcements[0];
    return (
      <div className="min-h-screen bg-[#090B10] flex items-center justify-center p-6">
        <div className="w-full max-w-lg rounded-xl border border-red-500/30 bg-[#10131C] p-7 space-y-5">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-xl font-bold text-white">
              Account {currentUser.account_status === 'banned' ? 'Banned' : 'Suspended'}
            </h1>
            <button onClick={handleLogout} className="text-xs text-slate-400 hover:text-white">
              Log Out
            </button>
          </div>
          <p className="text-sm text-slate-300">
            Access to RELAY messaging and communities is currently restricted for @{currentUser.username}.
          </p>
          {activeEnf && (
            <div className="rounded-lg border border-white/10 bg-[#090B10] p-4 text-xs space-y-1">
              <div className="text-slate-400">Reason</div>
              <div className="text-white font-medium">{activeEnf.reason}</div>
              {activeEnf.expires_at && (
                <div className="text-slate-400 pt-1">
                  Expires: {formatLocalizedDateTime(activeEnf.expires_at, currentUser.timezone, currentUser.locale)}
                </div>
              )}
            </div>
          )}
          {activeEnf && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAppealSent(null);
                try {
                  await api('/appeals', {
                    method: 'POST',
                    body: JSON.stringify({ enforcementId: activeEnf.id, reason: appealReason }),
                  });
                  setAppealSent('Appeal submitted for moderation review.');
                  setAppealReason('');
                } catch (err: any) {
                  setAppealSent(err.message);
                }
              }}
              className="space-y-3 border-t border-white/10 pt-4"
            >
              <label className="block text-xs font-medium text-slate-300">Submit an Appeal</label>
              <textarea
                rows={3}
                required
                value={appealReason}
                onChange={(e) => setAppealReason(e.target.value)}
                placeholder="Explain why this decision should be reviewed..."
                className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-white"
              />
              {appealSent && <p className="text-xs text-blue-300">{appealSent}</p>}
              <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500">
                Submit Appeal
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const isStaff =
    currentUser.role === 'owner' ||
    (currentUser.role === 'moderator' && currentUser.permissions?.is_disabled !== 1);
  const canDeleteAnyMessage =
    currentUser.role === 'owner' ||
    (currentUser.role === 'moderator' &&
      currentUser.permissions?.is_disabled !== 1 &&
      currentUser.permissions?.can_delete_messages === 1);

  const unreadNotifs = notifications.filter((n) => n.is_read === 0).length;
  const activeChannel =
    mainView.type === 'channel'
      ? communities.find((c) => c.id === mainView.communityId)?.channels?.find((ch) => ch.id === mainView.channelId) || null
      : null;
  const activeConversation =
    mainView.type === 'dm' ? conversations.find((c) => c.id === mainView.conversationId) || null : null;

  return (
    <div className={`flex h-screen w-screen flex-col overflow-hidden ${isDarkTheme ? 'bg-[#090B10] text-slate-100' : 'bg-slate-100 text-slate-900'}`}>
      {/* Global Platform Announcement Banner */}
      {globalAnnouncement && (
        <div className="flex items-center justify-center gap-2 bg-blue-600 px-4 py-1.5 text-xs font-medium text-white shrink-0">
          <Megaphone className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{globalAnnouncement}</span>
        </div>
      )}

      {/* One-time Recovery Code Banner */}
      {oneTimeRecoveryNotice && (
        <div className="flex items-center justify-between gap-4 border-b border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-200 shrink-0">
          <span>
            Save your one-time account recovery code securely:{' '}
            <code className="font-mono font-bold text-white select-all">{oneTimeRecoveryNotice}</code>
          </span>
          <button onClick={() => setOneTimeRecoveryNotice(null)} className="text-emerald-300 hover:text-white">
            Dismiss
          </button>
        </div>
      )}

      {/* Main 4-Column Shell */}
      <div className="flex flex-1 min-h-0 relative">
        {/* Mobile Backdrop */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-30 bg-black/60 md:hidden" onClick={() => setMobileNavOpen(false)} />
        )}

        {/* Columns 1 & 2 Wrapper (Responsive Drawer on Mobile) */}
        <div
          className={`fixed inset-y-0 left-0 z-40 flex transition-transform duration-200 md:static md:translate-x-0 ${
            mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {/* Column 1: Communities & Navigation Rail */}
          <nav className="flex w-[70px] flex-col items-center justify-between border-r border-white/10 bg-[#07090E] py-3 shrink-0">
            <div className="flex flex-col items-center gap-2.5 w-full">
              <button
                onClick={() => {
                  setSidebarMode('home');
                  setMainView({ type: 'friends' });
                  setMobileNavOpen(false);
                }}
                title="Direct Messages & Friends"
                className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                  sidebarMode === 'home' && mainView.type !== 'discover' && mainView.type !== 'moderation' && mainView.type !== 'owner'
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#121622] text-slate-300 hover:bg-blue-600/20 hover:text-white'
                }`}
              >
                <MessageSquare className="w-5 h-5" />
              </button>

              <button
                onClick={() => {
                  setSidebarMode('home');
                  setMainView({ type: 'discover' });
                  setMobileNavOpen(false);
                }}
                title="Discover Communities"
                className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                  mainView.type === 'discover'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#121622] text-slate-300 hover:bg-emerald-600/20 hover:text-white'
                }`}
              >
                <Compass className="w-5 h-5" />
              </button>

              <div className="my-1 h-px w-8 bg-white/10" />

              {/* Joined Communities */}
              <div className="flex flex-col items-center gap-2 max-h-[45vh] overflow-y-auto px-1">
                {communities.map((c) => {
                  const active = sidebarMode === c.id;
                  return (
                    <button
                      key={c.id}
                      onClick={() => openCommunity(c.id)}
                      title={c.name}
                      className={`relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border transition-all font-display text-xs font-bold ${
                        active
                          ? 'border-blue-500 bg-blue-600 text-white'
                          : 'border-white/10 bg-[#121622] text-slate-200 hover:border-blue-500/40'
                      }`}
                    >
                      {c.icon_url ? (
                        <img src={c.icon_url} alt={c.name} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                      ) : (
                        c.name.slice(0, 2).toUpperCase()
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                onClick={() => setShowCreateCommunity(true)}
                title="Create Server"
                aria-label="Create Server"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-dashed border-white/15 bg-transparent text-slate-400 hover:border-blue-500 hover:text-blue-400 transition-colors"
              >
                <Plus className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col items-center gap-2.5">
              <button
                onClick={() => setShowRelayBoost(true)}
                title="Relay Boost Studio (Free)"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 transition-colors"
              >
                <Sparkles className="w-5 h-5" />
              </button>

              {isStaff && (
                <button
                  onClick={() => {
                    setMainView({ type: 'moderation' });
                    setMobileNavOpen(false);
                  }}
                  title="Moderation Dashboard"
                  className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                    mainView.type === 'moderation'
                      ? 'bg-indigo-600 text-white'
                      : 'border border-indigo-500/30 bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20'
                  }`}
                >
                  <Shield className="w-5 h-5" />
                </button>
              )}

              {currentUser.role === 'owner' && (
                <button
                  onClick={() => {
                    setMainView({ type: 'owner' });
                    setMobileNavOpen(false);
                  }}
                  title="Platform Owner Control Panel"
                  className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${
                    mainView.type === 'owner'
                      ? 'bg-amber-600 text-white'
                      : 'border border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                  }`}
                >
                  <Crown className="w-5 h-5" />
                </button>
              )}
            </div>
          </nav>

          {/* Column 2: Channels / DMs Sidebar + User Account Dock */}
          <aside className="flex w-64 flex-col border-r border-white/10 bg-[#0E1119] shrink-0">
            {sidebarMode === 'home' ? (
              <>
                <div className="border-b border-white/10 p-3">
                  <button
                    onClick={() => setShowCommandPalette(true)}
                    className="w-full flex items-center justify-between rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-slate-400 hover:text-white"
                  >
                    <span className="flex items-center gap-2">
                      <Search className="w-3.5 h-3.5" /> Find or jump to...
                    </span>
                    <kbd className="font-mono text-[10px] text-slate-500">⌘K</kbd>
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
                  <div className="space-y-1">
                    <button
                      onClick={() => { setMainView({ type: 'friends' }); setMobileNavOpen(false); }}
                      className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                        mainView.type === 'friends' ? 'bg-blue-600/20 text-white' : 'text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Users className="w-4 h-4 text-blue-400" />
                        Friends
                      </span>
                      {friendRequests.filter((r) => r.direction === 'incoming').length > 0 && (
                        <span className="font-mono text-[11px] text-amber-400">
                          {friendRequests.filter((r) => r.direction === 'incoming').length}
                        </span>
                      )}
                    </button>
                    <button
                      onClick={() => setShowRelayBoost(true)}
                      className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-sky-300 hover:bg-sky-500/10"
                    >
                      <Sparkles className="w-4 h-4" />
                      Relay Boost (Free)
                    </button>
                  </div>

                  <div>
                    <p className="px-2.5 pb-1.5 text-[11px] font-semibold text-slate-500">Direct & Group Messages</p>
                    {conversations.length === 0 ? (
                      <p className="px-2.5 text-xs text-slate-500">No active conversations yet.</p>
                    ) : (
                      <div className="space-y-0.5">
                        {conversations.map((conv) => {
                          const other = conv.type === 'dm' ? conv.participants.find((p) => p.id !== currentUser.id) : null;
                          const displayOther = other
                            ? applyViewerUserOverride(
                                other,
                                currentUser.profile.theme_config?.viewerOverrides?.[String(other.id)],
                                blockedUsers.some((b) => b.id === other.id),
                                currentUser.profile.theme_config?.blockSettings
                              )
                            : null;
                          const label = conv.name || displayOther?.profile.display_name || 'Group Chat';
                          const active = mainView.type === 'dm' && mainView.conversationId === conv.id;
                          return (
                            <div
                              key={conv.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => { setMainView({ type: 'dm', conversationId: conv.id }); setMobileNavOpen(false); }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setMainView({ type: 'dm', conversationId: conv.id });
                                  setMobileNavOpen(false);
                                }
                              }}
                              className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                                active ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {other && displayOther ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openUserProfile(other.id);
                                    }}
                                    title={`View @${other.username}'s profile`}
                                    className="rounded-full ring-2 ring-transparent hover:ring-blue-500/60 transition-all shrink-0"
                                  >
                                    <RelayAvatar user={displayOther} size="xs" />
                                  </button>
                                ) : (
                                  <div className="w-6 h-6 rounded-full bg-blue-600/30 flex items-center justify-center text-[10px] font-bold text-blue-200 shrink-0">
                                    {label.slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                <span className="truncate font-medium">{label}</span>
                              </div>
                              {conv.unread_count > 0 && (
                                <span className="font-mono text-[11px] font-bold text-blue-400">{conv.unread_count}</span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              activeCommunity && (
                <>
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
                    <h2 className="font-display text-sm font-bold text-white truncate">{activeCommunity.name}</h2>
                    <button
                      onClick={() => setShowCommunitySettings(true)}
                      title="Community Settings & Invite"
                      className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      <Settings className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
                    {(activeCommunity.categories || []).map((cat) => {
                      const catChannels = (activeCommunity.channels || []).filter((ch) => ch.category_id === cat.id);
                      if (catChannels.length === 0) return null;
                      return (
                        <div key={cat.id}>
                          <p className="px-2 pb-1 text-[11px] font-semibold text-slate-500">{cat.name}</p>
                          <div className="space-y-0.5">
                            {catChannels.map((ch) => {
                              const activeText = mainView.type === 'channel' && mainView.channelId === ch.id;
                              const voiceKey = `channel:${ch.id}`;
                              const vParticipants = voiceRooms[voiceKey] || [];
                              const activeVoice = activeVoiceRoom?.roomKey === voiceKey;

                              return (
                                <div key={ch.id}>
                                  <button
                                    onClick={() =>
                                      ch.type === 'voice'
                                        ? joinVoiceRoom(voiceKey, `${activeCommunity.name} · ${ch.name}`)
                                        : (setMainView({ type: 'channel', communityId: activeCommunity.id, channelId: ch.id }), setMobileNavOpen(false))
                                    }
                                    className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                                      activeText || activeVoice
                                        ? 'bg-white/10 text-white font-medium'
                                        : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                                    }`}
                                  >
                                    <span className="flex items-center gap-2 truncate">
                                      {ch.type === 'voice' ? (
                                        <Volume2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                      ) : ch.type === 'announcement' ? (
                                        <Megaphone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                      ) : (
                                        <Hash className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                      )}
                                      <span className="truncate">{ch.name}</span>
                                    </span>
                                    {ch.type === 'voice' && vParticipants.length > 0 && (
                                      <span className="font-mono text-[10px] text-emerald-400">{vParticipants.length}</span>
                                    )}
                                  </button>

                                  {ch.type === 'voice' && vParticipants.length > 0 && (
                                    <div className="ml-6 mt-1 space-y-1 pb-1">
                                      {vParticipants.map((vp) => (
                                        <div key={vp.user_id} className="flex items-center gap-2 text-[11px] text-slate-300">
                                          <span className={`w-1.5 h-1.5 rounded-full ${vp.is_speaking ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                                          <span className="truncate">{vp.display_name}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )
            )}

            {/* Active Voice Connection Bar */}
            {activeVoiceRoom && (
              <div className="border-t border-emerald-500/20 bg-emerald-500/10 px-3 py-2 flex items-center justify-between gap-2">
                <button
                  onClick={() => setMainView({ type: 'voice', roomKey: activeVoiceRoom.roomKey, label: activeVoiceRoom.label })}
                  className="min-w-0 text-left"
                >
                  <div className="text-[11px] font-semibold text-emerald-300">Voice Connected</div>
                  <div className="text-[11px] text-slate-300 truncate">{activeVoiceRoom.label}</div>
                </button>
                <button onClick={leaveVoiceRoom} title="Disconnect voice" className="rounded p-1.5 text-red-300 hover:bg-red-500/20">
                  <PhoneOff className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* User Account Dock */}
            <div className="border-t border-white/10 bg-[#090B10] px-3 py-2.5 flex items-center justify-between gap-2">
              <button
                onClick={() => openUserProfile(currentUser.id)}
                className="flex items-center gap-2.5 min-w-0 text-left"
              >
                <RelayAvatar user={currentUser} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="text-xs font-semibold text-white truncate">{currentUser.profile.display_name}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {currentUser.profile.custom_status || `@${currentUser.username}`}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  onClick={() => {
                    const next = !isMuted;
                    setIsMuted(next);
                    sendWs({ type: 'voice:update', is_muted: next });
                  }}
                  title={isMuted ? 'Unmute Mic' : 'Mute Mic'}
                  className={`rounded p-1.5 ${isMuted ? 'text-red-400 bg-red-500/10' : 'text-slate-400 hover:bg-white/10 hover:text-white'}`}
                >
                  {isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                </button>
                <button
                  onClick={() => {
                    const next = !isDeafened;
                    setIsDeafened(next);
                    sendWs({ type: 'voice:update', is_deafened: next });
                  }}
                  title={isDeafened ? 'Undeafen' : 'Deafen Audio'}
                  className={`rounded p-1.5 ${isDeafened ? 'text-amber-400 bg-amber-500/10' : 'text-slate-400 hover:bg-white/10 hover:text-white'}`}
                >
                  {isDeafened ? <HeadphoneOff className="w-3.5 h-3.5" /> : <Headphones className="w-3.5 h-3.5" />}
                </button>
                <button
                  onClick={() => {
                    setSettingsInitialTab('account');
                    setShowSettings(true);
                  }}
                  title="User Settings"
                  className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </aside>
        </div>

        {/* Column 3: Top Global Utility Bar + Active Main Viewport */}
        <div className="flex flex-1 flex-col min-w-0 min-h-0">
          {/* Top Utility Header */}
          <header className="flex items-center justify-between gap-4 border-b border-white/10 bg-[#0E1119] px-4 py-2.5 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setMobileNavOpen((v) => !v)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 md:hidden"
                aria-label="Toggle navigation"
              >
                <Menu className="w-4 h-4" />
              </button>
              <RelayLogo size={22} showWordmark />
              <span aria-hidden="true" className="text-slate-600">/</span>
              <span className="text-xs text-slate-400 truncate">
                {mainView.type === 'friends' && 'Friends & Direct Messages'}
                {mainView.type === 'discover' && 'Discover Communities'}
                {mainView.type === 'channel' && `${activeCommunity?.name || 'Community'} · #${activeChannel?.name || ''}`}
                {mainView.type === 'dm' && (activeConversation?.name || 'Direct Message')}
                {mainView.type === 'voice' && `Voice · ${mainView.label}`}
                {mainView.type === 'moderation' && 'Staff Moderation Dashboard'}
                {mainView.type === 'owner' && 'Platform Owner Control Panel'}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0 relative">
              <button
                onClick={() => setShowCommandPalette(true)}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-1.5 text-xs text-slate-400 hover:text-white"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Quick Jump</span>
              </button>

              {mainView.type === 'channel' && (
                <button
                  onClick={() => setShowMemberList((v) => !v)}
                  className={`rounded-lg border border-white/10 px-2.5 py-1.5 text-xs transition-colors ${
                    showMemberList ? 'bg-blue-600/20 text-blue-300' : 'bg-[#090B10] text-slate-400 hover:text-white'
                  }`}
                  title="Toggle Member List"
                >
                  <Users className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                onClick={() => setShowNotifications((v) => !v)}
                className="relative rounded-lg border border-white/10 bg-[#090B10] p-1.5 text-slate-300 hover:text-white"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-600 px-1 font-mono text-[10px] font-bold text-white">
                    {unreadNotifs}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 top-10 z-50 w-80 rounded-xl border border-white/10 bg-[#10131C] p-3 shadow-2xl">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2 mb-2">
                    <span className="text-xs font-semibold text-white">Notifications</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={async () => {
                          await api('/notifications/read-all', { method: 'POST' });
                          setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
                        }}
                        className="text-[11px] text-blue-400 hover:underline"
                      >
                        Mark all read
                      </button>
                      <button onClick={() => setShowNotifications(false)} className="text-slate-400 hover:text-white">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-white/5">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500">All caught up.</p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className={`py-2.5 text-xs ${n.is_read ? 'opacity-65' : ''}`}>
                          <div className="font-semibold text-white">{n.title}</div>
                          <div className="text-slate-400 mt-0.5">{n.body}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </header>

          {/* Main Content Area + Optional Column 4 Member List */}
          <div className="flex flex-1 min-h-0">
            {mainView.type === 'friends' && (
              <FriendsView
                currentUser={currentUser}
                friends={friends}
                requests={friendRequests}
                blocked={blockedUsers}
                onRefreshSocial={refreshAllData}
                onStartDm={startDmWithUser}
                onStartVoiceCall={startDmVoiceCall}
                onOpenProfile={openUserProfile}
                onToggleBlock={handleToggleBlock}
                onCreatedGroup={async (convId) => {
                  await refreshAllData();
                  setSidebarMode('home');
                  setMainView({ type: 'dm', conversationId: convId });
                }}
              />
            )}

            {mainView.type === 'discover' && (
              <DiscoverView
                communities={discoverCommunities}
                onJoinCommunity={async (cid) => {
                  await api('/communities/join', { method: 'POST', body: JSON.stringify({ communityId: cid }) });
                  await refreshAllData();
                  openCommunity(cid);
                }}
                onOpenCommunity={(cid) => openCommunity(cid)}
                onJoinByCode={async (code) => {
                  const res = await api<{ community: Community }>('/communities/join', {
                    method: 'POST',
                    body: JSON.stringify({ inviteCode: code }),
                  });
                  await refreshAllData();
                  openCommunity(res.community.id);
                }}
                onCreateServer={() => setShowCreateCommunity(true)}
              />
            )}

            {(mainView.type === 'channel' || mainView.type === 'dm') && (
              <ChatWorkspace
                currentUser={currentUser}
                community={activeCommunity}
                communityMembers={communityMembers}
                onCommunityUpdated={async () => {
                  await refreshAllData();
                  if (activeCommunity) await refreshCommunityMembers(activeCommunity.id);
                }}
                channel={activeChannel}
                conversation={activeConversation}
                messages={messages}
                hasMoreMessages={hasMoreMessages}
                loadingMore={loadingMoreMessages}
                onLoadMore={loadOlderMessages}
                typingUsers={typingUsers}
                assets={assets}
                onSendTyping={(isTyping) => {
                  if (currentRoomRef.current) {
                    sendWs({ type: isTyping ? 'typing:start' : 'typing:stop', room: currentRoomRef.current });
                  }
                }}
                onMessagesChange={setMessages}
                onOpenProfile={openUserProfile}
                onStartVoiceCall={startDmVoiceCall}
                onReportMessage={(msg) =>
                  setReportTarget({
                    userId: msg.author_id,
                    messageId: msg.id,
                    communityId: activeCommunity?.id || null,
                  })
                }
                canDeleteAnyMessage={canDeleteAnyMessage}
                blockedUserIds={blockedUsers.map((b) => b.id)}
                onToggleBlock={handleToggleBlock}
              />
            )}

            {mainView.type === 'voice' && (
              <VoiceRoom
                roomKey={mainView.roomKey}
                roomLabel={mainView.label}
                currentUser={currentUser}
                participants={voiceRooms[mainView.roomKey] || []}
                assets={assets}
                isMuted={isMuted}
                isDeafened={isDeafened}
                soundboardMuted={soundboardMuted}
                onToggleSoundboardMute={() => setSoundboardMuted((v) => !v)}
                onAssetsUpdated={refreshAllData}
                onToggleMute={() => {
                  const next = !isMuted;
                  setIsMuted(next);
                  sendWs({ type: 'voice:update', is_muted: next });
                }}
                onToggleDeafen={() => {
                  const next = !isDeafened;
                  setIsDeafened(next);
                  sendWs({ type: 'voice:update', is_deafened: next });
                }}
                onLeave={leaveVoiceRoom}
                onSendWs={sendWs}
                incomingSignalsRef={incomingWebRtcSignalRef}
                onOpenProfile={openUserProfile}
                callStatusText={outgoingCall?.roomKey === mainView.roomKey ? outgoingCall.statusText : null}
                ringingActive={Boolean(outgoingCall?.roomKey === mainView.roomKey && outgoingCall.ringing)}
                onStopRingtone={() => {
                  outgoingRingStopRef.current?.();
                  outgoingRingStopRef.current = null;
                  setOutgoingCall((prev) => (prev ? { ...prev, ringing: false, statusText: 'Ringtone muted' } : null));
                }}
              />
            )}

            {mainView.type === 'moderation' && isStaff && (
              <ModerationDashboard currentUser={currentUser} initialFocusUserId={mainView.focusUserId} />
            )}

            {mainView.type === 'owner' && currentUser.role === 'owner' && (
              <OwnerControlPanel currentUser={currentUser} onSettingsUpdated={refreshAllData} />
            )}

            {/* Column 4: Community Members Sidebar */}
            {mainView.type === 'channel' && showMemberList && activeCommunity && (
              <aside className="hidden lg:flex w-60 flex-col border-l border-white/10 bg-[#0E1119] overflow-y-auto p-3 space-y-4 shrink-0">
                <div>
                  <p className="px-2 pb-2 text-[11px] font-semibold text-slate-400">
                    Members — {communityMembers.length}
                  </p>
                  <div className="space-y-1">
                    {communityMembers.map((m) => (
                      <button
                        key={m.user_id}
                        onClick={() => openUserProfile(m.user_id)}
                        className="w-full flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-white/5 transition-colors"
                      >
                        <RelayAvatar user={m.user} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1">
                            <span
                              className="text-xs font-medium truncate"
                              style={{ color: m.top_role?.color || '#E2E8F0' }}
                            >
                              {m.user.profile.display_name}
                            </span>
                            <BadgeStrip badges={m.user.badges} max={2} />
                          </div>
                          {m.user.profile.custom_status && (
                            <p className="text-[11px] text-slate-500 truncate">{m.user.profile.custom_status}</p>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </aside>
            )}
          </div>
        </div>
      </div>

      {/* Modals */}
      {showRelayBoost && (
        <RelayBoostModal
          currentUser={currentUser}
          assets={assets}
          initialMode={relayBoostMode}
          onClose={() => {
            setShowRelayBoost(false);
            setRelayBoostMode('presets');
          }}
          onUserUpdated={handleCurrentUserUpdated}
          onAssetsUpdated={refreshAllData}
        />
      )}

      {showSettings && (
        <SettingsModal
          currentUser={currentUser}
          isDarkTheme={isDarkTheme}
          initialTab={settingsInitialTab}
          blockedUsers={blockedUsers}
          onRefreshSocial={refreshAllData}
          onOpenProfile={openUserProfile}
          onToggleTheme={toggleTheme}
          onClose={() => setShowSettings(false)}
          onUserUpdated={handleCurrentUserUpdated}
          onLogout={handleLogout}
        />
      )}

      {currentUser.profile.onboarding_completed === 0 && (
        <OnboardingModal
          currentUser={currentUser}
          discoverCommunities={discoverCommunities}
          onComplete={handleCurrentUserUpdated}
          onOpenRelayBoost={() => setShowRelayBoost(true)}
          onOpenCreateCommunity={() => setShowCreateCommunity(true)}
          onRefreshAll={refreshAllData}
        />
      )}

      {showCreateCommunity && (
        <CreateCommunityModal
          onClose={() => setShowCreateCommunity(false)}
          onCreated={async (c) => {
            setShowCreateCommunity(false);
            await refreshAllData();
            setSidebarMode(c.id);
            const firstCh = c.channels?.find((ch) => ch.type !== 'voice') || c.channels?.[0];
            if (firstCh) {
              setMainView({ type: 'channel', communityId: c.id, channelId: firstCh.id });
            }
          }}
        />
      )}

      {showCommunitySettings && activeCommunity && (
        <CommunitySettingsModal
          community={activeCommunity}
          currentUser={currentUser}
          onClose={() => setShowCommunitySettings(false)}
          onUpdated={refreshAllData}
          onLeft={async () => {
            setShowCommunitySettings(false);
            setSidebarMode('home');
            setMainView({ type: 'friends' });
            await refreshAllData();
          }}
        />
      )}

      {showCommandPalette && (
        <CommandPalette
          communities={communities}
          conversations={conversations}
          friends={friends}
          onClose={() => setShowCommandPalette(false)}
          onSelectChannel={(cid, chId) => openCommunity(cid, chId)}
          onSelectConversation={(convId) => {
            setSidebarMode('home');
            setMainView({ type: 'dm', conversationId: convId });
          }}
          onOpenFriends={() => {
            setSidebarMode('home');
            setMainView({ type: 'friends' });
          }}
          onOpenRelayBoost={(mode = 'presets') => {
            setRelayBoostMode(mode);
            setShowRelayBoost(true);
          }}
          onOpenSettings={(tab = 'account') => {
            setSettingsInitialTab(tab);
            setShowSettings(true);
          }}
          onOpenOwnProfile={() => openUserProfile(currentUser.id)}
          onResetProfileAppearance={async () => {
            const res = await api<{ user: AuthUser }>('/auth/profile/reset', { method: 'POST' });
            handleCurrentUserUpdated(res.user);
          }}
          onSaveThemePreset={async (name) => {
            const label = (name || '').trim() || `Look ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
            await api('/auth/themes', {
              method: 'POST',
              body: JSON.stringify({
                name: label,
                profile_theme: currentUser.profile.profile_theme,
                accent_color: currentUser.profile.accent_color,
                profile_decoration: currentUser.profile.profile_decoration,
                profile_effect: currentUser.profile.profile_effect,
                theme_config: currentUser.profile.theme_config || {},
                avatar_url: currentUser.profile.avatar_url || '',
                banner_url: currentUser.profile.banner_url || '',
                chat_background: currentUser.profile.chat_background || 'default',
                message_style: currentUser.profile.message_style || 'cozy',
                animations_enabled: currentUser.profile.animations_enabled !== 0,
                display_name: currentUser.profile.display_name,
                bio: currentUser.profile.bio,
                custom_status: currentUser.profile.custom_status,
              }),
            });
          }}
        />
      )}

      {profileInspect && (
        <UserProfileModal
          user={profileInspect.user}
          currentUserId={currentUser.id}
          isFriend={profileInspect.isFriend}
          isBlocked={profileInspect.isBlocked}
          mutualCommunities={profileInspect.mutualCommunities}
          viewerAccess={profileInspect.viewerAccess}
          viewerOverride={currentUser.profile.theme_config?.viewerOverrides?.[String(profileInspect.user.id)]}
          blockSettings={currentUser.profile.theme_config?.blockSettings}
          onClose={() => setProfileInspect(null)}
          onStartDm={startDmWithUser}
          onAddFriend={async (uid) => {
            await api('/friends/request', { method: 'POST', body: JSON.stringify({ userId: uid }) });
            await refreshAllData();
            await openUserProfile(uid);
          }}
          onAcceptFriendRequest={async (reqId, uid) => {
            await api(`/friends/requests/${reqId}/respond`, {
              method: 'POST',
              body: JSON.stringify({ action: 'accept' }),
            });
            await refreshAllData();
            await openUserProfile(uid);
          }}
          onRemoveFriend={async (uid) => {
            await api(`/friends/${uid}`, { method: 'DELETE' });
            await refreshAllData();
            await openUserProfile(uid);
          }}
          onToggleBlock={handleToggleBlock}
          onSaveViewerOverride={async (targetUserId, override) => {
            const res = await api<{ user: AuthUser }>('/auth/profile', {
              method: 'PATCH',
              body: JSON.stringify({
                theme_config: {
                  viewerOverrides: {
                    [String(targetUserId)]: override,
                  },
                },
              }),
            });
            handleCurrentUserUpdated(res.user);
          }}
          onReport={(uid) => {
            setProfileInspect(null);
            setReportTarget({ userId: uid });
          }}
          canModerate={isStaff}
          onOpenModUser={(uid) => {
            setProfileInspect(null);
            setMainView({ type: 'moderation', focusUserId: uid });
          }}
          onEditLook={() => {
            setProfileInspect(null);
            setShowRelayBoost(true);
          }}
          onEditProfile={() => {
            setProfileInspect(null);
            setSettingsInitialTab('account');
            setShowSettings(true);
          }}
          onOpenPrivacySettings={() => {
            setProfileInspect(null);
            setSettingsInitialTab('privacy');
            setShowSettings(true);
          }}
          reportButtonConfig={currentUser.profile.theme_config?.reportButton}
          onSaveReportButtonConfig={async (cfg) => {
            const res = await api<{ user: AuthUser }>('/auth/profile', {
              method: 'PATCH',
              body: JSON.stringify({ theme_config: { reportButton: cfg } }),
            });
            handleCurrentUserUpdated(res.user);
          }}
          blockButtonConfig={currentUser.profile.theme_config?.blockButton}
          onSaveBlockButtonConfig={async (cfg, scope, targetUserId) => {
            const existingOverride =
              currentUser.profile.theme_config?.viewerOverrides?.[String(targetUserId)] || {};
            const themePayload =
              scope === 'global'
                ? { blockButton: cfg }
                : {
                    viewerOverrides: {
                      [String(targetUserId)]: {
                        ...existingOverride,
                        blockButton: cfg,
                      },
                    },
                  };
            const res = await api<{ user: AuthUser }>('/auth/profile', {
              method: 'PATCH',
              body: JSON.stringify({ theme_config: themePayload }),
            });
            handleCurrentUserUpdated(res.user);
          }}
        />
      )}

      {incomingCall && (
        <div className="fixed bottom-5 right-5 z-[62] w-80 rounded-2xl border border-emerald-500/40 bg-[#111624] p-4 shadow-2xl space-y-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => openUserProfile(incomingCall.fromUser.id)}
              title={`View @${incomingCall.fromUser.username}'s profile`}
              className="rounded-full ring-2 ring-emerald-400/50 animate-pulse shrink-0"
            >
              <RelayAvatar user={incomingCall.fromUser} size="md" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                <PhoneIncoming className="w-3.5 h-3.5" /> Incoming Voice Call
              </div>
              <div className="text-sm font-bold text-white truncate">
                {currentUser.profile.theme_config?.viewerOverrides?.[String(incomingCall.fromUser.id)]?.customDisplayName?.trim() ||
                  incomingCall.fromUser.profile.display_name}
              </div>
              <div className="text-xs text-slate-400 truncate">@{incomingCall.fromUser.username}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const call = incomingCall;
                incomingRingStopRef.current?.();
                incomingRingStopRef.current = null;
                setIncomingCall(null);
                sendWs({ type: 'voice:call_response', targetUserId: call.fromUser.id, room: call.roomKey, action: 'accept' });
                const labelName =
                  currentUser.profile.theme_config?.viewerOverrides?.[String(call.fromUser.id)]?.customDisplayName?.trim() ||
                  call.fromUser.profile.display_name;
                joinVoiceRoom(call.roomKey, `Call with ${labelName}`);
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors"
            >
              <Phone className="w-3.5 h-3.5" /> Accept
            </button>
            <button
              type="button"
              onClick={() => {
                const call = incomingCall;
                incomingRingStopRef.current?.();
                incomingRingStopRef.current = null;
                setIncomingCall(null);
                sendWs({ type: 'voice:call_response', targetUserId: call.fromUser.id, room: call.roomKey, action: 'decline' });
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600/90 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500 transition-colors"
            >
              <PhoneOff className="w-3.5 h-3.5" /> Decline
            </button>
            <button
              type="button"
              onClick={() => {
                incomingRingStopRef.current?.();
                incomingRingStopRef.current = null;
              }}
              title="Silence ringtone"
              className="rounded-lg border border-white/10 bg-white/5 p-2 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <VolumeX className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {actionToast && (
        <div className="fixed bottom-4 right-4 z-[60] flex items-center gap-3 rounded-xl border border-red-500/35 bg-[#131722] px-4 py-2.5 text-xs text-red-200 shadow-2xl">
          <span>{actionToast}</span>
          <button
            type="button"
            onClick={() => setActionToast(null)}
            className="text-slate-400 hover:text-white"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {reportTarget && (
        <ReportModal
          targetUserId={reportTarget.userId}
          targetMessageId={reportTarget.messageId}
          communityId={reportTarget.communityId}
          onClose={() => setReportTarget(null)}
        />
      )}
    </div>
  );
}
