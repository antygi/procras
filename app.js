(function () {
  const STORAGE_KEY = 'procras_pwa_v1';
  const COLORS = ['#007AFF', '#34C759', '#FF9500', '#AF52DE', '#FF2D55', '#5856D6', '#00C7BE', '#FF3B30'];
  const UNIT_PRESETS = ['km', 'hod', 'stran', 'úkolů', 'tréninků', 'Kč'];
  const CZ_DAYS_SHORT = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'];
  const CZ_DAYS_FULL = ['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota'];
  const CZ_MONTHS = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
  const CZ_MONTHS_GEN = ['ledna', 'února', 'března', 'dubna', 'května', 'června', 'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'];

  function toDateKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(key, delta) {
    const d = parseDateKey(key);
    d.setDate(d.getDate() + delta);
    return toDateKey(d);
  }

  function formatLongCz(key) {
    const d = parseDateKey(key);
    return `${CZ_DAYS_FULL[d.getDay()]} ${d.getDate()}. ${CZ_MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`;
  }

  function formatShortCz(key, todayKey) {
    if (key === todayKey) return 'Dnes';
    if (key === addDays(todayKey, 1)) return 'Zítra';
    if (key === addDays(todayKey, 2)) return 'Pozítří';
    if (key === addDays(todayKey, -1)) return 'Včera';
    const d = parseDateKey(key);
    return `${CZ_DAYS_SHORT[d.getDay()]} ${d.getDate()}. ${d.getMonth() + 1}.`;
  }

  function uid() {
    return Math.random().toString(36).slice(2, 10);
  }

  function createDefaultState() {
    const today = toDateKey(new Date());
    const tomorrow = addDays(today, 1);
    const g1 = 'goal_run';
    const g2 = 'goal_read';

    return {
      todayKey: today,
      selectedDate: today,
      planDate: tomorrow,
      activeTab: 'today',
      calendarOpen: false,
      calendarMonth: today.slice(0, 7),
      darkMode: false,
      streak: 3,
      bestStreak: 5,
      completedDays: {
        [addDays(today, -3)]: true,
        [addDays(today, -2)]: true,
        [addDays(today, -1)]: true
      },
      goals: [
        { id: g1, name: 'Uběhnout 100 km', target: 100, current: 32, unit: 'km', defaultStep: 5, quickSteps: [5, 10], color: '#007AFF' },
        { id: g2, name: 'Přečíst 500 stran', target: 500, current: 145, unit: 'stran', defaultStep: 20, quickSteps: [15, 30], color: '#34C759' }
      ],
      tasksByDate: {
        [today]: [
          { id: uid(), text: 'Ranní čtení 25 stran', done: true, goalId: g2, amount: 25, photo: null },
          { id: uid(), text: 'Týdenní revize poznámek', done: false, goalId: null, amount: 0, photo: null },
          { id: uid(), text: 'Odpolední výběh 6 km', done: false, goalId: g1, amount: 6, photo: null }
        ],
        [tomorrow]: [
          { id: uid(), text: 'Čtení před spaním 20 stran', done: false, goalId: g2, amount: 20, photo: null },
          { id: uid(), text: 'Naplánovat schůzky na zbytek týdne', done: false, goalId: null, amount: 0, photo: null }
        ]
      },
      shortcuts: [
        { id: 'sc_1', name: 'Režim Soustředění' },
        { id: 'sc_2', name: 'Odemknout aplikace' }
      ],
      shortcutPassTasks: true
    };
  }

  let state = loadState();
  let selectedGoalForNewTask = null;
  let manualAmountOverride = null;
  let pendingPhotoTarget = null;
  let activeLightboxTarget = null;
  let deferredInstallPrompt = null;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      const realToday = toDateKey(new Date());
      if (parsed.todayKey && parsed.todayKey !== realToday) {
        rolloverToDate(parsed, realToday);
      }
      return parsed;
    } catch (e) {
      return createDefaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      alert('Úložiště prohlížeče je plné. Zkus smazat starší fotku.');
    }
  }

  function rolloverToDate(st, targetDateKey) {
    let cursor = st.todayKey;
    while (cursor < targetDateKey) {
      const tasks = st.tasksByDate[cursor] || [];
      const allDone = tasks.length > 0 && tasks.every(t => t.done);
      if (allDone && !st.completedDays[cursor]) {
        st.completedDays[cursor] = true;
        st.streak = (st.streak || 0) + 1;
        if (st.streak > (st.bestStreak || 0)) st.bestStreak = st.streak;
      } else if (!st.completedDays[cursor] && tasks.length > 0) {
        st.streak = 0;
      }
      cursor = addDays(cursor, 1);
    }
    st.todayKey = targetDateKey;
    st.selectedDate = targetDateKey;
    if (st.planDate <= targetDateKey) {
      st.planDate = addDays(targetDateKey, 1);
    }
    st.calendarMonth = targetDateKey.slice(0, 7);
  }

  function extractNumberFromText(text) {
    const match = text.match(/(\d+(?:[.,]\d+)?)/);
    if (!match) return null;
    const val = parseFloat(match[1].replace(',', '.'));
    return isNaN(val) ? null : val;
  }

  function evaluateDayCompletion(dateKey) {
    const tasks = state.tasksByDate[dateKey] || [];
    const allDone = tasks.length > 0 && tasks.every(t => t.done);
    const wasDone = !!state.completedDays[dateKey];

    if (allDone && !wasDone) {
      state.completedDays[dateKey] = true;
      if (dateKey === state.todayKey) {
        state.streak += 1;
        if (state.streak > state.bestStreak) state.bestStreak = state.streak;
      }
    } else if (!allDone && wasDone) {
      delete state.completedDays[dateKey];
      if (dateKey === state.todayKey && state.streak > 0) {
        state.streak -= 1;
      }
    }
  }

  function toggleTask(dateKey, taskId) {
    const tasks = state.tasksByDate[dateKey] || [];
    const task = tasks.find(t => t.id === taskId);
    if (!task) return;

    task.done = !task.done;
    if (task.goalId && task.amount > 0) {
      const goal = state.goals.find(g => g.id === task.goalId);
      if (goal) {
        goal.current = Math.max(0, +(goal.current + (task.done ? task.amount : -task.amount)).toFixed(2));
      }
    }
    evaluateDayCompletion(dateKey);
    saveState();
    render();
  }

  function createPieSvg(percent, color, size) {
    const clamped = Math.max(0, Math.min(100, percent));
    const r = 16;
    const c = 2 * Math.PI * r;
    const dash = (clamped / 100) * c;
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 40 40" style="flex-shrink:0;">
        <circle cx="20" cy="20" r="${r}" fill="none" stroke="var(--elevated)" stroke-width="5.5"></circle>
        <circle cx="20" cy="20" r="${r}" fill="none" stroke="${color}" stroke-width="5.5"
          stroke-dasharray="${dash} ${c}" stroke-linecap="round"
          transform="rotate(-90 20 20)"></circle>
        <text x="20" y="21" text-anchor="middle" dominant-baseline="middle"
          fill="var(--text)" font-size="9.5" font-weight="700">${Math.round(clamped)}%</text>
      </svg>
    `;
  }

  function renderHeader() {
    document.body.classList.toggle('dark', !!state.darkMode);
    document.getElementById('theme-color-meta').setAttribute('content', state.darkMode ? '#000000' : '#F2F2F7');
    document.getElementById('streak-count').textContent = state.streak;
    document.getElementById('header-subtitle').textContent =
      `${formatLongCz(state.todayKey)} · Rekord ${state.bestStreak} ${state.bestStreak === 1 ? 'den' : state.bestStreak < 5 ? 'dny' : 'dní'}`;
  }

  function renderCalendar() {
    const [cy, cm] = state.calendarMonth.split('-').map(Number);
    document.getElementById('cal-month-title').textContent = `${CZ_MONTHS[cm - 1]} ${cy}`;
    document.getElementById('drawer-month-label').textContent = `${CZ_MONTHS[cm - 1]} ${cy}`;

    const toggleBtn = document.getElementById('cal-toggle-btn');
    const drawer = document.getElementById('month-drawer');
    toggleBtn.classList.toggle('open', !!state.calendarOpen);
    drawer.classList.toggle('hidden', !state.calendarOpen);

    const sel = parseDateKey(state.selectedDate);
    const dayOfWeek = (sel.getDay() + 6) % 7;
    const monday = new Date(sel);
    monday.setDate(sel.getDate() - dayOfWeek);

    const weekStrip = document.getElementById('week-strip');
    weekStrip.innerHTML = '';

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const key = toDateKey(d);
      const tasks = state.tasksByDate[key] || [];
      const isCompleted = !!state.completedDays[key];
      const goalColors = [...new Set(tasks.map(t => {
        const g = state.goals.find(goal => goal.id === t.goalId);
        return g ? g.color : null;
      }).filter(Boolean))].slice(0, 2);

      const dots = [];
      if (isCompleted) dots.push('<span class="dot" style="background:var(--green);"></span>');
      goalColors.forEach(c => dots.push(`<span class="dot" style="background:${c};"></span>`));
      if (!dots.length && tasks.length > 0) dots.push('<span class="dot" style="background:var(--text-tertiary);"></span>');

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `day-col ${key === state.todayKey ? 'today' : ''} ${key === state.selectedDate ? 'selected' : ''}`;
      btn.innerHTML = `
        <span class="day-name">${CZ_DAYS_SHORT[d.getDay()]}</span>
        <span class="day-num">${d.getDate()}</span>
        <span class="day-dots">${dots.join('')}</span>
      `;
      btn.addEventListener('click', () => selectCalendarDate(key));
      weekStrip.appendChild(btn);
    }

    if (!state.calendarOpen) return;

    const firstDay = new Date(cy, cm - 1, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const gridStart = new Date(cy, cm - 1, 1 - startOffset);
    const monthGrid = document.getElementById('month-grid');
    monthGrid.innerHTML = '';

    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      const key = toDateKey(d);
      const inMonth = d.getMonth() === cm - 1;
      const tasks = state.tasksByDate[key] || [];
      const isCompleted = !!state.completedDays[key];
      const hasPhoto = tasks.some(t => !!t.photo);

      const dots = [];
      if (isCompleted) dots.push(`<span class="dot" style="background:${key === state.selectedDate ? '#fff' : 'var(--green)'};"></span>`);
      else if (tasks.length > 0) dots.push(`<span class="dot" style="background:${key === state.selectedDate ? '#fff' : 'var(--blue)'};"></span>`);
      if (hasPhoto) dots.push(`<span class="dot" style="background:${key === state.selectedDate ? '#fff' : 'var(--orange)'};"></span>`);

      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `month-cell ${inMonth ? '' : 'other-month'} ${key === state.todayKey ? 'today' : ''} ${key === state.selectedDate ? 'selected' : ''}`;
      cell.innerHTML = `<span>${d.getDate()}</span><span class="day-dots">${dots.join('')}</span>`;
      cell.addEventListener('click', () => selectCalendarDate(key));
      monthGrid.appendChild(cell);
    }
  }

  function selectCalendarDate(key) {
    state.selectedDate = key;
    state.calendarMonth = key.slice(0, 7);
    if (key > state.todayKey) {
      state.planDate = key;
      state.activeTab = 'plan';
    } else {
      state.activeTab = 'today';
    }
    saveState();
    render();
  }

  function renderTabs() {
    const todayTasks = state.tasksByDate[state.todayKey] || [];
    const remainingToday = todayTasks.filter(t => !t.done).length;
    const planTasks = state.tasksByDate[state.planDate] || [];

    document.getElementById('badge-today').textContent = remainingToday;
    document.getElementById('badge-plan').textContent = planTasks.length;
    document.getElementById('badge-goals').textContent = state.goals.length;

    document.querySelectorAll('.seg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
    });

    document.getElementById('view-today').classList.toggle('hidden', state.activeTab !== 'today');
    document.getElementById('view-plan').classList.toggle('hidden', state.activeTab !== 'plan');
    document.getElementById('view-goals').classList.toggle('hidden', state.activeTab !== 'goals');
  }

  function renderTaskRow(task, dateKey, isPlanMode) {
    const li = document.createElement('li');
    li.className = 'task-row';

    const goal = task.goalId ? state.goals.find(g => g.id === task.goalId) : null;
    const goalBadge = goal
      ? `<span class="task-meta"><span class="dot" style="background:${goal.color};"></span>${escapeHtml(goal.name)}${task.amount ? ` · +${task.amount} ${escapeHtml(goal.unit)}` : ''}</span>`
      : '';

    const photoEl = task.photo
      ? `<img src="${task.photo}" alt="Fotka" class="task-thumb" data-action="view-photo" />`
      : `<button type="button" class="icon-action" data-action="upload-photo" title="Přidat fotku">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
        </button>`;

    const planControls = isPlanMode ? `
      <button type="button" class="icon-action" data-action="move-up" title="Posunout nahoru">↑</button>
      <button type="button" class="icon-action" data-action="move-down" title="Posunout dolů">↓</button>
      <button type="button" class="icon-action" data-action="delete" title="Smazat" style="color:var(--red);">✕</button>
    ` : '';

    li.innerHTML = `
      ${isPlanMode ? '' : `
        <button type="button" class="check-btn ${task.done ? 'done' : ''}" data-action="toggle" aria-label="Splnit úkol">
          ${task.done ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
        </button>
      `}
      <div class="task-main">
        <span class="task-text ${task.done && !isPlanMode ? 'done' : ''}" data-action="edit-text">${escapeHtml(task.text)}</span>
        ${goalBadge}
      </div>
      <div class="task-actions">
        ${photoEl}
        ${planControls}
      </div>
    `;

    li.addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target) return;
      const action = target.dataset.action;

      if (action === 'toggle') {
        toggleTask(dateKey, task.id);
      } else if (action === 'upload-photo') {
        pendingPhotoTarget = { dateKey, taskId: task.id };
        document.getElementById('photo-file-input').click();
      } else if (action === 'view-photo') {
        openLightbox(dateKey, task.id);
      } else if (action === 'edit-text' && isPlanMode) {
        const next = prompt('Upravit název úkolu:', task.text);
        if (next && next.trim()) {
          task.text = next.trim();
          if (task.goalId) {
            const parsed = extractNumberFromText(task.text);
            if (parsed !== null) task.amount = parsed;
          }
          saveState();
          render();
        }
      } else if (action === 'move-up') {
        const list = state.tasksByDate[dateKey];
        const idx = list.findIndex(t => t.id === task.id);
        if (idx > 0) {
          [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
          saveState();
          render();
        }
      } else if (action === 'move-down') {
        const list = state.tasksByDate[dateKey];
        const idx = list.findIndex(t => t.id === task.id);
        if (idx < list.length - 1) {
          [list[idx + 1], list[idx]] = [list[idx], list[idx + 1]];
          saveState();
          render();
        }
      } else if (action === 'delete') {
        state.tasksByDate[dateKey] = state.tasksByDate[dateKey].filter(t => t.id !== task.id);
        saveState();
        render();
      }
    });

    return li;
  }

  function renderTodayView() {
    const viewDate = state.selectedDate <= state.todayKey ? state.selectedDate : state.todayKey;
    const tasks = state.tasksByDate[viewDate] || [];
    const doneCount = tasks.filter(t => t.done).length;

    document.getElementById('today-heading').textContent = `${formatShortCz(viewDate, state.todayKey)} · ${formatLongCz(viewDate).split(' ').slice(1, 3).join(' ')}`;
    document.getElementById('today-progress-sub').textContent =
      tasks.length ? `${doneCount} z ${tasks.length} úkolů splněno` : 'Žádné naplánované úkoly pro tento den';

    const quickWrap = document.getElementById('today-quick-days');
    quickWrap.innerHTML = '';
    [state.todayKey, addDays(state.todayKey, 1), addDays(state.todayKey, 2)].forEach(k => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `day-chip ${k === viewDate ? 'active' : ''}`;
      btn.textContent = formatShortCz(k, state.todayKey);
      btn.addEventListener('click', () => selectCalendarDate(k));
      quickWrap.appendChild(btn);
    });

    const banner = document.getElementById('day-completed-banner');
    const allDone = tasks.length > 0 && doneCount === tasks.length;
    banner.classList.toggle('hidden', !allDone);
    if (allDone) {
      document.getElementById('banner-streak-text').textContent = `Streak ${state.streak} ${state.streak === 1 ? 'den' : 'dny'}`;
    }

    const listEl = document.getElementById('today-task-list');
    listEl.innerHTML = '';
    if (!tasks.length) {
      listEl.innerHTML = `<li class="empty-state">Pro tento den nemáš nic naplánováno.<br/>Přepni se na záložku <strong>Plán</strong> a připrav si úkoly na zítřek.</li>`;
      return;
    }
    tasks.forEach(t => listEl.appendChild(renderTaskRow(t, viewDate, false)));
  }

  function renderPlanView() {
    const targetDate = state.planDate;
    document.getElementById('plan-heading').textContent = `Plán na ${formatShortCz(targetDate, state.todayKey).toLowerCase()} · ${formatLongCz(targetDate).split(' ').slice(1, 3).join(' ')}`;

    const quickWrap = document.getElementById('plan-quick-days');
    quickWrap.innerHTML = '';
    const candidates = [addDays(state.todayKey, 1), addDays(state.todayKey, 2), addDays(state.todayKey, 3)];
    if (!candidates.includes(targetDate)) candidates.push(targetDate);

    candidates.forEach(k => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `day-chip ${k === targetDate ? 'active' : ''}`;
      btn.textContent = formatShortCz(k, state.todayKey);
      btn.addEventListener('click', () => {
        state.planDate = k;
        state.selectedDate = k;
        saveState();
        render();
      });
      quickWrap.appendChild(btn);
    });

    renderPlanGoalPicker();

    const listEl = document.getElementById('plan-task-list');
    const tasks = state.tasksByDate[targetDate] || [];
    listEl.innerHTML = '';
    if (!tasks.length) {
      listEl.innerHTML = `<li class="empty-state">Zatím prázdný plán pro tento den. Napiš první úkol výše.</li>`;
      return;
    }
    tasks.forEach(t => listEl.appendChild(renderTaskRow(t, targetDate, true)));
  }

  function renderPlanGoalPicker() {
    const wrap = document.getElementById('plan-goal-picker');
    wrap.innerHTML = '';

    const noneBtn = document.createElement('button');
    noneBtn.type = 'button';
    noneBtn.className = `goal-chip ${selectedGoalForNewTask === null ? 'selected' : ''}`;
    noneBtn.textContent = 'Bez cíle';
    noneBtn.addEventListener('click', () => {
      selectedGoalForNewTask = null;
      manualAmountOverride = null;
      renderPlanGoalPicker();
    });
    wrap.appendChild(noneBtn);

    state.goals.forEach(g => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `goal-chip ${selectedGoalForNewTask === g.id ? 'selected' : ''}`;
      chip.innerHTML = `<span class="dot" style="background:${g.color};"></span><span>${escapeHtml(g.name)}</span>`;
      chip.addEventListener('click', () => {
        selectedGoalForNewTask = g.id;
        manualAmountOverride = null;
        renderPlanGoalPicker();
      });
      wrap.appendChild(chip);
    });

    if (selectedGoalForNewTask) {
      const goal = state.goals.find(g => g.id === selectedGoalForNewTask);
      if (goal) {
        const textVal = document.getElementById('new-task-input').value;
        const parsed = extractNumberFromText(textVal);
        const effectiveAmount = manualAmountOverride !== null
          ? manualAmountOverride
          : (parsed !== null ? parsed : (goal.defaultStep || 0));

        const badge = document.createElement('button');
        badge.type = 'button';
        badge.className = 'detected-badge';
        badge.title = 'Klepnutím upravíš hodnotu';
        badge.textContent = `+${effectiveAmount} ${goal.unit} ✎`;
        badge.addEventListener('click', () => {
          const val = prompt(`Kolik (${goal.unit}) započítat po splnění?`, String(effectiveAmount));
          if (val !== null && !isNaN(parseFloat(val.replace(',', '.')))) {
            manualAmountOverride = parseFloat(val.replace(',', '.'));
            renderPlanGoalPicker();
          }
        });
        wrap.appendChild(badge);
      }
    }
  }

  function renderGoalsView() {
    const container = document.getElementById('goals-list');
    container.innerHTML = '';

    if (!state.goals.length) {
      container.innerHTML = `<div class="empty-state">Zatím nemáš žádný dlouhodobý cíl. Klikni na <strong>+ Nový cíl</strong>.</div>`;
      return;
    }

    state.goals.forEach(g => {
      const pct = g.target > 0 ? (g.current / g.target) * 100 : 0;
      const card = document.createElement('div');
      card.className = 'goal-card';

      const stepsHtml = (g.quickSteps || []).map(s =>
        `<button type="button" class="step-btn" data-add="${s}">+${s} ${escapeHtml(g.unit)}</button>`
      ).join('');

      card.innerHTML = `
        <div class="goal-top">
          ${createPieSvg(pct, g.color, parseInt(getComputedStyle(document.documentElement).getPropertyValue('--pie-size')) || 66)}
          <div class="goal-info">
            <div class="goal-title-row">
              <h3 class="goal-name">${escapeHtml(g.name)}</h3>
              <button type="button" class="icon-action" data-edit-goal="${g.id}" title="Upravit cíl">✎</button>
            </div>
            <p class="goal-stats">${g.current} / ${g.target} ${escapeHtml(g.unit)} (${Math.round(pct)} %)</p>
            <div class="goal-quick-row">
              ${stepsHtml}
              <button type="button" class="step-btn" data-custom-add="${g.id}">+ Vlastní</button>
            </div>
          </div>
        </div>
      `;

      card.addEventListener('click', (e) => {
        const addBtn = e.target.closest('[data-add]');
        if (addBtn) {
          const inc = parseFloat(addBtn.dataset.add);
          g.current = +(g.current + inc).toFixed(2);
          saveState();
          render();
          return;
        }
        const customBtn = e.target.closest('[data-custom-add]');
        if (customBtn) {
          const val = prompt(`Přičíst k cíli "${g.name}" (${g.unit}):`, String(g.defaultStep || 1));
          if (val !== null) {
            const num = parseFloat(val.replace(',', '.'));
            if (!isNaN(num)) {
              g.current = Math.max(0, +(g.current + num).toFixed(2));
              saveState();
              render();
            }
          }
          return;
        }
        const editBtn = e.target.closest('[data-edit-goal]');
        if (editBtn) {
          openGoalModal(g);
        }
      });

      container.appendChild(card);
    });
  }

  function render() {
    renderHeader();
    renderCalendar();
    renderTabs();
    renderTodayView();
    renderPlanView();
    renderGoalsView();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* Lightbox logika (zavření 4 způsoby) */
  function openLightbox(dateKey, taskId) {
    const task = (state.tasksByDate[dateKey] || []).find(t => t.id === taskId);
    if (!task || !task.photo) return;
    activeLightboxTarget = { dateKey, taskId };
    document.getElementById('lightbox-img').src = task.photo;
    document.getElementById('lightbox-caption').textContent = task.text;
    document.getElementById('photo-lightbox').classList.add('open');
  }

  function closeLightbox() {
    document.getElementById('photo-lightbox').classList.remove('open');
    activeLightboxTarget = null;
  }

  document.getElementById('lightbox-close-top').addEventListener('click', closeLightbox);
  document.getElementById('lightbox-close-bottom').addEventListener('click', closeLightbox);
  document.getElementById('photo-lightbox').addEventListener('click', (e) => {
    if (e.target.id === 'photo-lightbox') closeLightbox();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeLightbox();
      document.getElementById('goal-modal').classList.remove('open');
      document.getElementById('shortcuts-modal').classList.remove('open');
    }
  });

  document.getElementById('lightbox-replace-btn').addEventListener('click', () => {
    if (!activeLightboxTarget) return;
    pendingPhotoTarget = { ...activeLightboxTarget };
    document.getElementById('photo-file-input').click();
  });

  document.getElementById('lightbox-delete-btn').addEventListener('click', () => {
    if (!activeLightboxTarget) return;
    const { dateKey, taskId } = activeLightboxTarget;
    const task = (state.tasksByDate[dateKey] || []).find(t => t.id === taskId);
    if (task) task.photo = null;
    closeLightbox();
    saveState();
    render();
  });

  /* Zmenšení a uložení nahrané fotky přes Canvas */
  document.getElementById('photo-file-input').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file || !pendingPhotoTarget) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 640;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
          else { w = Math.round((w * maxDim) / h); h = maxDim; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);

        const { dateKey, taskId } = pendingPhotoTarget;
        const task = (state.tasksByDate[dateKey] || []).find(t => t.id === taskId);
        if (task) {
          task.photo = dataUrl;
          saveState();
          render();
          if (activeLightboxTarget && activeLightboxTarget.taskId === taskId) {
            document.getElementById('lightbox-img').src = dataUrl;
          }
        }
        pendingPhotoTarget = null;
        e.target.value = '';
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });

  /* Modál Cílů */
  let selectedGoalColor = COLORS[0];

  function openGoalModal(goal = null) {
    document.getElementById('goal-modal-title').textContent = goal ? 'Upravit cíl' : 'Nový dlouhodobý cíl';
    document.getElementById('goal-id').value = goal ? goal.id : '';
    document.getElementById('goal-name-input').value = goal ? goal.name : '';
    document.getElementById('goal-target-input').value = goal ? goal.target : '';
    document.getElementById('goal-current-input').value = goal ? goal.current : 0;
    document.getElementById('goal-unit-input').value = goal ? goal.unit : 'km';
    document.getElementById('goal-step-input').value = goal ? goal.defaultStep : 5;
    document.getElementById('goal-quick-input').value = goal ? (goal.quickSteps || []).join(', ') : '5, 10';
    selectedGoalColor = goal ? goal.color : COLORS[0];

    const delBtn = document.getElementById('delete-goal-btn');
    delBtn.style.display = goal ? 'inline-flex' : 'none';

    const presetsEl = document.getElementById('unit-presets');
    presetsEl.innerHTML = '';
    UNIT_PRESETS.forEach(u => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'step-btn';
      b.textContent = u;
      b.addEventListener('click', () => {
        document.getElementById('goal-unit-input').value = u;
      });
      presetsEl.appendChild(b);
    });

    const swatchesEl = document.getElementById('goal-color-swatches');
    swatchesEl.innerHTML = '';
    COLORS.forEach(c => {
      const s = document.createElement('button');
      s.type = 'button';
      s.className = `swatch ${c === selectedGoalColor ? 'selected' : ''}`;
      s.style.background = c;
      s.addEventListener('click', () => {
        selectedGoalColor = c;
        swatchesEl.querySelectorAll('.swatch').forEach(el => el.classList.remove('selected'));
        s.classList.add('selected');
      });
      swatchesEl.appendChild(s);
    });

    document.getElementById('goal-modal').classList.add('open');
  }

  document.getElementById('new-goal-btn').addEventListener('click', () => openGoalModal(null));
  document.getElementById('close-goal-modal').addEventListener('click', () => document.getElementById('goal-modal').classList.remove('open'));
  document.getElementById('cancel-goal-modal').addEventListener('click', () => document.getElementById('goal-modal').classList.remove('open'));

  document.getElementById('delete-goal-btn').addEventListener('click', () => {
    const id = document.getElementById('goal-id').value;
    if (!id) return;
    state.goals = state.goals.filter(g => g.id !== id);
    if (selectedGoalForNewTask === id) selectedGoalForNewTask = null;
    document.getElementById('goal-modal').classList.remove('open');
    saveState();
    render();
  });

  document.getElementById('goal-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = document.getElementById('goal-id').value;
    const name = document.getElementById('goal-name-input').value.trim();
    const target = parseFloat(document.getElementById('goal-target-input').value) || 100;
    const current = parseFloat(document.getElementById('goal-current-input').value) || 0;
    const unit = document.getElementById('goal-unit-input').value.trim() || 'jednotek';
    const defaultStep = parseFloat(document.getElementById('goal-step-input').value) || 1;
    const quickSteps = document.getElementById('goal-quick-input').value
      .split(',')
      .map(s => parseFloat(s.trim().replace(',', '.')))
      .filter(n => !isNaN(n) && n > 0);

    if (id) {
      const existing = state.goals.find(g => g.id === id);
      if (existing) Object.assign(existing, { name, target, current, unit, defaultStep, quickSteps, color: selectedGoalColor });
    } else {
      state.goals.push({ id: uid(), name, target, current, unit, defaultStep, quickSteps, color: selectedGoalColor });
    }
    document.getElementById('goal-modal').classList.remove('open');
    saveState();
    render();
  });

  /* Modál iOS Zkratek */
  function renderShortcutsList() {
    const list = document.getElementById('shortcuts-list');
    list.innerHTML = '';
    document.getElementById('shortcut-pass-tasks').checked = !!state.shortcutPassTasks;

    (state.shortcuts || []).forEach(sc => {
      const row = document.createElement('div');
      row.className = 'shortcut-item';
      row.innerHTML = `
        <strong style="font-size: var(--fs-sub);">${escapeHtml(sc.name)}</strong>
        <div style="display:flex; gap:6px;">
          <button type="button" class="primary-btn" style="height:32px; padding:0 12px;" data-run="${escapeHtml(sc.name)}">Spustit</button>
          <button type="button" class="icon-action" data-del-sc="${sc.id}" style="color:var(--red);">✕</button>
        </div>
      `;
      row.addEventListener('click', (e) => {
        const runBtn = e.target.closest('[data-run]');
        if (runBtn) {
          const name = encodeURIComponent(runBtn.dataset.run);
          let url = `shortcuts://run-shortcut?name=${name}`;
          if (state.shortcutPassTasks) {
            const pending = (state.tasksByDate[state.todayKey] || []).filter(t => !t.done).map(t => `• ${t.text}`).join('\n');
            if (pending) url += `&input=text&text=${encodeURIComponent(pending)}`;
          }
          window.location.href = url;
        }
        const delBtn = e.target.closest('[data-del-sc]');
        if (delBtn) {
          state.shortcuts = state.shortcuts.filter(item => item.id !== delBtn.dataset.delSc);
          saveState();
          renderShortcutsList();
        }
      });
      list.appendChild(row);
    });
  }

  document.getElementById('open-shortcuts-btn').addEventListener('click', () => {
    renderShortcutsList();
    document.getElementById('shortcuts-modal').classList.add('open');
  });
  document.getElementById('close-shortcuts-modal').addEventListener('click', () => {
    document.getElementById('shortcuts-modal').classList.remove('open');
  });
  document.getElementById('shortcut-pass-tasks').addEventListener('change', (e) => {
    state.shortcutPassTasks = e.target.checked;
    saveState();
  });
  document.getElementById('add-shortcut-btn').addEventListener('click', () => {
    const input = document.getElementById('shortcut-name-input');
    const name = input.value.trim();
    if (!name) return;
    state.shortcuts.push({ id: uid(), name });
    input.value = '';
    saveState();
    renderShortcutsList();
  });

  /* Přidání úkolu v Plánu */
  document.getElementById('new-task-input').addEventListener('input', () => {
    if (selectedGoalForNewTask) renderPlanGoalPicker();
  });

  document.getElementById('add-task-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('new-task-input');
    const text = input.value.trim();
    if (!text) return;

    let amount = 0;
    if (selectedGoalForNewTask) {
      const goal = state.goals.find(g => g.id === selectedGoalForNewTask);
      const parsed = extractNumberFromText(text);
      amount = manualAmountOverride !== null
        ? manualAmountOverride
        : (parsed !== null ? parsed : (goal ? goal.defaultStep : 0));
    }

    if (!state.tasksByDate[state.planDate]) state.tasksByDate[state.planDate] = [];
    state.tasksByDate[state.planDate].push({
      id: uid(),
      text,
      done: false,
      goalId: selectedGoalForNewTask,
      amount,
      photo: null
    });

    input.value = '';
    manualAmountOverride = null;
    saveState();
    render();
  });

  /* Ovládací prvky UI */
  document.getElementById('theme-toggle-btn').addEventListener('click', () => {
    state.darkMode = !state.darkMode;
    saveState();
    renderHeader();
  });

  document.getElementById('cal-toggle-btn').addEventListener('click', () => {
    state.calendarOpen = !state.calendarOpen;
    saveState();
    renderCalendar();
  });

  document.getElementById('prev-month-btn').addEventListener('click', () => {
    const [y, m] = state.calendarMonth.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    state.calendarMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    renderCalendar();
  });

  document.getElementById('next-month-btn').addEventListener('click', () => {
    const [y, m] = state.calendarMonth.split('-').map(Number);
    const d = new Date(y, m, 1);
    state.calendarMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    renderCalendar();
  });

  document.querySelectorAll('.seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      saveState();
      render();
    });
  });

  document.getElementById('sim-next-day-btn').addEventListener('click', () => {
    const nextDay = addDays(state.todayKey, 1);
    rolloverToDate(state, nextDay);
    saveState();
    render();
  });

  document.getElementById('reset-data-btn').addEventListener('click', () => {
    if (confirm('Opravdu chceš resetovat všechna data do výchozího stavu?')) {
      localStorage.removeItem(STORAGE_KEY);
      state = createDefaultState();
      saveState();
      render();
    }
  });

  /* Registrace Service Workeru a instalace PWA */
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  document.getElementById('install-pwa-btn').addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      deferredInstallPrompt = null;
    } else {
      alert('Na iPhonu v Safari klepni dole na ikonu Sdílet (čtvereček se šipkou nahoru) a vyber „Přidat na plochu“.');
    }
  });

  render();
})();
