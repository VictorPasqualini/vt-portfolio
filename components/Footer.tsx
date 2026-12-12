'use client';

import { useLocale } from '@/lib/i18n-context';
import { ANALYTICS_SHARE_URL, WATCH_PATH } from '@/lib/site';
import { track } from '@/lib/track';

export default function Footer({ wide = false }: { wide?: boolean }) {
  const { t, locale } = useLocale();
  const year = new Date().getFullYear();

  return (
    <footer className="footer-band border-t border-white/10 py-7">
      <div
        className={`mx-auto flex items-baseline justify-between gap-4 ${wide ? 'max-w-wide' : 'max-w-content'} px-6 font-mono text-[11px] uppercase tracking-[0.14em]`}
      >
        <span>
          {t.meta.name} · © {year}. {t.footer.rights}
        </span>
        {/* Hidden on purpose: lowercase, faint and last on the page, it is for
            whoever already knows it is there. Only drawn when a dashboard is
            configured, so it never leads to an empty page. */}
        {ANALYTICS_SHARE_URL && (
          <a
            href={`/${locale}/${WATCH_PATH}`}
            {...track('watch-open')}
            className="shrink-0 normal-case tracking-normal opacity-30 transition-opacity hover:opacity-100"
          >
            {t.footer.watch}
          </a>
        )}
      </div>
    </footer>
  );
}
