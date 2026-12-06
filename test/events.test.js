import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState, validateState } from '../src/model.js';
import { THEMES, normalizeTheme } from '../src/themes.js';
import {
  DEFAULT_EVENT_TEMPLATES,
  defaultEventDate,
  shortEventDate,
  matchingEventPresets,
  addEvent,
  updateEvent,
  removeEvent,
  monthEvents,
  monthEventStats,
  formatEventsText,
  finalizeUntitledEvents
} from '../src/events.js';

test('defaultEventDate returns today for the current month and the 1st day for other months', () => {
  assert.equal(defaultEventDate('2026-12', '2026-12-06'), '2026-12-06');
  assert.equal(defaultEventDate('2026-11', '2026-12-06'), '2026-11-01');
  assert.equal(defaultEventDate('2027-01', '2026-12-06'), '2027-01-01');
});

test('default templates are 3 items with Работодатели expanding to Встреча с работодателями', () => {
  assert.deepEqual(
    DEFAULT_EVENT_TEMPLATES.map(t => [t.label, t.text]),
    [
      ['Классный час', 'Классный час'],
      ['Старостат', 'Старостат'],
      ['Работодатели', 'Встреча с работодателями']
    ]
  );
  assert.equal(shortEventDate('2026-11-02'), '02.11');
  assert.equal(shortEventDate('2026-12-06'), '06.12');
  assert.equal(matchingEventPresets('').length, 3);
  assert.deepEqual(matchingEventPresets('работ').map(t => t.text), ['Встреча с работодателями']);
  assert.deepEqual(matchingEventPresets('встреча').map(t => t.label), ['Работодатели']);
  assert.deepEqual(matchingEventPresets('Встреча с работодателями'), []);
  assert.deepEqual(matchingEventPresets('Несуществующее событие'), []);
});

test('events default to solo, support group toggle, filtering, stats, text formatting and removal', () => {
  const s = initialState();

  const e1 = addEvent(s, { date: '2026-12-10', title: 'Старостат' });
  const e2 = addEvent(s, { date: '2026-12-03', title: 'Классный час', solo: false });
  const e3 = addEvent(s, { date: '2026-11-20', title: 'Встреча с работодателями', solo: false });

  assert.equal(e1.solo, true);
  assert.deepEqual(monthEvents(s, '2026-12').map(e => e.id), [e2.id, e1.id]);
  assert.deepEqual(monthEvents(s, '2026-12', 'solo').map(e => e.id), [e1.id]);
  assert.deepEqual(monthEvents(s, '2026-12', 'group').map(e => e.id), [e2.id]);
  assert.deepEqual(monthEvents(s, '2026-11').map(e => e.id), [e3.id]);

  assert.deepEqual(monthEventStats(s, '2026-12'), { total: 2, group: 1, solo: 1 });
  assert.equal(formatEventsText(s, '2026-12', 'solo'), '10.12 — Старостат');
  assert.equal(formatEventsText(s, '2026-12', 'group'), '03.12 — Классный час');

  // Toggle solo -> group (checked)
  updateEvent(s, e1.id, { title: 'Встреча с работодателями', solo: false });
  assert.deepEqual(monthEventStats(s, '2026-12'), { total: 2, group: 2, solo: 0 });
  assert.equal(formatEventsText(s, '2026-12', 'group'), '03.12 — Классный час\n10.12 — Встреча с работодателями');

  assert.equal(removeEvent(s, e2.id), true);
  assert.equal(removeEvent(s, 'missing-id'), false);
  assert.deepEqual(monthEventStats(s, '2026-12'), { total: 1, group: 1, solo: 0 });
});

test('validateState handles legacy backups without events/templates and validates custom templates', () => {
  const legacy = initialState();
  delete legacy.events;
  delete legacy.eventTemplates;
  const restored = validateState(legacy);
  assert.deepEqual(restored.events, []);
  assert.equal(restored.eventTemplates.length, 3);

  const s = initialState();
  addEvent(s, { date: '2026-12-06', title: 'Классный час', solo: false });
  addEvent(s, { date: '2026-12-07', title: '', solo: true });
  s.eventTemplates.push({ id: 'tpl-custom', label: 'Куратор', text: 'Встреча с куратором' });
  assert.deepEqual(validateState(JSON.parse(JSON.stringify(s))), s);

  const badDate = structuredClone(s);
  badDate.events[0].date = '2026-02-30';
  assert.throws(() => validateState(badDate));

  const badTemplate = structuredClone(s);
  badTemplate.eventTemplates[0].label = '   ';
  assert.throws(() => validateState(badTemplate));
});

test('all 7 themes validate cleanly and unknown theme falls back to dark', () => {
  assert.equal(THEMES.length, 7);
  for (const id of ['dark', 'light', 'navy', 'pink', 'black', 'forest', 'lavender']) {
    const s = initialState();
    s.theme = id;
    assert.equal(validateState(s).theme, id);
  }
  assert.equal(normalizeTheme('unknown-theme'), 'dark');
  const fallback = initialState();
  fallback.theme = 'unknown-theme';
  assert.equal(validateState(fallback).theme, 'dark');
});

test('finalizeUntitledEvents fills only empty titles with Классный час', () => {
  const s = initialState();
  const empty = addEvent(s, { date: '2026-12-06', title: '' });
  const spaces = addEvent(s, { date: '2026-12-07', title: '   ' });
  const filled = addEvent(s, { date: '2026-12-08', title: 'Старостат' });

  assert.equal(finalizeUntitledEvents(s), true);
  assert.equal(s.events.find(e => e.id === empty.id).title, 'Классный час');
  assert.equal(s.events.find(e => e.id === spaces.id).title, 'Классный час');
  assert.equal(s.events.find(e => e.id === filled.id).title, 'Старостат');
  assert.equal(finalizeUntitledEvents(s), false);
});
