import { useCallback, useRef } from "react";

/** The same function forever, always running the newest version of `fn`: lets a heavy
 *  child skip renders that only brought it new callbacks. */
export function useStable<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  ref.current = fn;
  return useCallback((...args: A) => ref.current(...args), []);
}
