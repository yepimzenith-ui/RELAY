import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { db } from './db.ts';
import { getUserIdFromToken, hydratePublicUser, parseCookieToken } from './auth.ts';
import type { VoiceParticipant } from '../src/types.ts';

interface ClientSocket extends WebSocket {
  userId?: number;
  subscribedRooms?: Set<string>;
  voiceRoom?: string | null;
  isAlive?: boolean;
}

class RealtimeHub {
  private wss: WebSocketServer | null = null;
  private userSockets = new Map<number, Set<ClientSocket>>();
  private roomSubscribers = new Map<string, Set<ClientSocket>>();
  private voiceRooms = new Map<string, Map<number, VoiceParticipant>>();

  attach(server: HttpServer) {
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws: ClientSocket, req) => {
      ws.isAlive = true;
      ws.subscribedRooms = new Set();

      // Check cookie on upgrade if present
      const cookieToken = parseCookieToken(req.headers.cookie);
      if (cookieToken) {
        const info = getUserIdFromToken(cookieToken);
        if (info) {
          this.authenticateSocket(ws, info.userId);
        }
      }

      ws.on('pong', () => {
        ws.isAlive = true;
      });

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString());
          this.handleMessage(ws, msg);
        } catch {
          // Ignore malformed JSON frames
        }
      });

      ws.on('close', () => {
        this.cleanupSocket(ws);
      });
    });

    const interval = setInterval(() => {
      if (!this.wss) return;
      for (const client of this.wss.clients) {
        const c = client as ClientSocket;
        if (c.isAlive === false) {
          c.terminate();
          continue;
        }
        c.isAlive = false;
        c.ping();
      }
    }, 30000);

    this.wss.on('close', () => clearInterval(interval));
  }

  private authenticateSocket(ws: ClientSocket, userId: number) {
    if (ws.userId === userId) return;
    ws.userId = userId;
    if (!this.userSockets.has(userId)) {
      this.userSockets.set(userId, new Set());
    }
    this.userSockets.get(userId)!.add(ws);

    const user = hydratePublicUser(userId, this.getOnlineUserIds());
    if (user) {
      this.broadcastAll('presence:update', {
        user_id: userId,
        is_online: true,
        status_presence: user.status_presence,
        custom_status: user.profile.custom_status,
      });
    }
  }

  private cleanupSocket(ws: ClientSocket) {
    if (ws.subscribedRooms) {
      for (const room of ws.subscribedRooms) {
        this.roomSubscribers.get(room)?.delete(ws);
      }
    }
    if (ws.voiceRoom && ws.userId) {
      this.leaveVoiceRoom(ws.voiceRoom, ws.userId);
    }
    if (ws.userId) {
      const set = this.userSockets.get(ws.userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          this.userSockets.delete(ws.userId);
          this.broadcastAll('presence:update', {
            user_id: ws.userId,
            is_online: false,
            status_presence: 'offline',
          });
        }
      }
    }
  }

  private handleMessage(ws: ClientSocket, msg: any) {
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'auth' && typeof msg.token === 'string') {
      const info = getUserIdFromToken(msg.token);
      if (info) {
        this.authenticateSocket(ws, info.userId);
        ws.send(JSON.stringify({ type: 'auth:ok', userId: info.userId }));
      }
      return;
    }

    if (!ws.userId) return;

    if (msg.type === 'room:subscribe' && typeof msg.room === 'string') {
      if (!this.canAccessRoom(ws.userId, msg.room)) return;
      ws.subscribedRooms?.add(msg.room);
      if (!this.roomSubscribers.has(msg.room)) {
        this.roomSubscribers.set(msg.room, new Set());
      }
      this.roomSubscribers.get(msg.room)!.add(ws);
      return;
    }

    if (msg.type === 'room:unsubscribe' && typeof msg.room === 'string') {
      ws.subscribedRooms?.delete(msg.room);
      this.roomSubscribers.get(msg.room)?.delete(ws);
      return;
    }

    if ((msg.type === 'typing:start' || msg.type === 'typing:stop') && typeof msg.room === 'string') {
      if (!this.canAccessRoom(ws.userId, msg.room)) return;
      if (msg.room.startsWith('conv:')) {
        const convId = Number(msg.room.slice('conv:'.length));
        const conv = db.prepare(`SELECT type FROM conversations WHERE id = ?`).get(convId) as { type: string } | undefined;
        if (conv?.type === 'dm') {
          const other = db
            .prepare(`SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id != ? LIMIT 1`)
            .get(convId, ws.userId) as { user_id: number } | undefined;
          if (other && this.isBlockedEitherWay(ws.userId, other.user_id)) return;
        }
      }
      const u = db.prepare(`SELECT username FROM users WHERE id = ?`).get(ws.userId) as { username: string } | undefined;
      const p = db.prepare(`SELECT display_name FROM profiles WHERE user_id = ?`).get(ws.userId) as { display_name: string } | undefined;
      this.broadcastRoom(msg.room, msg.type, {
        room: msg.room,
        user_id: ws.userId,
        display_name: p?.display_name || u?.username || 'Someone',
      }, ws.userId);
      return;
    }

    if (msg.type === 'voice:call_invite' && typeof msg.targetUserId === 'number' && typeof msg.room === 'string') {
      const targetId = Number(msg.targetUserId);
      if (!Number.isInteger(targetId) || targetId <= 0 || targetId === ws.userId) return;
      if (this.isBlockedEitherWay(ws.userId, targetId)) {
        this.sendToUser(ws.userId, 'voice:call_error', {
          room: msg.room,
          error: 'Cannot place call because one of you has blocked the other.',
        });
        return;
      }
      const caller = hydratePublicUser(ws.userId, this.getOnlineUserIds());
      if (!caller || caller.account_status === 'banned' || caller.account_status === 'suspended' || caller.account_status === 'timed_out') {
        return;
      }
      if (!this.isUserOnline(targetId)) {
        this.sendToUser(ws.userId, 'voice:call_status', { room: msg.room, targetUserId: targetId, status: 'offline' });
        return;
      }
      this.sendToUser(targetId, 'voice:incoming_call', {
        room: msg.room,
        label: typeof msg.label === 'string' ? msg.label.slice(0, 80) : `Call with ${caller.profile.display_name}`,
        caller,
      });
      return;
    }

    if (msg.type === 'voice:call_response' && typeof msg.targetUserId === 'number' && typeof msg.room === 'string') {
      const targetId = Number(msg.targetUserId);
      if (!Number.isInteger(targetId) || targetId <= 0) return;
      const action = ['accept', 'decline', 'busy'].includes(msg.action) ? msg.action : 'decline';
      this.sendToUser(targetId, 'voice:call_response', {
        room: msg.room,
        fromUserId: ws.userId,
        action,
      });
      return;
    }

    if (msg.type === 'voice:call_cancel' && typeof msg.targetUserId === 'number' && typeof msg.room === 'string') {
      const targetId = Number(msg.targetUserId);
      if (!Number.isInteger(targetId) || targetId <= 0) return;
      this.sendToUser(targetId, 'voice:call_cancelled', {
        room: msg.room,
        fromUserId: ws.userId,
      });
      return;
    }

    if (msg.type === 'voice:join' && typeof msg.room === 'string') {
      const u = hydratePublicUser(ws.userId, this.getOnlineUserIds());
      if (!u || u.account_status === 'banned' || u.account_status === 'suspended' || u.account_status === 'timed_out') {
        return;
      }
      if (ws.voiceRoom && ws.voiceRoom !== msg.room) {
        this.leaveVoiceRoom(ws.voiceRoom, ws.userId);
      }
      ws.voiceRoom = msg.room;
      if (!this.voiceRooms.has(msg.room)) {
        this.voiceRooms.set(msg.room, new Map());
      }
      const participant: VoiceParticipant = {
        user_id: u.id,
        username: u.username,
        display_name: u.profile.display_name,
        avatar_url: u.profile.avatar_url,
        is_muted: Boolean(msg.is_muted),
        is_deafened: Boolean(msg.is_deafened),
        is_speaking: false,
        joined_at: new Date().toISOString(),
      };
      this.voiceRooms.get(msg.room)!.set(u.id, participant);
      this.broadcastVoiceState(msg.room);
      return;
    }

    if (msg.type === 'voice:leave') {
      if (ws.voiceRoom) {
        this.leaveVoiceRoom(ws.voiceRoom, ws.userId);
        ws.voiceRoom = null;
      }
      return;
    }

    if (msg.type === 'voice:update' && ws.voiceRoom) {
      const roomMap = this.voiceRooms.get(ws.voiceRoom);
      const existing = roomMap?.get(ws.userId);
      if (existing) {
        if (typeof msg.is_muted === 'boolean') existing.is_muted = msg.is_muted;
        if (typeof msg.is_deafened === 'boolean') existing.is_deafened = msg.is_deafened;
        if (typeof msg.is_speaking === 'boolean') existing.is_speaking = msg.is_speaking;
        this.broadcastVoiceState(ws.voiceRoom);
      }
      return;
    }

    if (msg.type === 'voice:soundboard' && ws.voiceRoom && typeof msg.shortcode === 'string') {
      this.broadcastVoiceRoom(ws.voiceRoom, 'voice:soundboard', {
        room: ws.voiceRoom,
        user_id: ws.userId,
        shortcode: msg.shortcode,
      });
      return;
    }

    if (msg.type === 'webrtc:signal' && typeof msg.targetUserId === 'number' && typeof msg.room === 'string') {
      this.sendToUser(msg.targetUserId, 'webrtc:signal', {
        room: msg.room,
        fromUserId: ws.userId,
        signal: msg.signal,
      });
    }
  }

  private isBlockedEitherWay(a: number, b: number): boolean {
    return Boolean(
      db
        .prepare(`SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)`)
        .get(a, b, b, a)
    );
  }

  private canAccessRoom(userId: number, room: string): boolean {
    if (room.startsWith('channel:')) {
      const channelId = Number(room.slice('channel:'.length));
      if (!Number.isFinite(channelId)) return false;
      const row = db.prepare(`
        SELECT c.community_id FROM channels c
        JOIN community_members cm ON cm.community_id = c.community_id
        LEFT JOIN community_bans cb ON cb.community_id = c.community_id AND cb.user_id = cm.user_id
        WHERE c.id = ? AND cm.user_id = ? AND cb.id IS NULL
      `).get(channelId, userId);
      return Boolean(row);
    }
    if (room.startsWith('conv:')) {
      const convId = Number(room.slice('conv:'.length));
      if (!Number.isFinite(convId)) return false;
      const row = db.prepare(`
        SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ?
      `).get(convId, userId);
      return Boolean(row);
    }
    return false;
  }

  private leaveVoiceRoom(room: string, userId: number) {
    const map = this.voiceRooms.get(room);
    if (!map) return;
    map.delete(userId);
    if (map.size === 0) {
      this.voiceRooms.delete(room);
    }
    this.broadcastVoiceState(room);
  }

  private broadcastVoiceState(room: string) {
    const participants = Array.from(this.voiceRooms.get(room)?.values() || []);
    this.broadcastAll('voice:state', { room, participants });
  }

  private broadcastVoiceRoom(room: string, type: string, payload: unknown) {
    const map = this.voiceRooms.get(room);
    if (!map) return;
    for (const userId of map.keys()) {
      this.sendToUser(userId, type, payload);
    }
  }

  getVoiceParticipants(room: string): VoiceParticipant[] {
    return Array.from(this.voiceRooms.get(room)?.values() || []);
  }

  getAllVoiceRooms(): Record<string, VoiceParticipant[]> {
    const out: Record<string, VoiceParticipant[]> = {};
    for (const [k, v] of this.voiceRooms.entries()) {
      out[k] = Array.from(v.values());
    }
    return out;
  }

  getOnlineUserIds(): Set<number> {
    return new Set(this.userSockets.keys());
  }

  isUserOnline(userId: number): boolean {
    return (this.userSockets.get(userId)?.size || 0) > 0;
  }

  broadcastUserProfileUpdate(userId: number) {
    const user = hydratePublicUser(userId, this.getOnlineUserIds());
    if (!user) return;

    for (const [room, roomMap] of this.voiceRooms.entries()) {
      const vp = roomMap.get(userId);
      if (vp) {
        vp.display_name = user.profile.display_name;
        vp.avatar_url = user.profile.avatar_url;
        this.broadcastVoiceState(room);
      }
    }

    this.broadcastAll('profile:updated', { user });
    this.broadcastAll('presence:update', {
      user_id: userId,
      is_online: user.is_online,
      status_presence: user.status_presence,
      custom_status: user.profile.custom_status,
    });
  }

  sendToUser(userId: number, type: string, payload: unknown) {
    const sockets = this.userSockets.get(userId);
    if (!sockets) return;
    const data = JSON.stringify({ type, payload });
    for (const s of sockets) {
      if (s.readyState === WebSocket.OPEN) {
        s.send(data);
      }
    }
  }

  disconnectUser(userId: number, reason = 'Account unavailable') {
    const sockets = this.userSockets.get(userId);
    if (!sockets) return;
    for (const s of Array.from(sockets)) {
      try {
        s.close(4001, reason);
      } catch {}
    }
  }

  broadcastRoom(room: string, type: string, payload: unknown, excludeUserId?: number) {
    const subs = this.roomSubscribers.get(room);
    if (!subs) return;
    const data = JSON.stringify({ type, payload });
    for (const s of subs) {
      if (s.readyState === WebSocket.OPEN && s.userId !== excludeUserId) {
        s.send(data);
      }
    }
  }

  broadcastAll(type: string, payload: unknown) {
    if (!this.wss) return;
    const data = JSON.stringify({ type, payload });
    for (const c of this.wss.clients) {
      if (c.readyState === WebSocket.OPEN) {
        c.send(data);
      }
    }
  }
}

export const realtimeHub = new RealtimeHub();
