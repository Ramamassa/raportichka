export const THEMES = [
  { id: 'dark', name: 'Тёмная', swatch: 'linear-gradient(135deg, #211c18 55%, #dec18b 55%)', metaColor: '#211c18' },
  { id: 'light', name: 'Светлая', swatch: 'linear-gradient(135deg, #f5efe5 55%, #886638 55%)', metaColor: '#f5efe5' },
  { id: 'navy', name: 'Тёмно-синяя', swatch: 'linear-gradient(135deg, #0f172a 55%, #7cb3ff 55%)', metaColor: '#0f172a' },
  { id: 'pink', name: 'Розовая', swatch: 'linear-gradient(135deg, #f9d8e6 55%, #c85284 55%)', metaColor: '#fdf2f6' },
  { id: 'black', name: 'Чёрная', swatch: 'linear-gradient(135deg, #000000 62%, #d4d4d8 62%)', metaColor: '#000000' },
  { id: 'forest', name: 'Изумрудная', swatch: 'linear-gradient(135deg, #10241c 55%, #7fd1ae 55%)', metaColor: '#101d18' },
  { id: 'lavender', name: 'Лавандовая', swatch: 'linear-gradient(135deg, #1d162e 55%, #c4a5ff 55%)', metaColor: '#1a1526' }
];

export const THEME_IDS = new Set(THEMES.map(t => t.id));

export function normalizeTheme(value) {
  return THEME_IDS.has(value) ? value : 'dark';
}

export function getThemeMeta(id) {
  return THEMES.find(t => t.id === id) || THEMES[0];
}
