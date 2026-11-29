import { projects } from '../state.js'
import { toast } from '../toast.js'
import { esc } from './utils.js'

let currentEnvProjectId = null
let currentEnvList = []
let revealValues = false

/**
 * Opens the .env Variable Manager modal for a project.
 */
export async function openEnvModal(projectId) {
  const p = projects.find((x) => x.id === projectId)
  if (!p) return

  currentEnvProjectId = projectId
  revealValues = false

  const overlay = document.getElementById('env-modal-overlay')
  const title = document.getElementById('env-modal-title')
  const toggleBtn = document.getElementById('env-toggle-reveal-btn')
  if (!overlay || !title) return

  title.innerHTML = `.env Manager &middot; <span style="font-weight:400;color:var(--muted-foreground)">${esc(p.name)}</span>`
  if (toggleBtn) toggleBtn.textContent = 'Show Values'
  overlay.classList.add('open')

  try {
    currentEnvList = await window.electronAPI.readEnv({ projectPath: p.path })
  } catch {
    currentEnvList = []
  }

  renderEnvList()
}

export function closeEnvModal() {
  const overlay = document.getElementById('env-modal-overlay')
  if (overlay) overlay.classList.remove('open')
  currentEnvProjectId = null
  currentEnvList = []
  revealValues = false
}

function renderEnvList() {
  const container = document.getElementById('env-variables-list')
  if (!container) return

  if (currentEnvList.length === 0) {
    container.innerHTML =
      '<div class="env-empty-msg">No variables configured. Click "+ Add Variable" to create one.</div>'
    return
  }

  const trashSvg =
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>'

  container.innerHTML = currentEnvList
    .map(
      (item, index) => `
      <div class="env-var-row" data-index="${index}">
        <input type="text" class="env-input-key" value="${esc(item.key)}" placeholder="KEY" />
        <input type="${revealValues ? 'text' : 'password'}" class="env-input-val" value="${esc(item.value)}" placeholder="value" />
        <button class="btn-remove-var" type="button" data-index="${index}" title="Remove Variable">${trashSvg}</button>
      </div>
    `
    )
    .join('')
}

async function saveEnvVars() {
  if (!currentEnvProjectId) return
  const p = projects.find((x) => x.id === currentEnvProjectId)
  if (!p) return

  const validVars = currentEnvList.filter((item) => item.key && item.key.trim())
  const saveBtn = document.getElementById('env-modal-save-btn')
  if (saveBtn) {
    saveBtn.disabled = true
    saveBtn.textContent = 'Saving...'
  }

  const result = await window.electronAPI.writeEnv({ projectPath: p.path, envVars: validVars })

  if (saveBtn) {
    saveBtn.disabled = false
    saveBtn.textContent = 'Save Changes'
  }

  if (result.ok) {
    toast('.env file updated', 'success')
    closeEnvModal()
  } else {
    toast(`Failed to save: ${result.error}`, 'error')
  }
}

/**
 * Registers .env modal listeners once using event delegation.
 */
export function initEnvModalListeners() {
  document.getElementById('env-modal-close-btn')?.addEventListener('click', closeEnvModal)
  document.getElementById('env-modal-cancel-btn')?.addEventListener('click', closeEnvModal)
  document.getElementById('env-modal-save-btn')?.addEventListener('click', saveEnvVars)

  document.getElementById('env-add-var-btn')?.addEventListener('click', () => {
    currentEnvList.push({ key: '', value: '' })
    renderEnvList()
    const rows = document.querySelectorAll('#env-variables-list .env-input-key')
    rows[rows.length - 1]?.focus()
  })

  document.getElementById('env-toggle-reveal-btn')?.addEventListener('click', (e) => {
    revealValues = !revealValues
    e.currentTarget.textContent = revealValues ? 'Hide Values' : 'Show Values'
    renderEnvList()
  })

  document.getElementById('env-modal-overlay')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeEnvModal()
  })

  const list = document.getElementById('env-variables-list')
  list?.addEventListener('input', (e) => {
    const row = e.target.closest('.env-var-row')
    if (!row) return
    const idx = parseInt(row.dataset.index, 10)
    if (Number.isNaN(idx) || !currentEnvList[idx]) return

    if (e.target.classList.contains('env-input-key')) {
      const cleaned = e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '')
      currentEnvList[idx].key = cleaned
      if (e.target.value !== cleaned) e.target.value = cleaned
    } else if (e.target.classList.contains('env-input-val')) {
      currentEnvList[idx].value = e.target.value
    }
  })

  list?.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-remove-var')
    if (!btn) return
    const idx = parseInt(btn.dataset.index, 10)
    if (Number.isNaN(idx)) return
    currentEnvList.splice(idx, 1)
    renderEnvList()
  })
}
