import {
  projects,
  groups,
  statuses,
  activeTermTab,
  selectedFilter,
  searchQuery,
  selectedGroupId,
  setSelectedFilter,
  setSearchQuery,
  setSelectedGroupId,
} from '../state.js'
import { toast } from '../toast.js'
import { openTerminal } from '../terminal.js'
import { esc, inferPort, compactPath } from './utils.js'
import {
  runProject,
  stopProject,
  restartProject,
  duplicateProject,
  requestDeleteProject,
} from './lifecycle.js'
import { openProjectModal } from './project-modal.js'
import { openEnvModal } from './env-manager.js'

const VIEW_MODE_KEY = 'devlaunch_projects_view_mode'
const SORT_KEY = 'devlaunch_projects_sort'

let viewMode = localStorage.getItem(VIEW_MODE_KEY) || 'table'
let sortMode = localStorage.getItem(SORT_KEY) || 'running'

const ICONS = {
  play: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 3 20 12 6 21"/></svg>',
  stop: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>',
  restart: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>',
  term: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
  env: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
  copy: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  edit: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
  del: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
  extLink: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/></svg>',
  repo: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"/></svg>',
  folder: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
}

/**
 * Renders loading skeleton rows while project data is being fetched.
 */
export function renderSkeleton() {
  const emptyState = document.getElementById('empty-state')
  const tbody = document.getElementById('table-body')
  const grid = document.getElementById('projects-grid')
  const tableWrap = document.getElementById('projects-table')
  if (!tbody || !emptyState) return

  emptyState.style.display = 'none'
  if (grid) grid.style.display = 'none'
  if (tableWrap) tableWrap.style.display = 'block'

  tbody.innerHTML = Array.from({ length: 4 })
    .map(
      () => `
      <div class="table-row skeleton-row">
        <div class="td td-name">
          <div class="skeleton-icon skeleton-shimmer"></div>
          <div class="td-title-wrap">
            <div class="skeleton-text skeleton-title skeleton-shimmer"></div>
            <div class="skeleton-text skeleton-desc skeleton-shimmer"></div>
          </div>
        </div>
        <div class="td td-status"><div class="skeleton-badge skeleton-shimmer"></div></div>
        <div class="td td-path"><div class="skeleton-text skeleton-path skeleton-shimmer"></div></div>
        <div class="td td-cmd"><div class="skeleton-text skeleton-cmd skeleton-shimmer"></div></div>
        <div class="td td-actions">
          <div class="skeleton-action-btn skeleton-shimmer"></div>
          <div class="skeleton-action-btn skeleton-shimmer"></div>
          <div class="skeleton-action-btn skeleton-shimmer"></div>
        </div>
      </div>`
    )
    .join('')
}

function getFilteredAndSortedProjects() {
  const q = (searchQuery || '').trim().toLowerCase()

  const filtered = projects.filter((p) => {
    const matchSearch =
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.desc || '').toLowerCase().includes(q) ||
      (p.path || '').toLowerCase().includes(q) ||
      (p.command || '').toLowerCase().includes(q) ||
      (p.tags || []).some((t) => t.toLowerCase().includes(q))

    const st = statuses[p.id] || 'idle'
    const matchGroup = !selectedGroupId || p.groupId === selectedGroupId

    if (selectedFilter === 'running') return matchSearch && matchGroup && st === 'running'
    if (selectedFilter === 'stopped') return matchSearch && matchGroup && st !== 'running'
    return matchSearch && matchGroup
  })

  return filtered.sort((a, b) => {
    if (sortMode === 'running') {
      const aRun = statuses[a.id] === 'running' ? 0 : 1
      const bRun = statuses[b.id] === 'running' ? 0 : 1
      if (aRun !== bRun) return aRun - bRun
      return a.name.localeCompare(b.name)
    }
    if (sortMode === 'recent') {
      return (b.createdAt || 0) - (a.createdAt || 0)
    }
    return a.name.localeCompare(b.name)
  })
}

