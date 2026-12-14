export const ROUTES = [
  { id: 'metrics', path: '#/metrics', label: '홈·성과', long: '홈 · 성과', icon: 'ico-home' },
  { id: 'references', path: '#/references', label: '레퍼런스', long: '레퍼런스', icon: 'ico-ref' },
  { id: 'pipeline', path: '#/pipeline', label: '캘린더', long: '캘린더 · 제작', icon: 'ico-cal' },
  { id: 'collab', path: '#/collab', label: 'AI 협업', long: 'AI 협업', icon: 'ico-collab' },
  { id: 'settings', path: '#/settings', label: '설정', long: '설정 · 가져오기', icon: 'ico-settings' },
];

export function currentRoute() {
  const hash = window.location.hash || '';
  return ROUTES.find((r) => r.path === hash) || ROUTES[0];
}

export function go(path) {
  if (window.location.hash === path) return;
  window.location.hash = path;
}

export function onRouteChange(handler) {
  window.addEventListener('hashchange', handler);
  if (!window.location.hash) {
    window.history.replaceState(null, '', ROUTES[0].path);
  }
  handler();
}
