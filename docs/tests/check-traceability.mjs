#!/usr/bin/env node
/**
 * Traceability check of the LL Studio test documentation.
 *
 * Links the three levels together:
 * - business rules, defined in 01-business-rules.md (`RG-<domain>-<number>`);
 * - test cases, defined in 02-test-plan.md (`CT-<level>-<number>`), each one
 *   pointing to the rules it verifies;
 * - tests, which carry their case id in their title, in backend/tests,
 *   frontend/tests and e2e/cypress.
 *
 * It fails (exit code 1) when:
 * - a case of the plan has no test;
 * - a test carries a case id that is absent from the plan;
 * - an established rule is not verified by any case (rules pending decision,
 *   `RG-Q-*`, are exempt);
 * - a case refers to no rule or to a rule that does not exist;
 * - a rule or a case id is defined twice.
 *
 * Only the ids written inside the files count, never the file names. An id
 * that only appears in a comment does not count as a test, but it is still
 * checked against the plan.
 *
 * Usage, from the repository root (Node 20 or later, no dependencies):
 *     node docs/tests/check-traceability.mjs
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const DOCS_DIR = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(DOCS_DIR, '..', '..')

const RULES_FILE = join(DOCS_DIR, '01-business-rules.md')
const PLAN_FILE = join(DOCS_DIR, '02-test-plan.md')
const TEST_SOURCES = [
    { dir: 'backend/tests', extensions: ['.php'] },
    { dir: 'frontend/tests', extensions: ['.ts'] },
    { dir: 'e2e/cypress', extensions: ['.ts'] },
]
const SKIPPED_DIRS = new Set(['node_modules', 'vendor', '.git'])

const RULE_ID = /^RG-[A-Z0-9]+-\d+$/
const CASE_ID = /^CT-[A-Z0-9]+-\d+$/
const RULE_REFERENCE = /\bRG-[A-Z0-9]+-\d+\b/g
// A case id, optionally followed by the end of a range written in a test
// title: "CT-FB-80 to 83" or "CT-FB-80 to CT-FB-83" ("through", ".." and the
// French form are accepted too).
const CASE_REFERENCE = /\bCT-([A-Z0-9]+)-(\d+)(?:\s*(?:to|through|\u00e0|\.\.)\s*(?:CT-\1-)?(\d+)\b)?/g
const MAX_RANGE = 50
// A section whose heading matches holds rules pending decision.
const PENDING_SECTION = /pending|to be decided|open question|\u00e0 trancher/i
const PENDING_RULE_PREFIX = 'RG-Q-'

/* Markdown ------------------------------------------------------------- */

function readLines(file) {
    return readFileSync(file, 'utf8').split(/\r?\n/)
}

/** Splits a table row into trimmed cells, or returns null for a non-row line. */
function splitRow(line) {
    const text = line.trim()
    if (!text.startsWith('|')) {
        return null
    }
    const cells = []
    let cell = ''
    for (let i = 1; i < text.length; i++) {
        const char = text[i]
        if (char === '\\' && text[i + 1] === '|') {
            cell += '|'
            i++
        } else if (char === '|') {
            cells.push(cell.trim())
            cell = ''
        } else {
            cell += char
        }
    }
    if (cell.trim() !== '') {
        cells.push(cell.trim())
    }
    return cells
}

function isDelimiterRow(cells) {
    return cells !== null && cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell))
}

/** Removes inline Markdown (code, emphasis) around an id. */
function plain(text) {
    return text.replace(/[`*_]/g, '').trim()
}

function columnIndex(header, pattern) {
    return header.findIndex((cell) => pattern.test(plain(cell)))
}

/**
 * Reads the headings and the tables of a Markdown file. Each heading and
 * table knows whether it sits in a section pending decision.
 */
function parseMarkdown(file) {
    const lines = readLines(file)
    const headings = []
    const tables = []
    const openSections = []
    let inFence = false
    let table = null

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        const lineNumber = i + 1

        if (/^\s*(```|~~~)/.test(line)) {
            inFence = !inFence
            table = null
            continue
        }
        if (inFence) {
            continue
        }

        const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line)
        if (heading) {
            table = null
            const level = heading[1].length
            while (openSections.length > 0 && openSections.at(-1).level >= level) {
                openSections.pop()
            }
            const pending = PENDING_SECTION.test(heading[2]) || (openSections.at(-1)?.pending ?? false)
            openSections.push({ level, pending })
            headings.push({ text: heading[2], line: lineNumber, pending })
            continue
        }

        const cells = splitRow(line)
        if (cells === null) {
            table = null
            continue
        }
        if (table === null) {
            if (isDelimiterRow(splitRow(lines[i + 1] ?? ''))) {
                table = { header: cells, rows: [], pending: openSections.at(-1)?.pending ?? false }
                tables.push(table)
                i++
            }
            continue
        }
        table.rows.push({ cells, line: lineNumber })
    }

    return { headings, tables }
}