function renderToolbar(visibleCount) {
  const countEl = document.getElementById('projects-count-label')
  const groupPill = document.getElementById('projects-group-pill')
  const sortEl = document.getElementById('projects-sort-select')

  if (countEl) {
    const total = projects.length
    const running = projects.filter((p) => statuses[p.id] === 'running').length
    countEl.textContent =
      visibleCount === total
        ? `${total} project${total === 1 ? '' : 's'} · ${running} running`
        : `${visibleCount} of ${total} projects · ${running} running`
  }

  if (groupPill) {
    if (selectedGroupId) {
      const g = groups.find((x) => x.id === selectedGroupId)
      groupPill.style.display = 'inline-flex'
      groupPill.innerHTML = `${g?.icon || '📁'} <span>${esc(g?.name || 'Group')}</span> <button class="group-pill-clear" data-action="clear-group" title="Clear group filter">✕</button>`
    } else {
      groupPill.style.display = 'none'
    }
  }

  if (sortEl && sortEl.value !== sortMode) {
    sortEl.value = sortMode
  }

  document.querySelectorAll('.proj-view-toggle-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === viewMode)
  })
}

function buildBadges(p, isRunning) {
  const group = p.groupId ? groups.find((g) => g.id === p.groupId) : null
  const groupHtml = group
    ? `<span class="td-group">${group.icon || '📁'} ${esc(group.name)}</span>`
    : ''

  const port = inferPort(p)
  const portHtml = port
    ? `<button class="btn-port-badge ${isRunning ? 'live' : ''}" data-action="open-port" data-port="${esc(port)}" title="${isRunning ? `Open http://localhost:${esc(port)}` : `Configured port ${esc(port)}`}">:${esc(port)}</button>`
    : ''

  const tagsHtml =
    p.tags && p.tags.length > 0
      ? `<span class="td-tags">${p.tags.map((t) => `<span class="td-tag">${esc(t)}</span>`).join('')}</span>`
      : ''

  const appUrlHtml = p.appUrl
    ? `<button class="btn-url-badge btn-app-url" data-action="open-url" data-url="${esc(p.appUrl)}" title="Open App URL: ${esc(p.appUrl)}">${ICONS.extLink} App</button>`
    : ''
  const repoUrlHtml = p.repoUrl
    ? `<button class="btn-url-badge btn-repo-url" data-action="open-url" data-url="${esc(p.repoUrl)}" title="Open Repo URL: ${esc(p.repoUrl)}">${ICONS.repo} Repo</button>`
    : ''

  return { groupHtml, portHtml, tagsHtml, urlsHtml: appUrlHtml || repoUrlHtml ? `<span class="td-urls">${appUrlHtml}${repoUrlHtml}</span>` : '' }
}

function buildActions(p, isRunning) {
  return `
    ${
      !isRunning
        ? `<button class="btn-action-icon btn-play" data-action="run" title="Run">${ICONS.play}</button>`
        : `<button class="btn-action-icon btn-stop-icon" data-action="stop" title="Stop">${ICONS.stop}</button>
           <button class="btn-action-icon btn-restart" data-action="restart" title="Restart">${ICONS.restart}</button>`
    }
    <button class="btn-action-icon btn-term ${activeTermTab === p.id ? 'active' : ''}" data-action="terminal" title="Terminal">${ICONS.term}</button>
    <button class="btn-action-icon btn-env" data-action="env" title="Manage .env Variables">${ICONS.env}</button>
    <button class="btn-action-icon" data-action="duplicate" title="Duplicate Project">${ICONS.copy}</button>
    <button class="btn-action-icon" data-action="edit" title="Edit Project">${ICONS.edit}</button>
    <button class="btn-action-icon btn-del" data-action="delete" title="Delete Project">${ICONS.del}</button>
  `
}

