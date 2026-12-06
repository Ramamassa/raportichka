import { dateKey } from './model.js';

export const EVENT_PRESETS = [
  'Классный час',
  'Субботник',
  'Спортивное мероприятие',
  'Концерт / фестиваль',
  'Волонтёрство',
  'Конференция / олимпиада',
  'Экскурсия',
  'Собрание старост'
];

export function eventId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return 'event-' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function defaultEventDate(month, today = dateKey()) {
  if (today.startsWith(`${month}-`)) return today;
  return `${month}-01`;
}

export function shortEventDate(date) {
  return `${date.slice(8, 10)}.${date.slice(5, 7)}`;
}

const normalizePreset = value => String(value || '').normalize('NFKC').toLocaleLowerCase('ru').replaceAll('ё', 'е').trim();

export function matchingEventPresets(query = '') {
  const needle = normalizePreset(query);
  if (!needle) return [...EVENT_PRESETS];
  if (EVENT_PRESETS.some(preset => normalizePreset(preset) === needle)) return [];
  return EVENT_PRESETS.filter(preset => normalizePreset(preset).includes(needle));
}

export function addEvent(state, { date, title = '', solo = false }) {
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
