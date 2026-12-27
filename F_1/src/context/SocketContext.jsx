
import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { useAuth } from './AuthContext';
import { getAccessToken } from '../utils/tokenStore.js';

export const SocketContext = createContext(null);

const getSocketUrl = () => {
  if (import.meta.env.VITE_SOCKET_URL) return import.meta.env.VITE_SOCKET_URL;
  if (import.meta.env.VITE_API_DIRECT_URL) return import.meta.env.VITE_API_DIRECT_URL.replace(/\/api\/?$/, '');
  if (import.meta.env.VITE_API_BASE_URL && !import.meta.env.VITE_API_BASE_URL.startsWith('/')) {
    return import.meta.env.VITE_API_BASE_URL.replace(/\/api\/?$/, '');
  }
  return typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5000';
};

const SOCKET_URL = getSocketUrl();

export const SocketProvider = ({ children }) => {
  const { user, isAuthenticated } = useAuth();
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState(new Set());
  const [typingUsers, setTypingUsers] = useState({});

  const listenersRef = useRef({});

  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      
      setConnected(false);
      setOnlineUsers(new Set());
      setTypingUsers({});
      return;
    }

    let isMounted = true;
    let socket = null;

    const initSocket = async () => {
      const token = getAccessToken();
      if (!token) return;

      const { io } = await import('socket.io-client');
      if (!isMounted) return;

      socket = io(SOCKET_URL, {
        auth: { token, role: user.role },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 10000,
      });

      socketRef.current = socket;

      socket.on('connect', () => {
        setConnected(true);
      });

      socket.on('disconnect', () => {
        setConnected(false);
        setTypingUsers({});
      });

      socket.on('user:online', (payload) => {
        if (!payload?.userId) return;
        setOnlineUsers((prev) => {
          if (prev.has(payload.userId)) return prev;
          const next = new Set(prev);
          next.add(payload.userId);
          return next;
        });
      });

      socket.on('user:offline', (payload) => {
        if (!payload?.userId) return;
        setOnlineUsers((prev) => {
          if (!prev.has(payload.userId)) return prev;
          const next = new Set(prev);
          next.delete(payload.userId);
          return next;
        });
      });

      socket.on('typing:start', (payload) => {
        if (!payload?.conversationId || !payload?.userId) return;
        setTypingUsers((prev) => ({ ...prev, [payload.conversationId]: payload.userId }));
      });

      socket.on('typing:stop', (payload) => {
        if (!payload?.conversationId) return;
        setTypingUsers((prev) => {
          if (!(payload.conversationId in prev)) return prev;
          const next = { ...prev };
          delete next[payload.conversationId];
          return next;
        });
      });

      socket.on('connect_error', (error) => {
        console.error('Socket connection error:', error.message);
      });
    };

    initSocket();

    return () => {
      isMounted = false;
      if (socket) {
        socket.disconnect();
      } else if (socketRef.current) {
        socketRef.current.disconnect();
      }
      socketRef.current = null;
      setConnected(false);
    };
  }, [isAuthenticated, user?.id, user?.role]);

  const subscribe = useCallback((event, handler) => {
    if (!socketRef.current) return () => {};

    socketRef.current.on(event, handler);

    if (!listenersRef.current[event]) {
      listenersRef.current[event] = [];
    }
    listenersRef.current[event].push(handler);

    return () => {
      socketRef.current?.off(event, handler);
      if (listenersRef.current[event]) {
        listenersRef.current[event] = listenersRef.current[event].filter((h) => h !== handler);
      }
    };
  }, []);

  const joinOrder = useCallback((orderId) => {
    socketRef.current?.emit('join:order', orderId);
  }, []);

  const leaveOrder = useCallback((orderId) => {
    socketRef.current?.emit('leave:order', orderId);
  }, []);

  const joinConversation = useCallback((conversationId) => {
    socketRef.current?.emit('join:conversation', conversationId);
  }, []);

  const leaveConversation = useCallback((conversationId) => {
    socketRef.current?.emit('leave:conversation', conversationId);
  }, []);

  const sendTypingStart = useCallback((conversationId, receiverId) => {
    socketRef.current?.emit('typing:start', { conversationId, receiverId });
  }, []);

  const sendTypingStop = useCallback((conversationId, receiverId) => {
    socketRef.current?.emit('typing:stop', { conversationId, receiverId });
  }, []);

  const isUserOnline = useCallback(
    (userId) => onlineUsers.has(userId),
    [onlineUsers]
  );

  const isTyping = useCallback(
    (conversationId) => !!typingUsers[conversationId],
    [typingUsers]
  );

  const value = {
    socket: socketRef,
    connected,
    onlineUsers,
    typingUsers,
    subscribe,
    joinOrder,
    leaveOrder,
    joinConversation,
    leaveConversation,
    sendTypingStart,
    sendTypingStop,
    isUserOnline,
    isTyping,
  };

  return (
    <SocketContext.Provider value={value}>
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
};

export default SocketContext;