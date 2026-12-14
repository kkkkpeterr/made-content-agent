import { data, write } from '../store/db.js';
import { put, uid, now } from '../domain/core.js';
export function el(tag, ...kids) {
  const [name, cls] = tag.split('.'),
    n = document.createElement(name);
  if (cls) n.className = cls;
  for (const child of kids.flat(Infinity)) {
    if (child instanceof Node) n.append(child);
    else if (child != null && child !== false) {
      const s = document.createElement('span');
      s.textContent = String(child);
      n.append(s);
    }
  }
  return n;
}
export const row = (...kids) => el('div.row', ...kids);
export const card = (...kids) => el('article', ...kids);
export const tag = (t) => el('small.badge', t);
export const heading = (t) => el('h2', t);
export function btn(t, fn, active = false) {
  const b = el('button', t);
  b.type = 'button';
  b.onclick = fn;
  if (active) b.className = 'active';
  return b;
}
export function field(label, value = '', options = 'text', required = false) {
  const select = typeof options === 'object';
  const n = el(select ? 'select' : options === 'area' ? 'textarea' : 'input');
  if (select)
    for (const [k, v] of Object.entries(options)) n.add(new Option(v, k));
  else if (options !== 'area') n.type = options;
  n.required = required;
  n.setAttribute('aria-label', label);
  n.value = value ?? '';
  n.box = el('label', label, n);
  return n;
}
export const choices = (rows, key = 'title') =>
  Object.fromEntries(rows.map((x) => [x.id, x[key]]));
export const panel = document.querySelector('dialog');
export function modal(title, ...body) {
  panel.replaceChildren(
    row(
      heading(title),
      btn('닫기', () => panel.close()),
    ),
    ...body,
  );
  if (!panel.open) panel.showModal();
}
let timer;
export function notify(msg) {
  const n = document.querySelector('#notice');
  n.textContent = msg;
  clearTimeout(timer);
  timer = setTimeout(() => (n.textContent = ''), 4200);
}
export function form(fields, save, text = '저장') {
  const button = btn(text, null, true),
    error = el('p.error');
  error.setAttribute('role', 'alert');
  button.type = 'submit';
  const f = el(
    'form',
    fields.map((x) => x.box || x),
    error,
    button,
  );
  f.onsubmit = async (e) => {
    e.preventDefault();
    button.disabled = true;
    try {
      await save();
    } catch (e) {
      error.textContent = e.message;
    } finally {
      button.disabled = false;
    }
  };
  return f;
}
export const render = () => window.dispatchEvent(new Event('render'));
export const channel = (id) =>
  data.channels.find((c) => c.id === id)?.label || '채널 미확인';
export function diff(a, b) {
  return el(
    'div',
    Object.keys(b)
      .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
      .map((k) =>
        el(
          'p',
          el('b', k + '  '),
          JSON.stringify(a[k]) ?? '—',
          ' → ',
          JSON.stringify(b[k]),
        ),
      ),
  );
}
export function conflict(type, current, incoming, resolve) {
  modal(
    '버전 충돌',
    el('p', '현재 값 → 가져온 값'),
    diff(current, incoming),
    row(
      ...['내 값 유지', '가져온 값', '새 복사본'].map((t, i) =>
        btn(t, () => resolve(i)),
      ),
    ),
  );
}
export async function save(edit, msg = '저장했습니다') {
  try {
    await write(edit);
    panel.close();
    render();
    notify(msg);
  } catch (e) {
    const { type, current, row: r } = e;
    if (!current) throw e;
    conflict(type, current, r, (i) => {
      if (!i) {
        panel.close();
        render();
        return;
      }
      const copy = { ...r, id: uid() };
      if (type === 'contentItems')
        Object.assign(copy, {
          taskIds: [],
          postId: null,
          stage: 'idea',
          publishedAt: null,
          publishedUrl: null,
        });
      if (type === 'references') copy.externalId = null;
      save((w) => {
        for (const asset of e.added || []) put(w, 'assets', asset);
        put(w, type, i === 2 ? copy : r, i === 2 ? 0 : current.revision);
      });
    });
  }
}
export function download(name, text) {
  const a = el('a');
  a.href = URL.createObjectURL(
    new Blob([text], { type: 'application/octet-stream' }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export const backup = () =>
  download(
    'made-backup.json',
    JSON.stringify({ ...data, exportedAt: now() }, null, 2),
  );
