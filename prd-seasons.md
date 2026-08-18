# PRD: Season Pages (Seasons CMS Collection)

## 1. Summary
Add a second Framer Managed Collection, **Seasons**, so each season (and Special Episodes) can have its own page — title, cover image, and a list of its episodes — instead of only existing as a text label on Episode items. The plugin auto-populates everything derivable from the feed (the season label and its episode list) on every sync, exactly like the existing Episodes import. It never touches the two fields that have no source of truth in the feed (Season Title, Season Image) — those are 100% user-authored, filled in once per season directly in Framer's CMS UI.

This is additive to the existing Episodes import (see [`prd.md`](./prd.md)) — the Episodes collection, its field mapping, dedup rules, and Special Episodes numbering (§3–§5a there) are unchanged. This document only covers the new Seasons collection and how it's kept in sync.

## 2. Seasons Collection — Fields

| CMS Field | Type | Source | Ownership |
|---|---|---|---|
| Season | Plain text | Same value as `Episodes.Season` (`"Season <N>"` or `"Special Episodes"`) | Plugin-owned |
| Episodes | Multi-reference → Episodes collection | Every Episode item belonging to this season, in `Episode Number` **descending** order (newest episode first) | Plugin-owned |
| Episode Count | Number | `episodes.length` — derived from the same list written to `Episodes`, not tracked independently | Plugin-owned |
| Season Title | Plain text | None — no season-level title exists anywhere in the RSS feed | User-owned |
| Season Image | Image | None — `itunes:image` is episode-level only, no season-level artwork exists in the feed | User-owned |

Dedup key (item `id`, same pattern as Episodes): a deterministic id derived from the Season label itself, with hyphens stripped entirely rather than used as a separator (`"Season 7"` → `season7`, `"Special Episodes"` → `specialepisodes` — matches the no-hyphen `specialepisodes-<n>` convention already used for the Special Episodes slug in `prd.md` §3), so the same season is always found and reused, never duplicated.

## 3. Field Ownership — the `userEditable` Constraint

This is the load-bearing design decision. Confirmed against the `framer-plugin` SDK types (`node_modules/@framer/plugin/dist/index.d.ts`), not assumed:

- A field marked `userEditable: true` can **never** be written by the plugin via `addItems()` — not even to set a default value at creation. This is the same rule §9 of `prd.md` already documents for the Episodes collection's Season/Episode Number/Season Sort Order fields, now applying here to Season Title/Season Image.
- Consequently: **Season Title and Season Image are created blank.** The plugin cannot pre-fill them with anything, even a reasonable-looking default like reusing the Season label as the title — doing so would require writing to a `userEditable` field, which the SDK disallows outright. This isn't a missed nicety; it's a hard SDK wall.
- This also happens to match reality: there is no season-level title or artwork anywhere in the feed to prefill from in the first place. Nothing is lost by leaving them blank.
- `Season` and `Episodes`, by contrast, are fully derivable from the already-parsed episode data, so those are always kept complete and current by the plugin, every run, with no user input required.

## 4. Sync Behavior

