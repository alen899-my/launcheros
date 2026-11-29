import {
  projects,
  groups,
  statuses,
  terminalBuffers,
  editingId,
  setEditingId,
  selectedEmoji,
  selectedColor,
  setSelectedEmoji,
  setSelectedColor,
  currentUser,
  notify,
} from '../state.js'
import { renderEmojiPicker, renderColorPicker } from '../emoji-picker.js'
import { toast } from '../toast.js'
import { esc, isValidUrl, pathBasename } from './utils.js'

/**
 * Opens the Add/Edit Project modal and populates fields.
 */
export function openProjectModal(mode, id = null) {
  setEditingId(mode === 'edit' ? id : null)
  const modal = document.getElementById('modal-overlay')
  const title = document.getElementById('modal-title')
  const saveBtn = document.getElementById('modal-save-btn')
  if (!modal || !title) return

  modal.classList.add('open')
  title.textContent = mode === 'edit' ? 'Edit Project' : 'New Project'
  if (saveBtn) saveBtn.textContent = mode === 'edit' ? 'Save Changes' : 'Create Project'

  renderGroupSelect()

  const portField = document.getElementById('form-port')
  if (mode === 'edit' && id) {
    const p = projects.find((x) => x.id === id)
    if (p) {
      document.getElementById('form-id').value = p.id
      document.getElementById('form-name').value = p.name || ''
      document.getElementById('form-desc').value = p.desc || ''
      document.getElementById('form-path').value = p.path || ''
      document.getElementById('form-cmd').value = p.command || ''
      if (portField) portField.value = p.port || ''
      document.getElementById('form-group').value = p.groupId || ''
      document.getElementById('form-tags').value = (p.tags || []).join(', ')
      document.getElementById('form-app-url').value = p.appUrl || ''
      document.getElementById('form-repo-url').value = p.repoUrl || ''
      setSelectedEmoji(p.icon || '🚀')
      setSelectedColor(p.color || '#3b82f6')
    }
  } else {
    document.getElementById('form-id').value = ''
    document.getElementById('form-name').value = ''
    document.getElementById('form-desc').value = ''
    document.getElementById('form-path').value = ''
    document.getElementById('form-cmd').value = ''
    if (portField) portField.value = ''
    document.getElementById('form-group').value = ''
    document.getElementById('form-tags').value = ''
    document.getElementById('form-app-url').value = ''
    document.getElementById('form-repo-url').value = ''
    setSelectedEmoji('🚀')
    setSelectedColor('#3b82f6')
  }

  renderEmojiPicker()
  renderColorPicker()

  setTimeout(() => document.getElementById('form-name')?.focus(), 50)
}

export function renderGroupSelect() {
  const sel = document.getElementById('form-group')
  if (!sel) return
  const current = sel.value
  sel.innerHTML =
    '<option value="">— No group —</option>' +
    groups.map((g) => `<option value="${esc(g.id)}">${g.icon || '📁'} ${esc(g.name)}</option>`).join('')
  sel.value = current || ''
}

export function closeProjectModal() {
  const modal = document.getElementById('modal-overlay')
  if (modal) modal.classList.remove('open')
  setEditingId(null)
}

export function saveProject() {
  const name = document.getElementById('form-name')?.value.trim() || ''
  const cmd = document.getElementById('form-cmd')?.value.trim() || ''
  const path_ = document.getElementById('form-path')?.value.trim() || ''
  const portRaw = document.getElementById('form-port')?.value.trim() || ''
  const appUrl = document.getElementById('form-app-url')?.value.trim() || ''
  const repoUrl = document.getElementById('form-repo-url')?.value.trim() || ''

  if (!name) {
    toast('Project name is required', 'error')
    document.getElementById('form-name')?.focus()
    return
  }
  if (!cmd) {
    toast('Start command is required', 'error')
    document.getElementById('form-cmd')?.focus()
    return
  }
  if (portRaw) {
    const portNum = Number(portRaw)
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      toast('Port must be a number between 1 and 65535', 'error')
      document.getElementById('form-port')?.focus()
      return
    }
  }
  if (!isValidUrl(appUrl)) {
    toast('App URL must start with http:// or https://', 'error')
    document.getElementById('form-app-url')?.focus()
    return
  }
  if (!isValidUrl(repoUrl)) {
    toast('Repository URL must start with http:// or https://', 'error')
    document.getElementById('form-repo-url')?.focus()
    return
  }

  const tagsRaw = document.getElementById('form-tags')?.value || ''
  const tags = [...new Set(tagsRaw.split(',').map((t) => t.trim()).filter(Boolean))]
  const id = editingId || `proj_${Date.now()}`
  const groupId = document.getElementById('form-group')?.value || null

  const existing = editingId ? projects.find((p) => p.id === editingId) : null
  const proj = {
    id,
    name,
    desc: document.getElementById('form-desc')?.value.trim() || '',
    path: path_,
    command: cmd,
    port: portRaw || null,
    groupId,
    tags,
    appUrl: appUrl || null,
    repoUrl: repoUrl || null,
    icon: selectedEmoji,
    color: selectedColor,
    userId: currentUser?.id || null,
    createdAt: existing?.createdAt || Date.now(),
  }

  if (editingId) {
    const idx = projects.findIndex((p) => p.id === editingId)
    if (idx !== -1) projects[idx] = proj
    toast('Project updated', 'success')
  } else {
    projects.push(proj)
    statuses[id] = 'idle'
    terminalBuffers[id] = ''
    toast('Project created', 'success')
  }

  window.electronAPI.saveProjects(projects)
  closeProjectModal()
  notify()
}

/**
 * Registers project modal listeners once to avoid duplicate listener leaks.
 */
export function initProjectModalListeners() {
  document.getElementById('add-project-btn')?.addEventListener('click', () => openProjectModal('add'))
  document.getElementById('modal-close-btn')?.addEventListener('click', closeProjectModal)
  document.getElementById('modal-cancel-btn')?.addEventListener('click', closeProjectModal)
  document.getElementById('modal-overlay')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeProjectModal()
  })
  document.getElementById('modal-save-btn')?.addEventListener('click', saveProject)

  document.getElementById('browse-btn')?.addEventListener('click', async () => {
    const folder = await window.electronAPI.selectFolder()
    if (!folder) return
    const pathEl = document.getElementById('form-path')
    const nameEl = document.getElementById('form-name')
    if (pathEl) pathEl.value = folder
    if (nameEl && !nameEl.value.trim()) {
      nameEl.value = pathBasename(folder)
    }
  })

  const cmdInput = document.getElementById('form-cmd')
  const portField = document.getElementById('form-port')
  cmdInput?.addEventListener('input', () => {
    if (!portField) return
    const val = cmdInput.value
    if (portField.value && editingId) return
    const m = val.match(/(?:--port[\s=]+|-p[\s=]+|\bPORT=|:)(\d{3,5})(?:\s|$|,)/i)
    if (m) portField.value = m[1]
    else if (!val && !editingId) portField.value = ''
  })

  document.querySelectorAll('.cmd-hint').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (cmdInput) {
        cmdInput.value = btn.dataset.cmd || ''
        cmdInput.dispatchEvent(new Event('input'))
      }
    })
  })
}
