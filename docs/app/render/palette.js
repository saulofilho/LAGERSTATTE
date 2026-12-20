// The two themes. Renderers take a theme as an argument and hold no colours
// of their own. The map is always two colours (bg, ink); heat (hot, eye) and
// marks (mark) are the only extra colours, so they always mean something.
// `halo` is the outline width around animals: wide in the ground colour,
// thin where the outline is a lit rim.

export const THEMES = Object.freeze({
  plate: {
    id: 'plate',
    name: 'Field Plate',
    bg: '#e6dcc2', ink: '#2b3125', night: '#161a12',
    hot: '#ff5e1a', eye: '#ffd23a', mark: '#b8321f', rim: '#e6dcc2', halo: 2, bone: '#fbf5e2',
    page: '#efe7d2', text: '#262b20', panel: '#e4d9bd', muted: '#7d775f', line: '#2b3125',
    head: "'Iowan Old Style','Palatino Linotype',Palatino,Georgia,serif",
  },
  alpen: {
    id: 'alpen',
    name: 'Alpenglow Neon',
    bg: '#101c86', ink: '#4a78ff', night: '#040830',
    hot: '#ff7a2a', eye: '#ff4fa8', mark: '#ff4fa8', rim: '#ff9a4a', halo: 1, bone: '#ffb37a',
    page: '#0a1158', text: '#e3e9ff', panel: '#0f1a78', muted: '#93a2ee', line: '#4a78ff',
    head: "'Avenir Next Condensed','Helvetica Neue','Arial Narrow',sans-serif",
  },
});

export const DEFAULT_THEME = 'plate';

export function hexRGB(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Push a theme's page colours into CSS custom properties. */
export function applyTheme(theme, root = document.documentElement) {
  for (const k of ['page', 'text', 'panel', 'muted', 'line', 'hot', 'mark']) root.style.setProperty('--' + k, theme[k]);
  root.style.setProperty('--head', theme.head);
}
