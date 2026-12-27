# PRD: Auto-Linking URLs in Episode Show Notes

## 1. Objective
Convert plain-text URLs inside episode show notes (`notes` CMS field) into clickable HTML `<a>` elements that open in a new tab (`target="_blank" rel="noopener noreferrer"`), without altering existing schema contracts, paragraph formatting, or non-link text.

## 2. Background
Show notes sourced from `<description>` (fallback: `<itunes:summary>`) are plain text with `\n` line breaks (already rendered cleanly as paragraph blocks by Framer's `formattedText` field). In Framer CMS, `Notes` is declared as `type: "formattedText"`, and Framer does **not** auto-link raw URLs on import.

This requirement applies to every newly imported episode going forward (and automatically covers all episodes during a fresh import).

### Supported URL Patterns in Show Notes

| Link Type | Examples |
|---|---|
| Bare `www.` (no scheme) | `www.naderkhan.com`, `www.mcuoft.com/donate`, `www.launchgood.com/soulfood`, `www.youtube.com/@NaderKhanOfficial` |
| `https://` URLs | `https://www.youtube.com/watch?v=...`, `https://a.co/d/...`, `https://youtu.be/...` |
| `http://` URLs | `http://seekershub.org/podcast/...`, `http://soundcloud.com/...`, `http://naderkhan.com` |
| Bare short domains (no scheme or `www.`) | `youtu.be/9OfQjEY7x0s?si=k4Lgk7p0kG9CfTnn`, `a.co/d/1rhNrK0`, `a.co/d/h5mV7FX` |
| Standalone `@handle` | `@naderkhanofficial` (platform unspecified — **out of scope**) |

Common trailing punctuation patterns on URLs include closing parentheses `)`, `).`, and trailing periods `.` (e.g. `(https://a.co/d/1rhNrK0)`, `(http://naderkhan.com).`, `www.mcuoft.com/donate.`).

## 3. Scope & Non-Goals

**In scope:**
- Pure, Node-compatible URL linkifier helper (`src/linkifyNotes.ts`) applied when constructing CMS item payloads.
- Wrapping `https://`, `http://`, bare `www.`, and strict bare domain+path URLs (e.g. `youtu.be/...`, `a.co/...`).
- Safe handling of future HTML `<a>` tags if SoundCloud ever starts emitting them.
- Unit/smoke test script (`scripts/test-linkify.ts`).
- One-item live Framer ingestion test.

**Out of scope:**
- Schema changes to the Episodes collection (`notes` stays `{ id: "notes", name: "Notes", type: "formattedText" }`).
- Changes to the Seasons collection schema or sync logic (`src/seasonsSync.ts`).
- Other formatting cleanups (converting `•` bullet lists, numbered lists, divider lines, invisible Unicode characters, or whitespace normalization) — deferred for now.
- Linkifying standalone `@handles` (e.g. `@naderkhanofficial` — platform is ambiguous).
- Linkifying email addresses or markdown `[text](url)` (`0` occurrences in feed).
- Upgrading `http://` → `https://` in `href`.
- Rewriting visible anchor text.
- Changing any existing hard rule in `CLAUDE.md` (no-modify on dedup hit, no-delete/prune, no `userEditable` on plugin-written fields).

## 4. Functional Requirements

### FR-1: Where the transformation runs
- Apply `linkifyNotes()` inside `buildFieldData()` in `src/importEpisodes.ts`:
  ```ts
  notes: { type: "formattedText", value: linkifyNotes(episode.notes) }
  ```
- Keep `ParsedEpisode.notes` in `src/rss.ts` raw so RSS parsing stays decoupled from Framer output formatting and easy to inspect in `scripts/test-rss.ts`.
- Check `node_modules/@framer/plugin` v4 types before implementing; pass `contentType: "html"` explicitly if supported by the installed type definition (otherwise rely on Framer's documented `"html"` default).

### FR-2: Supported link formats & `href` normalization

| Input format | Example | `href` | Display text (verbatim) |
|---|---|---|---|
| `https://` URL | `https://www.youtube.com/watch?v=3-HhPKDPlrA` | `https://www.youtube.com/watch?v=3-HhPKDPlrA` | `https://www.youtube.com/watch?v=3-HhPKDPlrA` |
| `http://` URL | `http://seekershub.org/podcast/...` | `http://seekershub.org/podcast/...` *(preserve `http://`)* | `http://seekershub.org/podcast/...` |
| Bare `www.` URL | `www.naderkhan.com` | `https://www.naderkhan.com` | `www.naderkhan.com` |
| Bare `www.` with path / `@` | `www.youtube.com/@NaderKhanOfficial` | `https://www.youtube.com/@NaderKhanOfficial` | `www.youtube.com/@NaderKhanOfficial` |
| Bare domain + path (strict) | `youtu.be/9OfQjEY7x0s?si=k4Lgk7p0kG9CfTnn`, `a.co/d/1rhNrK0` | `https://youtu.be/9OfQjEY7x0s?si=k4Lgk7p0kG9CfTnn` | `youtu.be/9OfQjEY7x0s?si=k4Lgk7p0kG9CfTnn` |

- Every generated anchor uses:
  ```html
  <a href="<normalizedHref>" target="_blank" rel="noopener noreferrer"><displayText></a>
  ```
- **Strict rule for bare non-`www.` domains** (prevents false positives on filenames like `wird-al-latif.pdf` / `*.html` or abbreviations like `e.g.` / `Dr.`):
  - Require a slash path (`/<non-whitespace>`) immediately after the domain, **and**
  - Match only an explicit allowlist of known web/short-link TLDs (e.g., `be`, `co`, `com`, `org`, `net`, `fm`, `ly`, `io`, `to`, `app`, `link`, `edu`, `gov`, `ca`, `uk`), **and**
  - Must not be preceded by `/`, `@`, `.`, or a word character.
- **Do not linkify** standalone `@naderkhanofficial` or any `@handle` not part of a URL path.

### FR-3: Trailing punctuation & parentheses
- Leave trailing sentence punctuation outside the `</a>` tag:
  - Characters: `.`, `,`, `;`, `:`, `!`, `?`, `'`, `"`
  - Closing `)` or `]` when unbalanced relative to opening `(` / `[` inside the URL (so `(https://a.co/d/1rhNrK0)` and `(http://naderkhan.com).` keep `)` / `).` outside `</a>`, while balanced Wikipedia-style `https://en.wikipedia.org/wiki/Foo_(bar)` keeps its closing `)` inside `</a>`).
- Example cases:
  - `www.mcuoft.com/donate.` → `<a ...>www.mcuoft.com/donate</a>.`
  - `(http://naderkhan.com).` → `(<a ...>http://naderkhan.com</a>).`
  - `(https://a.co/d/1rhNrK0)` → `(<a ...>https://a.co/d/1rhNrK0</a>)`

### FR-4: Preservation of existing text, whitespace & newlines
- Never alter surrounding text, Unicode glyphs (e.g. `ﷺ`, `•`, `—`), or newline structure.
- Escape `&`, `"`, `<`, `>` as needed for safe `href="..."` attribute values (e.g., `&` → `&amp;` in query strings like `?s=books&ie=UTF8`).
- If future feed items contain an existing `<a ...>...</a>`, do not double-wrap it or linkify inside its attributes/text — only ensure `target="_blank"` and `rel="noopener noreferrer"` are present.

### FR-5: Security
- Only generate links with `http://` or `https://` schemes. Never generate `javascript:`, `data:`, or other schemes.

### FR-6: Architecture constraints
- `src/linkifyNotes.ts` must use **zero browser-only APIs** and **zero Framer SDK imports** so it executes cleanly in Node (`npx tsx` / `jiti`) like `src/titleParsing.ts` and `src/dedup.ts`.
- Do not modify `worker/src/index.ts`, `src/dedup.ts`, `src/seasonLabeling.ts`, or `src/seasonsSync.ts`.
- Do not change the `notes` field ID or type in `COLLECTION_FIELDS`.
- Update the `Notes` preview copy in `src/ImportPreview.tsx` once implemented (e.g. `<description>, fallback <itunes:summary> (auto-linked) → Formatted text`).

## 5. Verification & Testing Plan

1. **Automated smoke test (`scripts/test-linkify.ts`)** following the existing plain-assert convention in `scripts/`:
   - `https://` and `http://` (confirm `http://` stays `http://`)
   - Bare `www.` with and without path, including `/@NaderKhanOfficial`
   - Bare short domains (`youtu.be/9OfQjEY7x0s?si=k4Lgk7p0kG9CfTnn`, `a.co/d/1rhNrK0`, `a.co/d/h5mV7FX`)
   - Trailing `.`, `)`, `).` stripped outside `</a>`
   - Balanced parentheses inside URL preserved
   - Standalone `@naderkhanofficial` not linked
   - Filenames (`wird-al-latif.pdf`, `*.html`) and abbreviations (`e.g.`) not linked
   - Query strings with `&` escaped safely in `href`
   - Multiple links in one note & notes with no URLs (unchanged)
   - Existing `<a>` tag not double-wrapped
2. **Real-feed dry-run check:**
   - Run `linkifyNotes()` across the live RSS feed and verify all `https://`, `http://`, bare `www.`, and bare short-domain links wrap cleanly with `0` double-wrapped tags and `0` malformed tags.
3. **One-item live Framer smoke test (gate before full re-import):**
   - Import a single episode containing `https://`, `http://`, and `www.` links.
   - Verify in Framer CMS editor that each link is clickable and check whether the "New Tab" toggle is enabled.
   - Inspect rendered `<a>` attributes on the preview/live episode detail page.
   - **Fallback if Framer strips `target="_blank"`:** attach the site-side Code Override in §6 to the `Notes` text element on the episode detail page.
4. **Typecheck & build:**
   - Run `npm run check` and `npm run build`.

## 6. Framer Site-Side Fallback (Only if Framer Strips `target="_blank"`)

Framer's `formattedText` field sanitizes incoming HTML during `addItems()`. If the live smoke test (§5.3) shows `target="_blank"` is stripped on import, add a Code Override (e.g. `NotesLinks.tsx`) in Framer's site editor and attach `withExternalLinksInNewTab` to the text element bound to `Notes`:

```tsx
import type { ComponentType } from "react"
import { useEffect, useRef } from "react"

export function withExternalLinksInNewTab(Component: ComponentType<any>): ComponentType<any> {
    return (props) => {
        const ref = useRef<HTMLDivElement>(null)

        useEffect(() => {
            const container = ref.current
            if (!container) return

            container.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((anchor) => {
                const href = anchor.getAttribute("href") ?? ""
                if (/^https?:\/\//i.test(href)) {
                    anchor.setAttribute("target", "_blank")
                    anchor.setAttribute("rel", "noopener noreferrer")
                }
            })
        }, [props])

        return (
            <div ref={ref} style={{ display: "contents" }}>
                <Component {...props} />
            </div>
        )
    }
}
```

## 7. Testing Plan

Layered testing plan to execute once `src/linkifyNotes.ts` is implemented:

### 7.1 Automated Unit / Smoke Tests (`scripts/test-linkify.ts`)
Matches the repo's existing plain-assert convention (`npx tsx` / `jiti`, no test framework).

- **Positive cases**
  - `https://` URL (plain, with path, with query string `&` → `&amp;` in `href`)
  - `http://` URL (verify `href` preserves `http://`, not upgraded to `https://`)
  - Bare `www.` URL: domain-only (`www.naderkhan.com`), with path (`www.mcuoft.com/donate`), and with `/@` (`www.youtube.com/@NaderKhanOfficial`)
  - Bare short domain + path (`youtu.be/9OfQjEY7x0s?si=k4Lgk7p0kG9CfTnn`, `a.co/d/1rhNrK0`, `a.co/d/h5mV7FX`)
  - Multiple URLs in one description
  - Existing `<a href="...">text</a>` is not double-wrapped and gets `target="_blank" rel="noopener noreferrer"`
- **Punctuation & parentheses**
  - Trailing `.`, `,`, `;`, `:`, `!`, `?`, `'`, `"` stay **outside** `</a>`
  - Unbalanced parens `(https://a.co/d/1rhNrK0)` and `(http://naderkhan.com).` keep `)` / `).` outside `</a>`
  - Balanced parens `https://en.wikipedia.org/wiki/Foo_(bar)` stay **inside** `</a>`
- **Preservation & negative cases (must NOT linkify)**
  - Empty string `""` and notes with no URLs return identical output
  - Standalone `@naderkhanofficial` is not linked
  - Filenames (`wird-al-latif.pdf`, `foo.html`) and abbreviations (`e.g.`, `Dr.`) are not linked
  - Non-HTTP schemes (`javascript:`, `data:`) are never linked
  - Unicode (`ﷺ`, `•`, `—`) and `\n` line breaks are untouched

### 7.2 Real-Feed Dry Run (before touching Framer)
Run `linkifyNotes()` over every episode in the live RSS feed (or local `sounds.rss`) and assert automated invariants:
- `0` nested/double-wrapped `<a ...><a ...>` tags
- Balanced `<a ` and `</a>` tag counts on every episode
- Every generated `href` starts with `http://` or `https://`
- `0` leftover unlinked `https://`, `http://`, or `www.` substrings outside `<a>` tags
- Print a before/after diff for ~5 representative episodes (one with `www.` + `@handle`, one with `http://`, one with parenthesized links, one with bare `youtu.be/` & `a.co/`, and one with no links).

### 7.3 Existing Checks & Regressions
Confirm nothing outside `Notes` broke:
```bash
npm run check                               # tsc + eslint --max-warnings 0
npm run build                               # production build
npx tsx scripts/test-title-parsing.ts
npx tsx scripts/test-dedup.ts
npx tsx scripts/test-import-validation.ts
```

### 7.4 Live Framer 1-Item Smoke Test (gate before full import)
Import **one** episode containing multiple link types (`https://`, `http://`, and bare `www.`) and verify in two places:
- **In Framer CMS Editor:**
  - URLs appear as clickable links inside the `Notes` rich-text field.
  - Paragraphs/line breaks, Unicode glyphs, and surrounding punctuation render cleanly (no stray `)` or `.` inside links, no broken `&amp;`).
  - Select a link in the editor to check whether Framer's **"New Tab"** toggle is enabled.
- **On Preview / Live Episode Detail Page:**
  - Inspect each `<a>` tag in DevTools (`href`, `target="_blank"`, `rel="noopener noreferrer"`).
  - Click each link and confirm it opens the exact destination in a **new tab**.
- **If Framer strips `target="_blank"` on import:** attach the `withExternalLinksInNewTab` Code Override from §6 to the `Notes` element, republish, and re-verify in DevTools and by clicking.

### 7.5 Post-Import Spot Check (after full import)
Spot-check 5 episodes in Framer across different seasons + Special Episodes:
1. One with `www.naderkhan.com`
2. One with `www.youtube.com/@NaderKhanOfficial`
3. One with an `http://` link
4. One with bare `youtu.be/...` and `a.co/...`
5. One with no links at all (confirm unchanged)

Also confirm `Episodes` ordering (newest-first) and `Seasons` collection references look normal.
