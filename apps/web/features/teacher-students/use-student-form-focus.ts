import { useLayoutEffect, useRef } from 'react';

export function useStudentFormFocus(mode: 'list' | 'single' | 'bulk') {
  const previous = useRef(mode);
  const single = useRef<HTMLButtonElement>(null);
  const bulk = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = mode;
    if (last === mode) return;
    if (mode === 'list') {
      (last === 'single' ? single : bulk).current?.focus();
    } else {
      main.current?.querySelector('h1')?.focus();
    }
  }, [mode]);
  return { single, bulk, main };
}
