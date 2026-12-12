'use client';

import { useEffect } from 'react';

declare global {
  interface Window {
    umami?: { track: (event: string, data?: Record<string, string>) => void };
    plausible?: (event: string, options?: { props?: Record<string, string> }) => void;
  }
}

/**
 * Reports clicks on elements marked with `track()` (lib/track.ts) to the
 * analytics provider: one listener on the document instead of a handler on
 * every link, so a tracked element only has to carry its data attributes.
 *
 * Mounted by components/Analytics.tsx, and only when a provider is configured.
 * Runs in the capture phase so it sees the click before a link navigates away;
 * the providers send with `keepalive`/`sendBeacon`, so the event survives the
 * page unloading after a same-tab link.
 */
export default function ClickTracker() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-track]') : null;
      if (!target) return;

      const { track: name, trackLabel: label, trackSource: source } = target.dataset;
      if (!name) return;

      // The locale is the first path segment (/pt, /en/projects/...); <html lang>
      // is a static default shared by both, so it cannot be read from there.
      const props: Record<string, string> = { locale: window.location.pathname.split('/')[1] || 'en' };
      if (label) props.label = label;
      if (source) props.source = source;

      if (window.umami) window.umami.track(name, props);
      else if (window.plausible) window.plausible(name, { props });
    };

    document.addEventListener('click', onClick, { capture: true });
    return () => document.removeEventListener('click', onClick, { capture: true });
  }, []);

  return null;
}
