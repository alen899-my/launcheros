import { projects, statuses, activeTermTab, setActiveTermTab } from './state.js'
import { createXtermInstance } from './xterm-helper.js'
import { toast } from './toast.js'

const TERM_HEIGHT_KEY = 'devlaunch_term_height'
const terminalInstances = new Map() // projectId -> { term, fitAddon, fitAndNotify, dispose }
const terminalBuffers = new Map() // projectId -> string (stashed before open)

export const consoleBuffers = {}

const CONSOLE_PREFIX = '\x00CONSOLE:'
const CONSOLE_LOG_PATTERNS = [
  /^\[?(ERROR|WARN(?:ING)?|INFO|DEBUG|TRACE|FATAL)\]?:?\s+/i,
  /^\d{2}:\d{2}:\d{2}\s+\[?(ERROR|WARN(?:ING)?|INFO|DEBUG|TRACE|FATAL)\]?:?\s+/i,
  /^(error|warning|info|debug|trace):\s+/i,
]

function initTerminalInstance(id, container) {
  if (terminalInstances.has(id)) return terminalInstances.get(id)

  const instance = createXtermInstance(container, {
    onInput: (data) => window.electronAPI.sendInput({ projectId: id, data }),
    onResize: ({ cols, rows }) => window.electronAPI.projectResize({ projectId: id, cols, rows }),
  })

  terminalInstances.set(id, instance)

  if (terminalBuffers.has(id)) {
    instance.term.write(terminalBuffers.get(id))
    terminalBuffers.delete(id)
  }

  return instance
}

export function writeToTerminal(id, data) {
  if (!data) return
  const instance = terminalInstances.get(id)
  if (instance) {
    instance.term.write(data)
  } else {
    const existing = terminalBuffers.get(id) || ''
    terminalBuffers.set(id, existing + data)
  }
}

export function clearTerminalBuffer(id) {
  const instance = terminalInstances.get(id)
  if (instance) {
    instance.term.clear()
  }
  terminalBuffers.delete(id)
}

export function scrollToBottom(id) {
  const instance = terminalInstances.get(id)
  if (instance) {
    instance.term.scrollToBottom()
    instance.term.focus()
  }
}

export function copyTerminalOutput(id) {
  const instance = terminalInstances.get(id)
  if (!instance) return
  const term = instance.term
  let text = term.getSelection()
  if (!text) {
    const buf = term.buffer.active
    const lines = []
    for (let i = 0; i < buf.length; i++) {
      const line = buf.getLine(i)
      if (line) lines.push(line.translateToString(true))
    }
    text = lines.join('\n').trimEnd()
  }
  if (text) {
    navigator.clipboard?.writeText(text).then(() => {
      toast('Terminal output copied', 'success')
    }).catch(() => {})
  }
}

function updateToggleChevron(isCollapsed) {
  const svg = document.querySelector('#term-toggle-btn svg')
  if (svg) {
    svg.style.transform = isCollapsed ? 'rotate(0deg)' : 'rotate(180deg)'
    svg.style.transition = 'transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)'
  }
}

export function toggleTerminalPanel() {
  const panel = document.getElementById('terminal-panel')
  if (!panel) return
  const willExpand = panel.classList.contains('collapsed')
  panel.classList.toggle('collapsed')
  if (!willExpand) panel.classList.remove('maximized')

  updateToggleChevron(!willExpand)

  if (willExpand && activeTermTab) {
    setTimeout(() => {
      const instance = terminalInstances.get(activeTermTab)
      if (instance) {
        instance.fitAndNotify()
        instance.term.focus()
      }
    }, 60)
  }
}

export function toggleMaximizeTerminal() {
  const panel = document.getElementById('terminal-panel')
  if (!panel) return
  if (panel.classList.contains('collapsed')) {
    panel.classList.remove('collapsed')
    updateToggleChevron(false)
  }
  const isMax = panel.classList.toggle('maximized')
  const maxBtn = document.getElementById('term-maximize-btn')
  if (maxBtn) maxBtn.title = isMax ? 'Restore panel size' : 'Maximize panel'

  if (activeTermTab) {
    setTimeout(() => {
      const instance = terminalInstances.get(activeTermTab)
      if (instance) {
        instance.fitAndNotify()
        instance.term.focus()
      }
    }, 60)
  }
}