/* Rules, cases and tests ------------------------------------------------ */

function parseRules(file) {
    const { headings, tables } = parseMarkdown(file)
    const rules = new Map()
    const duplicates = []

    const define = (id, pending, line) => {
        if (rules.has(id)) {
            duplicates.push(`${id}: ${relative(ROOT, file)} lines ${rules.get(id).line} and ${line}`)
            return
        }
        rules.set(id, { pending: pending || id.startsWith(PENDING_RULE_PREFIX), line })
    }

    // A rule can be defined by a heading that starts with its id (RG-DRT-01).
    for (const heading of headings) {
        const id = /^(RG-[A-Z0-9]+-\d+)\b/.exec(plain(heading.text))?.[1]
        if (id) {
            define(id, heading.pending, heading.line)
        }
    }
    // Or by a table row whose ID column (the first one by default) holds it.
    for (const table of tables) {
        const idColumn = Math.max(0, columnIndex(table.header, /^id$/i))
        for (const row of table.rows) {
            const id = plain(row.cells[idColumn] ?? '')
            if (RULE_ID.test(id)) {
                define(id, table.pending, row.line)
            }
        }
    }

    return { rules, duplicates }
}

function parsePlan(file) {
    const { tables } = parseMarkdown(file)
    const cases = new Map()
    const duplicates = []

    // Only tables with a rules column define cases: the other tables of the
    // plan (order of work, report template) merely mention them.
    for (const table of tables) {
        const rulesColumn = columnIndex(table.header, /^(rules?|r\u00e8gles?)$/i)
        if (rulesColumn === -1) {
            continue
        }
        const idColumn = Math.max(0, columnIndex(table.header, /^(id|case|cas)$/i))
        for (const row of table.rows) {
            const id = plain(row.cells[idColumn] ?? '')
            if (!CASE_ID.test(id)) {
                continue
            }
            if (cases.has(id)) {
                duplicates.push(`${id}: ${relative(ROOT, file)} lines ${cases.get(id).line} and ${row.line}`)
                continue
            }
            const rules = [...new Set((row.cells[rulesColumn] ?? '').match(RULE_REFERENCE) ?? [])]
            cases.set(id, { rules, line: row.line })
        }
    }

    return { cases, duplicates }
}

function* walk(dir, extensions) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name)
        if (entry.isDirectory()) {
            if (!SKIPPED_DIRS.has(entry.name)) {
                yield* walk(path, extensions)
            }
        } else if (extensions.includes(extname(entry.name))) {
            yield path
        }
    }
}

function isCommentLine(line) {
    const text = line.trimStart()
    return text.startsWith('//')
        || text.startsWith('/*')
        || text.startsWith('*')
        || (text.startsWith('#') && !text.startsWith('#['))
}

/** Case ids written in a piece of text, ranges expanded. */
function caseIdsIn(text) {
    const ids = []
    for (const [, level, start, end] of text.matchAll(CASE_REFERENCE)) {
        const first = Number(start)
        const last = end === undefined ? first : Number(end)
        if (last > first && last - first <= MAX_RANGE) {
            for (let number = first; number <= last; number++) {
                ids.push(`CT-${level}-${String(number).padStart(start.length, '0')}`)
            }
        } else {
            ids.push(`CT-${level}-${start}`)
        }
    }
    return ids
}

