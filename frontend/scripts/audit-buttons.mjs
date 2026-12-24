import fs from 'node:fs'
import path from 'node:path'

const VERBOSE = process.argv.includes('--verbose')

const srcDir = path.resolve(import.meta.dirname, '../src')
const EXCLUDED_FILES = new Set(['DevUiKitShowcase.vue'])

const HUE_BG_PATTERN =
  /\bbg-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d{2,3}(?:\/\d{1,3})?\b/
const LEGACY_RING_PATTERN = /\bring-blue-500\b/
const HOVER_SCALE_PATTERN = /\bhover:scale-(?:105|110)\b/
const BUTTON_TYPE_ATTR_PATTERN = /(?:^|\s)(?::|v-bind:)?type\s*=/
const CLASS_ATTR_PATTERN = /(?:^|\s)(?::|v-bind:)?class\s*=\s*(?:"([^"]*)"|'([^']*)')/g
const CLICK_ATTR_PATTERN = /(?:^|\s)@click(?:\.[a-z]+)*\s*=/
const ROLE_ATTR_PATTERN = /(?:^|\s)(?::|v-bind:)?role\s*=/
const NON_SEMANTIC_TAGS = new Set(['div', 'span', 'p', 'i', 'svg', 'font-awesome-icon'])

/**
 * Recursively collects all .vue files under a directory.
 * @param {string} dir
 * @param {string[]} out
 * @returns {string[]}
 */
function collectVueFiles(dir, out = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectVueFiles(fullPath, out)
    } else if (entry.isFile() && entry.name.endsWith('.vue') && !EXCLUDED_FILES.has(entry.name)) {
      out.push(fullPath)
    }
  }
  return out
}

/**
 * Computes 1-indexed line numbers for every newline offset in O(n).
 * @param {string} source
 * @returns {number[]}
 */
function buildLineStarts(source) {
  const starts = [0]
  for (let i = 0; i < source.length; i++) {
    if (source.charCodeAt(i) === 10) starts.push(i + 1)
  }
  return starts
}

/**
 * Binary-searches line number (1-indexed) for a character offset.
 * @param {number[]} lineStarts
 * @param {number} offset
 * @returns {number}
 */
function offsetToLine(lineStarts, offset) {
  let lo = 0
  let hi = lineStarts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (lineStarts[mid] <= offset) lo = mid
    else hi = mid - 1
  }
  return lo + 1
}

/**
 * Advances past a single opening/closing tag starting at `<` while respecting quoted attributes
 * (so `>` inside Vue handlers like `@click="e => ..."` does not end the tag early).
 * @param {string} source
 * @param {number} start
 * @returns {number} Index of the closing `>`, or -1 if unterminated.
 */
function findTagEnd(source, start) {
  let quote = ''
  for (let i = start + 1; i < source.length; i++) {
    const ch = source[i]
    if (quote) {
      if (ch === quote) quote = ''
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
    } else if (ch === '>') {
      return i
    }
  }
  return -1
}

/**
 * Extracts all top-level `<template>` ranges in a Vue SFC without regex backtracking.
 * Tracks nesting depth so `<template #slot>` blocks remain inside the outer range.
 * @param {string} source
 * @returns {Array<{ start: number, end: number }>}
 */
function extractTemplateRanges(source) {
  const ranges = []
  let depth = 0
  let rangeStart = -1
  let i = 0

  while (i < source.length) {
    const lt = source.indexOf('<', i)
    if (lt === -1) break

    if (source.startsWith('<!--', lt)) {
      const commentEnd = source.indexOf('-->', lt + 4)
      i = commentEnd === -1 ? source.length : commentEnd + 3
      continue
    }

    const gt = findTagEnd(source, lt)
    if (gt === -1) break

    const raw = source.slice(lt + 1, gt)
    const openMatch = raw.match(/^template(?=\s|$|\/)/)
    const closeMatch = raw.match(/^\/template(?=\s|$)/)

    if (openMatch && !raw.trimEnd().endsWith('/')) {
      if (depth === 0) rangeStart = gt + 1
      depth++
    } else if (closeMatch && depth > 0) {
      depth--
      if (depth === 0 && rangeStart !== -1) {
        ranges.push({ start: rangeStart, end: lt })
        rangeStart = -1
      }
    } else if (depth === 0) {
      const scriptOrStyle = raw.match(/^(script|style)(?=\s|$)/)
      if (scriptOrStyle) {
        const tag = scriptOrStyle[1]
        const closeToken = `</${tag}`
        const closeIdx = source.indexOf(closeToken, gt + 1)
        if (closeIdx !== -1) {
          const closeEnd = findTagEnd(source, closeIdx)
          i = closeEnd === -1 ? source.length : closeEnd + 1
          continue
        }
      }
    }

    i = gt + 1
  }

  return ranges
}

/**
 * Extracts concatenated static/dynamic class attribute values from a tag's attribute string.
 * @param {string} attrs
 * @returns {string}
 */
function extractClassValues(attrs) {
  const values = []
  CLASS_ATTR_PATTERN.lastIndex = 0
  let match = CLASS_ATTR_PATTERN.exec(attrs)
  while (match !== null) {
    values.push(match[1] ?? match[2] ?? '')
    match = CLASS_ATTR_PATTERN.exec(attrs)
  }
  return values.join(' ')
}

