import { createHttpClient } from './http.js';
import { createLabCareService } from './request-service.js';
import { createI18n } from './i18n.js';
import {
  validateLoginForm,
  validateCreateForm,
  validateResolveNote,
} from './validation.js';
import {
  renderAccountSlot,
  populateLabSelects,
  renderMetrics,
  renderResultsCount,
  renderRequestsGrid,
  renderLabsGrid,
  renderReviewModal,
  showToast,
} from './ui.js';

const THEME_KEY = 'labcare_theme';

const state = {
  user: null,
  csrfToken: null,
  labs: [],
  allRequests: [],
  filteredRequests: [],
  filters: {
    q: '',
    labId: '',
    status: '',
    category: '',
    priority: '',
  },
  activeRequest: null,
  confirmingCancel: false,
  pendingOpenCreate: false,
  theme: 'light',
};

const i18n = createI18n();
const http = createHttpClient({ getCsrfToken: () => state.csrfToken });
const service = createLabCareService({ http });

// Cached DOM references
const dom = {
  accountSlot: document.getElementById('account-slot'),
  langToggle: document.getElementById('lang-toggle'),
  themeToggle: document.getElementById('theme-toggle'),
  newRequestBtn: document.getElementById('new-request-btn'),
  filterForm: document.getElementById('filter-form'),
  filterQ: document.getElementById('filter-q'),
  filterLab: document.getElementById('filter-lab'),
  filterStatus: document.getElementById('filter-status'),
  filterCategory: document.getElementById('filter-category'),
  filterPriority: document.getElementById('filter-priority'),
  filterResetBtn: document.getElementById('filter-reset-btn'),
  resultsCount: document.getElementById('results-count'),
  requestsFeedback: document.getElementById('requests-feedback'),
  requestsGrid: document.getElementById('requests-grid'),
  labsGrid: document.getElementById('labs-grid'),
  authDialog: document.getElementById('auth-dialog'),
  authForm: document.getElementById('auth-form'),
  authError: document.getElementById('auth-error'),
  authSubmitBtn: document.getElementById('auth-submit-btn'),
  loginUsername: document.getElementById('login-username'),
  loginPassword: document.getElementById('login-password'),
  createDialog: document.getElementById('create-dialog'),
  createForm: document.getElementById('create-form'),
  createError: document.getElementById('create-error'),
  createLab: document.getElementById('create-lab'),
  createWorkstation: document.getElementById('create-workstation'),
  createCategory: document.getElementById('create-category'),
  createPriority: document.getElementById('create-priority'),
  createSummary: document.getElementById('create-summary'),
  summaryCounter: document.getElementById('summary-counter'),
  createSubmitBtn: document.getElementById('create-submit-btn'),
  reviewDialog: document.getElementById('review-dialog'),
  reviewTitle: document.getElementById('review-dialog-title'),
  reviewBody: document.getElementById('review-body'),
  reviewError: document.getElementById('review-error'),
  reviewControls: document.getElementById('review-controls'),
  metaThemeColor: document.getElementById('meta-theme-color'),
};

function applyTheme(theme) {
  state.theme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = state.theme;
  if (dom.metaThemeColor) {
    dom.metaThemeColor.setAttribute('content', state.theme === 'dark' ? '#0B1220' : '#F3F5F9');
  }
  dom.themeToggle.textContent = i18n.t(state.theme === 'dark' ? 'nav.themeToLight' : 'nav.themeToDark');
  dom.themeToggle.setAttribute(
    'aria-label',
    i18n.t(state.theme === 'dark' ? 'nav.themeAriaLight' : 'nav.themeAriaDark'),
  );
  try {
    localStorage.setItem(THEME_KEY, state.theme);
  } catch {
    // Ignore storage issues
  }
}

function resolveInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage issues
  }
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function translateError(err) {
  if (err?.code && i18n.t(`errors.${err.code}`) !== `errors.${err.code}`) {
    return i18n.t(`errors.${err.code}`);
  }
  if (err?.kind === 'network') {
    return i18n.t('errors.NETWORK');
  }
  return i18n.t('errors.SERVER');
}

function clearFieldErrors(fields) {
  for (const field of fields) {
    const errEl = document.getElementById(`err-${field}`);
    if (errEl) {
      errEl.textContent = '';
      errEl.hidden = true;
    }
    const input = document.querySelector(`[name="${field}"]`);
    if (input) {
      input.removeAttribute('aria-invalid');
    }
  }
}

function showFieldError(field, message) {
  const errEl = document.getElementById(`err-${field}`);
  if (errEl) {
    errEl.textContent = message;
    errEl.hidden = false;
  }
  const input = document.querySelector(`[name="${field}"]`);
  if (input) {
    input.setAttribute('aria-invalid', 'true');
  }
}

