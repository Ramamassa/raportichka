import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState, validateState } from '../src/model.js';
import {
  EVENT_PRESETS,
  defaultEventDate,
  shortEventDate,
  matchingEventPresets,
  addEvent,
  updateEvent,
  removeEvent,
  monthEvents,
  monthEventStats
} from '../src/events.js';

test('defaultEventDate returns today for the current month and the 1st day for other months', () => {
  assert.equal(defaultEventDate('2026-12', '2026-12-06'), '2026-12-06');
  assert.equal(defaultEventDate('2026-11', '2026-12-06'), '2026-11-01');
  assert.equal(defaultEventDate('2027-01', '2026-12-06'), '2027-01-01');
});

test('shortEventDate formats compact DD.MM and matchingEventPresets filters suggestions', () => {
  assert.equal(shortEventDate('2026-11-02'), '02.11');
  assert.equal(shortEventDate('2026-12-06'), '06.12');
  assert.equal(matchingEventPresets('').length, EVENT_PRESETS.length);
  assert.deepEqual(matchingEventPresets('волонтер'), ['Волонтёрство']);
  assert.deepEqual(matchingEventPresets('Классный час'), []);
  assert.deepEqual(matchingEventPresets('Несуществующее событие'), []);
});

test('events can be added, updated, filtered by month and scope, counted and removed', () => {
  const s = initialState();
  assert.ok(EVENT_PRESETS.length >= 5);

  const e1 = addEvent(s, { date: '2026-12-10', title: 'Субботник', solo: false });
  const e2 = addEvent(s, { date: '2026-12-03', title: 'Собрание старост', solo: true });
  const e3 = addEvent(s, { date: '2026-11-20', title: 'Экскурсия', solo: false });

  // Sorted by date within month
  assert.deepEqual(monthEvents(s, '2026-12').map(e => e.id), [e2.id, e1.id]);
  assert.deepEqual(monthEvents(s, '2026-12', 'group').map(e => e.id), [e1.id]);
  assert.deepEqual(monthEvents(s, '2026-12', 'solo').map(e => e.id), [e2.id]);
  assert.deepEqual(monthEvents(s, '2026-11').map(e => e.id), [e3.id]);

  assert.deepEqual(monthEventStats(s, '2026-12'), { total: 2, group: 1, solo: 1 });
  assert.deepEqual(monthEventStats(s, '2026-11'), { total: 1, group: 1, solo: 0 });

  // Update date, title and solo flag
  updateEvent(s, e1.id, { title: 'Волонтёрство', solo: true });
  assert.deepEqual(monthEventStats(s, '2026-12'), { total: 2, group: 0, solo: 2 });

  // Remove
  assert.equal(removeEvent(s, e2.id), true);
  assert.equal(removeEvent(s, 'missing-id'), false);
  assert.deepEqual(monthEventStats(s, '2026-12'), { total: 1, group: 0, solo: 1 });
});

test('validateState accepts old backups without events and validates valid/invalid event records', () => {
  const legacy = initialState();
  delete legacy.events;
  const restored = validateState(legacy);
  assert.deepEqual(restored.events, []);

  const s = initialState();
  addEvent(s, { date: '2026-12-06', title: 'Классный час', solo: false });
  addEvent(s, { date: '2026-12-07', title: '', solo: true });
  assert.deepEqual(validateState(JSON.parse(JSON.stringify(s))), s);

  const badDate = structuredClone(s);
  badDate.events[0].date = '2026-02-30';
  assert.throws(() => validateState(badDate));

  const dupId = structuredClone(s);
  dupId.events[1].id = dupId.events[0].id;
  assert.throws(() => validateState(dupId));

  const badTitle = structuredClone(s);
  badTitle.events[0].title = 'x'.repeat(201);
  assert.throws(() => validateState(badTitle));
});
