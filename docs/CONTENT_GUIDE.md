# Content guide

How to update the site whenever the resume, experience, or project list changes.

## Resume changed (new job, updated summary, new certification, etc.)

1. The résumés are generated, not exported from Word: the sources are `resumes/src/resume-en.html` and `resumes/src/curriculo-pt.html`, sharing `resumes/src/resume.css` (A4, Cambria, black only). Edit both, then run `npm run resume`. It prints each PDF with a headless Edge or Chrome (`CHROME_PATH` overrides the lookup), writes a dated copy into `resumes/` (`Resume_VictorRamosPasqualini_<mon>_<year>.pdf`, `Curriculo_VictorRamosPasqualini_<mês>_<ano>.pdf`) and copies it over the two undated files in `public/resumes/`. Those served filenames are referenced through `resumeFor()` in `lib/site.ts`, so overwriting them keeps the download links, and the name the visitor's browser saves, working with no code change. To review before replacing anything, use `npm run resume -- --out <dir>`, which writes only into `<dir>`. The script prints the page count: the résumé must stay on one page, so trim copy until it does. Close the PDFs in any viewer first; a locked file makes the script stop with an error.
2. Update **both** `content/en.ts` and `content/pt.ts` — they are independent objects, not translations generated from one another, so nothing keeps them in sync automatically. Update:
   - `hero.summary` — the top summary paragraph.
   - `experience[]` — add new entries at the top (array order = display order, newest first). Each entry: `period`, `role`, `company`, `description`, `stack[]`.
   - `education[]` if applicable, and `certifications[]` — each entry is `{ name, year, icon?, url? }`. `icon` points at a vendored logo in `public/icons`; `url` is the issuer's certificate link and is what makes the entry clickable. Certificate URLs are shared by both locales, so they live in `lib/site.ts` and are imported.
   - `badges[]` for skill badges (Credly and friends), which render under their own heading — each entry is `{ issuer, name, year, art, url }`, all required. The page folds consecutive entries with the same `issuer` into one card (a stack of their art, the count and the years, opening into the list), so keep an issuer's badges together; an issuer with a single badge gets a card that links straight to it. Use the issuer's short name (`MongoDB`, `dbt Labs`, `Databricks`, `AWS Skill Builder`), since it is the card's title. Don't use the Credly `<div data-share-badge-id>` embed: it injects a third-party script that renders a fixed-size white iframe, which the static export and the dark theme both dislike. Instead save the art to `public/badges/` from `https://images.credly.com/size/340x340/images/<image-id>/blob` (the `<image-id>` is in the badge's public page), and add the verification URL — `https://www.credly.com/badges/<badge-id>/public_url` — to `CREDLY_BADGE_URLS` in `lib/site.ts`. Title the badge the way its own art titles it, not by the long official credential name; the full name is one click away. Badge names are the same string in both locales — the art and the issuer's page are in English, so a translated caption would be the only Portuguese in sight.
     - AWS Skill Builder course completions are the exception: a finished course gets a PDF certificate and nothing else, with no verification page and no badge art. Save the PDF under `public/certificates/<learning-plan>/` with a readable name, add its path to `AWS_COURSE_CERTIFICATES` in `lib/site.ts`, and use `AWS_BADGE_ART` (a hand-made tile at `public/badges/aws-ai-business-strategist.svg`) as the art. Name the badge after the course and leave out the learning-plan prefix the certificate puts in front of it.
   - `skills[]` — grouped tag lists; add new tools to the right group or create a new group.
3. Check `lib/types.ts` (`SiteContent`) if a new *field* (not just new content) is needed — TypeScript will fail the build if `en.ts`/`pt.ts` don't satisfy the shape, which is intentional (catches missing translations).

## Project added, removed, or its GitHub metadata changed

Edit `content/projects.ts`. Each `ProjectData` entry:

- `slug`, `name`, `githubUrl` — manual.
- `homepage` — optional, only set if the repo has a live demo/site.
- `language`, `topics`, `stars` — refresh from the GitHub API:
  ```bash
  curl -s https://api.github.com/repos/VictorPasqualini/<repo> | jq '{language, topics, stargazers_count, homepage}'
  ```
- `description.en` / `description.pt` — written by hand, kept short (1-3 sentences); doesn't need to match the GitHub repo description verbatim.

A project with no `language`/`topics` (like an early-stage repo) automatically falls back to showing `t.projects.fewDetails` instead of an empty badge row — see `components/ProjectCard.tsx`. No need to fake tech badges for a project that doesn't have them yet.

## Adding a new locale

Not currently supported by the type system (`Locale = 'en' | 'pt'` in `lib/types.ts`) or the UI (`Nav.tsx` hardcodes an EN/PT toggle). Adding a third locale means: extend `Locale`, add `content/<locale>.ts` satisfying `SiteContent`, extend the `DICTIONARIES` map in `lib/i18n-context.tsx`, and extend the toggle in `Nav.tsx`.
