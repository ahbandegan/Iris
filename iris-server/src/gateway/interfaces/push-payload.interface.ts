import type { NotificationPriority } from '@prisma/client';

export interface PushMessagePayload {
  messageId: string;
  notificationId: string;
  title: string;
  body: string;
  payload: unknown;
  priority: NotificationPriority;
  timestamp: string;
}

export interface AckMessagePayload {
  messageId: string;
}

export interface AckResponse {
  acknowledged: boolean;
  messageId?: string;
  error?: string;
}
