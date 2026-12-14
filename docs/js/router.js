export const ROUTES = [
  { id: 'metrics', path: '#/metrics', label: '홈·성과', long: '홈 · 성과', icon: 'ico-home' },
  { id: 'references', path: '#/references', label: '레퍼런스', long: '레퍼런스', icon: 'ico-ref' },
  { id: 'pipeline', path: '#/pipeline', label: '캘린더', long: '캘린더 · 제작', icon: 'ico-cal' },
  { id: 'collab', path: '#/collab', label: 'AI 협업', long: 'AI 협업', icon: 'ico-collab' },
  { id: 'settings', path: '#/settings', label: '설정', long: '설정 · 가져오기', icon: 'ico-settings' },
];

/** 해시에서 경로만 떼어 낸다. 예: #/references?view=ai → #/references */
export function currentPath() {
  return (window.location.hash || '').split('?')[0];
}

/** 해시 뒤의 쿼리(예: ?view=ai&type=reel)를 읽는다. */
export function currentQuery() {
  const raw = (window.location.hash || '').split('?')[1] || '';
  return new URLSearchParams(raw);
}

export function currentRoute() {
  const path = currentPath();
  return ROUTES.find((r) => r.path === path) || ROUTES[0];
}

export function go(path) {
  if (window.location.hash === path) return;
  window.location.hash = path;
}

/** 같은 화면에서 필터·보기만 바꿔 해시에 남긴다(뒤로가기 유지). */
export function goQuery(path, params = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
  const next = qs ? `${path}?${qs}` : path;
  if (window.location.hash === next) return;
  window.location.hash = next;
}

export function onRouteChange(handler) {
  window.addEventListener('hashchange', handler);
  if (!window.location.hash) {
    window.history.replaceState(null, '', ROUTES[0].path);
  }
  handler();
}