function renderTableRow(p) {
  const st = statuses[p.id] || 'idle'
  const isRunning = st === 'running'
  const isError = st === 'error'
  const badgeClass = isRunning ? 'badge-running' : isError ? 'badge-error' : 'badge-idle'
  const badgeText = isRunning ? 'Running' : isError ? 'Error' : 'Idle'
  const accentColor = p.color || '#3b82f6'

  const { groupHtml, portHtml, tagsHtml, urlsHtml } = buildBadges(p, isRunning)

  return `
    <div class="table-row ${isRunning ? 'is-running' : ''}" data-id="${esc(p.id)}" style="--proj-accent: ${esc(accentColor)}">
      <div class="td td-name">
        <span class="td-icon" style="border-color: ${esc(accentColor)}33; background: ${esc(accentColor)}14">${p.icon || '🚀'}</span>
        <div class="td-title-wrap">
          <div class="td-title">
            <span class="td-title-text">${esc(p.name)}</span>
            ${portHtml}${groupHtml}${tagsHtml}${urlsHtml}
          </div>
          <div class="td-desc">${esc(p.desc || 'No description')}</div>
        </div>
      </div>
      <div class="td td-status">
        <span class="status-badge ${badgeClass}"><span class="status-dot"></span>${badgeText}</span>
      </div>
      <div class="td td-path" data-action="open-folder" title="${esc(p.path || '')}">
        ${p.path ? `${ICONS.folder} <span>${esc(compactPath(p.path))}</span>` : '<span class="muted-dash">—</span>'}
      </div>
      <div class="td td-cmd" data-action="copy-cmd" title="Click to copy: ${esc(p.command || '')}">
        <span class="cmd-prefix">$</span><span>${esc(p.command || '')}</span>
      </div>
      <div class="td td-actions">${buildActions(p, isRunning)}</div>
    </div>
  `
}

function renderGridCard(p) {
  const st = statuses[p.id] || 'idle'
  const isRunning = st === 'running'
  const isError = st === 'error'
  const badgeClass = isRunning ? 'badge-running' : isError ? 'badge-error' : 'badge-idle'
  const badgeText = isRunning ? 'Running' : isError ? 'Error' : 'Idle'
  const accentColor = p.color || '#3b82f6'

  const { groupHtml, portHtml, tagsHtml, urlsHtml } = buildBadges(p, isRunning)

  return `
    <div class="project-card ${isRunning ? 'is-running' : ''}" data-id="${esc(p.id)}" style="--proj-accent: ${esc(accentColor)}">
      <div class="project-card-accent"></div>
      <div class="project-card-head">
        <div class="project-card-identity">
          <span class="td-icon" style="border-color: ${esc(accentColor)}33; background: ${esc(accentColor)}18">${p.icon || '🚀'}</span>
          <div class="project-card-titles">
            <div class="project-card-name">${esc(p.name)}</div>
            <div class="project-card-sub">${portHtml}${groupHtml}</div>
          </div>
        </div>
        <span class="status-badge ${badgeClass}"><span class="status-dot"></span>${badgeText}</span>
      </div>
      <div class="project-card-desc">${esc(p.desc || 'No description provided')}</div>
      <div class="project-card-meta">
        <div class="project-card-meta-row" data-action="open-folder" title="${esc(p.path || '')}">
          ${ICONS.folder} <span>${esc(compactPath(p.path))}</span>
        </div>
        <div class="project-card-meta-row cmd-row" data-action="copy-cmd" title="Click to copy command">
          <span class="cmd-prefix">$</span> <span>${esc(p.command || '')}</span>
        </div>
      </div>
      ${tagsHtml || urlsHtml ? `<div class="project-card-tags">${tagsHtml}${urlsHtml}</div>` : ''}
      <div class="project-card-footer">${buildActions(p, isRunning)}</div>
    </div>
  `
}

function renderEmptyState() {
  const emptyState = document.getElementById('empty-state')
  if (!emptyState) return
  emptyState.style.display = 'flex'

  const hasProjects = projects.length > 0
  const title = hasProjects ? 'No matching projects' : 'No projects yet'
  const subtitle = hasProjects
    ? 'Try adjusting your search query, status filter, or group selection'
    : 'Create your first project to launch, monitor, and manage it from one place'
  const btnHtml = hasProjects
    ? '<button class="btn-secondary empty-cta-btn" data-action="clear-filters">Clear Filters</button>'
    : '<button class="btn-primary empty-cta-btn" data-action="new-project">+ New Project</button>'

  emptyState.innerHTML = `
    <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="3"/>
      <path d="M9 9l3 3 3-3"/><path d="M12 12v6"/>
    </svg>
    <p>${title}</p>
    <small>${subtitle}</small>
    ${btnHtml}
  `
}

/**
 * Renders the Projects view (toolbar, table or grid, and empty states).
 */