function scanTests() {
    const inTests = new Map()
    const mentions = new Map()
    const missingDirs = []
    let fileCount = 0

    const record = (map, id, location) => {
        if (!map.has(id)) {
            map.set(id, [])
        }
        map.get(id).push(location)
    }

    for (const source of TEST_SOURCES) {
        const dir = join(ROOT, source.dir)
        if (!existsSync(dir)) {
            missingDirs.push(source.dir)
            continue
        }
        for (const file of walk(dir, source.extensions)) {
            fileCount++
            const path = relative(ROOT, file).replaceAll('\\', '/')
            readLines(file).forEach((line, index) => {
                const comment = isCommentLine(line)
                for (const id of caseIdsIn(line)) {
                    record(mentions, id, `${path}:${index + 1}`)
                    if (!comment) {
                        record(inTests, id, `${path}:${index + 1}`)
                    }
                }
            })
        }
    }

    return { inTests, mentions, missingDirs, fileCount }
}

/* Report ---------------------------------------------------------------- */

function byId(a, b) {
    return a.localeCompare(b, 'en', { numeric: true })
}

function main() {
    const { rules, duplicates: duplicateRules } = parseRules(RULES_FILE)
    const { cases, duplicates: duplicateCases } = parsePlan(PLAN_FILE)
    const { inTests, mentions, missingDirs, fileCount } = scanTests()

    const established = [...rules].filter(([, rule]) => !rule.pending).map(([id]) => id)
    const pendingRules = [...rules].filter(([, rule]) => rule.pending).map(([id]) => id)
    const coveredRules = new Set([...cases.values()].flatMap((testCase) => testCase.rules))
    const pendingCases = [...cases].filter(([, testCase]) => testCase.rules.some((id) => rules.get(id)?.pending)).map(([id]) => id)
    const commentOnly = [...mentions.keys()].filter((id) => !inTests.has(id))

    const problems = {
        'Cases of the plan without a test': [...cases.keys()]
            .filter((id) => !inTests.has(id))
            .sort(byId),
        'Case ids found in the tests but absent from the plan': [...mentions]
            .filter(([id]) => !cases.has(id))
            .sort(([a], [b]) => byId(a, b))
            .map(([id, locations]) => `${id} (${locations.join(', ')})`),
        'Established rules verified by no case': established
            .filter((id) => !coveredRules.has(id))
            .sort(byId),
        'Cases that refer to no rule or to an unknown rule': [...cases]
            .filter(([, testCase]) => testCase.rules.length === 0 || testCase.rules.some((id) => !rules.has(id)))
            .map(([id, testCase]) => {
                const unknown = testCase.rules.filter((rule) => !rules.has(rule))
                return unknown.length === 0 ? `${id}: no rule` : `${id}: ${unknown.join(', ')}`
            }),
        'Ids defined twice': [...duplicateRules, ...duplicateCases],
        'Missing documents or test directories': [
            ...(rules.size === 0 ? [`no rule found in ${relative(ROOT, RULES_FILE)}`] : []),
            ...(cases.size === 0 ? [`no case found in ${relative(ROOT, PLAN_FILE)}`] : []),
            ...missingDirs,
        ],
    }

    console.log('Traceability check')
    console.log('')
    console.log(`Rules:             ${rules.size} (${established.length} established, ${pendingRules.length} pending decision)`)
    console.log(`Cases:             ${cases.size} (${pendingCases.length} linked to a pending decision: ${pendingCases.sort(byId).join(', ') || 'none'})`)
    console.log(`Ids in the tests:  ${inTests.size} distinct case ids in ${fileCount} file${fileCount === 1 ? '' : 's'}`)
    if (commentOnly.length > 0) {
        console.log(`Comment only:      ${commentOnly.sort(byId).join(', ')} (not counted as tests)`)
    }
    console.log('')

    let total = 0
    for (const [title, items] of Object.entries(problems)) {
        if (items.length === 0) {
            continue
        }
        total += items.length
        console.log(`${title} (${items.length}):`)
        if (items.every((item) => RULE_ID.test(item) || CASE_ID.test(item))) {
            // Bare ids: several per line, to keep a long list readable.
            for (let i = 0; i < items.length; i += 8) {
                console.log(`  ${items.slice(i, i + 8).join(', ')}`)
            }
        } else {
            for (const item of items) {
                console.log(`  - ${item}`)
            }
        }
        console.log('')
    }

    if (total === 0) {
        console.log('OK: every case has a test, every test id is in the plan, every established rule is verified by a case.')
    } else {
        console.log(`FAILED: ${total} problem(s).`)
        process.exitCode = 1
    }
}

main()
