import { init, temporary } from './store/db.js';
import { el, btn, row, backup, panel } from './ui/dom.js';
import { metrics } from './screens/metrics.js';
import { references } from './screens/references.js';
import { pipeline } from './screens/pipeline.js';
import { collab } from './screens/collab.js';
import { settings } from './screens/settings.js';
const routes = {
  metrics: ['홈 · 성과', '성과', metrics],
  references: ['레퍼런스', '자료', references],
  pipeline: ['캘린더 · 제작', '제작', pipeline],
  collab: ['AI 협업', '협업', collab],
  settings: ['설정 · 가져오기', '설정', settings],
};
let show = false;
function render() {
  let key = location.hash.slice(2);
  const visible = Object.keys(routes).filter(
    (k) => !show || ['metrics', 'pipeline'].includes(k),
  );
  if (!visible.includes(key)) {
    location.replace('#/metrics');
    return;
  }
  panel.close();
  document.querySelector('nav').replaceChildren(
    ...visible.map((k) => {
      const a = el(
        'a',
        el('span.full', routes[k][0]),
        el('span.short', routes[k][1]),
      );
      a.href = '#/' + k;
      if (k === key) a.setAttribute('aria-current', 'page');
      return a;
    }),
  );
  document.querySelector('header').replaceChildren(
    row(
      '◆  가짜 데이터 데모',
      '외부 호출 0건',
      temporary() && !show && btn('임시 저장 중 · 즉시 백업', backup),
    ),
    ...(['metrics', 'pipeline'].includes(key)
      ? [
          btn(
            show ? '발표 종료' : '발표 모드',
            () => {
              show = !show;
              render();
            },
            show,
          ),
        ]
      : []),
  );
  document
    .querySelector('#page')
    .replaceChildren(el('h1', routes[key][0]), routes[key][2](show));
}
await init();
window.addEventListener('hashchange', render);
window.addEventListener('render', render);
render();
