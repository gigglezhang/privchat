export type UserLite = {
  id: string;
  name: string;
  username?: string | null;
  email?: string;
  avatarUrl: string | null;
  lastSeenAt?: string | null;
  remark?: string | null;
};

export function displayName(u: { name: string; remark?: string | null }) {
  return u.remark || u.name;
}

export type Gender = "male" | "female" | "secret";

export type UserProfile = {
  id: string;
  name: string;
  username: string | null;
  email: string;
  avatarUrl: string | null;
  bio: string | null;
  gender: Gender | null;
  birthday: string | null;
  region: string | null;
  lastSeenAt: string | null;
  createdAt: string;
};

export type UserProfileWithRelation = UserProfile & {
  relation: FriendRelation;
  requestId: string | null;
  isSelf: boolean;
  remark: string | null;
};

export type AttachmentDTO = {
  id?: string;
  fileName: string;
  mimeType: string;
  size: number;
  objectKey: string;
  url: string;
  width?: number | null;
  height?: number | null;
  duration?: number | null;
};

export type ReactionDTO = {
  emoji: string;
  userId: string;
};

export type MergedMessageItem = {
  senderName: string;
  senderAvatarUrl: string | null;
  type: "text" | "image" | "file" | "audio" | "video";
  content: string;
  createdAt: string;
  attachments: AttachmentDTO[];
};

export type MergedContent = {
  title: string;
  messages: MergedMessageItem[];
};

export type GamePlayerScore = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  score: number;
};

export type GameType = "draw-guess" | "doudizhu" | "spy";

export const GAME_TYPE_NAMES: Record<GameType, string> = {
  "draw-guess": "你画我猜",
  doudizhu: "斗地主",
  spy: "谁是卧底",
};

export type GameCardContent = {
  gameId: string;
  gameType: GameType;
  status: "waiting" | "playing" | "finished" | "cancelled";
  starterId: string;
  starterName: string;
  answer?: string;
  scores?: GamePlayerScore[];
  rounds?: number;
  multiplier?: number;
  landlordId?: string;
  landlordName?: string;
  updatedAt: string;
};

export type MessageDTO = {
  id: string;
  conversationId: string;
  senderId: string;
  type: "text" | "image" | "file" | "audio" | "video" | "system" | "merged" | "game";
  content: string;
  replyToId: string | null;
  mentionIds: string[];
  recalledAt: string | null;
  editedAt: string | null;
  createdAt: string;
  sender: UserLite;
  attachments: AttachmentDTO[];
  reactions: ReactionDTO[];
  replyTo?: {
    id: string;
    content: string;
    type: string;
    recalledAt: string | null;
    sender: { name: string };
  } | null;
  pending?: boolean;
  failed?: boolean;
};

export type FavoriteDTO = {
  id: string;
  createdAt: string;
  conversationId: string;
  conversationName: string;
  message: MessageDTO;
};

export type GroupInviteDTO = {
  id: string;
  inviter: UserLite;
  invitee: UserLite;
  createdAt: string;
};

export type ConversationDTO = {
  id: string;
  type: "dm" | "group";
  name: string | null;
  avatarUrl: string | null;
  announcement: string | null;
  peer: UserLite | null;
  members: { userId: string; role: string; lastReadAt: string; user: UserLite }[];
  lastMessage: (MessageDTO & { sender: { id: string; name: string } }) | null;
  unreadCount: number;
  hasMention: boolean;
  closedAt: string | null;
  foldedAt: string | null;
  pinnedAt: string | null;
  pendingInvites?: GroupInviteDTO[];
  updatedAt: string;
};

export type FriendRelation = "none" | "friend" | "pending_sent" | "pending_received";

export type SearchUser = UserLite & {
  relation: FriendRelation;
  requestId: string | null;
};

export type FriendRequestDTO = {
  id: string;
  user: UserLite;
  createdAt: string;
};
