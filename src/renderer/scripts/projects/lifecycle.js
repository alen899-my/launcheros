import {
  projects,
  statuses,
  terminalBuffers,
  activeTermTab,
  setActiveTermTab,
  currentUser,
  notify,
} from '../state.js'
import { toast } from '../toast.js'
import { openTerminal, switchTermTab } from '../terminal.js'
import { esc, inferPort } from './utils.js'

let pendingRunId = null
let pendingDeleteId = null

/**
 * Finds running projects that are configured or inferred to use the given port.
 */
function findConflictingProjects(targetId, port) {
  const portStr = String(port).trim()
  if (!portStr) return []
  return projects.filter((p) => {
    if (p.id === targetId) return false
    if (statuses[p.id] !== 'running') return false
    const inferred = inferPort(p)
    return inferred && String(inferred).trim() === portStr
  })
}

/**
 * Opens the port conflict resolution modal.
 */
export function openConflictModal(conflicts, port, targetId) {
  pendingRunId = targetId
  const overlay = document.getElementById('conflict-overlay')
  if (!overlay) {
    toast('Conflict overlay not found', 'error')
    return
  }

  const portEl = document.getElementById('conflict-port')
  if (portEl) portEl.textContent = port

  const list = document.getElementById('conflict-list')
  if (list) {
    list.innerHTML = conflicts
      .map(
        (c) => `
      <div class="conflict-item" data-id="${esc(c.id)}">
        <span class="ci-icon">${c.icon || '🚀'}</span>
        <div class="ci-info">
          <div class="ci-name">${esc(c.name)}</div>
          <div class="ci-port">Port ${esc(port)}</div>
        </div>
        <button class="ci-stop-btn" type="button">Stop</button>
      </div>
    `
      )
      .join('')
  }

  overlay.classList.add('open')
}

export function closeConflictModal() {
  const overlay = document.getElementById('conflict-overlay')
  if (overlay) overlay.classList.remove('open')
  pendingRunId = null
}

/**
 * Starts a project process immediately without port checks.
 */
export function doRunProject(id) {
  const p = projects.find((x) => x.id === id)
  if (!p) return
  statuses[id] = 'running'
  terminalBuffers[id] = ''
  notify()
  openTerminal(id)
  window.electronAPI.runProject({ projectId: id, command: p.command, cwd: p.path })
}

/**
 * Checks for port conflicts (internal and OS-level) before starting a project.
 */
export async function runProject(id) {
  const p = projects.find((x) => x.id === id)
  if (!p) return
  if (!p.command) {
    toast('No start command configured', 'error')
    return
  }

  const port = inferPort(p)
  if (port) {
    const conflicts = findConflictingProjects(id, port)
    if (conflicts.length > 0) {
      toast(`Port ${port} is already in use by ${conflicts[0].name}`, 'error')
      openConflictModal(conflicts, port, id)
      return
    }

    try {
      const usedPorts = await window.electronAPI.getUsedPorts()
      if (usedPorts.includes(parseInt(port, 10))) {
        toast(`Port ${port} is in use by an external process`, 'error')
        openConflictModal(
          [{ id: '__external__', name: `External process on port ${port}`, icon: '🔌' }],
          port,
          id
        )
        return
      }
    } catch {
      // Proceed if OS port inspection is unavailable
    }
  }

  doRunProject(id)
}

export function stopProject(id) {
  window.electronAPI.stopProject({ projectId: id })
  statuses[id] = 'stopped'
  notify()
}

export function restartProject(id) {
  const p = projects.find((x) => x.id === id)
  if (!p) return
  stopProject(id)
  setTimeout(() => doRunProject(id), 350)
}

/**
 * Creates a duplicate of an existing project configuration.
 */
export function duplicateProject(id) {
  const src = projects.find((x) => x.id === id)
  if (!src) return

  const newId = `proj_${Date.now()}`
  const copy = {
    ...src,
    id: newId,
    name: `${src.name} (Copy)`,
    tags: [...(src.tags || [])],
    userId: currentUser?.id || src.userId || null,
    createdAt: Date.now(),
  }

  projects.push(copy)
  statuses[newId] = 'idle'
  terminalBuffers[newId] = ''
  window.electronAPI.saveProjects(projects)
  notify()
  toast(`Duplicated "${src.name}"`, 'success')
}

