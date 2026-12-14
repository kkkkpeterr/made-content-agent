import { store } from './store/state.js';
import { ROUTES, currentRoute, onRouteChange } from './router.js';
import { renderMetrics } from './screens/metrics.js';
import { renderReferences } from './screens/references.js';
import { renderPipeline } from './screens/pipeline.js';
import { renderCollab } from './screens/collab.js';
import { renderSettings } from './screens/settings.js';
import { h, mount, icon } from './ui/dom.js';
import { toast } from './ui/toast.js';

const SCREENS = {
  metrics: renderMetrics,
  references: renderReferences,
  pipeline: renderPipeline,
  collab: renderCollab,
  settings: renderSettings,
};

let present = false;
let rendering = false;

const ctx = {
  store,
  rerender: () => render(),
  get present() { return present; },
};

function navLinks(mode) {
  const route = currentRoute();
  return ROUTES.map((r) => h('a', {
    class: mode === 'tab' ? 'tab' : 'nav-link',
    href: r.path,
    'aria-current': route.id === r.id ? 'page' : null,
    onclick: () => { /* 해시가 바뀌면 hashchange가 렌더한다 */ },
  },
  icon(r.icon, mode === 'tab' ? 20 : 18),
  h('span', {}, mode === 'desktop' ? r.long : r.label)));
}

function renderNav() {
  const desktop = document.getElementById('nav-desktop');
  mount(desktop,
    h('div', { class: 'nav-title', text: 'WORKSPACE' }),
    navLinks('desktop'),
    h('div', { class: 'nav-foot' },
      h('div', {}, '가짜 fixture · 외부 호출 0건'),
      h('div', {}, 'schema 1.0.0 · Asia/Seoul')));

  mount(document.getElementById('nav-tablet'), navLinks('tablet'));
  mount(document.getElementById('tabbar'), navLinks('tab'));
}

function render() {
  if (rendering) return;
  rendering = true;
  try {
    const route = currentRoute();
    renderNav();
    const target = document.getElementById('screen');
    if (!target) return;
    const fn = SCREENS[route.id] || SCREENS.metrics;
    fn(target, ctx);
    document.title = `${route.long} · MADE 콘텐츠 에이전트 (데모)`;
    if (window.scrollY > 0 && target.dataset.lastRoute !== route.id) {
      window.scrollTo({ top: 0 });
    }
    target.dataset.lastRoute = route.id;
  } finally {
    rendering = false;
  }
}

function setupPresentToggle() {
  const btn = document.getElementById('present-toggle');
  btn.addEventListener('click', () => {
    present = !present;
    document.body.classList.toggle('present', present);
    btn.setAttribute('aria-pressed', String(present));
    btn.textContent = present ? '발표 모드 켜짐' : '발표 모드';
    toast(present ? '발표 모드: 내부 메모·편집 버튼을 숨겼습니다.' : '발표 모드를 껐습니다.');
  });
}

async function boot() {
  setupPresentToggle();
  try {
    await store.init();
  } catch (err) {
    document.getElementById('screen').replaceChildren(
      h('div', { class: 'empty' },
        h('strong', {}, 'fixture를 불러오지 못했습니다.'),
        h('div', {}, '정적 서버로 열어 주세요. 예: docs 폴더에서 python3 -m http.server 8080'),
        h('div', { class: 'card-sub', style: { marginTop: '6px' } }, String(err && err.message ? err.message : err))));
    return;
  }
  store.subscribe(() => render());
  onRouteChange(render);
}

boot();
