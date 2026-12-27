// Dev-only smoke test for src/linkifyNotes.ts, run in Node via jiti / tsx / Node --experimental-strip-types.
import { linkifyNotes } from "../src/linkifyNotes.ts"

const A = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`

const cases: Array<{ name: string; input: string; expected: string }> = [
    // Positive cases
    {
        name: "empty string unchanged",
        input: "",
        expected: "",
    },
    {
        name: "plain text with no URLs unchanged",
        input: "Many people are unaware of this story.\n\nSecond paragraph — with ﷺ and • bullet.",
        expected: "Many people are unaware of this story.\n\nSecond paragraph — with ﷺ and • bullet.",
    },
    {
        name: "https URL",
        input: 'Listen: https://www.youtube.com/watch?v=3-HhPKDPlrA',
        expected: `Listen: ${A("https://www.youtube.com/watch?v=3-HhPKDPlrA", "https://www.youtube.com/watch?v=3-HhPKDPlrA")}`,
    },
    {
        name: "https URL with query string escapes ampersand in href",
        input: "Book: https://example.com/search?s=books&ie=UTF8",
        expected: `Book: ${A("https://example.com/search?s=books&amp;ie=UTF8", "https://example.com/search?s=books&ie=UTF8")}`,
    },
    {
        name: "http URL preserves http scheme",
        input: "Resource: http://seekershub.org/podcast/2015/12/23/life-of-prophet-jesus/",
        expected: `Resource: ${A("http://seekershub.org/podcast/2015/12/23/life-of-prophet-jesus/", "http://seekershub.org/podcast/2015/12/23/life-of-prophet-jesus/")}`,
    },
    {
        name: "bare www domain",
        input: "Music by Nader Khan (www.naderkhan.com)",
        expected: `Music by Nader Khan (${A("https://www.naderkhan.com", "www.naderkhan.com")})`,
    },
    {
        name: "bare www with path",
        input: "Donate at www.mcuoft.com/donate",
        expected: `Donate at ${A("https://www.mcuoft.com/donate", "www.mcuoft.com/donate")}`,
    },
    {
        name: "bare www with /@handle",
        input: "Visit: www.youtube.com/@NaderKhanOfficial and @naderkhanofficial",
        expected: `Visit: ${A("https://www.youtube.com/@NaderKhanOfficial", "www.youtube.com/@NaderKhanOfficial")} and @naderkhanofficial`,
    },
    {
        name: "bare short domains with path",
        input: "(youtu.be/9OfQjEY7x0s?si=k4Lgk7p0kG9CfTnn)\n(a.co/d/1rhNrK0)\n(a.co/d/h5mV7FX)",
        expected:
            `(${A("https://youtu.be/9OfQjEY7x0s?si=k4Lgk7p0kG9CfTnn", "youtu.be/9OfQjEY7x0s?si=k4Lgk7p0kG9CfTnn")})\n` +
            `(${A("https://a.co/d/1rhNrK0", "a.co/d/1rhNrK0")})\n` +
            `(${A("https://a.co/d/h5mV7FX", "a.co/d/h5mV7FX")})`,
    },
    // Trailing punctuation & parentheses
    {
        name: "trailing period on bare www",
        input: "Donate at www.mcuoft.com/donate.",
        expected: `Donate at ${A("https://www.mcuoft.com/donate", "www.mcuoft.com/donate")}.`,
    },
    {
        name: "parenthesized http URL with trailing period",
        input: "Music (http://naderkhan.com).",
        expected: `Music (${A("http://naderkhan.com", "http://naderkhan.com")}).`,
    },
    {
        name: "other trailing punctuation chars",
        input: "See https://example.com, https://example.org; https://example.net! https://example.edu? https://example.io:",
        expected:
            `See ${A("https://example.com", "https://example.com")}, ` +
            `${A("https://example.org", "https://example.org")}; ` +
            `${A("https://example.net", "https://example.net")}! ` +
            `${A("https://example.edu", "https://example.edu")}? ` +
            `${A("https://example.io", "https://example.io")}:`,
    },
    {
        name: "balanced parentheses inside URL preserved",
        input: "Wiki: https://en.wikipedia.org/wiki/Foo_(bar)",
        expected: `Wiki: ${A("https://en.wikipedia.org/wiki/Foo_(bar)", "https://en.wikipedia.org/wiki/Foo_(bar)")}`,
    },
    // Negative cases / preservation
    {
        name: "standalone @handle not linked",
        input: "Follow @naderkhanofficial for more.",
        expected: "Follow @naderkhanofficial for more.",
    },
    {
        name: "filenames and abbreviations not linked",
        input: "Read wird-al-latif.pdf and index.html (e.g. Dr. Smith).",
        expected: "Read wird-al-latif.pdf and index.html (e.g. Dr. Smith).",
    },
    {
        name: "non-HTTP schemes not linked",
        input: "Ignore javascript:alert(1) and data:text/html,hi",
        expected: "Ignore javascript:alert(1) and data:text/html,hi",
    },
    {
        name: "email address not linked",
        input: "Contact info@example.com or info@example.com/test",
        expected: "Contact info@example.com or info@example.com/test",
    },
    // Existing <a> tags
    {
        name: "existing anchor tag not double-wrapped and gets target/rel",
        input: 'Already <a href="https://example.com">https://example.com</a> and https://second.com',
        expected: `Already <a href="https://example.com" target="_blank" rel="noopener noreferrer">https://example.com</a> and ${A("https://second.com", "https://second.com")}`,
    },
    {
        name: "existing anchor tag normalizes existing target/rel",
        input: '<a href="https://example.com" target="_self" rel="nofollow">link</a>',
        expected: '<a href="https://example.com" target="_blank" rel="noopener noreferrer">link</a>',
    },
]

let failures = 0

for (const { name, input, expected } of cases) {
    const actual = linkifyNotes(input)
    if (actual === expected) {
        console.log(`ok   - ${name}`)
    } else {
        failures++
        console.log(`FAIL - ${name}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`)
    }
}

console.log(`\n${cases.length - failures}/${cases.length} passed`)
if (failures > 0) process.exit(1)
