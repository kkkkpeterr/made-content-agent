import { h, mount } from './dom.js';

const wrap = () => document.getElementById('toasts');

export function toast(message, tone = '') {
  const box = wrap();
  if (!box) return;
  const node = h('div', { class: `toast ${tone}`.trim(), text: message });
  box.append(node);
  setTimeout(() => {
    node.style.opacity = '0';
    node.style.transition = 'opacity 220ms';
    setTimeout(() => node.remove(), 240);
  }, 3200);
}

let drawerCloser = null;

export function openDrawer(title, ...children) {
  const overlay = document.getElementById('overlay');
  const body = document.getElementById('drawer-body');
  document.getElementById('drawer-title').textContent = title;
  mount(body, ...children);
  overlay.hidden = false;
  const closeBtn = document.getElementById('drawer-close');
  closeBtn.focus({ preventScroll: true });
  const onKey = (e) => {
    if (e.key === 'Escape') closeDrawer();
  };
  document.addEventListener('keydown', onKey);
  drawerCloser = () => document.removeEventListener('keydown', onKey);
  return body;
}

export function closeDrawer() {
  const overlay = document.getElementById('overlay');
  if (!overlay || overlay.hidden) return;
  overlay.hidden = true;
  document.getElementById('drawer-body').replaceChildren();
  if (drawerCloser) drawerCloser();
  drawerCloser = null;
}

document.addEventListener('click', (e) => {
  const overlay = document.getElementById('overlay');
  if (e.target === overlay) closeDrawer();
  if (e.target.closest('#drawer-close')) closeDrawer();
});
