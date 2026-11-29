import { 
  setProjects, 
  setGroups, 
  setStatuses, 
  setTerminalBuffers, 
  setSearchQuery, 
  setSelectedFilter, 
  statuses, 
  terminalBuffers, 
  activeTermTab, 
  groups, 
  currentUser,
  subscribe,
  setSelectedGroupId
} from './state.js'
import { renderSidebar, updateStats } from './sidebar.js'
import {
  renderProjectsView,
  renderSkeleton,
  initProjectsViewListeners,
  initLifecycleListeners,
  initProjectModalListeners,
  initEnvModalListeners,
  openProjectModal,
  closeProjectModal,
  closeEnvModal,
  renderGroupSelect,
} from './projects/index.js'
import { closeConflictModal, closeDeleteConfirmModal } from './projects/lifecycle.js'
import { 
  writeToTerminal, 
  updateTermTabStatus, 
  ensureTerminalElements, 
  switchTermTab, 
  closeTermTab,
  appendConsoleOutput,
  clearConsoleBuffer,
  extractConsoleData,
  initTerminalPanelControls
} from './terminal.js'
import { openGroupModal, closeGroupModal, saveGroup, doDeleteGroup, renderGroupsTable } from './groups.js'
import { toast } from './toast.js'
import { startMonitoring, stopMonitoring } from './monitor.js'
import { startConsoleView, stopConsoleView, setConsoleFilter, doClearConsole } from './console.js'
import { startShellView, stopShellView, writeToShell, openShell, closeShell, switchShell, showProjectPicker } from './shell.js'
import { parseRequestData, tickMetrics, clearProjectMetrics } from './requestMetrics.js'
import { setupAuth, initAuthUI, logout, hideAuth } from './auth.js'
import { startGitView, stopGitView } from './git.js'


let currentView = 'projects'

async function init() {
  const user = setupAuth()
  if (!user) {
    initAuthUI(onAuthSuccess)
    return
  }
  hideAuth()
  await loadUserData(user)
  setupReactiveUI()
  setupListeners()
  setupIPCListeners()
  startMetricsInterval()
}

async function loadUserData(user) {
  renderSkeleton()
  const [loaded, loadedGroups] = await Promise.all([
    window.electronAPI.loadProjects(user.id),
    window.electronAPI.loadGroups(user.id)
  ])
  const st = {}
  const buf = {}
  loaded.forEach(p => { 
    st[p.id] = 'idle'
    buf[p.id] = '' 
  })
  setProjects(loaded)
  setGroups(loadedGroups)
  setStatuses(st)
  setTerminalBuffers(buf)
}

function onAuthSuccess(user) {
  hideAuth()
  loadUserData(user).then(() => {
    setupReactiveUI()
    setupListeners()
    setupIPCListeners()
    startMetricsInterval()
  })
}

function startMetricsInterval() {
  setInterval(() => {
    const runningIds = Object.entries(statuses)
      .filter(([, s]) => s === 'running')
      .map(([id]) => id)
    tickMetrics(runningIds)
  }, 2000)
}

// Reactive UI subscription to state updates
function setupReactiveUI() {
  buildUI()
  subscribe(() => {
    buildUI()
  })
}

function buildUI() {
  renderSidebar()
  renderProjectsView()
  updateStats()
  renderGroupsTable()
}

function setupIPCListeners() {
  window.electronAPI.onTerminalData(({ projectId, data }) => {
    parseRequestData(projectId, data)

    const { clean, entries } = extractConsoleData(data)
    
    for (const entry of entries) {
      appendConsoleOutput(projectId, entry.level, entry.msg)
    }

    // Ensure elements & tab exist in panel
    ensureTerminalElements(projectId)
    writeToTerminal(projectId, clean)
    updateTermTabStatus(projectId)
  })

  window.electronAPI.onShellData(({ projectId, data }) => {
    writeToShell(projectId, data)
  })

  window.electronAPI.onStatusChange(({ projectId, status, message }) => {
    statuses[projectId] = status
    buildUI()
    updateTermTabStatus(projectId)
    
    if (status === 'running') {
      toast('▶ Started', 'success')
    } else if (status === 'stopped' || status === 'error') {
      toast(status === 'stopped' ? '◼ Stopped' : (message || 'Process failed'), 'error')
      clearProjectMetrics(projectId)
      clearConsoleBuffer(projectId)
    }
  })
}

