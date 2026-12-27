import React, { createContext, useState, useCallback, useEffect } from 'react';
import { notificationService } from '../services/appService.js';
import { useSocket } from './SocketContext';

export const NotificationContext = createContext();

const MAX_LOCAL_NOTIFICATIONS = 100;

const getNotificationKey = (notif) => notif?._id ?? notif?.id ?? null;

export const NotificationProvider = ({ children }) => {
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const { subscribe, connected } = useSocket();

  const appendIncomingNotification = useCallback((notification) => {
    if (!notification || typeof notification !== 'object') return;
    const incomingId = getNotificationKey(notification);
    const normalized = incomingId
      ? { ...notification, _id: notification._id ?? incomingId, id: notification.id ?? incomingId }
      : notification;

    let insertedNew = false;
    setNotifications((prev) => {
      if (incomingId && prev.some((n) => getNotificationKey(n) === incomingId)) {
        return prev;
      }
      insertedNew = true;
      return [normalized, ...prev].slice(0, MAX_LOCAL_NOTIFICATIONS);
    });

    if (insertedNew && !normalized.isRead) {
      setUnreadCount((prev) => prev + 1);
    }
  }, []);

  useEffect(() => {
    if (!connected) return;

    const unsubNew = subscribe('notification:new', appendIncomingNotification);
    const unsubAnnouncement = subscribe('notification:announcement', appendIncomingNotification);

    return () => {
      unsubNew?.();
      unsubAnnouncement?.();
    };
  }, [connected, subscribe, appendIncomingNotification]);

  const fetchNotifications = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const response = await notificationService.getNotifications({ page });
      const list = Array.isArray(response?.data)
        ? response.data
        : Array.isArray(response?.notifications)
          ? response.notifications
          : Array.isArray(response)
            ? response
            : [];
      setNotifications(list.slice(0, MAX_LOCAL_NOTIFICATIONS));
      if (typeof response?.unreadCount === 'number') {
        setUnreadCount(response.unreadCount);
      }
      return response;
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const response = await notificationService.getUnreadCount();
      const count = typeof response?.unreadCount === 'number'
        ? response.unreadCount
        : typeof response?.count === 'number'
          ? response.count
          : 0;
      setUnreadCount(count);
    } catch (err) {
      console.debug('Failed to fetch unread count:', err);
    }
  }, []);

  const markAsRead = useCallback(async (notificationId) => {
    try {
      await notificationService.markAsRead(notificationId);
      let wasUnread = false;
      setNotifications((prev) =>
        prev.map((notif) => {
          if (getNotificationKey(notif) === notificationId) {
            if (!notif.isRead) wasUnread = true;
            return { ...notif, isRead: true };
          }
          return notif;
        })
      );
      if (wasUnread) {
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    } catch (err) {
      console.error('Failed to mark notification as read:', err);
    }
  }, []);

  const markAllAsRead = useCallback(async () => {
    try {
      await notificationService.markAllAsRead();
      setNotifications((prev) =>
        prev.map((notif) => ({ ...notif, isRead: true }))
      );
      setUnreadCount(0);
    } catch (err) {
      console.error('Failed to mark all as read:', err);
    }
  }, []);

  const deleteNotification = useCallback(async (notificationId) => {
    try {
      await notificationService.deleteNotification(notificationId);
      let wasUnread = false;
      setNotifications((prev) =>
        prev.filter((notif) => {
          if (getNotificationKey(notif) === notificationId) {
            if (!notif.isRead) wasUnread = true;
            return false;
          }
          return true;
        })
      );
      if (wasUnread) {
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    } catch (err) {
      console.error('Failed to delete notification:', err);
    }
  }, []);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        fetchNotifications,
        fetchUnreadCount,
        markAsRead,
        markAllAsRead,
        deleteNotification,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const context = React.useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within NotificationProvider');
  }
  return context;
};
