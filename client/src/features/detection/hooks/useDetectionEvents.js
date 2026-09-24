import { useEffect, useRef } from 'react';
import { websocketUrl } from '../../../shared/config/api';

export function useDetectionEvents(project, handlers) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!project) return undefined;
    let socket;
    const timer = setTimeout(() => {
      socket = new WebSocket(websocketUrl());
      socket.onmessage = (event) => {
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        if (message.project && message.project !== project) return;
        if (message.type === 'model_detection_progress') handlersRef.current.onProgress?.(message);
        if (message.type === 'model_detection') handlersRef.current.onStatus?.(message);
      };
    }, 0);

    return () => {
      clearTimeout(timer);
      if (!socket) return;
      socket.onmessage = null;
      socket.onclose = null;
      if (socket.readyState !== WebSocket.CLOSED) socket.close();
    };
  }, [project]);
}
