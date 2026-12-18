function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'className') {
      node.className = value;
    } else if (key === 'textContent') {
      node.textContent = value;
    } else if (key === 'dataset') {
      for (const [dk, dv] of Object.entries(value)) {
        node.dataset[dk] = dv;
      }
    } else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else {
      node.setAttribute(key, value === true ? '' : String(value));
    }
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

export function renderAccountSlot({ container, user, i18n, onSignIn, onSignOut }) {
  if (!user) {
    const btn = el('button', {
      type: 'button',
      className: 'btn btn-primary btn-compact',
      id: 'auth-open-btn',
      textContent: i18n.t('nav.signIn'),
      onClick: onSignIn,
    });
    container.replaceChildren(btn);
    return;
  }

  const chip = el('div', { className: 'account-chip' }, [
    el('span', {
      className: 'account-name',
      textContent: i18n.t('auth.signedInAs', { name: user.displayName }),
    }),
    el('span', {
      className: 'account-role',
      textContent: i18n.t(`roles.${user.role}`),
    }),
  ]);

  const signOutBtn = el('button', {
    type: 'button',
    className: 'btn btn-ghost btn-compact',
    textContent: i18n.t('nav.signOut'),
    onClick: onSignOut,
  });

  container.replaceChildren(chip, signOutBtn);
}

export function populateLabSelects({ filterSelect, createSelect, labs, selectedFilterLab, i18n }) {
  const filterOptions = [
    el('option', { value: '', textContent: i18n.t('filters.allLabs') }),
    ...labs.map((lab) =>
      el('option', {
        value: lab.id,
        selected: lab.id === selectedFilterLab,
        textContent: `${lab.code} — ${lab.name}`,
      }),
    ),
  ];
  filterSelect.replaceChildren(...filterOptions);
  filterSelect.value = selectedFilterLab || '';

  const previousCreateValue = createSelect.value;
  const createOptions = [
    el('option', { value: '', textContent: i18n.t('create.labPlaceholder') }),
    ...labs.map((lab) =>
      el('option', {
        value: lab.id,
        textContent: `${lab.code} — ${lab.name}`,
      }),
    ),
  ];
  createSelect.replaceChildren(...createOptions);
  if (previousCreateValue && labs.some((l) => l.id === previousCreateValue)) {
    createSelect.value = previousCreateValue;
  }
}

export function renderMetrics({ requests, labs, i18n }) {
  const openCount = requests.filter((r) => r.status === 'open').length;
  const progressCount = requests.filter((r) => r.status === 'in_progress').length;
  const resolvedCount = requests.filter((r) => r.status === 'resolved').length;

  document.getElementById('metric-open').textContent = i18n.formatNumber(openCount);
  document.getElementById('metric-progress').textContent = i18n.formatNumber(progressCount);
  document.getElementById('metric-resolved').textContent = i18n.formatNumber(resolvedCount);
  document.getElementById('metric-labs').textContent = i18n.formatNumber(labs.length);
}

export function renderResultsCount({ element, count, i18n }) {
  if (count === 1) {
    element.textContent = i18n.t('filters.resultsCountSingle');
  } else {
    element.textContent = i18n.t('filters.resultsCount', { count: i18n.formatNumber(count) });
  }
}