function openDialog(dialog) {
  if (!dialog.open) {
    dialog.showModal();
  }
}

function closeDialog(dialog) {
  if (dialog.open) {
    dialog.close();
  }
}

function renderAll() {
  applyTheme(state.theme);
  renderAccountSlot({
    container: dom.accountSlot,
    user: state.user,
    i18n,
    onSignIn: () => openAuthModal(),
    onSignOut: () => handleLogout(),
  });
  populateLabSelects({
    filterSelect: dom.filterLab,
    createSelect: dom.createLab,
    labs: state.labs,
    selectedFilterLab: state.filters.labId,
    i18n,
  });
  renderMetrics({
    requests: state.allRequests,
    labs: state.labs,
    i18n,
  });
  renderResultsCount({
    element: dom.resultsCount,
    count: state.filteredRequests.length,
    i18n,
  });
  renderRequestsGrid({
    container: dom.requestsGrid,
    requests: state.filteredRequests,
    user: state.user,
    i18n,
    onReview: (req) => openReviewModal(req),
    onResetFilters: () => resetFilters(),
  });
  renderLabsGrid({
    container: dom.labsGrid,
    labs: state.labs,
    allRequests: state.allRequests,
    i18n,
    onSelectLab: (labId) => {
      state.filters.labId = labId;
      dom.filterLab.value = labId;
      refreshRequests();
      document.getElementById('requests-section').scrollIntoView({ behavior: 'smooth' });
    },
  });

  if (dom.reviewDialog.open && state.activeRequest) {
    renderActiveReview();
  }
}

function renderActiveReview() {
  renderReviewModal({
    titleEl: dom.reviewTitle,
    bodyEl: dom.reviewBody,
    controlsEl: dom.reviewControls,
    errorEl: dom.reviewError,
    request: state.activeRequest,
    user: state.user,
    i18n,
    confirmingCancel: state.confirmingCancel,
    onStartWork: (btn, note) => handleStatusChange(btn, 'in_progress', note),
    onResolve: (btn, note, noteInput, noteErr) => handleResolve(btn, note, noteInput, noteErr),
    onAskCancel: () => {
      state.confirmingCancel = true;
      renderActiveReview();
    },
    onConfirmCancel: (btn) => handleCancelRequest(btn),
    onDismissCancel: () => {
      state.confirmingCancel = false;
      renderActiveReview();
    },
    onClose: () => closeDialog(dom.reviewDialog),
  });
}

function openAuthModal() {
  dom.authError.hidden = true;
  clearFieldErrors(['username', 'password']);
  openDialog(dom.authDialog);
}

function openCreateModal() {
  if (!state.user) {
    state.pendingOpenCreate = true;
    showToast(i18n.t('create.signInRequired'));
    openAuthModal();
    return;
  }
  dom.createError.hidden = true;
  clearFieldErrors(['labId', 'workstationId', 'category', 'priority', 'summary']);
  dom.summaryCounter.textContent = `${dom.createSummary.value.length}/300`;
  openDialog(dom.createDialog);
}

function openReviewModal(request) {
  state.activeRequest = request;
  state.confirmingCancel = false;
  renderActiveReview();
  openDialog(dom.reviewDialog);
}

function syncFiltersToUrl() {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(state.filters)) {
    if (value) {
      url.searchParams.set(key, value);
    } else {
      url.searchParams.delete(key);
    }
  }
  window.history.replaceState({}, '', url);
}

function readFiltersFromUrl() {
  const params = new URLSearchParams(window.location.search);
  for (const key of Object.keys(state.filters)) {
    state.filters[key] = params.get(key) || '';
  }
  dom.filterQ.value = state.filters.q;
  dom.filterLab.value = state.filters.labId;
  dom.filterStatus.value = state.filters.status;
  dom.filterCategory.value = state.filters.category;
  dom.filterPriority.value = state.filters.priority;
}

async function refreshAllData() {
  dom.requestsFeedback.hidden = true;
  dom.requestsGrid.setAttribute('aria-busy', 'true');
  try {
    const [labs, allRequests, filteredRequests] = await Promise.all([
      service.listLabs(),
      service.listRequests({}),
      service.listRequests(state.filters),
    ]);
    state.labs = labs;
    state.allRequests = allRequests;
    state.filteredRequests = filteredRequests;
    renderAll();
  } catch (err) {
    dom.requestsFeedback.textContent = translateError(err);
    dom.requestsFeedback.hidden = false;
  } finally {
    dom.requestsGrid.setAttribute('aria-busy', 'false');
  }
}

