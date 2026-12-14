import { data, write } from '../store/db.js';
import { put, now } from '../domain/core.js';
import { columns, csv, readJSON, apply, restore } from '../domain/import.js';
import {
  el,
  row,
  btn,
  card,
  heading,
  render,
  tag,
  field,
  form,
  save,
  backup,
  download,
  diff,
  notify,
} from '../ui/dom.js';
const sensitive =
  /password|token|secret|key|phone|email|address|이름|전화|주소|연락처|주민|비밀/i;
function flatten(r) {
  const obj = {
    ...r,
    ...r.metrics,
    ...r.values,
    hookText: r.hook?.first3sText ?? r.hookText,
    hookVisual: r.hook?.visual ?? r.hookVisual,
    draftText: r.output?.draftText ?? r.draftText,
  };
  return Object.fromEntries(
    Object.entries(obj).filter(
      ([k, v]) =>
        v !== undefined &&
        !sensitive.test(k) &&
        !['metrics', 'values', 'hook', 'output'].includes(k),
    ),
  );
}
function failed(rows) {
  const quote = (v) =>
    '"' +
    String(v ?? '')
      .replace(/^([\s]*[=+@-])/, "'$1")
      .replaceAll('"', '""') +
    '"';
  const names = columns.filter((k) => rows.some((x) => x.r?.[k] != null));
  download(
    'failed.csv',
    '\ufeff' +
      [
        ['행', '사유', ...names],
        ...rows.map((x) => [x.i + 2, x.reason, ...names.map((k) => x.r?.[k])]),
      ]
        .map((r) => r.map(quote).join(','))
        .join('\r\n'),
  );
}
function preview(out, batch, choices = {}) {
  const { rows, duplicate } = apply(structuredClone(data), batch, choices);
  const count = (t) => rows.filter((x) => x.status === t);
  const errors = count('실패');
  const submit = async () => {
    try {
      let result;
      await write((w) => {
        result = apply(w, batch, choices);
        if (result.rows.some((x) => x.status === '충돌'))
          throw Error('버전이 변경되었습니다. 미리보기를 다시 확인하세요.');
      });
      render();
      notify(
        result.duplicate
          ? '이미 적용된 batchId · 0건'
          : result.rows.filter((x) => ['신규', '갱신'].includes(x.status))
              .length + '건 적용',
      );
    } catch (e) {
      preview(out, batch);
      notify(e.message);
    }
  };
  out.replaceChildren(
    heading('적용 미리보기'),
    el('small', 'batchId · ', batch.batchId),
    row(
      ['신규', '갱신', '충돌', '실패', '유지'].map((t) =>
        tag(t + ' ' + count(t).length + '건'),
      ),
    ),
    ...rows.map((x) =>
      el(
        'div',
        el(
          'p',
          x.i + 2,
          '행 · ',
          x.status,
          ' ',
          x.reason || x.r?.title || x.r?.accountLabel || x.r?.id || x.type,
        ),
        x.current &&
          el(
            'div',
            diff(x.current, x.next),
            row(
              ['내 값 유지', '가져온 값', '새 복사본']
                .slice(
                  0,
                  ['references', 'contentItems'].includes(x.type) ? 3 : 2,
                )
                .map((t, action) =>
                  btn(t, () =>
                    preview(out, batch, {
                      ...choices,
                      [x.i]: { revision: x.current.revision, action },
                    }),
                  ),
                ),
            ),
          ),
      ),
    ),
    ...(errors.length
      ? [btn('실패 행만 다운로드 (CSV)', () => failed(errors))]
      : []),
    duplicate
      ? tag('이미 적용된 batchId · 0건')
      : count('충돌').length
        ? tag('충돌을 먼저 해결하세요')
        : btn('적용', submit, true),
  );
}
async function mapping(file, out) {
  const text = (await file.text()).replace(/^\uFEFF/, '');
  let batch, headers, rows;
  const type = field('CSV 종류', 'references', {
    references: '레퍼런스',
    metricSnapshots: '성과',
    contentItems: '일정',
    handoffs: '카피 초안',
  });
  const json = /\.json$/i.test(file.name);
  if (json) {
    batch = readJSON(JSON.parse(text), data);
    rows = batch.entries.map((x) => flatten(x.r || {}));
    headers = [...new Set(rows.flatMap(Object.keys))];
  } else {
    const [head, ...body] = csv(text);
    headers = head.map((s) => s.trim());
    if (new Set(headers).size !== headers.length) throw Error('중복 헤더');
    rows = body.map((cells) =>
      Object.fromEntries(headers.map((h, i) => [h, cells[i]])),
    );
    const bytes = new TextEncoder().encode(text);
    const hash = crypto.subtle
      ? await crypto.subtle.digest('SHA-256', bytes)
      : new Uint32Array([
          bytes.reduce((a, b) => Math.imul(a ^ b, 16777619), 2166136261),
          bytes.length,
        ]).buffer;
    batch = {
      schemaVersion: '1.0.0',
      workspaceId: data.workspaceId,
      source: 'csv',
      exportedAt: now(),
      timezone: 'Asia/Seoul',
      isSynthetic: true,
      batchId:
        rows[0]?.batchId || 'csv-' + Array.from(new Uint8Array(hash)).join('-'),
      entries: body.map((c) => ({
        error: c.length !== headers.length ? '열 개수 불일치' : null,
      })),
    };
  }
  if (!rows.length) throw Error('가져올 행이 없습니다.');
  const fields = headers
    .filter((k) => !sensitive.test(k) && k !== 'batchId')
    .map((k) => {
      const name = columns.includes(k) ? k : '';
      const n = field(k + (name ? '' : ' · 알 수 없는 열'), name, {
        '': '제외',
        ...Object.fromEntries(columns.map((c) => [c, c])),
      });
      n.original = k;
      return n;
    });
  const result = el('div.stack');
  function update() {
    const entries = rows.map((r, i) => {
      const entry = batch.entries[i],
        values = Object.fromEntries(
          fields
            .filter((f) => f.value && Object.hasOwn(r, f.original))
            .map((f) => [f.value, r[f.original]]),
        );
      if (!json && r.batchId && r.batchId !== batch.batchId)
        return { ...entry, r: values, error: 'batchId 불일치' };
      return { ...entry, type: json ? entry.type : type.value, r: values };
    });
    const selected = fields.map((f) => f.value).filter(Boolean);
    if (new Set(selected).size !== selected.length) {
      result.textContent = '같은 열을 두 번 지정할 수 없습니다.';
      return;
    }
    preview(result, { ...batch, entries });
  }
  for (const f of [...fields, type]) f.onchange = update;
  out.replaceChildren(
    heading('열 매핑'),
    ...(json ? [] : [type.box]),
    el('small', '민감한 열은 제외합니다. 알 수 없는 열은 직접 지정하세요.'),
    el(
      'div.grid',
      fields.map((f) => f.box),
    ),
    result,
  );
  update();
}
export function settings() {
  const input = field('JSON / CSV 파일 선택', '', 'file'),
    out = el('div.stack');
  input.accept = '.json,.csv';
  input.onchange = async () => {
    out.replaceChildren();
    try {
      if (input.files.length) await mapping(input.files[0], out);
    } catch (e) {
      out.textContent = '파일 확인 · ' + e.message;
    }
  };
  const file = field('전체 백업 JSON 복원', '', 'file', true);
  file.accept = '.json';
  return el(
    'div.stack',
    card(
      heading('계정 슬롯'),
      el('p.muted', 'ID는 이 브라우저에만 저장하며 계정에 접속하지 않습니다.'),
      el(
        'div.grid',
        data.channels.map((c) => {
          const id = field(
            c.platform === 'youtube' ? '유튜브 채널 ID' : '계정 ID',
            c.externalId,
          );
          return form([row(c.label, tag('미연결')), id], () =>
            save((w) =>
              put(w, 'channels', { ...c, externalId: id.value.trim() || null }),
            ),
          );
        }),
      ),
    ),
    card(heading('가져오기'), input.box, out),
    card(
      heading('백업 및 복원'),
      btn('전체 백업', backup),
      form(
        [file],
        async () => {
          const d = restore(JSON.parse(await file.files[0].text()), data);
          if (confirm('현재 작업 공간 전체를 백업으로 교체할까요?'))
            await save((w) => {
              for (const k of Object.keys(w)) delete w[k];
              for (const k of [
                'channels',
                'posts',
                'metricSnapshots',
                'contentItems',
                'references',
                'assets',
                'handoffs',
                'evidence',
                'batches',
                'workspaceId',
                'schemaVersion',
                'isSynthetic',
                'exportedAt',
                'timezone',
                'source',
                'batchId',
              ])
                if (Object.hasOwn(d, k)) w[k] = structuredClone(d[k]);
            }, '복원했습니다');
        },
        '복원',
      ),
    ),
  );
}