export function renderRequestsGrid({ container, requests, user, i18n, onReview, onResetFilters }) {
  if (requests.length === 0) {
    const empty = el('div', { className: 'empty-state' }, [
      el('h3', { textContent: i18n.t('empty.title') }),
      el('p', { textContent: i18n.t('empty.body') }),
      el('button', {
        type: 'button',
        className: 'btn btn-ghost btn-compact',
        textContent: i18n.t('empty.action'),
        onClick: onResetFilters,
      }),
    ]);
    container.replaceChildren(empty);
    return;
  }

  const cards = requests.map((req) => {
    const canTechReview = Boolean(user && user.role === 'technician');
    const actionLabel = canTechReview
      ? i18n.t('card.reviewAction')
      : i18n.t('card.detailsAction');

    const children = [
      el('div', { className: 'card-top' }, [
        el('div', { className: 'ticket-meta' }, [
          el('span', {
            className: 'ticket-id',
            translate: 'no',
            textContent: i18n.t('card.ticketId', { id: req.id }),
          }),
          el('span', {
            className: 'lab-code-pill',
            translate: 'no',
            textContent: req.labCode,
          }),
        ]),
        el('span', {
          className: `badge badge-${req.status}`,
          textContent: i18n.t(`status.${req.status}`),
        }),
      ]),
      el('div', { className: 'card-location' }, [
        el('h3', { className: 'card-title', dir: 'ltr', translate: 'no', textContent: req.workstationId }),
        el('p', { className: 'card-sub', dir: 'auto', textContent: req.labName }),
      ]),
      el('p', { className: 'card-summary', dir: 'auto', textContent: req.summary }),
      el('div', { className: 'card-badges' }, [
        el('span', {
          className: 'badge badge-neutral',
          textContent: i18n.t(`category.${req.category}`),
        }),
        el('span', {
          className: `badge priority-${req.priority}`,
          textContent: i18n.t(`priority.${req.priority}`),
        }),
      ]),
    ];

    if (req.resolutionNote) {
      children.push(
        el('div', { className: 'card-note' }, [
          el('span', { className: 'card-note-label', textContent: i18n.t('card.noteLabel') }),
          el('span', { dir: 'auto', textContent: req.resolutionNote }),
        ]),
      );
    }

    children.push(
      el('div', { className: 'card-footer' }, [
        el('div', { className: 'card-footer-meta' }, [
          el('span', { textContent: i18n.t('card.reportedBy', { name: req.createdByName }) }),
          el('span', { textContent: i18n.t('card.updatedAt', { date: i18n.formatDate(req.updatedAt) }) }),
        ]),
        el('button', {
          type: 'button',
          className: 'btn btn-ghost btn-compact',
          textContent: actionLabel,
          onClick: () => onReview(req),
        }),
      ]),
    );

    return el('article', { className: 'request-card' }, children);
  });

  container.replaceChildren(...cards);
}

export function renderLabsGrid({ container, labs, allRequests, i18n, onSelectLab }) {
  const cards = labs.map((lab) => {
    const openCount = allRequests.filter((r) => r.labId === lab.id && r.status === 'open').length;
    return el('article', { className: 'lab-card' }, [
      el('div', { className: 'lab-card-head' }, [
        el('span', { className: 'lab-card-code', translate: 'no', textContent: lab.code }),
        el('span', {
          className: openCount > 0 ? 'badge badge-open' : 'badge badge-resolved',
          textContent: i18n.t('labs.openCount', { count: i18n.formatNumber(openCount) }),
        }),
      ]),
      el('h3', { className: 'lab-card-name', dir: 'auto', textContent: lab.name }),
      el('p', {
        className: 'lab-card-meta',
        textContent: `${i18n.t('labs.buildingFloor', { building: lab.building, floor: i18n.formatNumber(lab.floor) })} · ${i18n.t('labs.capacity', { count: i18n.formatNumber(lab.capacity) })}`,
      }),
      el('button', {
        type: 'button',
        className: 'btn btn-ghost btn-compact',
        textContent: i18n.t('labs.filterByLab'),
        onClick: () => onSelectLab(lab.id),
      }),
    ]);
  });

  container.replaceChildren(...cards);
}