async function refreshRequests() {
  syncFiltersToUrl();
  dom.requestsFeedback.hidden = true;
  dom.requestsGrid.setAttribute('aria-busy', 'true');
  try {
    const [allRequests, filteredRequests] = await Promise.all([
      service.listRequests({}),
      service.listRequests(state.filters),
    ]);
    state.allRequests = allRequests;
    state.filteredRequests = filteredRequests;
    renderAll();
  } catch (err) {
    dom.requestsFeedback.textContent = translateError(err);
    dom.requestsFeedback.hidden = false;
  } finally {
    dom.requestsGrid.setAttribute('aria-busy', 'false');
  }
}

function resetFilters() {
  state.filters = { q: '', labId: '', status: '', category: '', priority: '' };
  dom.filterQ.value = '';
  dom.filterLab.value = '';
  dom.filterStatus.value = '';
  dom.filterCategory.value = '';
  dom.filterPriority.value = '';
  refreshRequests();
}

async function restoreSession() {
  try {
    const data = await service.getSession();
    state.user = data.user;
    state.csrfToken = data.csrfToken;
  } catch {
    state.user = null;
    state.csrfToken = null;
  }
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  dom.authError.hidden = true;
  clearFieldErrors(['username', 'password']);

  const username = dom.loginUsername.value;
  const password = dom.loginPassword.value;
  const check = validateLoginForm({ username, password });
  if (!check.ok) {
    for (const [field, key] of Object.entries(check.errors)) {
      showFieldError(field, i18n.t(key));
    }
    const firstField = Object.keys(check.errors)[0];
    document.querySelector(`[name="${firstField}"]`)?.focus();
    return;
  }

  dom.authSubmitBtn.disabled = true;
  dom.authSubmitBtn.textContent = i18n.t('auth.submitting');
  try {
    const data = await service.login({ username: username.trim(), password });
    state.user = data.user;
    state.csrfToken = data.csrfToken;
    dom.authForm.reset();
    closeDialog(dom.authDialog);
    showToast(i18n.t('auth.signInSuccess', { name: state.user.displayName }));
    renderAll();

    if (state.pendingOpenCreate) {
      state.pendingOpenCreate = false;
      openCreateModal();
    }
  } catch (err) {
    dom.authError.textContent = translateError(err);
    dom.authError.hidden = false;
  } finally {
    dom.authSubmitBtn.disabled = false;
    dom.authSubmitBtn.textContent = i18n.t('auth.submit');
  }
}

async function handleLogout() {
  try {
    await service.logout();
  } catch {
    // Clear local session state regardless
  }
  state.user = null;
  state.csrfToken = null;
  showToast(i18n.t('auth.signOutSuccess'));
  renderAll();
}

async function handleCreateSubmit(event) {
  event.preventDefault();
  dom.createError.hidden = true;
  clearFieldErrors(['labId', 'workstationId', 'category', 'priority', 'summary']);

  const values = {
    labId: dom.createLab.value,
    workstationId: dom.createWorkstation.value,
    category: dom.createCategory.value,
    priority: dom.createPriority.value,
    summary: dom.createSummary.value,
  };

  const validLabIds = new Set(state.labs.map((l) => l.id));
  const check = validateCreateForm(values, validLabIds);
  if (!check.ok) {
    for (const [field, key] of Object.entries(check.errors)) {
      showFieldError(field, i18n.t(key));
    }
    const firstField = Object.keys(check.errors)[0];
    document.querySelector(`[name="${firstField}"]`)?.focus();
    return;
  }

  dom.createSubmitBtn.disabled = true;
  dom.createSubmitBtn.textContent = i18n.t('create.submitting');
  try {
    const created = await service.createRequest(check.normalized);
    dom.createForm.reset();
    dom.createPriority.value = 'medium';
    dom.summaryCounter.textContent = '0/300';
    closeDialog(dom.createDialog);
    showToast(
      i18n.t('create.successToast', {
        id: created.id,
        lab: created.labCode,
        workstation: created.workstationId,
      }),
    );
    await refreshRequests();
  } catch (err) {
    if (err.kind === 'auth') {
      state.user = null;
      state.csrfToken = null;
      closeDialog(dom.createDialog);
      renderAll();
      openAuthModal();
    } else if (err.kind === 'validation' && err.field) {
      showFieldError(err.field, i18n.t(`validation.${err.field}`) !== `validation.${err.field}` ? i18n.t(`validation.${err.field}`) : err.message);
      document.querySelector(`[name="${err.field}"]`)?.focus();
    } else {
      dom.createError.textContent = translateError(err);
      dom.createError.hidden = false;
    }
  } finally {
    dom.createSubmitBtn.disabled = false;
    dom.createSubmitBtn.textContent = i18n.t('create.submit');
  }
}

