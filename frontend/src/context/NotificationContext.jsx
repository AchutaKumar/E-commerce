import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { authFetch, getAccessToken, isAdminUser, isAuthenticated, isSellerOnlyUser } from '../utils/auth';
import { apiUrl } from '../utils/api';
import { useToast } from './ToastContext';

const NotificationContext = createContext(null);

export const NotificationProvider = ({ children }) => {
  const { showToast } = useToast();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const knownIdsRef = useRef(new Set());
  const initializedRef = useRef(false);

  const refreshNotifications = useCallback(
    async ({ announceNew = true } = {}) => {
      if (!isAuthenticated() || isSellerOnlyUser() || isAdminUser()) {
        setNotifications([]);
        setUnreadCount(0);
        knownIdsRef.current = new Set();
        initializedRef.current = false;
        return;
      }

      try {
        const res = await authFetch(apiUrl('/api/notifications/'));
        if (!res.ok) return;
        const data = await res.json();
        const list = Array.isArray(data.notifications) ? data.notifications : [];
        const nextUnread = typeof data.unread_count === 'number' ? data.unread_count : 0;

        if (initializedRef.current && announceNew) {
          const freshUnread = list.filter(
            (n) => !n.is_read && !knownIdsRef.current.has(n.id)
          );
          freshUnread.slice(0, 2).forEach((n) => {
            const toastType =
              n.status === 'delivered'
                ? 'success'
                : n.status === 'cancelled'
                ? 'warning'
                : 'info';
            showToast(`${n.title} — ${n.message}`, toastType, 5200);
          });
        }

        knownIdsRef.current = new Set(list.map((n) => n.id));
        initializedRef.current = true;
        setNotifications(list);
        setUnreadCount(nextUnread);
      } catch {
        // Ignore transient network errors
      }
    },
    [showToast]
  );

  const token = getAccessToken();

  useEffect(() => {
    let active = true;

    const load = async () => {
      if (!isAuthenticated() || isSellerOnlyUser() || isAdminUser()) {
        setNotifications([]);
        setUnreadCount(0);
        knownIdsRef.current = new Set();
        initializedRef.current = false;
        return;
      }
      setLoading(true);
      await refreshNotifications({ announceNew: false });
      if (active) setLoading(false);
    };

    load();

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible' && isAuthenticated()) {
        refreshNotifications({ announceNew: true });
      }
    }, 15000);

    const handleFocus = () => {
      if (isAuthenticated()) {
        refreshNotifications({ announceNew: true });
      }
    };

    window.addEventListener('focus', handleFocus);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [token, refreshNotifications]);

  const markAsRead = useCallback(async (notificationId) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
    try {
      const res = await authFetch(apiUrl('/api/notifications/read/'), {
        method: 'POST',
        body: JSON.stringify({ notification_id: notificationId }),
      });
      if (res.ok) {
        const data = await res.json();
        setUnreadCount(data.unread_count ?? 0);
      }
    } catch {
      // ignore
    }
  }, []);

  const markOrderRead = useCallback(async (orderId) => {
    setNotifications((prev) =>
      prev.map((n) => (Number(n.order_id) === Number(orderId) ? { ...n, is_read: true } : n))
    );
    try {
      const res = await authFetch(apiUrl('/api/notifications/read/'), {
        method: 'POST',
        body: JSON.stringify({ order_id: orderId }),
      });
      if (res.ok) {
        const data = await res.json();
        setUnreadCount(data.unread_count ?? 0);
      }
    } catch {
      // ignore
    }
  }, []);

  const markAllRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    try {
      await authFetch(apiUrl('/api/notifications/read/'), {
        method: 'POST',
        body: JSON.stringify({}),
      });
    } catch {
      // ignore
    }
  }, []);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        refreshNotifications,
        markAsRead,
        markOrderRead,
        markAllRead,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    return {
      notifications: [],
      unreadCount: 0,
      loading: false,
      refreshNotifications: async () => {},
      markAsRead: async () => {},
      markOrderRead: async () => {},
      markAllRead: async () => {},
    };
  }
  return ctx;
};