/**
 * Audits a single template slice for button consistency and accessibility regressions.
 * @param {string} source
 * @param {number} start
 * @param {number} end
 * @param {string} relPath
 * @param {number[]} lineStarts
 * @param {{ baseButtons: number, baseIconButtons: number, rawButtons: number, nonSemanticClickables: number }} stats
 * @param {string[]} errors
 * @param {string[]} infoItems
 */
function auditTemplateRange(source, start, end, relPath, lineStarts, stats, errors, infoItems) {
  let i = start
  while (i < end) {
    const lt = source.indexOf('<', i)
    if (lt === -1 || lt >= end) break

    if (source.startsWith('<!--', lt)) {
      const commentEnd = source.indexOf('-->', lt + 4)
      i = commentEnd === -1 ? end : commentEnd + 3
      continue
    }

    const gt = findTagEnd(source, lt)
    if (gt === -1 || gt >= end) break

    const raw = source.slice(lt + 1, gt)
    i = gt + 1

    if (!raw || raw[0] === '/' || raw[0] === '!') continue

    const nameMatch = raw.match(/^([A-Za-z][A-Za-z0-9-]*)/)
    if (!nameMatch) continue

    const tagName = nameMatch[1]
    const attrs = raw.slice(tagName.length)
    const line = offsetToLine(lineStarts, lt)

    if (tagName === 'BaseButton') {
      stats.baseButtons++
      const classes = extractClassValues(attrs)
      if (HOVER_SCALE_PATTERN.test(classes)) {
        errors.push(`${relPath}:${line} <BaseButton> uses banned hover scale class (${classes.match(HOVER_SCALE_PATTERN)[0]})`)
      }
    } else if (tagName === 'BaseIconButton') {
      stats.baseIconButtons++
      const classes = extractClassValues(attrs)
      if (HOVER_SCALE_PATTERN.test(classes)) {
        errors.push(`${relPath}:${line} <BaseIconButton> uses banned hover scale class (${classes.match(HOVER_SCALE_PATTERN)[0]})`)
      }
    } else if (tagName === 'button') {
      stats.rawButtons++
      if (!BUTTON_TYPE_ATTR_PATTERN.test(attrs)) {
        errors.push(`${relPath}:${line} <button> missing explicit type attribute`)
      }
      const classes = extractClassValues(attrs)
      const hueMatch = classes.match(HUE_BG_PATTERN)
      if (hueMatch) {
        errors.push(`${relPath}:${line} <button> uses hardcoded Tailwind bg hue (${hueMatch[0]})`)
      }
      const scaleMatch = classes.match(HOVER_SCALE_PATTERN)
      if (scaleMatch) {
        errors.push(`${relPath}:${line} <button> uses banned hover scale class (${scaleMatch[0]})`)
      }
    } else if (NON_SEMANTIC_TAGS.has(tagName) && CLICK_ATTR_PATTERN.test(attrs) && !ROLE_ATTR_PATTERN.test(attrs)) {
      stats.nonSemanticClickables++
      if (VERBOSE) {
        const preview = attrs.replace(/\s+/g, ' ').trim().slice(0, 140)
        infoItems.push(`${relPath}:${line} <${tagName}> ${preview}`)
      }
    }

    const classes = extractClassValues(attrs)
    if (LEGACY_RING_PATTERN.test(classes)) {
      errors.push(`${relPath}:${line} <${tagName}> uses legacy ring-blue-500 instead of theme-safe focus-visible ring`)
    }
  }
}

console.log('--- BUTTON & INTERACTIVE ELEMENT AUDIT ---')

const vueFiles = collectVueFiles(srcDir)
const stats = {
  baseButtons: 0,
  baseIconButtons: 0,
  rawButtons: 0,
  nonSemanticClickables: 0
}
const errors = []
const infoItems = []

for (const filePath of vueFiles) {
  const source = fs.readFileSync(filePath, 'utf8')
  const relPath = path.relative(path.resolve(srcDir, '..'), filePath).replaceAll('\\', '/')
  const lineStarts = buildLineStarts(source)
  const ranges = extractTemplateRanges(source)
  for (const range of ranges) {
    auditTemplateRange(source, range.start, range.end, relPath, lineStarts, stats, errors, infoItems)
  }
}

console.log(
  `Scanned ${vueFiles.length} Vue files | BaseButton: ${stats.baseButtons} | BaseIconButton: ${stats.baseIconButtons} | raw <button>: ${stats.rawButtons} | non-semantic @click (no role, info): ${stats.nonSemanticClickables}`
)

if (VERBOSE && infoItems.length > 0) {
  console.log('\nNon-semantic @click elements (info):')
  for (const [idx, item] of infoItems.entries()) {
    console.log(`  ${idx + 1}. ${item}`)
  }
}

if (errors.length > 0) {
  for (const err of errors) {
    console.error(`[FAIL] ${err}`)
  }
  console.error(`[FAIL] Found ${errors.length} button guardrail violation(s).`)
  process.exit(1)
}

console.log('[PASS] All button guardrails passed (0 violations).')
process.exit(0)
