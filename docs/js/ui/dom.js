/** DOM 헬퍼: 모든 텍스트는 textContent로만 넣는다(가져온 텍스트 HTML 실행 금지). */

export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = String(value);
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'style') Object.assign(node.style, value);
    else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, String(value));
  }
  appendAll(node, children);
  return node;
}

export function frag(...children) {
  const f = document.createDocumentFragment();
  appendAll(f, children);
  return f;
}

function appendAll(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function icon(id, size = 18, extraClass = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', `ico ${extraClass}`.trim());
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${id}`);
  svg.append(use);
  return svg;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function mount(target, ...children) {
  clear(target);
  appendAll(target, children);
  return target;
}

/** 표 셀처럼 "확인된 0 / 누락 / 미지원"을 구분해 보여주는 값 */
export function valueCell(value, kind) {
  if (value == null) {
    return h('span', { class: 'cell-unknown', title: kind === 'unsupported' ? '이 지표는 연동에서 제공되지 않습니다' : '관측값이 없습니다' },
      kind === 'unsupported' ? '미지원' : '미확인');
  }
  return h('span', { class: 'cell-zero num' }, formatNumber(value));
}

export function formatNumber(n) {
  if (n == null || Number.isNaN(n)) return '—';
  return Number(n).toLocaleString('ko-KR');
}
