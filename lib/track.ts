/**
 * Click tracking, declared on the element rather than wired into handlers.
 *
 * Spread `track(...)` onto any link or button and components/Analytics.tsx
 * reports the click to whichever provider is configured (Umami or Plausible),
 * through one delegated listener on the document. With analytics unset nothing
 * listens and the attributes are inert, so local builds send nothing.
 *
 *   <a href={GITHUB_URL} {...track('social', 'github', 'hero')}>
 *
 * - event:  what happened, kebab-case, the name the dashboard groups by
 *           (`resume-download`, `social`, `project-repo`...).
 * - label:  which one, when the event has several targets (`github`, a project
 *           slug, a section id).
 * - source: where on the page it was clicked (`hero`, `nav`, `contact`...), for
 *           the actions offered in more than one place.
 */
export function track(event: string, label?: string, source?: string) {
  return {
    'data-track': event,
    'data-track-label': label,
    'data-track-source': source,
  };
}
