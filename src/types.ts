export type UserRole = 'user' | 'moderator' | 'owner';
export type PresenceStatus = 'online' | 'idle' | 'dnd' | 'offline';
export type AccountStatus = 'active' | 'timed_out' | 'suspended' | 'banned';

export type ModPermissionKey =
  | 'can_ban_users'
  | 'can_unban_users'
  | 'can_suspend_accounts'
  | 'can_unsuspend_accounts'
  | 'can_timeout_users'
  | 'can_delete_messages'
  | 'can_review_reports'
  | 'can_add_badges'
  | 'can_remove_badges'
  | 'can_manage_communities'
  | 'can_view_moderation_logs'
  | 'can_manage_moderators'
  | 'can_edit_platform_settings'
  | 'can_issue_warnings';

export type ModeratorPermissions = {
  user_id: number;
  is_disabled: number;
  moderation_level: number;
  updated_by: number | null;
  updated_at: string;
} & Record<ModPermissionKey, number>;

export interface Badge {
  id: number;
  slug: string;
  name: string;
  description: string;
  icon_key: string;
  color: string;
  is_protected: number;
  community_id: number | null;
  created_at: string;
  awarded_at?: string;
  note?: string | null;
}

export interface ReportButtonConfig {
  variant?: 'outlined' | 'solid' | 'soft' | 'minimal';
  color?: string;
  label?: string;
  placement?: 'footer' | 'header' | 'both';
  showIcon?: boolean;
}

export interface BlockButtonConfig {
  variant?: 'outlined' | 'solid' | 'soft' | 'minimal';
  color?: string;
  label?: string;
  unblockLabel?: string;
  placement?: 'footer' | 'header' | 'both';
  showIcon?: boolean;
}

export type ProfileViewPrivacy = 'everyone' | 'mutuals' | 'friends' | 'nobody';
export type ProfileCardVisibility = 'full' | 'minimal';

export interface ViewerUserOverride {
  hideCustomLook?: boolean;
  muteUser?: boolean;
  previewAsBlocked?: boolean;
  customNote?: string;
  blockButton?: BlockButtonConfig | null;
  customDisplayName?: string;
  customStatus?: string;
  customTheme?: 'default' | 'obsidian' | 'cobalt' | 'emerald' | 'amber' | 'aurora' | 'cyberpunk' | 'crimson' | 'sakura';
  customAccentColor?: string;
  customDecoration?:
    | 'default'
    | 'none'
    | 'minimal-hairline'
    | 'titanium-frame'
    | 'pulse-ring'
    | 'orbit'
    | 'holo-grid'
    | 'cyber-neon'
    | 'prism'
    | 'sakura-petal'
    | 'solar-flare'
    | 'frost-crystal'
    | 'crimson-edge';
  customEffect?:
    | 'default'
    | 'none'
    | 'aurora-drift'
    | 'starfield'
    | 'grid-shimmer'
    | 'neon-scan'
    | 'sakura-drift'
    | 'ember-glow';
  customCardLayout?: 'default' | 'standard' | 'compact' | 'centered';
  hideBio?: boolean;
  hideBadges?: boolean;
  hideBanner?: boolean;
}

export interface ViewerBlockSettings {
  showBlockSectionOnProfiles?: boolean;
  defaultHideBlockedTheme?: boolean;
  hideBlockedMessages?: boolean;
}

export interface ProfileThemeConfig {
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  backgroundColor?: string;
  textColor?: string;
  borderColor?: string;
  gradientEnabled?: boolean;
  gradientColors?: string[];
  gradientAngle?: number;
  opacity?: number;
  intensity?: number;
  bannerOverlay?: 'none' | 'dark' | 'cobalt' | 'crimson' | 'aurora';
  glowEffect?: 'none' | 'soft' | 'neon' | 'prism';
  borderEffect?: 'none' | 'solid' | 'gradient' | 'glow';
  patternEffect?: 'none' | 'dots' | 'grid' | 'diagonal';
  cardLayout?: 'standard' | 'compact' | 'centered';
  statusStyle?: 'subtle' | 'pill' | 'accent';
  reportButton?: ReportButtonConfig;
  blockButton?: BlockButtonConfig;
  viewerOverrides?: Record<string, ViewerUserOverride>;
  blockSettings?: ViewerBlockSettings;
}

export interface SavedTheme {
  id: number;
  user_id: number;
  name: string;
  profile_theme: string;
  accent_color: string;
  profile_decoration: string;
  profile_effect: string;
  theme_config: ProfileThemeConfig;
  avatar_url?: string;
  banner_url?: string;
  chat_background?: string;
  message_style?: 'cozy' | 'compact' | 'minimal';
  animations_enabled?: number;
  display_name?: string;
  bio?: string;
  custom_status?: string;
  is_autosave?: number;
  updated_at?: string | null;
  created_at: string;
}

