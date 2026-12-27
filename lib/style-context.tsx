'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';

/** `normal` is the site as designed; `letters` is the same page drawn in characters. */
export type Style = 'normal' | 'letters';

const STORAGE_KEY = 'vt-portfolio-style';

interface StyleContextValue {
  style: Style;
  /** @param from where on screen the change spreads from, usually the button. */
  toggleStyle: (from: { x: number; y: number }) => void;
}

const StyleContext = createContext<StyleContextValue | null>(null);

// Only fetched by visitors who turn the letters on.
const LetterStyle = dynamic(() => import('@/components/LetterStyle'), { ssr: false });

export function StyleProvider({ children }: { children: ReactNode }) {
  const [style, setStyle] = useState<Style>('normal');
  const busy = useRef(false);
  /** Resolved by LetterStyle once the first screen is drawn. */
  const drawn = useRef<() => void>(() => {});

  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === 'letters') setStyle('letters');
    } catch {
      // localStorage unavailable, keep default
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.style = style;
  }, [style]);

  const onReady = useCallback(() => drawn.current(), []);

  const value = useMemo<StyleContextValue>(() => {
    const next: Style = style === 'letters' ? 'normal' : 'letters';

    const swap = () =>
      new Promise<void>((done) => {
        drawn.current = done;
        setStyle(next);
        // Going back needs nothing drawn, only a moment for the page to settle.
        if (next === 'normal') setTimeout(done, 60);
      });

    return {
      style,
      toggleStyle: async (from) => {
        if (busy.current) return;
        busy.current = true;
        try {
          window.localStorage.setItem(STORAGE_KEY, next);
        } catch {
          // ignore write failures (private mode, etc.)
        }
        try {
          if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setStyle(next);
          } else {
            const { sweep } = await import('./letters/transition');
            await sweep(from, swap);
          }
        } finally {
          busy.current = false;
        }
      },
    };
  }, [style]);

  return (
    <StyleContext.Provider value={value}>
      {children}
      {style === 'letters' && <LetterStyle onReady={onReady} />}
    </StyleContext.Provider>
  );
}

export function useStyle() {
  const ctx = useContext(StyleContext);
  if (!ctx) throw new Error('useStyle must be used within StyleProvider');
  return ctx;
}
