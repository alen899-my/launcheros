/**
 * Shared utilities for the Projects module.
 */

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const PORT_EXTRACTORS = [
  /--port[\s=]+(\d{2,5})\b/,
  /(?:^|\s)-p[\s=]+(\d{2,5})\b/,
  /\bPORT=(\d{2,5})\b/i,
  /(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{2,5})\b/,
]

// Only match unambiguous dev-server CLIs in the command itself (never name/desc/tags or generic npm/yarn scripts)
const SERVER_DEFAULT_PORTS = [
  { match: /\bvite\b/, port: '5173' },
  { match: /\bnext\s+dev\b/, port: '3000' },
  { match: /\bng\s+serve\b/, port: '4200' },
  { match: /\bmanage\.py\s+runserver\b/, port: '8000' },
  { match: /\buvicorn\b/, port: '8000' },
  { match: /\bflask\s+run\b/, port: '5000' },
  { match: /\bionic\s+serve\b/, port: '8100' },
  { match: /\bhugo\s+server\b/, port: '1313' },
  { match: /\bjekyll\s+serve\b/, port: '4000' },
]

/**
 * Determines a project's listening port only when explicitly configured,
 * specified in command flags, or launched via an unambiguous dev-server CLI.
 * Returns null for portless apps (CLI tools, mobile apps, Electron, workers, generic scripts).
 * @param {object} project
 * @returns {string|null}
 */
export function inferPort(project) {
  if (!project) return null
  if (project.port) return String(project.port).trim()

  const cmd = (project.command || '').trim()
  if (!cmd) return null

  for (const pattern of PORT_EXTRACTORS) {
    const m = cmd.match(pattern)
    if (m) return m[1]
  }

  const lowerCmd = cmd.toLowerCase()
  for (const rule of SERVER_DEFAULT_PORTS) {
    if (rule.match.test(lowerCmd)) return rule.port
  }

  return null
}

/**
 * Extracts the last directory segment from a filesystem path for compact display.
 * @param {string} fullPath
 * @returns {string}
 */
export function compactPath(fullPath) {
  if (!fullPath) return '—'
  const normalized = fullPath.replace(/[\\/]+$/, '')
  const parts = normalized.split(/[\\/]/)
  if (parts.length <= 2) return normalized
  return `…/${parts.slice(-2).join('/')}`
}

/**
 * Extracts folder basename from a path.
 * @param {string} fullPath
 * @returns {string}
 */
export function pathBasename(fullPath) {
  if (!fullPath) return ''
  const parts = fullPath.replace(/[\\/]+$/, '').split(/[\\/]/)
  return parts[parts.length - 1] || ''
}

/**
 * Validates an optional HTTP/HTTPS URL.
 * @param {string} value
 * @returns {boolean}
 */
export function isValidUrl(value) {
  if (!value) return true
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}
