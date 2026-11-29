/**
 * Shared VS Code-grade xterm.js factory with clipboard shortcuts,
 * right-click copy/paste, and ResizeObserver auto-fitting.
 */

const TERMINAL_THEME = {
  background: '#09090b',
  foreground: '#e4e4e7',
  cursor: '#3b82f6',
  cursorAccent: '#09090b',
  selectionBackground: 'rgba(59, 130, 246, 0.35)',
  black: '#18181b',
  red: '#ef4444',
  green: '#22c55e',
  yellow: '#eab308',
  blue: '#3b82f6',
  magenta: '#c084fc',
  cyan: '#06b6d4',
  white: '#e4e4e7',
  brightBlack: '#52525b',
  brightRed: '#f87171',
  brightGreen: '#4ade80',
  brightYellow: '#facc15',
  brightBlue: '#60a5fa',
  brightMagenta: '#d8b4fe',
  brightCyan: '#22d3ee',
  brightWhite: '#ffffff',
}

/**
 * Creates, opens, and wires an xterm.js Terminal instance inside `container`.
 * @param {HTMLElement} container
 * @param {object} opts
 * @param {(data: string) => void} opts.onInput - Called when user types or pastes into terminal
 * @param {(dims: {cols: number, rows: number}) => void} opts.onResize - Called when terminal dimensions change
 */
export function createXtermInstance(container, { onInput, onResize }) {
  const term = new window.Terminal({
    theme: TERMINAL_THEME,
    cursorBlink: true,
    cursorStyle: 'bar',
    fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
    fontSize: 12.5,
    lineHeight: 1.35,
    scrollback: 5000,
    allowProposedApi: true,
    rightClickSelectsWord: false,
  })

  const FitAddonClass = window.FitAddon?.FitAddon || window.FitAddon
  const fitAddon = new FitAddonClass()
  term.loadAddon(fitAddon)

  term.open(container)

  const fitAndNotify = () => {
    if (!container.offsetParent && container.clientWidth === 0) return
    try {
      fitAddon.fit()
      onResize?.({ cols: term.cols, rows: term.rows })
    } catch {
      // Ignore fit errors when container is hidden or zero-sized
    }
  }

  // VS Code-style keyboard shortcuts (Ctrl+C copy when selected, Ctrl+V paste, Ctrl+L clear)
  term.attachCustomKeyEventHandler((e) => {
    if (e.type !== 'keydown') return true
    const mod = e.ctrlKey || e.metaKey

    if (mod && e.key.toLowerCase() === 'c') {
      if (term.hasSelection()) {
        navigator.clipboard?.writeText(term.getSelection()).catch(() => {})
        term.clearSelection()
        return false
      }
      return true // Pass ^C (SIGINT) to PTY
    }

    if (mod && e.key.toLowerCase() === 'v') {
      e.preventDefault()
      navigator.clipboard
        ?.readText()
        .then((text) => {
          if (text) onInput?.(text)
        })
        .catch(() => {})
      return false
    }

    if (mod && e.shiftKey && e.key.toLowerCase() === 'c') {
      if (term.hasSelection()) {
        navigator.clipboard?.writeText(term.getSelection()).catch(() => {})
        term.clearSelection()
      }
      return false
    }

    if (mod && e.key.toLowerCase() === 'k') {
      term.clear()
      return false
    }

    return true
  })

  // Right-click: copy if text is selected, otherwise paste from clipboard
  container.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    if (term.hasSelection()) {
      navigator.clipboard?.writeText(term.getSelection()).catch(() => {})
      term.clearSelection()
    } else {
      navigator.clipboard
        ?.readText()
        .then((text) => {
          if (text) onInput?.(text)
        })
        .catch(() => {})
    }
  })

  term.onData((data) => onInput?.(data))
  term.onResize(({ cols, rows }) => onResize?.({ cols, rows }))

  // Auto-fit whenever the mount container changes size
  let resizeRaf = null
  const observer = new ResizeObserver(() => {
    if (resizeRaf) cancelAnimationFrame(resizeRaf)
    resizeRaf = requestAnimationFrame(fitAndNotify)
  })
  observer.observe(container)

  // Initial fit after layout settles
  setTimeout(fitAndNotify, 60)

  const dispose = () => {
    if (resizeRaf) cancelAnimationFrame(resizeRaf)
    observer.disconnect()
    term.dispose()
  }

  return { term, fitAddon, fitAndNotify, dispose }
}