export function openTerminal(id) {
  const panel = document.getElementById('terminal-panel')
  if (!panel) return
  panel.classList.remove('collapsed')
  updateToggleChevron(false)
  ensureTerminalElements(id)
  switchTermTab(id)
}

export function ensureTerminalElements(id) {
  const p = projects.find((x) => x.id === id)
  const name = p ? p.name : id

  const tabRow = document.getElementById('term-tabs')
  const bodies = document.getElementById('term-bodies')
  if (!tabRow || !bodies) return

  const tabId = `term-tab-${id}`
  const bodyId = `term-body-${id}`
  const mountId = `term-xterm-${id}`

  if (!document.getElementById(tabId)) {
    const tab = document.createElement('div')
    tab.className = 'term-tab'
    tab.id = tabId
    tab.dataset.id = id
    tab.classList.toggle('running', (statuses[id] || 'idle') === 'running')
    tab.innerHTML = `<div class="tt-dot"></div><span class="tt-name">${esc(name)}</span><div class="tt-close" data-close="${esc(id)}" title="Close terminal">✕</div>`
    tabRow.appendChild(tab)
  }

  if (!document.getElementById(bodyId)) {
    const body = document.createElement('div')
    body.className = 'term-body'
    body.id = bodyId
    body.innerHTML = `<div class="term-xterm-mount" id="${mountId}"></div>`
    bodies.appendChild(body)

    const container = document.getElementById(mountId)
    if (container) {
      initTerminalInstance(id, container)
    }
  }

  const placeholder = document.getElementById('term-placeholder')
  if (placeholder) placeholder.style.display = 'none'
}

export function switchTermTab(id) {
  setActiveTermTab(id)

  document.querySelectorAll('.term-tab').forEach((t) => t.classList.toggle('active', t.dataset.id === id))
  document.querySelectorAll('.term-body').forEach((b) => b.classList.toggle('active', b.id === `term-body-${id}`))

  const instance = terminalInstances.get(id)
  if (instance) {
    setTimeout(() => {
      instance.fitAndNotify()
      instance.term.focus()
    }, 50)
  }

  updateTerminalBtnStates()
}

export function closeTermTab(id) {
  document.getElementById(`term-tab-${id}`)?.remove()
  document.getElementById(`term-body-${id}`)?.remove()

  const instance = terminalInstances.get(id)
  if (instance) {
    instance.dispose()
    terminalInstances.delete(id)
  }
  terminalBuffers.delete(id)

  if (activeTermTab !== id) {
    updateTerminalBtnStates()
    return
  }

  setActiveTermTab(null)
  const remaining = document.querySelectorAll('.term-tab')
  if (remaining.length > 0) {
    switchTermTab(remaining[remaining.length - 1].dataset.id)
    return
  }

  const panel = document.getElementById('terminal-panel')
  if (panel) {
    panel.classList.add('collapsed')
    panel.classList.remove('maximized')
  }
  updateToggleChevron(true)

  const placeholder = document.getElementById('term-placeholder')
  if (placeholder) placeholder.style.display = 'flex'

  updateTerminalBtnStates()
}

function updateTerminalBtnStates() {
  document.querySelectorAll('.btn-term').forEach((btn) => {
    const owner = btn.closest('[data-id]')
    if (owner) btn.classList.toggle('active', activeTermTab === owner.dataset.id)
  })
}