function switchView(view) {
  currentView = view
  document.querySelectorAll('.view-btn').forEach(b => b.classList.toggle('active', b.dataset.view === view))
  
  const panels = ['cards-area', 'monitor-view', 'console-view', 'shell-view', 'groups-area', 'git-view']
  panels.forEach(id => {
    const p = document.getElementById(id)
    if (!p) return
    const isTarget = (id === 'cards-area' && view === 'projects') ||
                     (id === 'monitor-view' && view === 'monitor') ||
                     (id === 'console-view' && view === 'console') ||
                     (id === 'shell-view' && view === 'shell') ||
                     (id === 'groups-area' && view === 'groups') ||
                     (id === 'git-view' && view === 'git')
    p.classList.toggle('active', isTarget)
  })

  const titleEl = document.getElementById('view-title')
  if (titleEl) {
    titleEl.textContent = view === 'projects' ? 'All Projects' : view === 'monitor' ? 'Monitor' : view === 'console' ? 'Console' : view === 'shell' ? 'Shell' : view === 'git' ? 'Git Logs' : 'Groups'
  }
  
  const filterTabs = document.querySelector('.filter-tabs')
  if (filterTabs) filterTabs.style.display = view === 'projects' ? 'flex' : 'none'
  
  const searchWrap = document.getElementById('search-wrap')
  if (searchWrap) searchWrap.style.display = view === 'projects' ? '' : 'none'

  if (view === 'monitor') {
    startMonitoring()
    stopConsoleView()
    stopShellView()
    stopGitView()
  } else if (view === 'console') {
    startConsoleView()
    stopMonitoring()
    stopShellView()
    stopGitView()
  } else if (view === 'shell') {
    startShellView()
    stopMonitoring()
    stopConsoleView()
    stopGitView()
  } else if (view === 'git') {
    startGitView()
    stopMonitoring()
    stopConsoleView()
    stopShellView()
  } else {
    stopMonitoring()
    stopConsoleView()
    stopShellView()
    stopGitView()
  }
  
  buildUI()
}

