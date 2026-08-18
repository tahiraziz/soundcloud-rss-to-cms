import { framer, type ManagedCollection, type ManagedCollectionFieldInput, type ManagedCollectionItemInput } from "@framer/plugin"
import { deriveEpisodeId } from "./dedup"
import type { ParsedEpisode } from "./rss"

const SEASONS_COLLECTION_NAME = "Seasons"

// prd-seasons.md §3: Season Title/Season Image are userEditable and must
// never be written by the plugin, even to set a default at creation — the
// SDK forbids setting a userEditable field's value via addItems() at all,
// including on first creation (same rule as Episodes' Season/Episode
// Number/Sort Order, see importEpisodes.ts). Season/Episodes/Episode Count
// are the opposite: always plugin-owned, never userEditable, so the plugin
// can keep them current every sync. Episode Count is just episodes.length —
// derived from the same list written to the Episodes field, not tracked
// independently.
function seasonsCollectionFields(episodesCollectionId: string): ManagedCollectionFieldInput[] {
    return [
        { id: "season", name: "Season", type: "string" },
        {
            id: "episodes",
            name: "Episodes",
            type: "multiCollectionReference",
            collectionId: episodesCollectionId,
        },
        { id: "episodeCount", name: "Episode Count", type: "number" },
        { id: "title", name: "Season Title", type: "string", userEditable: true },
        { id: "image", name: "Season Image", type: "image", userEditable: true },
    ]
}

// prd-seasons.md §6: located by name, independent of which collection is
// "active" when the plugin launches. createManagedCollection() rejects if
// a Collection with this name already exists (confirmed in SDK doc
// comment), so it's only actually created the first time this ships.
async function getOrCreateSeasonsCollection(): Promise<ManagedCollection> {
    const existing = await framer.getManagedCollections()
    const found = existing.find(collection => collection.name === SEASONS_COLLECTION_NAME)
    if (found) return found
    return framer.createManagedCollection(SEASONS_COLLECTION_NAME)
}

// prd-seasons.md §2: deterministic id derived from the season label itself,
// so the same season is always found and reused, never duplicated. No
// hyphens — "Season 7" -> "season7", "Special Episodes" -> "specialepisodes"
// (matches the no-hyphen "specialepisodes-<n>" convention already used for
// Special Episodes' own slug in importEpisodes.ts, just without the
// trailing number here).
export function deriveSeasonId(seasonLabel: string): string {
    const id = seasonLabel.toLowerCase().replace(/[^a-z0-9]/g, "")
    return id || "season"
}

function isRegularEpisode(episode: ParsedEpisode): episode is ParsedEpisode & { season: number; episode: number } {
    return episode.season !== null && episode.episode !== null
}

// prd-seasons.md §10: an "Episode 0" counts as a normal episode number, no
// special-casing; recurring replay titles each stay their own distinct
// Special Episodes entry, no deduplication.
//
// Groups episodes by season label and sorts each group by Episode Number
// descending — newest episode at the top of the list. Specials don't carry
// their previously-assigned sequence number here (that's tracked separately
// in seasonLabeling.ts) — pubDate descending reproduces the equivalent
// order (newest first), since that number was always assigned in pubDate
// order in the first place (prd.md §5a).
export function groupBySeasonLabel(episodes: ParsedEpisode[]): Map<string, ParsedEpisode[]> {
    const groups = new Map<string, ParsedEpisode[]>()

    for (const episode of episodes) {
        const label = isRegularEpisode(episode) ? `Season ${episode.season}` : "Special Episodes"
        const group = groups.get(label) ?? []
        group.push(episode)
        groups.set(label, group)
    }

    for (const [label, group] of groups) {
        if (label === "Special Episodes") {
            group.sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime())
        } else {
            group.sort((a, b) => (b.episode ?? 0) - (a.episode ?? 0))
        }
    }

    return groups
}

function buildSeasonItemInput(seasonLabel: string, episodes: ParsedEpisode[]): ManagedCollectionItemInput {
    const id = deriveSeasonId(seasonLabel)
    return {
        id,
        slug: id,
        fieldData: {
            season: { type: "string", value: seasonLabel },
            episodes: { type: "multiCollectionReference", value: episodes.map(deriveEpisodeId) },
            episodeCount: { type: "number", value: episodes.length },
        },
    }
}

// prd-seasons.md §4/§8: recomputes every season's full Episodes list from
// scratch every run (not an incremental append) — ManagedCollection has no
// API to read back an existing item's current field value, so there's no
// way to append to it; resending the complete list is the only option.
// Season Title/Season Image are never included in this payload (see field
// definitions above) — relies on addItems()'s current partial-merge-on-
// update behavior to leave them untouched on existing Season items (flagged
// in prd-seasons.md §4 as needing re-verification if framer-plugin is ever
// upgraded to v4.0.0, where this becomes a full replace instead).
//
// A batch failure falls back to syncing seasons one at a time so one bad
// season doesn't block the rest (prd-seasons.md §8) — this never throws
// out of the function; failures are logged and swallowed, since a failed
// Seasons sync must not fail the Episodes import it rides along with.
export async function syncSeasons(episodesCollection: ManagedCollection, episodesInCollection: ParsedEpisode[]): Promise<void> {
    try {
        const seasonsCollection = await getOrCreateSeasonsCollection()
        await seasonsCollection.setFields(seasonsCollectionFields(episodesCollection.id))

        const groups = groupBySeasonLabel(episodesInCollection)
        const items = [...groups.entries()].map(([label, episodes]) => buildSeasonItemInput(label, episodes))

        try {
            await seasonsCollection.addItems(items)
        } catch (batchError) {
            console.error("Seasons batch sync failed, retrying seasons individually:", batchError)
            for (const item of items) {
                try {
                    await seasonsCollection.addItems([item])
                } catch (itemError) {
                    console.error(`Failed to sync season "${item.id}":`, itemError)
                }
            }
        }
    } catch (error) {
        console.error("Seasons sync failed:", error)
    }
}
