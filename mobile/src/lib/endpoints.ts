import { api, type ApiEnvelope, type ApiMessageEnvelope, type UploadFile } from "./api";
import type { StorageObjectResponse } from "@shared/types/storage";
import type { LoginRequest, LoginResponse, AuthSuccessResponse, TotpChallengeRequest } from "@shared/types/auth";
import type { AuthenticatedUser, AwayStateRequest, UpdateProfileRequest, UserResponse } from "@shared/types/user";
import type {
  ConversationResponse, CreateConversationRequest, MemberResponse, UpdateMemberRequest,
} from "@shared/types/conversation";
import type { ChannelResponse } from "@shared/types/channel";
import type { PollResponse } from "@shared/types/poll";
import type { RelationshipEntry } from "@shared/types/relationship";
import type {
  MessageResponse, MessageReaction, SendMessageRequest, UpdateMessageRequest, PaginationRequest,
} from "@shared/types/message";

/**
 * Subconjunto de frontend/src/lib/endpoints.ts que usa la app por ahora. Los
 * tipos son los mismos del frontend (import type: no viaja código).
 */
export const authApi = {
  login: (data: LoginRequest) => api.post<ApiEnvelope<LoginResponse>>("/auth/login", data),
  logout: () => api.post<ApiMessageEnvelope>("/auth/logout"),
  me: () => api.get<ApiEnvelope<AuthenticatedUser>>("/auth/me"),
  verify2faChallenge: (data: TotpChallengeRequest) =>
    api.post<ApiEnvelope<AuthSuccessResponse>>("/auth/2fa/challenge", data),
};

export const usersApi = {
  updatePresence: (presence: string) => api.put<ApiEnvelope<UserResponse>>("/users/me/presence", { presence }),
  setAway: (data: AwayStateRequest) => api.put<ApiEnvelope<UserResponse>>("/users/me/away", data),
  clearAway: () => api.delete<ApiEnvelope<UserResponse>>("/users/me/away"),
  updateProfile: (data: UpdateProfileRequest) => api.put<ApiEnvelope<UserResponse>>("/users/me", data),
  search: (q: string, limit = 30) => api.get<ApiEnvelope<UserResponse[]>>("/users/search", { q, limit }),
  getById: (id: string) => api.get<ApiEnvelope<UserResponse>>(`/users/${id}`),
  uploadAvatar: (file: UploadFile) => api.upload<ApiEnvelope<UserResponse>>("/users/me/avatar", file, {}),
};

export const relationshipsApi = {
  getContacts: () => api.get<ApiEnvelope<RelationshipEntry[]>>("/relationships/contacts"),
};

export const conversationsApi = {
  create: (data: CreateConversationRequest) => api.post<ApiEnvelope<ConversationResponse>>("/conversations", data),
  list: (limit = 50, offset = 0) =>
    api.get<ApiEnvelope<ConversationResponse[]>>("/conversations", { limit, offset }),
  getMembers: (id: string, limit = 100, offset = 0) =>
    api.get<ApiEnvelope<MemberResponse[]>>(`/conversations/${id}/members`, { limit, offset }),
  updateMember: (convId: string, userId: string, data: UpdateMemberRequest) =>
    api.put<ApiEnvelope<MemberResponse>>(`/conversations/${convId}/members/${userId}`, data),
  removeMember: (convId: string, userId: string) =>
    api.delete<ApiMessageEnvelope>(`/conversations/${convId}/members/${userId}`),
  markAsRead: (id: string, messageId?: string) =>
    api.post<ApiMessageEnvelope>(`/conversations/${id}/read`, messageId ? { message_id: messageId } : {}),
};

export const channelsApi = {
  discover: (search?: string) => api.get<ApiEnvelope<ChannelResponse[]>>("/channels/discover", { search, limit: 50 }),
  join: (id: string) => api.post<ApiEnvelope<unknown>>(`/channels/${id}/join`, {}),
};

export const storageApi = {
  upload: (file: UploadFile, objectType: string, onProgress?: (ratio: number) => void) =>
    api.upload<ApiEnvelope<StorageObjectResponse>>("/storage/upload", file, { object_type: objectType }, onProgress),
  getUrl: (id: string, variant?: "thumbnail") =>
    api.get<ApiEnvelope<{ url: string }>>(`/storage/${id}/url`, { variant }),
};

export const messagesApi = {
  send: (data: SendMessageRequest) => api.post<ApiEnvelope<MessageResponse>>("/messages", data),
  edit: (id: string, data: UpdateMessageRequest) => api.put<ApiEnvelope<MessageResponse>>(`/messages/${id}`, data),
  delete: (id: string) => api.delete<ApiEnvelope<MessageResponse>>(`/messages/${id}`),
  addReaction: (id: string, emoji: string) =>
    api.post<ApiEnvelope<MessageReaction[]>>(`/messages/${id}/reactions`, { emoji }),
  removeReaction: (id: string, emoji: string) =>
    api.delete<ApiEnvelope<MessageReaction[]>>(`/messages/${id}/reactions/${encodeURIComponent(emoji)}`),
  getByConversation: (convId: string, params?: PaginationRequest) =>
    api.get<ApiEnvelope<MessageResponse[]>>(`/messages/conversation/${convId}`, { ...params }),
  getPinned: (convId: string) => api.get<ApiEnvelope<MessageResponse | null>>(`/messages/conversation/${convId}/pinned`),
  forward: (id: string, conversationIds: string[]) =>
    api.post<ApiEnvelope<MessageResponse[]>>(`/messages/${id}/forward`, { conversation_ids: conversationIds }),
};

export const pollsApi = {
  vote: (pollId: string, optionIds: string[]) =>
    api.post<ApiEnvelope<PollResponse>>(`/polls/${pollId}/vote`, { option_ids: optionIds }),
  retract: (pollId: string) => api.delete<ApiEnvelope<PollResponse>>(`/polls/${pollId}/vote`),
};

/** Comprueba que la URL sea un servidor EchoChat sin necesitar sesión. */
export const serverApi = {
  ping: () => api.get<ApiEnvelope<{ allow_registration: boolean }>>("/auth/registration-status"),
};