function setupListeners() {
  initProjectsViewListeners()
  initLifecycleListeners()
  initProjectModalListeners()
  initEnvModalListeners()

  document.getElementById('group-create-btn')?.addEventListener('click', () => openGroupModal('add'))
  document.getElementById('group-modal-close-btn')?.addEventListener('click', closeGroupModal)
  document.getElementById('group-modal-cancel-btn')?.addEventListener('click', closeGroupModal)
  document.getElementById('group-modal-save-btn')?.addEventListener('click', () => {
    saveGroup()
    renderGroupSelect()
  })
  document.getElementById('group-modal-overlay')?.addEventListener('click', e => { 
    if (e.target === e.currentTarget) closeGroupModal() 
  })

  document.getElementById('search-input')?.addEventListener('input', e => {
    setSearchQuery(e.target.value.toLowerCase())
  })

  document.querySelectorAll('.filter-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      setSelectedFilter(btn.dataset.filter)
      document.querySelectorAll('.filter-tab').forEach(b => b.classList.remove('active'))
      btn.classList.add('active')
    })
  })

  document.querySelectorAll('.view-btn').forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.dataset.view))
  })

  document.getElementById('stop-all-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('stop-all-btn')
    if (!btn) return
    btn.textContent = '■ Stopping...'
    btn.disabled = true
    await window.electronAPI.stopAll()
    btn.textContent = '■ Stop All'
    btn.disabled = false
  })

  initTerminalPanelControls()

  document.getElementById('logout-btn')?.addEventListener('click', () => {
    logout(() => {
      window.electronAPI.stopAll()
      setProjects([])
      setGroups([])
      setStatuses({})
      setTerminalBuffers({})
      document.getElementById('project-list').innerHTML = ''
      document.getElementById('table-body').innerHTML = ''
      document.getElementById('term-tabs').innerHTML = ''
      document.getElementById('term-bodies').innerHTML = '<div class="term-placeholder" id="term-placeholder"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg><span>Run a project to see its terminal output here</span></div>'
    })
  })

  // ─── Event Delegation setups for dynamic areas ──────────────────────

  // 1. Sidebar Menu Clicks
  document.getElementById('sidebar-menu')?.addEventListener('click', e => {
    const item = e.target.closest('.sidebar-item')
    if (!item) return
    if (item.id === 'menu-all-projects') {
      setSelectedGroupId(null)
      switchView('projects')
    } else if (item.id === 'menu-groups') {
      switchView('groups')
    }
  })

  // 1b. Groups Table Action Clicks
  document.getElementById('groups-table-body')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-action]')
    if (!btn) return
    e.stopPropagation()
    const id = btn.dataset.id
    const action = btn.dataset.action

    if (action === 'view-projects') {
      setSelectedGroupId(id)
      switchView('projects')
    } else if (action === 'edit-group') {
      openGroupModal('edit', id)
    } else if (action === 'delete-group') {
      doDeleteGroup(id)
    }
  })

  // 3. Shell tabs and closures
  document.getElementById('shell-tabs')?.addEventListener('click', e => {
    const closeBtn = e.target.closest('.shell-tab-close')
    if (closeBtn && closeBtn.dataset.close) {
      e.stopPropagation()
      closeShell(closeBtn.dataset.close)
      return
    }
    const tab = e.target.closest('.shell-tab')
    if (tab && tab.dataset.id) {
      switchShell(tab.dataset.id)
    }
  })

  // 4. Shell project picker
  document.getElementById('shell-add-btn')?.addEventListener('click', showProjectPicker)
  document.getElementById('shell-picker-list')?.addEventListener('click', e => {
    const btn = e.target.closest('.shell-picker-item')
    if (btn && btn.dataset.id) {
      openShell(btn.dataset.id)
      const overlay = document.getElementById('shell-picker-overlay')
      if (overlay) overlay.style.display = 'none'
    }
  })

  // 5. Terminal tabs and closures
  document.getElementById('term-tabs')?.addEventListener('click', e => {
    const closeBtn = e.target.closest('.tt-close')
    if (closeBtn && closeBtn.dataset.close) {
      e.stopPropagation()
      closeTermTab(closeBtn.dataset.close)
      return
    }
    const tab = e.target.closest('.term-tab')
    if (tab && tab.dataset.id) {
      switchTermTab(tab.dataset.id)
    }
  })

  // 6. Console filters
  document.getElementById('console-filter-bar')?.addEventListener('click', e => {
    const btn = e.target.closest('.con-filter-btn')
    if (btn && btn.dataset.filter) {
      setConsoleFilter(btn.dataset.filter)
    }
  })

  // 7. Console cards clear log
  document.getElementById('console-output-container')?.addEventListener('click', e => {
    const btn = e.target.closest('.con-view-clear')
    if (btn && btn.dataset.clear) {
      doClearConsole(btn.dataset.clear)
    }
  })

  // Global document events
  document.addEventListener('keydown', e => {
    if (e.ctrlKey && e.key === 'n') { 
      e.preventDefault()
      openProjectModal('add') 
    }
    if (e.key === 'Escape') {
      if (document.getElementById('delete-confirm-overlay')?.classList.contains('open')) {
        closeDeleteConfirmModal()
      } else if (document.getElementById('group-modal-overlay')?.classList.contains('open')) {
        closeGroupModal()
      } else if (document.getElementById('env-modal-overlay')?.classList.contains('open')) {
        closeEnvModal()
      } else if (document.getElementById('conflict-overlay')?.classList.contains('open')) {
        closeConflictModal()
      } else {
        closeProjectModal()
      }
    }
  })

  // Close overlays when clicking outside
  document.addEventListener('click', e => {
    const overlay = document.getElementById('shell-picker-overlay')
    if (overlay && overlay.style.display === 'block' && 
        !e.target.closest('#shell-picker-overlay') && 
        !e.target.closest('#shell-add-btn')) {
      overlay.style.display = 'none'
    }
  })
}

document.addEventListener('DOMContentLoaded', init)

window.addEventListener('error', e => {
  toast(`JS Error: ${e.message}`, 'error')
})

window.addEventListener('unhandledrejection', e => {
  toast(`Error: ${e.reason?.message || e.reason || 'Unknown'}`, 'error')
})