export interface UserProfile {
  user_id: number;
  display_name: string;
  bio: string;
  custom_status: string;
  status_expires_at?: string | null;
  avatar_url: string;
  banner_url: string;
  accent_color: string;
  profile_theme:
    | 'obsidian'
    | 'cobalt'
    | 'emerald'
    | 'amber'
    | 'aurora'
    | 'cyberpunk'
    | 'crimson'
    | 'sakura'
    | 'custom';
  profile_decoration:
    | 'none'
    | 'pulse-ring'
    | 'titanium-frame'
    | 'orbit'
    | 'prism'
    | 'cyber-neon'
    | 'sakura-petal'
    | 'solar-flare'
    | 'holo-grid'
    | 'minimal-hairline'
    | 'frost-crystal'
    | 'crimson-edge';
  profile_effect:
    | 'none'
    | 'aurora-drift'
    | 'starfield'
    | 'grid-shimmer'
    | 'neon-scan'
    | 'sakura-drift'
    | 'ember-glow';
  animations_enabled: number;
  chat_background: string;
  message_style: 'cozy' | 'compact' | 'minimal';
  privacy_dm: 'everyone' | 'friends' | 'nobody';
  privacy_friend_req: 'everyone' | 'mutuals' | 'nobody';
  privacy_profile_view?: ProfileViewPrivacy;
  profile_card_visibility?: ProfileCardVisibility;
  show_timezone: number;
  sound_notifications: number;
  desktop_notifications: number;
  dnd_mode: number;
  onboarding_completed: number;
  language: string;
  date_format: 'auto' | 'mdy' | 'dmy' | 'ymd';
  time_format: 'auto' | '12h' | '24h';
  phone: string;
  theme_config?: ProfileThemeConfig;
}

export interface ViewerAccessInfo {
  iBlockedThem: boolean;
  canDm: boolean;
  dmReason?: string;
  canFriendRequest: boolean;
  friendRequestReason?: string;
  friendRequestStatus?: 'none' | 'incoming' | 'outgoing' | 'friends';
  friendRequestId?: number | null;
  dmPolicy: 'everyone' | 'friends' | 'nobody';
  friendReqPolicy: 'everyone' | 'mutuals' | 'nobody';
  profileViewPolicy: ProfileViewPrivacy;
  profileCardVisibility: ProfileCardVisibility;
}

export interface PublicUser {
  id: number;
  username: string;
  role: UserRole;
  email_verified: number;
  timezone: string;
  locale: string;
  status_presence: PresenceStatus;
  account_status: AccountStatus;
  timeout_until: string | null;
  suspension_until: string | null;
  ban_until: string | null;
  ban_reason: string | null;
  last_active_at: string;
  created_at: string;
  is_online?: boolean;
  profile: UserProfile;
  badges: Badge[];
  permissions?: ModeratorPermissions | null;
  profile_restricted?: boolean;
  restriction_reason?: string;
}

export interface AuthUser extends PublicUser {
  email: string;
  mfa_enabled?: boolean;
}

export interface FriendRequest {
  id: number;
  sender_id: number;
  receiver_id: number;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
  other_user: PublicUser;
  direction: 'incoming' | 'outgoing';
}

export interface Conversation {
  id: number;
  type: 'dm' | 'group';
  name: string | null;
  icon_url: string | null;
  owner_id: number | null;
  created_at: string;
  is_muted: number;
  unread_count: number;
  participants: PublicUser[];
  last_message?: Message | null;
  read_states?: { user_id: number; last_read_message_id: number }[];
  dm_block_state?: 'none' | 'blocked_by_me' | 'blocked_by_other';
}

export interface CommunityRole {
  id: number;
  community_id: number;
  name: string;
  color: string;
  position: number;
  permissions: {
    manage_channels: boolean;
    manage_roles: boolean;
    kick_members: boolean;
    pin_messages: boolean;
    send_messages: boolean;
    manage_messages: boolean;
    connect_voice: boolean;
  };
  is_default: number;
}

export interface Channel {
  id: number;
  community_id: number;
  category_id: number | null;
  name: string;
  topic: string;
  type: 'text' | 'voice' | 'announcement';
  is_private: number;
  slowmode_seconds?: number;
  position: number;
  created_at: string;
}

export interface CommunityCategory {
  id: number;
  community_id: number;
  name: string;
  position: number;
}

