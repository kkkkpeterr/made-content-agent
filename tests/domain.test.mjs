import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  change,
  put,
  number,
  canonical,
  duplicate,
} from '../docs/js/domain/core.js';
import { apply, csv, restore } from '../docs/js/domain/import.js';
const fixture = () =>
  JSON.parse(
    readFileSync(
      new URL('../docs/fixtures/workspace.demo.json', import.meta.url),
    ),
  );
const [a, b, c, d] = fixture().metricSnapshots;
test('동일 범위·정의·기간의 누적 차이만 사용', () => {
  assert.equal(change(a, b, 'views', 7).delta, 450);
  assert.equal(change(c, d, 'views', 28).delta, 2000);
  for (const pair of [
    [a, b, 28],
    [c, d, 7],
    [undefined, b, 7],
    [a, { ...b, definitionVersion: 'new' }, 7],
    [a, { ...b, metricScope: 'daily' }, 7],
  ])
    assert.equal(change(pair[0], pair[1], 'views', pair[2]), null);
  assert.equal(change(a, b, 'saves', 7), null);
});
test('0 분모와 순감소, 미수집·미지원 구분', () => {
  assert.equal(change({ ...a, values: { views: 0 } }, b, 'views', 7).rate, '—');
  assert.equal(
    change(a, { ...b, values: { views: 0 } }, 'views', 7).delta,
    -1000,
  );
  assert.deepEqual(
    [number(0), number(null), number(null, 'UNSUPPORTED')],
    ['0', '미확인', '미지원'],
  );
});
test('편집 버전이 오래되면 원본 보존', () => {
  const w = fixture(),
    x = w.references[0];
  assert.equal(put(w, 'references', { ...x, memo: 'new' }).revision, 2);
  assert.throws(() => put(w, 'references', x), /충돌/);
  assert.equal(w.references[0].memo, 'new');
});
test('배치 중복, 오류 행 격리와 백업 검증', () => {
  const w = fixture(),
    r = {
      ...w.references[1],
      id: 'new',
      canonicalUrl: 'https://example.invalid/3',
    };
  const batch = {
    batchId: 'sample',
    entries: [
      r,
      { ...r, id: 'bad', canonicalUrl: 'http://example.invalid' },
    ].map((r) => ({ type: 'references', r })),
  };
  assert.deepEqual(
    apply(w, batch).rows.map((x) => x.status),
    ['신규', '실패'],
  );
  assert.equal(apply(w, batch).rows.length, 0);
  assert.equal(restore(w, w).references.length, 3);
  assert.throws(() => restore({ ...w, channels: [] }, w));
});
test('외부 ID 우선, 쿼리 정규화 및 CSV 인용', () => {
  const r = fixture().references[0];
  assert.equal(
    duplicate([r], { ...r, canonicalUrl: 'https://example.invalid/different' }),
    r,
  );
  assert.equal(
    duplicate([r], {
      ...r,
      externalId: null,
      canonicalUrl: r.canonicalUrl + '/?utm_source=x#more',
    }),
    r,
  );
  assert.equal(
    canonical('https://example.invalid/watch?si=1&v=2#t'),
    'https://example.invalid/watch?v=2',
  );
  assert.deepEqual(csv('a,b\r\n"1,2","3""4"'), [
    ['a', 'b'],
    ['1,2', '3"4'],
  ]);
});
test('충돌 미해결 배치는 부분 적용하지 않고 해결 후 메모를 보존', () => {
  const w = fixture(),
    original = w.references[0];
  const first = {
    ...w.references[1],
    id: 'fresh',
    canonicalUrl: 'https://example.invalid/new',
  };
  const edited = {
    ...original,
    baseRevision: 0,
    accountLabel: '변경',
    memo: '외부 메모',
  };
  const batch = {
    batchId: 'conflict',
    entries: [first, edited].map((r) => ({ r, type: 'references' })),
  };
  assert.equal(apply(w, batch).rows[1].status, '충돌');
  assert.equal(w.references.length, 2);
  assert.equal(
    apply(w, batch, { 1: { revision: 1, action: 1 } }).rows[1].status,
    '갱신',
  );
  assert.equal(w.references[0].memo, original.memo);
  assert.equal(w.references.length, 3);
});
test('같은 관측 자연키의 오래된 값은 거부하고 최신 값만 반영', () => {
  const w = fixture();
  const update = {
    ...a,
    sourceLabel: '가상 출처',
    capturedAt: '2026-12-07T02:00:00Z',
  };
  const batch = {
    batchId: 'latest',
    entries: [{ type: 'metricSnapshots', r: update }],
  };
  assert.equal(apply(w, batch).rows[0].status, '갱신');
  assert.equal(apply(w, { ...batch, batchId: 'older' }).rows[0].status, '실패');
});
