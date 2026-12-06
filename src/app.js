import { KEY, initialState, validateState, dateKey, daysInMonth, setAttendance, copyLesson, clearLesson, monthRows, reconcileStudents } from './model.js';
import {
  defaultEventDate,
  shortEventDate,
  matchingEventPresets,
  templateId,
  addEvent,
  updateEvent,
  removeEvent,
  monthEvents,
  monthEventStats,
  formatEventsText,
  finalizeUntitledEvents
} from './events.js';
import { THEMES, normalizeTheme, getThemeMeta } from './themes.js';
import { matchesStudent, studentId } from './roster.js';
import { setupNavigation } from './navigation.js';
import { setupAttendanceGesture } from './attendance-gesture.js';
import { createAttendanceWorkbook, SUMMARY_HEADERS } from './excel.js';

const navigation = setupNavigation(document.querySelector('.nav'), screen => navigate(screen));
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let state = initialState();
let storageError = '';
let date = dateKey();
let month = date.slice(0, 7);
let lesson = 1;
let studentQuery = '';
let draft = [];
let templateDraft = [];

let activeScreen = 'today';
let settingsOpen = false;
let themeMenuOpen = false;
let backTopVisible = null;

let eventsMonth = date.slice(0, 7);
let eventsFilter = 'all';
let eventsTextOpen = false;
let eventsTextTab = 'solo';

const openAccordions = new Set();

try {
  const saved = localStorage.getItem(KEY);
  if (saved) state = validateState(JSON.parse(saved));
} catch {
  storageError = 'Не удалось прочитать локальные данные браузера. Исходное хранилище не повреждено.';
}
let storageLocked = !!storageError;

function notify(text, error = false) {
  const el = $('#notice');
  el.className = 'notice' + (error ? ' error' : '');
  el.textContent = text;
}

function persist(next = state) {
  if (storageLocked) { notify(storageError, true); return false; }
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    state = next;
    return true;
  } catch {
    notify('Не удалось сохранить: хранилище браузера недоступно или заполнено. Скачайте резервную копию. Изменение не применено.', true);
    return false;
  }
}

function mutate(fn) {
  const next = structuredClone(state);
  fn(next);
  return persist(next);
}

function confirmAction(title, text) {
  const dialog = $('#confirm-dialog');
  $('#confirm-title').textContent = title;
  $('#confirm-text').textContent = text;
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true }));
}

function syncFabMeta() {
  const fab = $('#add-event-fab');
  if (!fab) return;
  const label = settingsOpen ? 'Перейти к отметкам' : 'Добавить мероприятие';
  fab.setAttribute('aria-label', label);
  fab.title = label;
}

function renderThemePopover(activeId = state.theme) {
  const popover = $('#theme-popover');
  if (!popover) return;
  popover.innerHTML = THEMES.map(theme => `
    <button
      type="button"
      class="theme-dot"
      role="menuitemradio"
      data-pick-theme="${theme.id}"
      aria-checked="${activeId === theme.id}"
      aria-label="${theme.name}"
      title="${theme.name}"
      style="background:${theme.swatch}"
    ></button>
  `).join('');
}

function setThemeMenu(open) {
  themeMenuOpen = open;
  const popover = $('#theme-popover');
  const toggle = $('#theme-toggle');
  if (open) renderThemePopover(state.theme);
  if (popover) popover.hidden = !open;
  if (toggle) toggle.setAttribute('aria-expanded', String(open));
}

function applyThemeDom(themeId) {
  const meta = getThemeMeta(normalizeTheme(themeId));
  document.documentElement.dataset.theme = meta.id;
  const metaTag = document.querySelector('meta[name="theme-color"]');
  if (metaTag) metaTag.setAttribute('content', meta.metaColor);
  renderThemePopover(meta.id);
}

function setTheme(themeId) {
  const nextTheme = normalizeTheme(themeId);
  applyThemeDom(nextTheme);
  if (!mutate(next => { next.theme = nextTheme; })) {
    applyThemeDom(state.theme);
    return;
  }
  renderThemePopover(state.theme);
  if (!settingsOpen) navigation.sync(activeScreen, false);
  if (settingsOpen) renderGroup();
}

function commitUntitledEventsIfLeavingEvents() {
  if ((state.events || []).some(ev => !String(ev.title || '').trim())) {
    mutate(next => { finalizeUntitledEvents(next, 'Классный час'); });
  }
}

function navigate(screen) {
  const leavingEvents = !settingsOpen && activeScreen === 'events' && screen !== 'events';
  if (leavingEvents) commitUntitledEventsIfLeavingEvents();
  activeScreen = screen;
  if (settingsOpen) {
    settingsOpen = false;
    $('.app').classList.remove('is-settings');
    $('#settings-toggle').setAttribute('aria-pressed', 'false');
    $('#group-panel').hidden = true;
    syncFabMeta();
  }
  const radio = $('#' + screen);
  if (radio) radio.checked = true;
  navigation.sync(screen);
  $('#screen-name').textContent = ' / ' + ({ today: 'Отметки', events: 'Мероприятия', sheet: 'Ведомость' }[screen]);
  if (screen === 'today') renderToday();
  if (screen === 'events') renderEvents();
  if (screen === 'sheet') renderSheet();
  syncBackTop();
}