export function renderProjectsView() {
  const emptyState = document.getElementById('empty-state')
  const tbody = document.getElementById('table-body')
  const tableWrap = document.getElementById('projects-table')
  const grid = document.getElementById('projects-grid')
  if (!tbody || !emptyState) return

  const titleEl = document.getElementById('view-title')
  if (titleEl && document.getElementById('cards-area')?.classList.contains('active')) {
    if (selectedGroupId) {
      const g = groups.find((x) => x.id === selectedGroupId)
      titleEl.innerHTML = g ? `${g.icon || '📁'} <span>${esc(g.name)}</span>` : 'All Projects'
    } else {
      titleEl.textContent = 'All Projects'
    }
  }

  const visible = getFilteredAndSortedProjects()
  renderToolbar(visible.length)

  if (visible.length === 0) {
    if (tableWrap) tableWrap.style.display = 'none'
    if (grid) {
      grid.style.display = 'none'
      grid.innerHTML = ''
    }
    tbody.innerHTML = ''
    renderEmptyState()
    return
  }

  emptyState.style.display = 'none'

  if (viewMode === 'grid' && grid) {
    if (tableWrap) tableWrap.style.display = 'none'
    grid.style.display = 'grid'
    grid.innerHTML = visible.map(renderGridCard).join('')
  } else {
    if (grid) grid.style.display = 'none'
    if (tableWrap) tableWrap.style.display = 'block'
    tbody.innerHTML = visible.map(renderTableRow).join('')
  }
}

/**
 * Registers delegated event listeners for the Projects view.
 */
export function initProjectsViewListeners() {
  const cardsArea = document.getElementById('cards-area')
  if (!cardsArea) return

  cardsArea.addEventListener('click', (e) => {
    const viewBtn = e.target.closest('.proj-view-toggle-btn')
    if (viewBtn && viewBtn.dataset.mode) {
      viewMode = viewBtn.dataset.mode
      localStorage.setItem(VIEW_MODE_KEY, viewMode)
      renderProjectsView()
      return
    }

    const actionEl = e.target.closest('[data-action]')
    if (!actionEl) return

    const action = actionEl.dataset.action

    if (action === 'new-project') {
      openProjectModal('add')
      return
    }
    if (action === 'clear-group') {
      setSelectedGroupId(null)
      return
    }
    if (action === 'clear-filters') {
      const searchInput = document.getElementById('search-input')
      if (searchInput) searchInput.value = ''
      setSearchQuery('')
      setSelectedGroupId(null)
      setSelectedFilter('all')
      document.querySelectorAll('.filter-tab').forEach((b) => {
        b.classList.toggle('active', b.dataset.filter === 'all')
      })
      return
    }

    const cardOrRow = actionEl.closest('[data-id]')
    const id = cardOrRow?.dataset.id
    if (!id) return
    const project = projects.find((x) => x.id === id)
    if (!project) return

    e.stopPropagation()

    switch (action) {
      case 'run':
        runProject(id)
        break
      case 'stop':
        stopProject(id)
        break
      case 'restart':
        restartProject(id)
        break
      case 'terminal':
        openTerminal(id)
        break
      case 'env':
        openEnvModal(id)
        break
      case 'duplicate':
        duplicateProject(id)
        break
      case 'edit':
        openProjectModal('edit', id)
        break
      case 'delete':
        requestDeleteProject(id)
        break
      case 'open-folder':
        if (project.path) window.electronAPI.openFolder(project.path)
        break
      case 'open-url': {
        const url = actionEl.dataset.url
        if (url) window.electronAPI.openExternal(url)
        break
      }
      case 'open-port': {
        const port = actionEl.dataset.port
        if (port) window.electronAPI.openExternal(`http://localhost:${port}`)
        break
      }
      case 'copy-cmd':
        if (project.command && navigator.clipboard) {
          navigator.clipboard.writeText(project.command)
          toast('Command copied to clipboard', 'success')
        }
        break
    }
  })

  document.getElementById('projects-sort-select')?.addEventListener('change', (e) => {
    sortMode = e.target.value
    localStorage.setItem(SORT_KEY, sortMode)
    renderProjectsView()
  })
}
