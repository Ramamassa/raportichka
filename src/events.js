export const DEFAULT_EVENT_TEMPLATES = [
  { id: 'tpl-1', label: 'Классный час', text: 'Классный час' },
  { id: 'tpl-2', label: 'Старостат', text: 'Старостат' },
  { id: 'tpl-3', label: 'Работодатели', text: 'Встреча с работодателями' }
];

function todayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function eventId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return 'event-' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function templateId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return 'tpl-' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function defaultEventDate(month, today = todayKey()) {
  if (today.startsWith(`${month}-`)) return today;
  return `${month}-01`;
}

export function shortEventDate(date) {
  return `${date.slice(8, 10)}.${date.slice(5, 7)}`;
}

const normalize = value => String(value || '').normalize('NFKC').toLocaleLowerCase('ru').replaceAll('ё', 'е').trim();

export function matchingEventPresets(query = '', templates = DEFAULT_EVENT_TEMPLATES) {
  const list = Array.isArray(templates) ? templates : DEFAULT_EVENT_TEMPLATES;
  const needle = normalize(query);
  if (!needle) return [...list];
  if (list.some(tpl => normalize(tpl.text) === needle)) return [];
  return list.filter(tpl => normalize(tpl.label).includes(needle) || normalize(tpl.text).includes(needle));
}

export function addEvent(state, { date, title = '', solo = true }) {
  state.events ??= [];
  const item = {
    id: eventId(),
    date,
    title: String(title).slice(0, 200),
    solo: Boolean(solo)
  };
  state.events.push(item);
  return item;
}

export function updateEvent(state, id, patch) {
  const item = (state.events || []).find(ev => ev.id === id);
  if (!item) return null;
  if (patch.date !== undefined) item.date = patch.date;
  if (patch.title !== undefined) item.title = String(patch.title).slice(0, 200);
  if (patch.solo !== undefined) item.solo = Boolean(patch.solo);
  return item;
}

export function removeEvent(state, id) {
  if (!Array.isArray(state.events)) return false;
  const before = state.events.length;
  state.events = state.events.filter(ev => ev.id !== id);
  return state.events.length !== before;
}

export function monthEvents(state, month, filter = 'all') {
  const list = (state.events || [])
    .map((ev, index) => ({ ev, index }))
    .filter(({ ev }) => ev.date.startsWith(`${month}-`))
    .filter(({ ev }) => {
      if (filter === 'solo') return ev.solo;
      if (filter === 'group') return !ev.solo;
      return true;
    })
    .sort((a, b) => a.ev.date.localeCompare(b.ev.date) || a.index - b.index);
  return list.map(({ ev }) => ev);
}

export function monthEventStats(state, month) {
  const items = monthEvents(state, month, 'all');
  const solo = items.filter(ev => ev.solo).length;
  return {
    total: items.length,
    group: items.length - solo,
    solo
  };
}

export function formatEventsText(state, month, scope = 'solo') {
  const items = monthEvents(state, month, scope);
  return items
    .map(ev => `${shortEventDate(ev.date)} — ${ev.title.trim() || 'Без названия'}`)
    .join('\n');
}

export function finalizeUntitledEvents(state, fallbackTitle = 'Классный час') {
  if (!Array.isArray(state.events)) return false;
  let changed = false;
  for (const ev of state.events) {
    if (!String(ev.title || '').trim()) {
      ev.title = fallbackTitle;
      changed = true;
    }
  }
  return changed;
}
