import { useCallback, useEffect, useRef, useState } from 'react';
import { chapters, fadeOutMs } from '../story';

// Suspend narrative time while the page is hidden.
export function useStoryPlayer(paused: boolean) {
  const [chapter, setChapter] = useState(0);
  const [started, setStarted] = useState(false);
  const [pending, setPending] = useState<number | null>(null);
  const [elapsedMs, setElapsed] = useState(0);
  const [screenKey, setScreenKey] = useState(0);
  const clock = useRef(0);
  const goTo = useCallback((index: number) => {
    if (index >= 0 && index < chapters.length) setPending(index);
  }, []);
  const begin = useCallback(() => {
    setStarted(true);
  }, []);

  useEffect(() => {
    if (paused || pending === null) return;
    const timeout = window.setTimeout(() => {
      clock.current = 0;
      setElapsed(0);
      setChapter(pending);
      setScreenKey(k => k + 1);
      setPending(null);
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 80 : fadeOutMs);
    return () => clearTimeout(timeout);
  }, [pending, paused]);

  useEffect(() => {
    if (!started || paused || pending !== null) return;
    let previous = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      clock.current = Math.min(chapters[chapter].durationMs, clock.current + now - previous);
      previous = now;
      setElapsed(clock.current);
      if (clock.current >= chapters[chapter].durationMs) {
        clearInterval(interval);
        if (chapters[chapter].id !== 'movie' && chapter < chapters.length - 1) goTo(chapter + 1);
      }
    }, 90);
    return () => clearInterval(interval);
  }, [chapter, started, paused, pending, goTo, screenKey]);

  return {chapter, started, paused, pending, screenKey, elapsedMs, begin, goTo};
}