function setSettingsMode(open) {
  if (open && !settingsOpen && activeScreen === 'events') {
    commitUntitledEventsIfLeavingEvents();
  }
  setThemeMenu(false);
  settingsOpen = open;
  $('.app').classList.toggle('is-settings', open);
  $('#settings-toggle').setAttribute('aria-pressed', String(open));
  $('#group-panel').hidden = !open;
  syncFabMeta();
  if (open) {
    $('#screen-name').textContent = ' / Настройки';
    renderGroup();
  } else {
    navigate(activeScreen);
    navigation.sync(activeScreen, false);
  }
  syncBackTop();
}

const prettyDate = value => new Date(value + 'T12:00:00').toLocaleDateString('ru', { day: 'numeric', month: 'long', weekday: 'short' });
const prettyMonth = value => new Date(value + '-01T12:00:00').toLocaleDateString('ru', { month: 'long', year: 'numeric' });
function demoNote() {
  return state.demo ? '<p class="demo-note">Демонстрационный состав. Замените его своим списком в разделе «Настройки» → «Состав группы».</p>' : '';
}

function renderToday() {
  const absent = state.marks[date]?.[lesson] || [];
  const late = state.late?.[date]?.[lesson] || [];
  const presentCount = state.students.length - absent.length - late.length;

  $('#today-panel').innerHTML = `
    <div class="page-heading">
      <div><h1>Кто сегодня на паре?</h1></div>
      <div class="date-control">
        <button class="button arrow" data-day="-1" aria-label="Предыдущий день">‹</button>
        <input class="button date" type="date" id="mark-date" aria-label="Дата отметок" value="${date}">
        <button class="button arrow" data-day="1" aria-label="Следующий день">›</button>
      </div>
    </div>
    <div class="workspace">
      <div class="lesson-bar">
        <div>
          <div class="small-label">Номер пары</div>
          <div class="lessons" aria-label="Выбор пары">
            ${Array.from({ length: 6 }, (_, i) => `
              <div class="lesson">
                <input type="radio" name="lesson" id="l${i + 1}" value="${i + 1}" ${lesson === i + 1 ? 'checked' : ''}>
                <label class="button" for="l${i + 1}">${i + 1}</label>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
      <div class="toolbar">
        <div class="actions">
          <button class="button" id="copy" ${lesson === 1 ? 'disabled' : ''}>Скопировать с ${Math.max(1, lesson - 1)}-й пары</button>
          <button class="button quiet" id="clear" ${!absent.length && !late.length ? 'disabled' : ''}>Очистить пару</button>
        </div>
      </div>
      <div class="roster-caption">
        <h2>Список группы <span class="group-total" id="present-total" aria-live="polite">На паре: ${presentCount}</span></h2>
      </div>
      <div class="roster-search">
        <div class="search-controls">
          <input id="student-search" class="text-field" type="search" placeholder="Найти студента…" autocomplete="off" value="${esc(studentQuery)}" aria-label="Найти студента" aria-controls="attendance-roster" aria-describedby="search-result">
          <button type="button" id="reset-search" aria-label="Очистить поиск" ${studentQuery ? '' : 'hidden'}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>
          </button>
        </div>
        <p id="search-result" role="status" aria-live="polite"></p>
      </div>
      <div class="roster" id="attendance-roster">
        ${state.students.length ? state.students.map((s, i) => `
          <div class="student ${late.includes(s.id) ? 'is-late' : ''}">
            <input type="checkbox" id="mark-${s.id}" data-student="${s.id}" ${absent.includes(s.id) ? 'checked' : ''}>
            <label for="mark-${s.id}">
              <span class="number">${i + 1}</span>
              <span class="student-name">${esc(s.name)}</span>
              <span class="attendance">
                <i class="dot"></i>
                <span class="yes">На паре</span>
                <span class="no">Нет на паре</span>
                <span class="late-status">Опоздал · 1 ч</span>
              </span>
            </label>
          </div>
        `).join('') : '<div class="empty">Список группы пуст. <button class="button" data-go-group>Открыть настройки</button></div>'}
        <div class="empty" id="search-empty" hidden>Никого не нашли.</div>
        <div class="roster-footer">
          <span class="absent-count">Отсутствуют: <strong id="absent-total">${absent.length}</strong> · Опоздали: ${late.length}</span>
        </div>
      </div>
    </div>
    <footer class="page-footnotes">
      <p>Нажатие на студента — отсутствует (2 академических часа). Зажатие — опоздал (1 час). Повторное нажатие вернёт «На паре».</p>
      <p>Отметки ведутся отдельно для каждой пары, часы в ведомости считаются автоматически. Кнопка «+» справа внизу создаёт мероприятие на выбранную дату.</p>
      <p>Все данные сохраняются на этом устройстве. Резервная копия — в настройках (иконка шестерёнки справа сверху).</p>
      ${demoNote()}
    </footer>
  `;
  filterRoster();
}

function filterRoster() {
  let count = 0;
  document.querySelectorAll('#attendance-roster .student').forEach((row, i) => {
    row.hidden = !matchesStudent(state.students[i].name, studentQuery);
    if (!row.hidden) count++;
  });
  $('#search-result').textContent = studentQuery.trim() ? `Найдено: ${count} из ${state.students.length}` : '';
  $('#reset-search').hidden = !studentQuery;
  $('#search-empty').hidden = !state.students.length || count > 0;
}

function renderSheet() {
  const rows = monthRows(state, month), days = daysInMonth(month);
  const weekend = d => [0, 6].includes(new Date(`${month}-${String(d).padStart(2, '0')}T12:00:00`).getDay());

  $('#sheet-panel').innerHTML = `
    <div class="page-heading">
      <div><h1>Ведомость пропусков</h1></div>
      <div class="sheet-actions">
        <button class="button" id="print">Просмотр и печать</button>
        <button class="button primary" id="excel">Скачать Excel</button>
      </div>
    </div>
    <div class="workspace">
      <div class="sheet-controls">
        <div class="date-control">
          <button class="button arrow" data-month="-1" aria-label="Предыдущий месяц">‹</button>
          <input class="button date" type="month" id="sheet-month" aria-label="Месяц ведомости" value="${month}">
          <button class="button arrow" data-month="1" aria-label="Следующий месяц">›</button>
        </div>
      </div>
      <div class="table-scroll" tabindex="0" aria-label="Ведомость, прокрутка по горизонтали">
        <table class="sheet-table">
          <caption class="print-title">Ведомость пропусков группы ${esc(state.group)}</caption>
          <thead>
            <tr>
              <th scope="col">№</th>
              <th scope="col">ФИО студента</th>
              ${Array.from({ length: days }, (_, i) => `
                <th scope="col" class="${weekend(i + 1) ? 'weekend' : ''} ${dateKey() === `${month}-${String(i + 1).padStart(2, '0')}` ? 'current' : ''}">
                  ${i + 1}
                  <small>${new Date(`${month}-${String(i + 1).padStart(2, '0')}T12:00:00`).toLocaleDateString('ru', { weekday: 'short' })}</small>
                </th>
              `).join('')}
              ${SUMMARY_HEADERS.map(title => `<th scope="col" class="summary-column">${title}<small>часов</small></th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows.map((s, i) => `
              <tr>
                <td>${i + 1}</td>
                <td>${esc(s.name)}</td>
                ${s.days.map((hours, j) => `
                  <td class="${hours ? 'hours ' : ''}${weekend(j + 1) ? 'weekend' : ''}">
                    <button class="cell-button" data-edit-day="${j + 1}" aria-label="${esc(s.name)}, ${j + 1} число: ${hours} часов. Открыть отметки">${hours || ''}</button>
                  </td>
                `).join('')}
                <td class="summary-column">${s.total}</td>
                <td class="summary-column"></td>
                <td class="summary-column">${s.total}</td>
              </tr>
            `).join('')}
          </tbody>
          <tfoot>
            <tr>
              <th colspan="${days + 2}" scope="row">Итого</th>
              <td class="summary-column">${rows.reduce((sum, s) => sum + s.total, 0)}</td>
              <td class="summary-column"></td>
              <td class="summary-column">${rows.reduce((sum, s) => sum + s.total, 0)}</td>
            </tr>
          </tfoot>
        </table>
        ${!rows.length ? '<div class="empty">Добавьте студентов в настройках.</div>' : ''}
      </div>
    </div>
    <footer class="page-footnotes">
      <p>Группа ${esc(state.group)} · ${prettyMonth(month)} · ${rows.length} студентов · Пропуск пары — 2 ч, опоздание — 1 ч.</p>
      <p>Нажмите на ячейку дня для корректировки отметок. Выходные дни выделены цветом, фамилии закреплены слева.</p>
      <p>В Excel выгружается полный месяц, границы ячеек и итоговые часы по каждому студенту.</p>
    </footer>
  `;
}

function accordionChevron() {
  return '<svg class="accordion-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
}

function renderGroup() {
  draft = structuredClone(state.students);
  templateDraft = structuredClone(state.eventTemplates || []);
  const rosterOpen = openAccordions.has('roster');
  const templatesOpen = openAccordions.has('templates');
  const themeOpen = openAccordions.has('theme');
  const activeTheme = getThemeMeta(state.theme);

  $('#group-panel').innerHTML = `
    <div class="page-heading">
      <div><h1>Настройки</h1></div>
    </div>
    <div class="settings-stack">
      <section class="accordion ${rosterOpen ? 'is-open' : ''}" data-accordion-panel="roster">
        <button type="button" class="accordion-trigger" data-accordion="roster" aria-expanded="${rosterOpen}">
          <span>Состав группы</span>
          <span class="accordion-right">
            <span>${esc(state.group)} · ${state.students.length}</span>
            ${accordionChevron()}
          </span>
        </button>
        <div class="accordion-body">
          <div class="accordion-inner">
            <div class="accordion-content">
              <label for="group-name" class="field-label">Название группы</label>
              <input id="group-name" class="text-field group-name-field" maxlength="80" value="${esc(state.group)}">
              <div class="group-list-heading">
                <div class="field-label">Студенты <span class="group-total" id="group-total"></span></div>
                <button type="button" class="button" id="add">＋ Добавить</button>
              </div>
              <ol class="group-list" aria-label="Редактирование состава группы"></ol>
              <details class="group-bulk">
                <summary>Ввести список целиком</summary>
                <label class="field-label" for="students">Фамилии и имена</label>
                <textarea id="students" class="text-field" spellcheck="false" placeholder="Иванов Иван&#10;Петров Пётр"></textarea>
                <button type="button" class="button" id="apply-bulk">Применить список</button>
              </details>
              <p class="group-error" role="alert" id="group-error"></p>
              <div class="group-save-bar">
                <button type="button" class="button primary" id="save-group">Сохранить изменения</button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="accordion ${templatesOpen ? 'is-open' : ''}" data-accordion-panel="templates">
        <button type="button" class="accordion-trigger" data-accordion="templates" aria-expanded="${templatesOpen}">
          <span>Шаблоны мероприятий</span>
          <span class="accordion-right">
            <span id="templates-count">${templateDraft.length}</span>
            ${accordionChevron()}
          </span>
        </button>
        <div class="accordion-body">
          <div class="accordion-inner">
            <div class="accordion-content">
              <ul class="template-list" id="template-list" aria-label="Шаблоны мероприятий"></ul>
              <p class="group-error" role="alert" id="templates-error"></p>
              <div class="template-actions">
                <button type="button" class="button" id="add-template">＋ Добавить</button>
                <button type="button" class="button primary" id="save-templates">Сохранить шаблоны</button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="accordion ${themeOpen ? 'is-open' : ''}" data-accordion-panel="theme">
        <button type="button" class="accordion-trigger" data-accordion="theme" aria-expanded="${themeOpen}">
          <span>Тема оформления</span>
          <span class="accordion-right">
            <span>${esc(activeTheme.name)}</span>
            ${accordionChevron()}
          </span>
        </button>
        <div class="accordion-body">
          <div class="accordion-inner">
            <div class="accordion-content">
              <div class="theme-grid" role="group" aria-label="Выбор темы">
                ${THEMES.map(theme => `
                  <button type="button" class="theme-option" data-set-theme="${theme.id}" aria-pressed="${state.theme === theme.id}">
                    <span class="theme-swatch" style="background:${theme.swatch}" aria-hidden="true"></span>
                    <span>${esc(theme.name)}</span>
                  </button>
                `).join('')}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="backup-section">
        <h2>Резервная копия</h2>
        <div class="actions">
          <button type="button" class="button" id="backup">Скачать копию</button>
          <button type="button" class="button" id="restore">Восстановить из файла</button>
          <input type="file" id="restore-file" aria-label="Файл резервной копии" accept="application/json,.json" hidden>
        </div>
      </section>
    </div>
    <footer class="page-footnotes">
      <p>При сохранении состава группы список сортируется по алфавиту; совпадающие имена сохраняют историю. При массовом вводе пишите каждого студента с новой строки без номеров.</p>
      <p>В шаблонах мероприятий первое поле — название кнопки-подсказки, второе — текст, который вставляется в запись (если оставить пустым, вставится название кнопки).</p>
      <p>Все данные хранятся на этом устройстве в памяти Safari. Перед изменением состава группы или очисткой браузера сохраняйте резервную копию.</p>
      <p>На iPhone откройте сайт в Safari → «Поделиться» → «На экран “Домой”», чтобы запускать Рапортичку как приложение.</p>
      ${demoNote()}
    </footer>
  `;
  renderDraft();
  renderTemplateDraft();
}

function renderDraft() {
  const list = $('.group-list');
  if (!list) return;
  list.innerHTML = draft.map((s, i) => `
    <li>
      <input data-draft="${i}" value="${esc(s.name)}" maxlength="150" aria-label="Имя студента ${i + 1}">
      <button type="button" class="group-remove" data-remove="${i}" aria-label="Удалить ${esc(s.name) || 'студента'}">×</button>
    </li>
  `).join('');
  $('#group-total').textContent = `${draft.length}`;
}

function renderTemplateDraft() {
  const list = $('#template-list');
  if (!list) return;
  list.innerHTML = templateDraft.length ? templateDraft.map((tpl, i) => `
    <li class="template-item">
      <input type="text" data-tpl-label="${i}" value="${esc(tpl.label)}" maxlength="80" placeholder="Кнопка (например: Работодатели)" aria-label="Название шаблона ${i + 1}">
      <input type="text" data-tpl-text="${i}" value="${esc(tpl.text)}" maxlength="200" placeholder="Текст в заметке" aria-label="Текст шаблона ${i + 1}">
      <button type="button" class="group-remove" data-tpl-remove="${i}" aria-label="Удалить шаблон">×</button>
    </li>
  `).join('') : '<li class="empty">Шаблонов пока нет. Нажмите «＋ Добавить».</li>';
  const badge = $('#templates-count');
  if (badge) badge.textContent = String(templateDraft.length);
}

function syncEventSuggestions(id, query) {
  const box = $(`[data-event-suggestions="${id}"]`);
  if (!box) return;
  const presets = matchingEventPresets(query, state.eventTemplates);
  if (!presets.length) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  box.innerHTML = presets.map(tpl =>
    `<button type="button" class="event-preset-chip" data-event-preset="${id}" data-preset-value="${esc(tpl.text)}">${esc(tpl.label)}</button>`
  ).join('');
  box.hidden = false;
}

function hideEventSuggestions(id) {
  const box = $(`[data-event-suggestions="${id}"]`);
  if (!box) return;
  box.hidden = true;
}

function renderEvents() {
  const stats = monthEventStats(state, eventsMonth);
  const items = monthEvents(state, eventsMonth, eventsFilter);
  const textContent = eventsTextOpen ? formatEventsText(state, eventsMonth, eventsTextTab) : '';

  $('#events-panel').innerHTML = `
    <div class="page-heading">
      <div><h1>Мероприятия</h1></div>
    </div>
    <div class="workspace">
      <div class="events-controls">
        <div class="date-control">
          <button type="button" class="button arrow" data-events-month="-1" aria-label="Предыдущий месяц">‹</button>
          <input class="button date" type="month" id="events-month" aria-label="Месяц мероприятий" value="${eventsMonth}">
          <button type="button" class="button arrow" data-events-month="1" aria-label="Следующий месяц">›</button>
        </div>
        <div class="events-filters" role="group" aria-label="Фильтр мероприятий">
          <button type="button" class="events-filter" data-events-filter="all" aria-pressed="${eventsFilter === 'all'}">Все (${stats.total})</button>
          <button type="button" class="events-filter" data-events-filter="solo" aria-pressed="${eventsFilter === 'solo'}">Я (${stats.solo})</button>
          <button type="button" class="events-filter" data-events-filter="group" aria-pressed="${eventsFilter === 'group'}">Группа (${stats.group})</button>
        </div>
      </div>
      <div class="events-list" id="events-list">
        ${items.length ? items.map(ev => {
          const isGroup = !ev.solo;
          return `
            <article class="event-row ${isGroup ? 'is-group' : ''}" data-event-row="${ev.id}">
              <div class="event-line">
                <label class="event-date-chip" aria-label="Дата мероприятия: ${shortEventDate(ev.date)}">
                  <span>${shortEventDate(ev.date)}</span>
                  <input type="date" data-event-date="${ev.id}" value="${ev.date}">
                </label>
                <span class="event-dash" aria-hidden="true">–</span>
                <input
                  type="text"
                  class="event-title"
                  data-event-title="${ev.id}"
                  value="${esc(ev.title)}"
                  maxlength="200"
                  placeholder="Мероприятие…"
                  autocomplete="off"
                  aria-label="Название мероприятия"
                >
                <div class="event-group-check">
                  <input type="checkbox" id="group-ev-${ev.id}" data-event-group="${ev.id}" ${isGroup ? 'checked' : ''}>
                  <label for="group-ev-${ev.id}" aria-label="Участвовала группа" title="Участвовала группа">
                    <span class="event-check-box" aria-hidden="true">✓</span>
                  </label>
                </div>
                <button type="button" class="event-remove" data-event-remove="${ev.id}" aria-label="Удалить мероприятие">×</button>
              </div>
              <div class="event-suggestions" data-event-suggestions="${ev.id}" hidden></div>
            </article>
          `;
        }).join('') : '<div class="empty">Записей пока нет.</div>'}
      </div>
      <div class="events-text-bar">
        <button type="button" class="button" id="toggle-events-text" aria-expanded="${eventsTextOpen}">${eventsTextOpen ? 'Скрыть текст' : 'Показать текстом'}</button>
      </div>
      ${eventsTextOpen ? `
        <div class="events-text-panel" id="events-text-panel">
          <div class="events-text-header">
            <div class="events-text-tabs" role="tablist" aria-label="Список мероприятий текстом">
              <button type="button" class="events-filter" role="tab" data-events-text-tab="solo" aria-pressed="${eventsTextTab === 'solo'}">Только я</button>
              <button type="button" class="events-filter" role="tab" data-events-text-tab="group" aria-pressed="${eventsTextTab === 'group'}">Вся группа</button>
            </div>
            ${textContent ? '<button type="button" class="button quiet" id="copy-events-text">Копировать</button>' : ''}
          </div>
          <pre class="events-text-output ${textContent ? '' : 'events-text-empty'}" id="events-text-output">${textContent ? esc(textContent) : 'В этом списке за выбранный месяц пока пусто.'}</pre>
        </div>
      ` : ''}
    </div>
    <footer class="page-footnotes">
      <p>Галочка справа означает, что участвовала вся группа; без галочки — участвовал только я.</p>
      <p>Нажмите «+» справа внизу, чтобы добавить запись. При нажатии на поле названия появляются шаблоны (настраиваются в «Настройках»).</p>
      <p>Все записи сохраняются на устройстве и попадают в резервную копию.</p>
    </footer>
  `;
}

function download(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function exportExcel() {
  const button = $('#excel');
  button.disabled = true;
  button.textContent = 'Подготовка…';
  try {
    if (!window.ExcelJS) throw new Error('Библиотека Excel не загрузилась. Обновите страницу.');
    const book = createAttendanceWorkbook(window.ExcelJS, state, month);
    download(new Blob([await book.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Ведомость-${month}.xlsx`);
    notify('Файл Excel подготовлен.');
  } catch (error) {
    notify(error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = 'Скачать Excel';
  }
}

async function saveGroup() {
  const name = $('#group-name').value.trim(), error = $('#group-error');
  if (!name || draft.some(s => !s.name.trim())) {
    error.textContent = 'Заполните название группы и имя каждого студента или удалите пустую строку.';
    return;
  }
  if (new Set(draft.map(s => s.name.trim().toLocaleLowerCase('ru'))).size !== draft.length) {
    error.textContent = 'В списке есть одинаковые имена. Добавьте отчество или другое различие.';
    return;
  }
  const removed = state.students.filter(s => !draft.some(d => d.id === s.id));
  if (removed.length && !await confirmAction('Изменить состав группы?', `Из списка будут удалены ${removed.length} студентов и их отметки. Сначала сохраните резервную копию, если история нужна.`)) return;
  if (mutate(next => {
    next.group = name;
    next.demo = false;
    reconcileStudents(next, draft.map(s => ({ ...s, name: s.name.trim() })));
  })) {
    renderGroup();
    renderToday();
    renderSheet();
    $('#header-group').textContent = state.group;
    notify('Состав группы сохранён.');
  }
}

function saveTemplates() {
  const error = $('#templates-error');
  const cleaned = [];
  for (const tpl of templateDraft) {
    const label = tpl.label.trim();
    const text = tpl.text.trim() || label;
    if (!label) {
      error.textContent = 'Заполните название каждого шаблона или удалите пустую строку.';
      return;
    }
    if (label.length > 80 || text.length > 200) {
      error.textContent = 'Название шаблона — до 80 символов, текст — до 200 символов.';
      return;
    }
    cleaned.push({ id: tpl.id || templateId(), label, text });
  }
  if (mutate(next => { next.eventTemplates = cleaned; })) {
    renderGroup();
    if (activeScreen === 'events' && !settingsOpen) renderEvents();
    notify('Шаблоны мероприятий сохранены.');
  }
}

function createEventAndFocus(eventDate) {
  let created = null;
  if (mutate(next => { created = addEvent(next, { date: eventDate, solo: true }); })) {
    eventsMonth = eventDate.slice(0, 7);
    if (eventsFilter === 'group') eventsFilter = 'all';
    if (settingsOpen || activeScreen !== 'events') {
      navigate('events');
    } else {
      renderEvents();
    }
    const input = $(`[data-event-title="${created.id}"]`);
    if (input) {
      input.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' });
      input.focus();
      syncEventSuggestions(created.id, '');
    }
  }
}

document.addEventListener('input', event => {
  if (event.target.matches('[data-draft]')) draft[Number(event.target.dataset.draft)].name = event.target.value;
  if (event.target.matches('[data-tpl-label]')) templateDraft[Number(event.target.dataset.tplLabel)].label = event.target.value;
  if (event.target.matches('[data-tpl-text]')) templateDraft[Number(event.target.dataset.tplText)].text = event.target.value;
  if (event.target.id === 'student-search') { studentQuery = event.target.value; filterRoster(); }
  if (event.target.dataset.eventTitle) {
    const id = event.target.dataset.eventTitle;
    mutate(next => updateEvent(next, id, { title: event.target.value }));
    syncEventSuggestions(id, event.target.value);
    if (eventsTextOpen) {
      const out = $('#events-text-output');
      if (out) {
        const text = formatEventsText(state, eventsMonth, eventsTextTab);
        out.textContent = text || 'В этом списке за выбранный месяц пока пусто.';
        out.classList.toggle('events-text-empty', !text);
      }
    }
  }
});

function applyEventPreset(el) {
  const id = el.dataset.eventPreset;
  const title = el.dataset.presetValue || '';
  if (!id) return;
  if (mutate(next => updateEvent(next, id, { title }))) {
    const input = $(`[data-event-title="${id}"]`);
    if (input) {
      input.value = title;
      input.blur();
    }
    hideEventSuggestions(id);
    if (eventsTextOpen) renderEvents();
  }
}

document.addEventListener('focusin', event => {
  if (event.target.dataset?.eventTitle) {
    syncEventSuggestions(event.target.dataset.eventTitle, event.target.value);
  }
});

document.addEventListener('focusout', event => {
  if (event.target.dataset?.eventTitle) {
    const id = event.target.dataset.eventTitle;
    if (event.relatedTarget?.closest?.(`[data-event-suggestions="${id}"]`)) return;
    setTimeout(() => {
      const active = document.activeElement;
      if (active?.dataset?.eventTitle === id || active?.closest?.(`[data-event-suggestions="${id}"]`)) return;
      hideEventSuggestions(id);
    }, 150);
  }
});

document.addEventListener('pointerdown', event => {
  const presetBtn = event.target.closest?.('[data-event-preset]');
  if (presetBtn) {
    event.preventDefault();
    applyEventPreset(presetBtn);
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && themeMenuOpen) setThemeMenu(false);
});

async function handleChange(event) {
  const el = event.target;
  if (el.name === 'screen') { navigate(el.id); return; }
  if (el.id === 'mark-date' && el.value) { date = el.value; renderToday(); }
  if (el.id === 'sheet-month' && el.value) { month = el.value; renderSheet(); }
  if (el.id === 'events-month' && el.value) { eventsMonth = el.value; renderEvents(); }
  if (el.name === 'lesson') { lesson = Number(el.value); renderToday(); }
  if (el.dataset.student) {
    const id = el.dataset.student;
    const wasMarked = state.marks[date]?.[lesson]?.includes(id) || state.late?.[date]?.[lesson]?.includes(id);
    if (mutate(next => setAttendance(next, date, lesson, id, wasMarked ? 'present' : 'absent'))) renderToday();
    else el.checked = !!state.marks[date]?.[lesson]?.includes(id);
  }
  if (el.dataset.eventDate && el.value) {
    const id = el.dataset.eventDate;
    const nextMonth = el.value.slice(0, 7);
    if (mutate(next => updateEvent(next, id, { date: el.value }))) {
      if (nextMonth !== eventsMonth) {
        eventsMonth = nextMonth;
        notify(`Дата изменена. Открыт ${prettyMonth(eventsMonth)}.`);
      }
      renderEvents();
    }
  }
  if (el.dataset.eventGroup) {
    const id = el.dataset.eventGroup;
    if (mutate(next => updateEvent(next, id, { solo: !el.checked }))) renderEvents();
    else el.checked = !el.checked;
  }
  if (el.id === 'restore-file' && el.files[0]) {
    try {
      if (el.files[0].size > 5_000_000) throw new Error('Файл слишком большой (максимум 5 МБ).');
      const restored = validateState(JSON.parse(await el.files[0].text()));
      if (await confirmAction('Восстановить резервную копию?', `Текущие данные будут заменены. Группа «${restored.group}», студентов: ${restored.students.length}.`)) {
        const locked = storageLocked;
        storageLocked = false;
        if (persist(restored)) {
          storageError = '';
          renderAll();
          notify('Резервная копия восстановлена.');
        } else storageLocked = locked;
      }
    } catch (error) {
      notify('Не удалось восстановить копию: ' + error.message, true);
    } finally {
      el.value = '';
    }
  }
}
document.addEventListener('change', handleChange);

setupAttendanceGesture(document, controlId => {
  const id = controlId.slice('mark-'.length);
  if (!state.students.some(s => s.id === id)) return;
  const alreadyLate = state.late?.[date]?.[lesson]?.includes(id);
  if (mutate(next => setAttendance(next, date, lesson, id, alreadyLate ? 'present' : 'late'))) {
    renderToday();
    notify(alreadyLate ? 'Отметка опоздания снята.' : 'Опоздание сохранено: 1 академический час пропуска.');
  }
});

document.addEventListener('click', async event => {
  if (themeMenuOpen && !event.target.closest('#theme-popover') && !event.target.closest('#theme-toggle')) {
    setThemeMenu(false);
  }

  const label = event.target.closest('label[for]');
  if (label && document.getElementById(label.htmlFor)?.matches('input[type="radio"],input[type="checkbox"]')) {
    event.preventDefault();
    const control = document.getElementById(label.htmlFor);
    if (control) {
      control.checked = control.type === 'radio' ? true : !control.checked;
      await handleChange({ target: control });
      if (control.dataset.student) renderToday();
    }
    return;
  }

  const el = event.target.closest('button');
  if (!el) return;

  if (el.id === 'brand-home') {
    setThemeMenu(false);
    navigate('today');
    return;
  }
  if (el.id === 'theme-toggle') {
    setThemeMenu(!themeMenuOpen);
    return;
  }
  if (el.dataset.pickTheme) {
    setTheme(el.dataset.pickTheme);
    setThemeMenu(false);
    return;
  }
  if (el.id === 'settings-toggle') {
    setSettingsMode(!settingsOpen);
    return;
  }
  if (el.id === 'back-top') {
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    return;
  }
  if (el.id === 'add-event-fab') {
    if (settingsOpen) {
      navigate('today');
    } else {
      const targetDate = activeScreen === 'events' ? defaultEventDate(eventsMonth) : date;
      createEventAndFocus(targetDate);
    }
    return;
  }
  if (el.dataset.eventsMonth) {
    const d = new Date(eventsMonth + '-01T12:00:00');
    d.setMonth(d.getMonth() + Number(el.dataset.eventsMonth));
    eventsMonth = dateKey(d).slice(0, 7);
    renderEvents();
    return;
  }
  if (el.dataset.eventsFilter) {
    eventsFilter = el.dataset.eventsFilter;
    renderEvents();
    return;
  }
  if (el.id === 'toggle-events-text') {
    eventsTextOpen = !eventsTextOpen;
    if (eventsTextOpen) eventsTextTab = 'solo';
    renderEvents();
    return;
  }
  if (el.dataset.eventsTextTab) {
    eventsTextTab = el.dataset.eventsTextTab;
    renderEvents();
    return;
  }
  if (el.id === 'copy-events-text') {
    const text = formatEventsText(state, eventsMonth, eventsTextTab);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      notify('Список мероприятий скопирован.');
    } catch {
      notify('Выделите и скопируйте текст вручную.');
    }
    return;
  }
  if (el.dataset.eventPreset) {
    applyEventPreset(el);
    return;
  }
  if (el.dataset.eventRemove) {
    const id = el.dataset.eventRemove;
    const current = (state.events || []).find(ev => ev.id === id);
    if (!current) return;
    if (current.title.trim() && !await confirmAction('Удалить мероприятие?', `Запись «${current.title.trim()}» за ${shortEventDate(current.date)} будет удалена.`)) return;
    if (mutate(next => removeEvent(next, id))) {
      renderEvents();
      notify('Запись мероприятия удалена.');
    }
    return;
  }

  if (el.dataset.accordion) {
    const key = el.dataset.accordion;
    const panel = $(`[data-accordion-panel="${key}"]`);
    const opening = !openAccordions.has(key);
    if (opening) openAccordions.add(key);
    else openAccordions.delete(key);
    if (panel) {
      panel.classList.toggle('is-open', opening);
      el.setAttribute('aria-expanded', String(opening));
    }
    return;
  }
  if (el.dataset.setTheme) {
    setTheme(el.dataset.setTheme);
    return;
  }
  if (el.id === 'add-template') {
    if (templateDraft.length >= 100) { $('#templates-error').textContent = 'Максимум 100 шаблонов.'; return; }
    templateDraft.push({ id: templateId(), label: '', text: '' });
    renderTemplateDraft();
    $('#template-list li:last-child input')?.focus();
    return;
  }
  if (el.dataset.tplRemove !== undefined) {
    templateDraft.splice(Number(el.dataset.tplRemove), 1);
    renderTemplateDraft();
    return;
  }
  if (el.id === 'save-templates') { saveTemplates(); return; }

  if (el.id === 'reset-search') { const input = $('#student-search'); input.blur(); studentQuery = ''; input.value = ''; filterRoster(); return; }
  if (el.dataset.screen) { navigate(el.dataset.screen); return; }
  if (el.dataset.day) { const d = new Date(date + 'T12:00:00'); d.setDate(d.getDate() + Number(el.dataset.day)); date = dateKey(d); renderToday(); }
  if (el.dataset.month) { const d = new Date(month + '-01T12:00:00'); d.setMonth(d.getMonth() + Number(el.dataset.month)); month = dateKey(d).slice(0, 7); renderSheet(); }
  if (el.dataset.editDay) { date = `${month}-${el.dataset.editDay.padStart(2, '0')}`; navigate('today'); notify(`Открыты отметки: ${prettyDate(date)}.`); }
  if (el.hasAttribute('data-go-group')) { openAccordions.add('roster'); setSettingsMode(true); }
  if (el.id === 'copy') {
    if (((state.marks[date]?.[lesson] || []).length || (state.late?.[date]?.[lesson] || []).length) && !await confirmAction('Заменить отметки пары?', 'Текущие отметки будут заменены отметками предыдущей пары.')) return;
    if (mutate(next => copyLesson(next, date, lesson))) { renderToday(); notify('Отметки скопированы.'); }
  }
  if (el.id === 'clear' && await confirmAction('Очистить пару?', 'Все студенты на выбранной паре будут отмечены присутствующими.')) {
    if (mutate(next => clearLesson(next, date, lesson))) { renderToday(); notify('Отметки выбранной пары очищены.'); }
  }
  if (el.id === 'add') {
    if (draft.length >= 200) { $('#group-error').textContent = 'Максимум 200 студентов.'; return; }
    draft.push({ id: studentId(), name: '' });
    renderDraft();
    $('.group-list li:last-child input')?.focus();
  }
  if (el.dataset.remove !== undefined) { draft.splice(Number(el.dataset.remove), 1); renderDraft(); }
  if (el.id === 'apply-bulk') {
    const names = $('#students').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (names.length > 200 || names.some(n => n.length > 150)) { $('#group-error').textContent = 'Не больше 200 студентов, до 150 символов в имени.'; return; }
    draft = names.map(name => ({ id: state.students.find(s => s.name === name)?.id || studentId(), name }));
    renderDraft();
    $('#group-error').textContent = 'Список перенесён. Нажмите «Сохранить изменения».';
  }
  if (el.id === 'save-group') await saveGroup();
  if (el.id === 'backup') { try { await download(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }), `Рапортичка-${dateKey()}.json`); } catch {} }
  if (el.id === 'restore') $('#restore-file').click();
  if (el.id === 'print') window.print();
  if (el.id === 'excel') await exportExcel();
});

function renderAll() {
  applyThemeDom(state.theme);
  $('#header-group').textContent = state.group;
  renderToday();
  renderEvents();
  renderSheet();
  renderGroup();
}

function syncBackTop() {
  const button = $('#back-top');
  if (!button) return;
  const visible = window.scrollY > 240;
  if (backTopVisible === visible) return;
  backTopVisible = visible;
  button.classList.toggle('is-visible', visible);
  button.setAttribute('aria-hidden', String(!visible));
  button.tabIndex = visible ? 0 : -1;
}

window.addEventListener('scroll', syncBackTop, { passive: true });
window.addEventListener('resize', syncBackTop);

renderAll();
navigate('today');
navigation.sync('today', false);
syncFabMeta();
syncBackTop();
if (storageError) notify(storageError, true);
