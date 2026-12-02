import { useCallback, useRef } from 'react';

/**
 * A slow earlier answer must never overwrite a newer one (X1). Call the returned `begin()` when a request starts;
 * it gives back `isCurrent()`, which stays true only while no later request has started. An answer whose
 * `isCurrent()` is false is ignored.
 */
export function latestRequestCounter(): () => () => boolean {
  let latest = 0;
  return () => {
    latest += 1;
    const mine = latest;
    return () => latest === mine;
  };
}

/** The same counter, kept for the life of a screen. */
export function useLatestRequest(): () => () => boolean {
  const counter = useRef<(() => () => boolean) | null>(null);
  if (counter.current === null) counter.current = latestRequestCounter();
  return useCallback(() => counter.current!(), []);
}
