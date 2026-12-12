import type { Metadata } from 'next';
import WatchView from '@/components/WatchView';
import { en } from '@/content/en';
import { pt } from '@/content/pt';
import { LocaleProvider } from '@/lib/i18n-context';
import { LOCALES, resolveLocale } from '@/lib/site';
import type { Locale, SiteContent } from '@/lib/types';

const DICTIONARIES: Record<Locale, SiteContent> = { en, pt };

function titleFor(locale: Locale) {
  return `${DICTIONARIES[locale].watch.title} · ${DICTIONARIES[locale].meta.name}`;
}

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

/** A hidden page: kept out of search results and out of the sitemap. */
export function generateMetadata({ params }: { params: { locale: string } }): Metadata {
  return {
    title: titleFor(resolveLocale(params.locale)),
    robots: { index: false, follow: false },
  };
}

export default function WatchPage({ params }: { params: { locale: string } }) {
  const locale = resolveLocale(params.locale);

  return (
    <LocaleProvider initialLocale={locale} titles={{ en: titleFor('en'), pt: titleFor('pt') }}>
      <WatchView />
    </LocaleProvider>
  );
}
