import { useCallback, useEffect, useRef, useState, type TransitionEvent } from 'react';

export function useToast() {
  const [message, setMessage] = useState('');
  const [visible, setVisible] = useState(false);
  const shown = useRef(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cleanupTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const clearContent = useCallback(() => {
    if (shown.current) return;
    clearTimeout(cleanupTimer.current);
    setMessage('');
  }, []);

  const notify = useCallback((value: string) => {
    clearTimeout(hideTimer.current);
    clearTimeout(cleanupTimer.current);
    shown.current = true;
    setMessage(value);
    setVisible(true);
    hideTimer.current = setTimeout(() => {
      shown.current = false;
      setVisible(false);
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) clearContent();
      // Keep the content if transitionend is missed, then release it after the exit.
      else cleanupTimer.current = setTimeout(clearContent, 300);
    }, 2200);
  }, [clearContent]);

  useEffect(() => () => {
    clearTimeout(hideTimer.current);
    clearTimeout(cleanupTimer.current);
  }, []);

  const onTransitionEnd = useCallback((event: TransitionEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget && event.propertyName === 'opacity') clearContent();
  }, [clearContent]);

  return { message, visible, notify, onTransitionEnd };
}