/**
 * Opens the custom delete confirmation modal for a project.
 */
export function requestDeleteProject(id) {
  const p = projects.find((x) => x.id === id)
  if (!p) return

  pendingDeleteId = id
  const overlay = document.getElementById('delete-confirm-overlay')
  const nameEl = document.getElementById('delete-confirm-name')
  if (!overlay) {
    executeDeleteProject(id)
    return
  }
  if (nameEl) nameEl.textContent = p.name
  overlay.classList.add('open')
}

export function closeDeleteConfirmModal() {
  const overlay = document.getElementById('delete-confirm-overlay')
  if (overlay) overlay.classList.remove('open')
  pendingDeleteId = null
}

function executeDeleteProject(id) {
  const p = projects.find((x) => x.id === id)
  const name = p?.name || 'Project'

  if (statuses[id] === 'running') stopProject(id)

  const idx = projects.findIndex((item) => item.id === id)
  if (idx !== -1) projects.splice(idx, 1)
  delete statuses[id]
  delete terminalBuffers[id]

  document.getElementById(`term-tab-${id}`)?.remove()
  document.getElementById(`term-body-${id}`)?.remove()

  if (activeTermTab === id) {
    setActiveTermTab(null)
    const remaining = document.querySelectorAll('.term-tab')
    if (remaining.length > 0) {
      switchTermTab(remaining[0].dataset.id)
    } else {
      const placeholder = document.getElementById('term-placeholder')
      if (placeholder) placeholder.style.display = 'flex'
    }
  }

  window.electronAPI.saveProjects(projects)
  notify()
  toast(`Deleted "${name}"`)
}

/**
 * Registers listeners for the port conflict and delete confirmation modals.
 */
export function initLifecycleListeners() {
  const conflictOverlay = document.getElementById('conflict-overlay')
  document.getElementById('conflict-close-btn')?.addEventListener('click', closeConflictModal)
  document.getElementById('conflict-cancel-btn')?.addEventListener('click', closeConflictModal)
  document.getElementById('conflict-run-anyway-btn')?.addEventListener('click', () => {
    const runId = pendingRunId
    closeConflictModal()
    if (runId) doRunProject(runId)
  })
  conflictOverlay?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeConflictModal()
  })

  document.getElementById('conflict-list')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('.ci-stop-btn')
    if (!btn) return
    const item = btn.closest('.conflict-item')
    if (!item) return

    const cid = item.dataset.id
    const portEl = document.getElementById('conflict-port')
    const port = portEl ? parseInt(portEl.textContent, 10) : 0

    btn.disabled = true
    btn.textContent = 'Stopping...'
    if (cid === '__external__') {
      if (port) await window.electronAPI.killPort(port)
    } else {
      stopProject(cid)
    }
    item.remove()

    const list = document.getElementById('conflict-list')
    if (list && list.querySelectorAll('.conflict-item').length === 0) {
      const runId = pendingRunId
      closeConflictModal()
      if (runId) setTimeout(() => doRunProject(runId), 300)
    }
  })

  document.getElementById('conflict-stop-btn')?.addEventListener('click', async () => {
    const items = conflictOverlay?.querySelectorAll('.conflict-item') || []
    const portEl = document.getElementById('conflict-port')
    const port = portEl ? parseInt(portEl.textContent, 10) : 0
    for (const item of items) {
      const cid = item.dataset.id
      if (cid === '__external__') {
        if (port) await window.electronAPI.killPort(port)
      } else {
        stopProject(cid)
      }
    }
    const runId = pendingRunId
    closeConflictModal()
    if (runId) setTimeout(() => doRunProject(runId), 300)
  })

  const deleteOverlay = document.getElementById('delete-confirm-overlay')
  document.getElementById('delete-confirm-close-btn')?.addEventListener('click', closeDeleteConfirmModal)
  document.getElementById('delete-confirm-cancel-btn')?.addEventListener('click', closeDeleteConfirmModal)
  deleteOverlay?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeDeleteConfirmModal()
  })
  document.getElementById('delete-confirm-btn')?.addEventListener('click', () => {
    const id = pendingDeleteId
    closeDeleteConfirmModal()
    if (id) executeDeleteProject(id)
  })
}
