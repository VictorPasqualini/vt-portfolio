import type { Locale } from './types';

/**
 * Absolute origin the site is served from. Everything that has to be absolute —
 * canonical URLs, hreflang alternates, sitemap entries, Open Graph tags — is
 * built from it.
 *
 * Nothing is deployed yet, so this falls back to a placeholder. Set
 * NEXT_PUBLIC_SITE_URL in the Vercel project settings to the real deployment
 * domain; it is inlined at build time, so changing it needs a rebuild.
 *
 * A variable that exists but holds an empty string counts as unset — that is how
 * hosting dashboards store a variable created without a value, and `??` would
 * happily pass the empty string through to `new URL()` in app/layout.tsx, which
 * throws ERR_INVALID_URL and fails the whole build.
 */
const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();

export const SITE_URL = (configuredSiteUrl || 'https://victorpasqualini.vercel.app').replace(/\/+$/, '');

/** Every locale that gets its own URL. Order matters: the first one is the default. */
export const LOCALES: readonly Locale[] = ['en', 'pt'];

/** BCP 47 tags for hreflang and Open Graph, which want more than the bare language. */
export const LOCALE_TAGS: Record<Locale, string> = { en: 'en-US', pt: 'pt-BR' };

export const CONTACT_EMAIL = 'victor.pasqualini@outlook.com';
export const GITHUB_URL = 'https://github.com/VictorPasqualini';
export const LINKEDIN_URL = 'https://www.linkedin.com/in/victor-pasqualini/';

/**
 * WhatsApp, as the same phone number in two shapes: the one people read, and the
 * one wa.me needs (digits only, country code included — 55 for Brazil).
 */
export const WHATSAPP_NUMBER = '+55 11 99735-6148';
export const WHATSAPP_URL = 'https://wa.me/5511997356148';

/**
 * The MongoDB SI Associate certificate PDF, as issued. It is the same document
 * in both locales, so it lives here instead of being duplicated in content/.
 */
export const MONGODB_CERTIFICATE_URL =
  'https://ti-user-certificates.s3.amazonaws.com/ae62dcd7-abdc-4e90-a570-83eccba49043/86bec6ac-b1ee-4832-8fb9-08ceba5c908e-victor-ramos-pasqualini-4ac01021-586b-4780-ba40-c917289b580f-certificate.pdf';

/**
 * Accredible verification pages, one per credential: the Confluent certification
 * and the dbt and Databricks badges, which are listed as skill badges and link
 * out from there. Every issuer here hosts on Accredible under its own
 * domain, and the pages are client-rendered, so there is nothing to scrape from
 * them — the names and years below live in the content files and have to be
 * kept right by hand. The issue date can still be checked without a browser:
 * Accredible's public `api.accredible.com/v1/credential-net/credentials/<uuid>`
 * returns it as `issued_on`, and its `badge_image` is where the art under
 * public/badges came from.
 */
export const CERTIFICATE_URLS = {
  dbtFundamentals:
    'https://credentials.getdbt.com/6c89520c-6d78-4bdb-81b0-7e1679a53693#acc.Q2w0D3NS',
  databricksFundamentals:
    'https://credentials.databricks.com/5ff71246-0ed0-4f7b-8a36-2275a5cdbd8c#acc.x2DEWwuj',
  databricksDataGovernance:
    'https://credentials.databricks.com/8ac7da9d-77f5-47aa-ad18-66baf4bbc4aa#acc.D18mkpgW',
  databricksGenerativeAi:
    'https://credentials.databricks.com/0d8d8fc4-c6be-4d4c-b0f1-59a962d7f7bc#acc.NELBouU1',
  databricksAzureFoundations:
    'https://credentials.databricks.com/9b8e4378-c327-4880-9229-09262d241e87#acc.ANcZTFOi',
  confluentFlinkEngineer:
    'https://certificates.confluent.io/eb151eb7-e858-4607-a9f5-1d5885f5ef91#acc.C4WIa82H',
} as const;

/**
 * Credly verification pages for the MongoDB skill badges, keyed by the art
 * vendored under public/badges/. Credly's own embed is a fixed-size iframe
 * injected by a third-party script, which neither the static export nor the dark
 * theme get on well with, so the art is served from here and these URLs are only
 * what the badges link out to.
 */
export const CREDLY_BADGE_URLS = {
  mongodbOverview: 'https://www.credly.com/badges/c0c168d2-8a50-4a16-81c1-977c5a6fa12a/public_url',
  mongodbDocumentModel: 'https://www.credly.com/badges/bbd164cc-0e82-45f3-b249-9cfb7d4cd1bd/public_url',
  mongodbClusterReliability: 'https://www.credly.com/badges/43769d0f-9614-4fc5-bbbc-b332bc52a337/public_url',
  mongodbVectorSearch: 'https://www.credly.com/badges/0496fb7c-f638-464a-84f8-ed17a4a4b5fb/public_url',
} as const;

/**
 * AWS Skill Builder course completions from the AI Business Strategist learning
 * plan, listed as skill badges. A completed course gets a PDF certificate and
 * nothing else: no verification page and no badge art. So the PDFs are served
 * from public/certificates, and all seven share one hand-made tile,
 * public/badges/aws-ai-business-strategist.svg.
 */
export const AWS_COURSE_CERTIFICATES = {
  coreAiConcepts: '/certificates/aws-ai-business-strategist/core-ai-concepts-and-terminology.pdf',
  aiSolutionTypes: '/certificates/aws-ai-business-strategist/ai-solution-types-and-enterprise-considerations.pdf',
  generativeAiConcepts: '/certificates/aws-ai-business-strategist/generative-ai-concepts-and-techniques.pdf',
  developAiStrategies: '/certificates/aws-ai-business-strategist/develop-ai-strategies-aligned-with-business-objectives.pdf',
  measureAiBusinessValue: '/certificates/aws-ai-business-strategist/measure-and-demonstrate-ai-business-value.pdf',
  positionAiForAdvantage: '/certificates/aws-ai-business-strategist/position-ai-for-competitive-advantage.pdf',
  responsibleAiPrinciples: '/certificates/aws-ai-business-strategist/responsible-ai-principles-and-dimensions.pdf',
} as const;

export const AWS_BADGE_ART = '/badges/aws-ai-business-strategist.svg';

/**
 * Umami's public, read-only share link for the site's dashboard, shown on the
 * hidden /[locale]/de-olho page. It is public by design (anyone with it can
 * only view), so the live link is the default here and the environment
 * variable only overrides it. See .env.example.
 */
export const ANALYTICS_SHARE_URL =
  process.env.NEXT_PUBLIC_ANALYTICS_SHARE_URL || 'https://cloud.umami.is/share/5eMuH8QT3Nmi4ayq';

/** Path of the analytics page, under each locale. */
export const WATCH_PATH = 'de-olho';

/**
 * The résumé PDF for a locale, under public/resumes. Two places link to it —
 * the hero and the header — and the filenames are not a pattern, so they are
 * resolved here instead of being spelled out at each call site.
 */
export function resumeFor(locale: Locale): string {
  return locale === 'pt'
    ? '/resumes/Curriculo_VictorRamosPasqualini.pdf'
    : '/resumes/Resume_VictorRamosPasqualini.pdf';
}

/** Narrows an unknown route segment to a supported locale, defaulting to English. */
export function resolveLocale(segment: string): Locale {
  return segment === 'pt' ? 'pt' : 'en';
}
