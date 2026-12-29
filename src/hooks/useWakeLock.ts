import { useEffect, useRef } from 'react';

/**
 * Requests a Screen Wake Lock while `active` is true so mobile devices
 * do not turn off the screen during music sync, playlists, sunrise, or timers.
 * Gracefully does nothing if unsupported or denied.
 */
export function useWakeLock(active: boolean): void {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    const wakeLockApi = typeof navigator !== 'undefined' ? navigator.wakeLock : undefined;
    if (!wakeLockApi?.request) return;

    let cancelled = false;

    const release = async () => {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current && !current.released) {
        try {
          await current.release();
        } catch {
          // ignore release failures
        }
      }
    };

    const acquire = async () => {
      if (cancelled || !active || document.hidden) return;
      if (sentinelRef.current && !sentinelRef.current.released) return;
      try {
        const sentinel = await wakeLockApi.request('screen');
        if (cancelled || !active) {
          await sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
        sentinel.addEventListener('release', () => {
          if (sentinelRef.current === sentinel) sentinelRef.current = null;
        });
      } catch {
        // user/browser rejected wake lock or low battery mode
      }
    };

    if (active) {
      void acquire();
    } else {
      void release();
    }

    const handleVisibility = () => {
      if (!document.hidden && active) {
        void acquire();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      void release();
    };
  }, [active]);
}
