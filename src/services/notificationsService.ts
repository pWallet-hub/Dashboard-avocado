import apiClient, { extractData } from './apiClient';
import type { Pagination } from './farmsService';

/** ISO 8601 timestamp as sent by the API. */
type Timestamp = string;

export type NotificationType = 'info' | 'success' | 'warning' | 'error' | 'order' | 'system';
export type RelatedEntityType = 'order' | 'service_request' | 'product' | 'system' | 'iot_device' | 'iot_gateway';

/** Types mirror dash-api src/routes/notifications.ts and the Notification model. */
export interface Notification {
  id: string;
  recipient_id: string;
  type: NotificationType;
  title: string;
  message: string;
  related_entity_id: string | null;
  related_entity_type: RelatedEntityType | null;
  is_read: boolean;
  email_sent: boolean;
  email_sent_at: Timestamp | null;
  email_error: string | null;
  sms_sent: boolean;
  sms_sent_at: Timestamp | null;
  sms_error: string | null;
  created_at: Timestamp;
}

/** The whole envelope of GET /notifications, so callers can read meta. */
export interface NotificationList {
  success: boolean;
  data: Notification[];
  message?: string;
  meta?: { pagination?: Pagination; unreadCount?: number; timestamp?: string; version?: string };
}

/** Admin: notify one user. `userId` / `body` are accepted as aliases. */
export interface NotificationInput {
  recipient_id?: string;
  userId?: string;
  title?: string;
  message?: string;
  body?: string;
  type?: NotificationType;
}

/**
 * Notifications Service
 * Implements endpoints from API documentation:
 * Base Path: /notifications
 * - GET    /notifications                List notifications (Private)
 * - GET    /notifications/unread-count   Get unread count (Private)
 * - GET    /notifications/:id            Get notification by ID (Private)
 * - PUT    /notifications/:id/read       Mark a notification as read (Private)
 * - PUT    /notifications/read-all       Mark all notifications as read (Private)
 * - DELETE /notifications/:id            Delete a notification (Private)
 * - POST   /notifications                Create notification (Admin)
 */

// List notifications with pagination
export async function listNotifications(options: { page?: number; limit?: number } = {}): Promise<NotificationList> {
  const params: { page?: number; limit?: number } = {};
  if (options.page) params.page = options.page;
  if (options.limit) params.limit = options.limit;

  const response = await apiClient.get('/notifications', { params });
  // Some endpoints return { success, data, meta }, preserve meta if present
  return response.data?.success ? response.data : { success: true, data: extractData<Notification[]>(response) };
}

// Get a single notification by ID
export async function getNotification(notificationId: string): Promise<Notification> {
  if (!notificationId) throw new Error('Notification ID is required');
  const response = await apiClient.get(`/notifications/${notificationId}`);
  return extractData<Notification>(response);
}

// Get unread notifications count
export async function getUnreadCount(): Promise<{ count: number }> {
  const response = await apiClient.get('/notifications/unread-count');
  // API returns { success, data: { count } }
  return extractData<{ count: number }>(response);
}

// Mark a single notification as read
export async function markAsRead(notificationId: string): Promise<Notification> {
  if (!notificationId) throw new Error('Notification ID is required');
  const response = await apiClient.put(`/notifications/${notificationId}/read`);
  return extractData<Notification>(response);
}

// Mark all notifications as read
export async function markAllAsRead(): Promise<null> {
  const response = await apiClient.put('/notifications/read-all');
  return extractData<null>(response);
}

// Delete a notification
export async function deleteNotification(notificationId: string): Promise<null> {
  if (!notificationId) throw new Error('Notification ID is required');
  const response = await apiClient.delete(`/notifications/${notificationId}`);
  return extractData<null>(response);
}

// Admin: Create a notification for a user
// Payload: { recipient_id, title, message, type? }
export async function createNotification(notificationData: NotificationInput): Promise<Notification> {
  if (!notificationData || typeof notificationData !== 'object') {
    throw new Error('Valid notification data is required');
  }

  const payload = {
    recipient_id: notificationData.recipient_id || notificationData.userId,
    title: notificationData.title,
    message: notificationData.message || notificationData.body,
    type: notificationData.type,
  };

  if (!payload.recipient_id) throw new Error('recipient_id is required');
  if (!payload.title) throw new Error('title is required');
  if (!payload.message) throw new Error('message is required');

  const response = await apiClient.post('/notifications', payload);
  return extractData<Notification>(response);
}

export default {
  listNotifications,
  getNotification,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  createNotification,
};
