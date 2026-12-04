'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '@/features/client/api';
import { compareSeq, computeBackoffMs, maxSeq } from './client-state';
import {
  USER_EVENT_TYPES,
  type AnyUserEventDTO,
  type EventPageDTO,
} from './contracts';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'polling' | 'offline';

const MAX_SSE_FAILURES_BEFORE_POLL = 3;
const POLL_FALLBACK_INTERVAL_MS = 4000;
const SSE_RECOVERY_INTERVAL_MS = 30000;

export type UseEventStreamOptions = {
  enabled?: boolean;
  initialCursor?: string;
  onEvent: (event: AnyUserEventDTO) => void;
  onReset: () => void;
};

export function useEventStream({
  enabled = true,
  initialCursor = '0',
  onEvent,
  onReset,
}: UseEventStreamOptions) {
  const [connectionState, setConnectionState] = useState<ConnectionState>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'connecting',
  );
  const [reconnectTick, setReconnectTick] = useState(0);

  const cursorRef = useRef<string>(initialCursor);
  const seenSeqsRef = useRef<Set<string>>(new Set());
  const onEventRef = useRef(onEvent);
  const onResetRef = useRef(onReset);

  useEffect(() => {
    onEventRef.current = onEvent;
    onResetRef.current = onReset;
  }, [onEvent, onReset]);

  useEffect(() => {
    if (compareSeq(initialCursor, cursorRef.current) > 0) {
      cursorRef.current = initialCursor;
    }
  }, [initialCursor]);

  const reconnectNow = useCallback(() => {
    setReconnectTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    if (!enabled) return;

    let disposed = false;
    let source: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let pollTimer: ReturnType<typeof setInterval> | undefined;
    let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
    let consecutiveErrors = 0;

    const clearTimers = () => {
      if (reconnectTimer !== undefined) {
        clearTimeout(reconnectTimer);
        reconnectTimer = undefined;
      }
      if (pollTimer !== undefined) {
        clearInterval(pollTimer);
        pollTimer = undefined;
      }
      if (recoveryTimer !== undefined) {
        clearTimeout(recoveryTimer);
        recoveryTimer = undefined;
      }
    };

    const closeSource = () => {
      if (source) {
        source.close();
        source = null;
      }
    };

    const deliver = (event: AnyUserEventDTO) => {
      if (disposed) return;
      if (seenSeqsRef.current.has(event.seq)) return;
      if (compareSeq(event.seq, cursorRef.current) <= 0) return;

      seenSeqsRef.current.add(event.seq);
      if (seenSeqsRef.current.size > 1000) {
        seenSeqsRef.current.clear();
        seenSeqsRef.current.add(event.seq);
      }
      cursorRef.current = maxSeq(cursorRef.current, event.seq);
      onEventRef.current(event);
    };

    const pollOnce = async () => {
      if (disposed) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setConnectionState('offline');
        return;
      }
      try {
        const page = await request<EventPageDTO>(
          `/api/events?after=${encodeURIComponent(cursorRef.current)}`,
        );
        if (disposed) return;
        if (page.reset) {
          cursorRef.current = page.lastSeq;
          seenSeqsRef.current.clear();
          onResetRef.current();
          return;
        }
        for (const item of page.items) {
          deliver(item);
        }
        cursorRef.current = maxSeq(cursorRef.current, page.lastSeq);
      } catch {
        if (!disposed && typeof navigator !== 'undefined' && !navigator.onLine) {
          setConnectionState('offline');
        }
      }
    };

    const startPollingFallback = () => {
      closeSource();
      clearTimers();
      setConnectionState('polling');
      void pollOnce();
      pollTimer = setInterval(() => {
        void pollOnce();
      }, POLL_FALLBACK_INTERVAL_MS);
      recoveryTimer = setTimeout(() => {
        if (!disposed) {
          consecutiveErrors = 0;
          connect();
        }
      }, SSE_RECOVERY_INTERVAL_MS);
    };

    const handleStreamMessage = (raw: MessageEvent) => {
      if (disposed || typeof raw.data !== 'string') return;
      try {
        const parsed = JSON.parse(raw.data) as AnyUserEventDTO;
        if (parsed && typeof parsed.seq === 'string' && typeof parsed.type === 'string') {
          deliver(parsed);
        }
      } catch {
        // Ignore malformed frames.
      }
    };

    const connect = () => {
      if (disposed) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        closeSource();
        clearTimers();
        setConnectionState('offline');
        return;
      }
      if (typeof EventSource === 'undefined') {
        startPollingFallback();
        return;
      }

      closeSource();
      clearTimers();

      const streamUrl = `/api/events/stream?after=${encodeURIComponent(cursorRef.current)}`;
      const es = new EventSource(streamUrl);
      source = es;

      es.onopen = () => {
        if (disposed || source !== es) return;
        const hadErrors = consecutiveErrors > 0;
        consecutiveErrors = 0;
        setConnectionState('live');
        if (hadErrors) {
          onResetRef.current();
        }
      };

      es.onmessage = handleStreamMessage;
      for (const eventType of USER_EVENT_TYPES) {
        es.addEventListener(eventType, handleStreamMessage as EventListener);
      }

      es.addEventListener('reset', (raw) => {
        if (disposed || source !== es) return;
        const msg = raw as MessageEvent;
        try {
          const data = JSON.parse(String(msg.data)) as { lastSeq?: string };
          cursorRef.current = data.lastSeq ?? '0';
        } catch {
          cursorRef.current = '0';
        }
        seenSeqsRef.current.clear();
        onResetRef.current();
      });

      es.onerror = () => {
        if (disposed || source !== es) return;
        closeSource();

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          clearTimers();
          setConnectionState('offline');
          return;
        }

        consecutiveErrors += 1;
        if (consecutiveErrors > MAX_SSE_FAILURES_BEFORE_POLL) {
          startPollingFallback();
          return;
        }

        setConnectionState('reconnecting');
        const delayMs = computeBackoffMs(consecutiveErrors);
        reconnectTimer = setTimeout(() => {
          connect();
        }, delayMs);
      };
    };

    const handleOnline = () => {
      if (disposed) return;
      consecutiveErrors = 0;
      setConnectionState('connecting');
      onResetRef.current();
      connect();
    };

    const handleOffline = () => {
      if (disposed) return;
      closeSource();
      clearTimers();
      setConnectionState('offline');
    };

    const startTimer = setTimeout(() => {
      connect();
    }, 0);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      disposed = true;
      clearTimeout(startTimer);
      closeSource();
      clearTimers();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [enabled, reconnectTick]);

  return { connectionState, reconnectNow };
}
