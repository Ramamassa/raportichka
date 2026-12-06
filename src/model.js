import { DEFAULT_EVENT_TEMPLATES } from './events.js';
import { normalizeTheme } from './themes.js';

export const KEY = 'group-journal.v1';
export const dateKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
export const daysInMonth = month => new Date(Number(month.slice(0,4)), Number(month.slice(5,7)), 0).getDate();
export function initialState() {
  const names = ['Абрамова Алина','Белова Дарья','Васильев Артём','Волкова Мария','Громов Никита','Данилова Софья','Егорова Полина','Зайцев Максим','Иванова Анна','Козлов Илья','Лебедева Ева','Морозов Даниил'];
  return { version:1, group:'ИС-23', demo:true, students:names.map((name,i)=>({id:`student-${i+1}`,name})), marks:{}, late:{}, events:[], eventTemplates:DEFAULT_EVENT_TEMPLATES.map(t=>({...t})), theme:'dark' };
}
export function validateState(value) {
  if (!value || value.version !== 1 || typeof value.group !== 'string' || !value.group.trim() || value.group.length > 80 || !Array.isArray(value.students) || value.students.length > 200 || !value.marks || typeof value.marks !== 'object' || Array.isArray(value.marks)) throw new Error('Неверный формат резервной копии.');
  const ids = new Set();
  for (const s of value.students) {
    if (!s || typeof s.id !== 'string' || !/^[\w-]{1,80}$/.test(s.id) || ids.has(s.id) || typeof s.name !== 'string' || !s.name.trim() || s.name.length > 150) throw new Error('Некорректный список студентов.');
    ids.add(s.id);
  }
  for (const [date, lessons] of Object.entries(value.marks)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || dateKey(new Date(date+'T12:00:00')) !== date || !lessons || typeof lessons !== 'object' || Array.isArray(lessons)) throw new Error('Некорректная дата отметок.');
    for (const [lesson, absent] of Object.entries(lessons)) if (!/^[1-6]$/.test(lesson) || !Array.isArray(absent) || absent.some(id => !ids.has(id)) || new Set(absent).size !== absent.length) throw new Error('Некорректные отметки в копии.');
  }
  const late = value.late || {};
  if (typeof late !== 'object' || Array.isArray(late)) throw new Error('Некорректный формат опозданий.');
  for (const [date, lessons] of Object.entries(late)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || dateKey(new Date(date+'T12:00:00')) !== date || !lessons || typeof lessons !== 'object' || Array.isArray(lessons)) throw new Error('Некорректная дата опозданий.');
    for (const [lesson, students] of Object.entries(lessons)) {
      if (!/^[1-6]$/.test(lesson) || !Array.isArray(students) || students.some(id => !ids.has(id)) || new Set(students).size !== students.length) throw new Error('Некорректные опоздания в копии.');
      if (students.some(id => value.marks[date]?.[lesson]?.includes(id))) throw new Error('Студент не может одновременно отсутствовать и опоздать.');
    }
  }
  const events = [];
  if (value.events !== undefined) {
    if (!Array.isArray(value.events) || value.events.length > 2000) throw new Error('Некорректный список мероприятий.');
    const eventIds = new Set();
    for (const ev of value.events) {
      if (!ev || typeof ev.id !== 'string' || !/^[\w-]{1,80}$/.test(ev.id) || eventIds.has(ev.id)) throw new Error('Некорректный идентификатор мероприятия.');
      if (typeof ev.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(ev.date) || dateKey(new Date(ev.date + 'T12:00:00')) !== ev.date) throw new Error('Некорректная дата мероприятия.');
      if (typeof ev.title !== 'string' || ev.title.length > 200) throw new Error('Некорректное название мероприятия.');
      eventIds.add(ev.id);
      events.push({ id: ev.id, date: ev.date, title: ev.title, solo: Boolean(ev.solo) });
    }
  }
  const eventTemplates = [];
  if (value.eventTemplates === undefined) {
    for (const tpl of DEFAULT_EVENT_TEMPLATES) eventTemplates.push({ ...tpl });
  } else {
    if (!Array.isArray(value.eventTemplates) || value.eventTemplates.length > 100) throw new Error('Некорректный список шаблонов.');
    const tplIds = new Set();
    for (const tpl of value.eventTemplates) {
      if (!tpl || typeof tpl.id !== 'string' || !/^[\w-]{1,80}$/.test(tpl.id) || tplIds.has(tpl.id)) throw new Error('Некорректный идентификатор шаблона.');
      if (typeof tpl.label !== 'string' || !tpl.label.trim() || tpl.label.length > 80) throw new Error('Некорректное название шаблона.');
      if (typeof tpl.text !== 'string' || !tpl.text.trim() || tpl.text.length > 200) throw new Error('Некорректный текст шаблона.');
      tplIds.add(tpl.id);
      eventTemplates.push({ id: tpl.id, label: tpl.label.trim(), text: tpl.text.trim() });
    }
  }
  return { version:1, group:value.group, demo:!!value.demo, students:value.students.map(s=>({id:s.id,name:s.name})), marks:JSON.parse(JSON.stringify(value.marks)), late:JSON.parse(JSON.stringify(late)), events, eventTemplates, theme:normalizeTheme(value.theme) };
}
export function setAttendance(state,date,lesson,id,status) {
  if (!['present','absent','late'].includes(status)) throw new Error('Неверный статус посещения.');
  state.marks ??= {};
  state.late ??= {};
  for (const [key, active] of [['marks',status==='absent'],['late',status==='late']]) {
    const data = state[key] ??= {};
    const current = new Set(data[date]?.[lesson] || []);
    active ? current.add(id) : current.delete(id);
    (data[date] ??= {})[lesson] = [...current];
  }
}
export function setAbsence(state,date,lesson,id,absent) {
  setAttendance(state,date,lesson,id,absent?'absent':'present');
}
export function copyLesson(state,date,lesson) {
  state.marks ??= {};
  state.late ??= {};
  for (const key of ['marks','late']) {
    (state[key][date] ??= {})[lesson] = [...(state[key][date]?.[lesson-1] || [])];
  }
}
export function clearLesson(state,date,lesson) {
  for (const key of ['marks','late']) if (state[key]?.[date]) state[key][date][lesson] = [];
}
export function dayHours(state,date,id) {
  return Object.values(state.marks[date] || {}).filter(ids=>ids.includes(id)).length * 2
    + Object.values(state.late?.[date] || {}).filter(ids=>ids.includes(id)).length;
}
export function monthRows(state,month) {
  return [...state.students].sort((a,b)=>a.name.localeCompare(b.name,'ru')).map(s=>{
    const days=Array.from({length:daysInMonth(month)},(_,i)=>dayHours(state,`${month}-${String(i+1).padStart(2,'0')}`,s.id));
    return {...s,days,total:days.reduce((a,b)=>a+b,0)};
  });
}
export function reconcileStudents(state, students) {
  const ids = new Set(students.map(s=>s.id));
  state.students = students.sort((a,b)=>a.name.localeCompare(b.name,'ru'));
  for (const data of [state.marks,state.late || {}]) {
    for (const lessons of Object.values(data)) {
      for (const key of Object.keys(lessons)) {
        lessons[key] = lessons[key].filter(id=>ids.has(id));
      }
    }
  }
}
