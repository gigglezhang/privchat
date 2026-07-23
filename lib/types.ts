export type UserLite = {
  id: string;
  name: string;
  email?: string;
  avatarUrl: string | null;
  lastSeenAt?: string | null;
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

export type MessageDTO = {
  id: string;
  conversationId: string;
  senderId: string;
  type: "text" | "image" | "file" | "audio";
  content: string;
  replyToId: string | null;
  recalledAt: string | null;
  createdAt: string;
  sender: UserLite;
  attachments: AttachmentDTO[];
  replyTo?: {
    id: string;
    content: string;
    type: string;
    recalledAt: string | null;
    sender: { name: string };
  } | null;
  pending?: boolean;
};

export type ConversationDTO = {
  id: string;
  type: "dm" | "group";
  name: string | null;
  avatarUrl: string | null;
  peer: UserLite | null;
  members: { userId: string; role: string; lastReadAt: string; user: UserLite }[];
  lastMessage: (MessageDTO & { sender: { id: string; name: string } }) | null;
  unreadCount: number;
  updatedAt: string;
};