export function renderReviewModal({
  titleEl,
  bodyEl,
  controlsEl,
  errorEl,
  request,
  user,
  i18n,
  confirmingCancel,
  onStartWork,
  onResolve,
  onAskCancel,
  onConfirmCancel,
  onDismissCancel,
  onClose,
}) {
  titleEl.textContent = i18n.t('review.dialogTitle', { id: request.id });
  errorEl.hidden = true;
  errorEl.textContent = '';

  const details = [
    el('div', { className: 'card-top' }, [
      el('span', {
        className: 'lab-code-pill',
        translate: 'no',
        textContent: i18n.t('review.labWorkstation', {
          lab: request.labCode,
          workstation: request.workstationId,
        }),
      }),
      el('span', {
        className: `badge badge-${request.status}`,
        textContent: i18n.t(`status.${request.status}`),
      }),
    ]),
    el('div', { className: 'card-badges' }, [
      el('span', { className: 'badge badge-neutral', textContent: i18n.t(`category.${request.category}`) }),
      el('span', { className: `badge priority-${request.priority}`, textContent: i18n.t(`priority.${request.priority}`) }),
    ]),
    el('div', { className: 'review-detail-block' }, [
      el('span', { className: 'review-detail-label', textContent: i18n.t('review.summaryLabel') }),
      el('p', { dir: 'auto', textContent: request.summary }),
    ]),
    el('p', {
      className: 'card-sub',
      textContent: i18n.t('review.metaReported', {
        name: request.createdByName,
        date: i18n.formatDate(request.createdAt),
      }),
    }),
    el('p', {
      className: 'card-sub',
      textContent: i18n.t('review.metaUpdated', {
        date: i18n.formatDate(request.updatedAt),
      }),
    }),
  ];

  if (request.resolutionNote) {
    details.push(
      el('div', { className: 'card-note' }, [
        el('span', { className: 'card-note-label', textContent: i18n.t('review.existingNoteLabel') }),
        el('span', { dir: 'auto', textContent: request.resolutionNote }),
      ]),
    );
  }

  bodyEl.replaceChildren(...details);

  const isTech = Boolean(user && user.role === 'technician');
  const isOwnerOpen = Boolean(user && user.role === 'student' && request.createdBy === user.id && request.status === 'open');
  const controlNodes = [];

  if (isTech && request.status === 'open') {
    const noteInput = el('textarea', {
      id: 'review-note-input',
      rows: '3',
      maxlength: '500',
      placeholder: i18n.t('review.notePlaceholder'),
    });
    controlNodes.push(
      el('div', { className: 'field' }, [
        el('label', { for: 'review-note-input', textContent: i18n.t('review.noteLabel') }),
        noteInput,
      ]),
    );
    controlNodes.push(
      el('div', { className: 'modal-actions' }, [
        el('button', {
          type: 'button',
          className: 'btn btn-ghost',
          textContent: i18n.t('review.close'),
          onClick: onClose,
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-danger',
          textContent: i18n.t('review.cancelTicket'),
          onClick: onAskCancel,
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          textContent: i18n.t('review.startWork'),
          onClick: (evt) => onStartWork(evt.currentTarget, noteInput.value),
        }),
      ]),
    );
  } else if (isTech && request.status === 'in_progress') {
    const noteInput = el('textarea', {
      id: 'review-note-input',
      rows: '3',
      maxlength: '500',
      placeholder: i18n.t('review.notePlaceholder'),
    });
    noteInput.value = request.resolutionNote || '';
    const noteErr = el('p', { className: 'field-error', id: 'err-review-note', hidden: true });

    controlNodes.push(
      el('div', { className: 'field' }, [
        el('label', { for: 'review-note-input', textContent: i18n.t('review.noteLabel') }),
        noteInput,
        el('p', { className: 'field-hint', textContent: i18n.t('review.noteHint') }),
        noteErr,
      ]),
    );
    controlNodes.push(
      el('div', { className: 'modal-actions' }, [
        el('button', {
          type: 'button',
          className: 'btn btn-ghost',
          textContent: i18n.t('review.close'),
          onClick: onClose,
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-danger',
          textContent: i18n.t('review.cancelTicket'),
          onClick: onAskCancel,
        }),
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          textContent: i18n.t('review.resolveAction'),
          onClick: (evt) => onResolve(evt.currentTarget, noteInput.value, noteInput, noteErr),
        }),
      ]),
    );
  } else {
    if (request.status === 'resolved') {
      controlNodes.push(
        el('div', { className: 'inline-alert', textContent: i18n.t('review.resolvedBanner') }),
      );
    } else if (!isTech) {
      controlNodes.push(
        el('p', { className: 'card-sub', textContent: i18n.t('review.studentReadOnly') }),
      );
    }

    const actions = [
      el('button', {
        type: 'button',
        className: 'btn btn-ghost',
        textContent: i18n.t('review.close'),
        onClick: onClose,
      }),
    ];
    if (isOwnerOpen || isTech) {
      actions.push(
        el('button', {
          type: 'button',
          className: 'btn btn-danger',
          textContent: i18n.t('review.cancelTicket'),
          onClick: onAskCancel,
        }),
      );
    }
    controlNodes.push(el('div', { className: 'modal-actions' }, actions));
  }

  if (confirmingCancel) {
    controlNodes.splice(0, controlNodes.length,
      el('div', { className: 'confirm-box' }, [
        el('p', { textContent: i18n.t('review.confirmCancelPrompt', { id: request.id }) }),
        el('div', { className: 'modal-actions' }, [
          el('button', {
            type: 'button',
            className: 'btn btn-ghost btn-compact',
            textContent: i18n.t('review.confirmCancelNo'),
            onClick: onDismissCancel,
          }),
          el('button', {
            type: 'button',
            className: 'btn btn-danger btn-compact',
            textContent: i18n.t('review.confirmCancelYes'),
            onClick: (evt) => onConfirmCancel(evt.currentTarget),
          }),
        ]),
      ]),
    );
  }

  controlsEl.replaceChildren(...controlNodes);
}

export function showToast(message, { isError = false } = {}) {
  const region = document.getElementById('status-live');
  if (!region) return;
  const toast = el('div', {
    className: isError ? 'toast toast-error' : 'toast',
    textContent: message,
  });
  region.replaceChildren(toast);
  window.setTimeout(() => {
    if (toast.parentElement === region) {
      toast.remove();
    }
  }, 4500);
}