- **New season, first episode arrives:** plugin creates the Season item — `Season` set, `Episodes` = `[that episode]`, `Season Title`/`Season Image` left blank and `userEditable: true`. It appears in the CMS immediately, ready for the two remaining fields to be filled in by hand.
- **Existing season, new episode arrives:** plugin updates that Season item's `Episodes` list to include the newly imported episode(s), in `Episode Number` order. `Season Title`/`Season Image` are never included in this write and are therefore left untouched, regardless of what the user has set them to.
  - This relies on a specific, currently-true SDK behavior: calling `addItems()` with an existing item `id` performs a **partial merge** — fields omitted from the `fieldData` payload are left as-is on the existing item (confirmed in the SDK's own doc comment on `addItems`). The same doc comment states this will become a **full replace** in framer-plugin **v4.0.0** — omitted fields will be wiped instead of preserved. **This needs re-verification at that upgrade**, since a naive version bump would silently start deleting every Season Title/Image the moment the next sync runs. Flagging here so it isn't missed later.
- **No delete/prune behavior**, same rule as Episodes (`prd.md` §4) — a season is never removed from the Seasons collection, even if (hypothetically) all its episodes were removed from the feed.
- **Special Episodes gets exactly one Seasons item**, same as any other season — its `Episodes` list is the full Special Episodes sequence in the append-only order already defined in `prd.md` §5a, not split or regrouped.

## 5. Relationship to the Episodes Collection

- No changes to any existing Episodes field. The plain-text `Season` field on Episode items (`prd.md` §3) remains exactly as-is — it's still what the parser/labeler writes, and it's still what determines which Seasons item a given episode's reference belongs to.
- A reverse reference field (Episode → its Season item) is **not** included in this scope. It's not required for the Seasons collection or its page template to work, and can be added later without any migration if a use case for it shows up (e.g. "back to season" navigation on an episode page).

## 6. Sync Run Mechanics

- Both collections are touched in a single plugin sync run — no new plugin mode, no separate launch. `framer.getManagedCollections()` locates the existing Seasons collection by name (independent of which collection is "active" when the plugin is launched); `framer.createManagedCollection(name)` creates it once, the first time this ships, if it isn't found.
- Field schema for the Seasons collection is defined once via `setFields()`, same pattern as the existing Episodes schema setup (`prd.md` §9).
- No changes to the plugin's UI screens (`prd.md` §6) — URL input, field mapping preview, import summary, and result screen all continue to describe the Episodes import only. Season sync is a background effect of the same "Import N Episodes" action, not a separate step the user sees or triggers.

## 7. One-Time Manual Setup (Framer Site Editor, not plugin scope)

- Build a single "Season" page template bound to the Seasons collection, with `Season Title`, `Season Image`, and a CMS List element bound to the `Episodes` reference field.
- Every Season item the plugin creates automatically gets a page from that template. Title/Image are the only per-season manual work, ever.

## 8. Error Handling

- Same posture as Episodes import (`prd.md` §7): a failure writing one Season item's `Episodes` list doesn't block the rest of the import — surfaced in the existing result summary, not a separate failure path.

## 9. Out of Scope (v1)
- Reverse reference field on Episode items pointing back to their Season (see §5).
- Any UI in the plugin for editing Season Title/Season Image — that's Framer's native CMS UI, not plugin-built.
- Auto-selecting or uploading a Season Image from an episode's `itunes:image` as a placeholder — ruled out by §3, would require writing to a `userEditable` field.
- Grouping/collapsing replayed or rebroadcast episodes — decided against, see §10. Each stays its own distinct entry, permanently, not a placeholder default.

## 10. Data Shape Decisions (found via prototype, confirmed)
Prototyped against the live feed with the actual unmodified `resolveSeasonInfo`/`fetchAndParseFeed` logic (not hypothetical) — two real data shapes, both decided:
- **"Episode 0" entries:** Season 1 ("Why SoulFood") and Season 7 ("The Divine Gaze") each contain an episode parsed as number `0`. **Decision: counts as a normal episode number, same as any other.** No special-casing — it's included in its season's `Episodes` list exactly like every other episode in that season.
- **Recurring replay titles:** Special Episodes contains multiple entries for what looks like the same underlying content re-released over time (e.g. "Night Journey" and "Heavenly Ascent" each appear 3 times across different years). **Decision: each occurrence stays its own distinct Special Episodes list entry.** No deduplication or grouping by title — matches existing behavior (`prd.md` §5a: every RSS `<item>` that doesn't match a season pattern becomes its own Special Episodes entry).

## 11. Technical Notes
- Confirmed via SDK types (not guessed, per this project's standing rule to check `node_modules/framer-plugin` before writing CMS API calls):
  - `multiCollectionReference` field type exists and takes a `collectionId`, used for the `Episodes` field (§2).
  - `addItems()` partial-merge-on-update behavior and its planned v4.0.0 change to full-replace (§4).
  - `framer.getManagedCollections()` / `framer.createManagedCollection()` for locating/creating the second collection from within a single sync run (§6).
- As with the Episodes collection, `Season` and `Episodes` fields are never `userEditable` — required so the plugin can write them; the per-item field-level skip described in §4 (omitting `Season Title`/`Season Image` from the update payload) is the mechanism that protects user edits, not `userEditable` on those two fields (they must stay `userEditable: true` precisely so a human can type into them in Framer's CMS UI at all).
