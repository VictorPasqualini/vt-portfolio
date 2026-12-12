'use client';

import { useLocale } from '@/lib/i18n-context';
import { ArrowLeftIcon, ExternalLinkIcon } from '@/lib/icons';
import { ANALYTICS_SHARE_URL } from '@/lib/site';
import Footer from './Footer';
import Nav from './Nav';

/**
 * The analytics page behind the footer's "de olho 👀" link: Umami's public
 * share dashboard in an iframe, under the site's own header. Umami Cloud sends
 * `frame-ancestors *`, so the dashboard can be embedded; the link above it
 * opens the same dashboard on Umami in case a browser still refuses the frame.
 */
export default function WatchView() {
  const { locale, t } = useLocale();

  return (
    <>
      <Nav onHome={false} wide />
      <main className="mx-auto max-w-wide px-6 pb-16">
        <a
          href={`/${locale}`}
          className="inline-flex items-center gap-2 py-6 font-mono text-xs uppercase tracking-[0.14em] text-fg-3 transition-colors hover:text-fg"
        >
          <ArrowLeftIcon className="h-3.5 w-3.5" />
          {t.meta.shortName}
        </a>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-4xl font-semibold tracking-[-0.02em] sm:text-5xl">{t.watch.title}</h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-fg-2">{t.watch.intro}</p>
          </div>
          {ANALYTICS_SHARE_URL && (
            <a
              href={ANALYTICS_SHARE_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-full border border-line/20 px-4 py-2 text-sm text-fg-2 transition-colors hover:border-fg hover:text-fg"
            >
              <ExternalLinkIcon className="h-4 w-4" />
              {t.watch.open}
            </a>
          )}
        </div>

        {ANALYTICS_SHARE_URL ? (
          <iframe
            src={ANALYTICS_SHARE_URL}
            title={t.watch.title}
            loading="lazy"
            className="mt-8 h-[calc(100svh-12rem)] min-h-[40rem] w-full rounded-card border border-line/10 bg-white"
          />
        ) : (
          <p className="mt-8 rounded-card border border-line/10 p-6 text-sm text-fg-3">{t.watch.unset}</p>
        )}
      </main>
      <Footer wide />
    </>
  );
}