async function handleStatusChange(btn, status, note) {
  dom.reviewError.hidden = true;
  btn.disabled = true;
  btn.textContent = i18n.t('review.startingWork');
  try {
    const updated = await service.updateStatus(state.activeRequest.id, { status, note });
    state.activeRequest = updated;
    showToast(
      i18n.t('review.updateSuccess', {
        id: updated.id,
        status: i18n.t(`status.${updated.status}`),
      }),
    );
    await refreshRequests();
    renderActiveReview();
  } catch (err) {
    dom.reviewError.textContent = translateError(err);
    dom.reviewError.hidden = false;
    btn.disabled = false;
    btn.textContent = i18n.t('review.startWork');
  }
}

async function handleResolve(btn, note, noteInput, noteErr) {
  dom.reviewError.hidden = true;
  noteErr.hidden = true;
  noteInput.removeAttribute('aria-invalid');

  const check = validateResolveNote(note);
  if (!check.ok) {
    noteErr.textContent = i18n.t(check.errorKey);
    noteErr.hidden = false;
    noteInput.setAttribute('aria-invalid', 'true');
    noteInput.focus();
    return;
  }

  btn.disabled = true;
  btn.textContent = i18n.t('review.resolving');
  try {
    const updated = await service.updateStatus(state.activeRequest.id, {
      status: 'resolved',
      note: check.note,
    });
    state.activeRequest = updated;
    showToast(
      i18n.t('review.updateSuccess', {
        id: updated.id,
        status: i18n.t(`status.${updated.status}`),
      }),
    );
    await refreshRequests();
    closeDialog(dom.reviewDialog);
  } catch (err) {
    if (err.kind === 'validation' && err.field === 'note') {
      noteErr.textContent = i18n.t('validation.note');
      noteErr.hidden = false;
      noteInput.setAttribute('aria-invalid', 'true');
      noteInput.focus();
    } else {
      dom.reviewError.textContent = translateError(err);
      dom.reviewError.hidden = false;
    }
    btn.disabled = false;
    btn.textContent = i18n.t('review.resolveAction');
  }
}

async function handleCancelRequest(btn) {
  dom.reviewError.hidden = true;
  btn.disabled = true;
  btn.textContent = i18n.t('review.canceling');
  try {
    const canceledId = state.activeRequest.id;
    await service.cancelRequest(canceledId);
    state.activeRequest = null;
    state.confirmingCancel = false;
    closeDialog(dom.reviewDialog);
    showToast(i18n.t('review.cancelSuccess', { id: canceledId }));
    await refreshRequests();
  } catch (err) {
    dom.reviewError.textContent = translateError(err);
    dom.reviewError.hidden = false;
    btn.disabled = false;
    btn.textContent = i18n.t('review.confirmCancelYes');
  }
}

function wireEvents() {
  dom.langToggle.addEventListener('click', async () => {
    await i18n.toggleLang();
    renderAll();
  });

  dom.themeToggle.addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  });

  dom.newRequestBtn.addEventListener('click', openCreateModal);

  let searchTimer = null;
  dom.filterQ.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      state.filters.q = dom.filterQ.value;
      refreshRequests();
    }, 220);
  });

  for (const [el, key] of [
    [dom.filterLab, 'labId'],
    [dom.filterStatus, 'status'],
    [dom.filterCategory, 'category'],
    [dom.filterPriority, 'priority'],
  ]) {
    el.addEventListener('change', () => {
      state.filters[key] = el.value;
      refreshRequests();
    });
  }

  dom.filterResetBtn.addEventListener('click', resetFilters);
  dom.filterForm.addEventListener('submit', (e) => e.preventDefault());

  dom.authForm.addEventListener('submit', handleLoginSubmit);
  dom.createForm.addEventListener('submit', handleCreateSubmit);

  dom.createSummary.addEventListener('input', () => {
    dom.summaryCounter.textContent = `${dom.createSummary.value.length}/300`;
  });

  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dialog = document.getElementById(btn.dataset.closeDialog);
      if (dialog) closeDialog(dialog);
    });
  });

  // Close modal when clicking backdrop
  for (const dialog of [dom.authDialog, dom.createDialog, dom.reviewDialog]) {
    dialog.addEventListener('click', (evt) => {
      if (evt.target === dialog) {
        closeDialog(dialog);
      }
    });
  }
}

async function init() {
  const initialLang = i18n.detectInitialLang();
  await i18n.setLang(initialLang);
  applyTheme(resolveInitialTheme());
  readFiltersFromUrl();
  wireEvents();
  await restoreSession();
  await refreshAllData();
}

init();