export function extractConsoleData(data) {
  const results = { clean: data, entries: [] }
  if (!data) return results

  if (data.indexOf(CONSOLE_PREFIX) !== -1) {
    const parts = data.split(CONSOLE_PREFIX)
    results.clean = parts[0] || ''
    for (let i = 1; i < parts.length; i++) {
      const entry = parts[i]
      const newlineIdx = entry.indexOf('\n')
      const line = newlineIdx !== -1 ? entry.substring(0, newlineIdx) : entry
      const rest = newlineIdx !== -1 ? entry.substring(newlineIdx + 1) : ''
      if (rest) results.clean += rest
      const colonIdx = line.indexOf(':')
      if (colonIdx !== -1) {
        const level = line.substring(0, colonIdx)
        const msg = line.substring(colonIdx + 1)
        results.entries.push({ level, msg })
      }
    }
    return results
  }

  const lines = data.split('\n')
  for (let i = 0; i < lines.length; i++) {
    for (const pattern of CONSOLE_LOG_PATTERNS) {
      const match = lines[i].match(pattern)
      if (match) {
        const level = match[1].toLowerCase().replace(/ing$/, '')
        results.entries.push({ level, msg: lines[i] })
        break
      }
    }
  }

  return results
}

export function appendConsoleOutput(id, level, msg) {
  if (!consoleBuffers[id]) consoleBuffers[id] = []
  consoleBuffers[id].push({ level, msg, time: Date.now() })
  if (consoleBuffers[id].length > 500) consoleBuffers[id].shift()
}

export function clearConsoleBuffer(id) {
  delete consoleBuffers[id]
}

export function updateTermTabStatus(id) {
  const tab = document.getElementById(`term-tab-${id}`)
  if (tab) tab.classList.toggle('running', (statuses[id] || 'idle') === 'running')
}

/**
 * Wires up VS Code-style drag-to-resize, maximize, copy, scroll-to-bottom, and clear controls.
 */
export function initTerminalPanelControls() {
  const panel = document.getElementById('terminal-panel')
  const bar = document.getElementById('term-bar')
  if (!panel || !bar) return

  const savedHeight = localStorage.getItem(TERM_HEIGHT_KEY)
  if (savedHeight) {
    panel.style.setProperty('--term-h', `${savedHeight}px`)
  }

  // Drag #term-bar vertically to resize terminal panel
  let dragging = false
  let startY = 0
  let startHeight = 0

  bar.addEventListener('mousedown', (e) => {
    if (e.target.closest('.term-tab, .term-ctrl-btn, .tt-close')) return
    if (panel.classList.contains('collapsed') || panel.classList.contains('maximized')) return
    dragging = true
    startY = e.clientY
    startHeight = panel.getBoundingClientRect().height
    panel.classList.add('resizing')
    document.body.style.cursor = 'row-resize'
    document.body.style.userSelect = 'none'
    e.preventDefault()
  })

  document.addEventListener('mousemove', (e) => {
    if (!dragging) return
    const delta = startY - e.clientY
    const maxH = Math.floor(window.innerHeight * 0.78)
    const nextH = Math.max(140, Math.min(maxH, Math.round(startHeight + delta)))
    panel.style.setProperty('--term-h', `${nextH}px`)
  })

  document.addEventListener('mouseup', () => {
    if (!dragging) return
    dragging = false
    panel.classList.remove('resizing')
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
    const finalH = Math.round(panel.getBoundingClientRect().height)
    if (finalH >= 140) localStorage.setItem(TERM_HEIGHT_KEY, String(finalH))
    if (activeTermTab) {
      terminalInstances.get(activeTermTab)?.fitAndNotify()
    }
  })

  document.getElementById('term-toggle-btn')?.addEventListener('click', toggleTerminalPanel)
  document.getElementById('term-maximize-btn')?.addEventListener('click', toggleMaximizeTerminal)
  document.getElementById('term-bottom-btn')?.addEventListener('click', () => {
    if (activeTermTab) scrollToBottom(activeTermTab)
  })
  document.getElementById('term-copy-btn')?.addEventListener('click', () => {
    if (activeTermTab) copyTerminalOutput(activeTermTab)
  })
  document.getElementById('term-clear-btn')?.addEventListener('click', () => {
    if (activeTermTab) clearTerminalBuffer(activeTermTab)
  })
}

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
