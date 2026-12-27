import { useCallback, useEffect, useRef, useState } from "react";

/** Things on top of the page leave the way they came: `leaving` plays the exit (see
 *  [data-leaving] in globals.css) and only then is `gone` called. */
export function useExit(gone: () => void, ms = 220): [boolean, () => void] {
  const [leaving, setLeaving] = useState(false);
  const fn = useRef(gone);
  fn.current = gone;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const close = useCallback(() => {
    if (timer.current) return;
    setLeaving(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setLeaving(false);
      fn.current();
    }, ms);
  }, [ms]);
  return [leaving, close];
}
