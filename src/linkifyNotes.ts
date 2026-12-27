// Pure, Node-compatible URL linkifier for episode show notes (prd-notes-links.md).
// Uses zero browser-only APIs and zero Framer SDK imports so scripts/test-linkify.ts
// can run directly under Node.

const BARE_DOMAIN_TLDS = "be|co|com|org|net|fm|ly|io|to|app|link|edu|gov|ca|uk"

const EXISTING_ANCHOR_RE = /<a\b[^>]*>[\s\S]*?<\/a>/gi

// Matches:
// 1. Full http:// or https:// URLs
// 2. Bare www.<host> URLs (with optional port and path, preserving /@handle)
// 3. Strict bare <domain>.<tld>/<path> URLs (slash path + allowlisted TLD required
//    to avoid false positives on filenames like *.pdf/*.html or abbreviations like e.g.)
const URL_PATTERN = new RegExp(
    `(?<![/@.\\w])(` +
        `https?:\\/\\/[^\\s<>"']+` +
        `|www\\.[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)+(?::\\d+)?(?:\\/[^\\s<>"']*)?` +
        `|[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)*\\.(?:${BARE_DOMAIN_TLDS})\\/[^\\s<>"']+` +
        `)`,
    "gi"
)

const TRAILING_PUNCT_RE = /[.,;:!?'"\])]$/

function escapeHtmlAttr(value: string): string {
    return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

function countChar(text: string, target: string): number {
    let count = 0
    for (let i = 0; i < text.length; i++) {
        if (text[i] === target) count++
    }
    return count
}

function splitTrailingPunctuation(raw: string): { url: string; trailing: string } {
    let url = raw
    let trailing = ""

    while (url.length > 0 && TRAILING_PUNCT_RE.test(url)) {
        const last = url[url.length - 1]
        if (last === ")" && countChar(url, ")") <= countChar(url, "(")) break
        if (last === "]" && countChar(url, "]") <= countChar(url, "[")) break

        trailing = last + trailing
        url = url.slice(0, -1)
    }

    return { url, trailing }
}

function normalizeHref(url: string): string {
    if (/^https?:\/\//i.test(url)) return url
    return `https://${url}`
}

function linkifyPlainSegment(text: string): string {
    return text.replace(URL_PATTERN, match => {
        const { url, trailing } = splitTrailingPunctuation(match)
        if (!url) return match

        const href = normalizeHref(url)
        if (!/^https?:\/\//i.test(href)) return match

        return `<a href="${escapeHtmlAttr(href)}" target="_blank" rel="noopener noreferrer">${url}</a>${trailing}`
    })
}

function ensureNewTabAttributes(anchorHtml: string): string {
    return anchorHtml.replace(/^<a\b([^>]*)>/i, (_full, attrs: string) => {
        let updated = attrs

        if (/\btarget\s*=/i.test(updated)) {
            updated = updated.replace(/\btarget\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, 'target="_blank"')
        } else {
            updated += ' target="_blank"'
        }

        if (/\brel\s*=/i.test(updated)) {
            updated = updated.replace(/\brel\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, 'rel="noopener noreferrer"')
        } else {
            updated += ' rel="noopener noreferrer"'
        }

        return `<a${updated}>`
    })
}

export function linkifyNotes(notes: string): string {
    if (!notes) return notes

    let result = ""
    let lastIndex = 0
    EXISTING_ANCHOR_RE.lastIndex = 0

    let match: RegExpExecArray | null
    while ((match = EXISTING_ANCHOR_RE.exec(notes)) !== null) {
        if (match.index > lastIndex) {
            result += linkifyPlainSegment(notes.slice(lastIndex, match.index))
        }
        result += ensureNewTabAttributes(match[0])
        lastIndex = match.index + match[0].length
    }

    if (lastIndex < notes.length) {
        result += linkifyPlainSegment(notes.slice(lastIndex))
    }

    return result
}