export interface CommunityAuditLog {
  id: number;
  community_id: number;
  actor_id: number | null;
  target_user_id: number | null;
  action: string;
  reason: string | null;
  metadata_json: string | null;
  created_at: string;
  actor_username?: string | null;
  actor_display_name?: string | null;
  target_username?: string | null;
  target_display_name?: string | null;
}

export interface CommunityBan {
  id: number;
  community_id: number;
  user_id: number;
  moderator_id: number | null;
  reason: string;
  created_at: string;
  username?: string;
  display_name?: string;
  moderator_username?: string | null;
}

export interface Community {
  id: number;
  name: string;
  description: string;
  icon_url: string;
  banner_url: string;
  owner_id: number;
  welcome_message: string;
  rules: string;
  is_discoverable: number;
  visibility?: 'public' | 'unlisted' | 'private';
  template?: string;
  theme_color?: string;
  invite_code: string;
  created_at: string;
  member_count?: number;
  is_member?: boolean;
  categories?: CommunityCategory[];
  channels?: Channel[];
  roles?: CommunityRole[];
}

export interface CommunityMember {
  user_id: number;
  community_id: number;
  nickname: string | null;
  muted_until: string | null;
  joined_at: string;
  user: PublicUser;
  role_ids: number[];
  top_role?: CommunityRole | null;
}

export interface Attachment {
  name: string;
  url: string;
  mime: string;
  size: number;
}

export interface ReactionSummary {
  emoji: string;
  count: number;
  user_ids: number[];
}

export interface Message {
  id: number;
  channel_id: number | null;
  conversation_id: number | null;
  author_id: number;
  content: string;
  reply_to_id: number | null;
  reply_preview?: {
    id: number;
    author_name: string;
    content: string;
  } | null;
  attachments: Attachment[];
  sticker_id: number | null;
  sticker?: CustomAsset | null;
  gif_url: string | null;
  is_pinned: number;
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
  author: PublicUser;
  reactions: ReactionSummary[];
}

export interface CustomAsset {
  id: number;
  owner_id: number | null;
  community_id: number | null;
  type: 'emoji' | 'sticker' | 'sound';
  name: string;
  shortcode: string;
  asset_url: string;
  category?: string;
  is_animated: number;
  created_at: string;
}

export interface Report {
  id: number;
  reporter_id: number;
  target_user_id: number | null;
  target_message_id: number | null;
  community_id: number | null;
  category: string;
  description: string;
  status: 'pending' | 'investigating' | 'resolved' | 'dismissed';
  assigned_mod_id: number | null;
  resolution_notes: string | null;
  created_at: string;
  updated_at: string;
  reporter_username?: string;
  target_username?: string;
  target_account_status?: AccountStatus | null;
  target_role?: UserRole | null;
  assigned_mod_username?: string;
  message_excerpt?: string | null;
  message_attachments_json?: string | null;
  message_gif_url?: string | null;
  message_created_at?: string | null;
  message_deleted_at?: string | null;
  message_channel_id?: number | null;
  message_conversation_id?: number | null;
  message_channel_name?: string | null;
  message_community_name?: string | null;
}

export interface Enforcement {
  id: number;
  user_id: number;
  moderator_id: number;
  type: 'warning' | 'timeout' | 'ban' | 'suspension';
  reason: string;
  duration_minutes: number | null;
  expires_at: string | null;
  is_active: number;
  report_id: number | null;
  created_at: string;
  revoked_by: number | null;
  revoked_at: string | null;
  username?: string;
  moderator_username?: string;
}

export interface Appeal {
  id: number;
  user_id: number;
  enforcement_id: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_by: number | null;
  reviewer_notes: string | null;
  created_at: string;
  reviewed_at: string | null;
  username?: string;
  enforcement_type?: string;
  enforcement_reason?: string;
}

export interface ModerationLog {
  id: number;
  moderator_id: number;
  target_user_id: number | null;
  action: string;
  reason: string | null;
  duration_label: string | null;
  report_id: number | null;
  metadata_json: string | null;
  created_at: string;
  moderator_username?: string;
  target_username?: string;
}

export interface RelayNotification {
  id: number;
  user_id: number;
  type: string;
  title: string;
  body: string;
  link_target: string | null;
  is_read: number;
  created_at: string;
}

export interface VoiceParticipant {
  user_id: number;
  username: string;
  display_name: string;
  avatar_url: string;
  is_muted: boolean;
  is_deafened: boolean;
  is_speaking: boolean;
  joined_at: string;
}

export interface PlatformSettings {
  platform_name: string;
  global_announcement: string;
  allow_registration: string;
  require_email_verification: string;
  max_upload_mb: string;
  rate_limit_msgs_per_min: string;
}
