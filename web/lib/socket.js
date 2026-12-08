'use client';
import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { API_URL, getToken } from './api';

// Connects to the realtime server. Staff screens pass staff=true to receive all order events.
// `handlers` is an object like { 'order:new': fn, 'order:updated': fn }.
export function useSocket(handlers, { staff = false, onConnect } = {}) {
  const handlersRef = useRef(handlers);
  const connectRef = useRef(onConnect);
  handlersRef.current = handlers;
  connectRef.current = onConnect;
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const socket = io(API_URL, {
      auth: staff ? { token: getToken() } : {},
      transports: ['websocket', 'polling'],
    });
    socket.on('connect', () => {
      setConnected(true);
      connectRef.current?.(socket);
    });
    socket.on('disconnect', () => setConnected(false));
    socket.onAny((event, ...args) => handlersRef.current?.[event]?.(...args));
    return () => socket.disconnect();
  }, [staff]);

  return connected;
}
