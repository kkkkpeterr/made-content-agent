import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { mapUdongReferences, udongEvidenceId, UDONG_SOURCE } from '../docs/js/domain/udong.js';
import { createWorkspace } from '../docs/js/domain/workspace.js';

const here = dirname(fileURLToPath(import.meta.url));
const udong = JSON.parse(readFileSync(join(here, '../docs/data/udong-references.json'), 'utf8'));

const MANUAL_REF = {
  id: 'ref_01',
  platform: 'instagram',
  externalId: null,
  canonicalUrl: 'https://www.instagram.com/reel/Cmanual01/',
  accountLabel: '내가 직접 저장한 계정',
  capturedAt: '2026-12-14T00:00:00Z',
  metrics: { views: 1200, likes: 80, saves: null },
  hook: { first3sText: '직접 넣은 문구', visual: '' },
  tags: ['직접'],
  memo: '',
  reuseStatus: 'none',
  source: 'manual',
  evidenceRef: 'e_manual',
  revision: 1,
  updatedAt: '2026-12-14T00:00:00Z',
};

const workspace = () => {
  const ws = createWorkspace({ now: '2026-12-14T00:00:00Z' });
  ws.references = [structuredClone(MANUAL_REF)];
  return ws;
};

test('우동이 파일은 필요한 메타데이터를 갖는다', () => {
  assert.ok(Array.isArray(udong.items) && udong.items.length > 0);
  assert.ok(udong.totalSavedCount >= udong.items.length, '전체 저장 수는 수집분보다 크거나 같아야 한다');
  assert.ok(udong.retrievedAt);
  assert.equal(udong.includedCount, udong.items.length);
  for (const item of udong.items) {
    assert.match(item.url, /^https:\/\/www\.instagram\.com\/(reel|p|tv)\//);
    assert.ok(item.shortcode);
    assert.ok(item.handle.startsWith('@'));
  }
});

test('우동이 항목을 레퍼런스로 옮기고 출처를 남긴다', () => {
  const { workspace: next, summary } = mapUdongReferences(workspace(), udong, { appliedAt: '2026-12-14T04:00:00Z' });
  const udongRefs = next.references.filter((r) => r.source === UDONG_SOURCE);
  assert.equal(udongRefs.length, udong.items.length);
  assert.equal(summary.includedCount, udong.items.length);
  assert.equal(summary.totalSavedCount, udong.totalSavedCount);

  const evidenceId = udongEvidenceId(udong);
  assert.ok(next.evidence[evidenceId]);
  assert.equal(next.evidence[evidenceId].status, '확인');

  const first = udongRefs[0];
  assert.equal(first.platform, 'instagram');
  assert.equal(first.evidenceRef, evidenceId);
  assert.ok(first.tags.length > 0);
  assert.ok(first.hook.first3sText.length > 0);
  // 우동이가 주지 않은 값은 0이 아니라 null
  assert.equal(first.metrics.views, null);
  assert.equal(first.metrics.saves, null);
  // 저장일 데이터가 없으므로 캡처일은 비운다
  assert.equal(first.capturedAt, null);
  for (const ref of udongRefs) assert.ok(next.evidence[ref.evidenceRef]);
});

test('우동이가 아닌 기존 레퍼런스는 그대로 둔다', () => {
  const before = workspace();
  const { workspace: next } = mapUdongReferences(before, udong);
  for (const original of before.references) {
    const kept = next.references.find((r) => r.id === original.id);
    assert.deepEqual(kept, original);
  }
});

test('같은 파일을 다시 적용해도 id가 늘거나 중복되지 않는다', () => {
  const once = mapUdongReferences(workspace(), udong).workspace;
  const twice = mapUdongReferences(once, udong).workspace;
  assert.equal(twice.references.length, once.references.length);
  assert.equal(new Set(twice.references.map((r) => r.id)).size, twice.references.length);
  const onceRef = once.references.find((r) => r.source === UDONG_SOURCE);
  const twiceRef = twice.references.find((r) => r.id === onceRef.id);
  assert.deepEqual(twiceRef, onceRef, '내용이 같으면 revision도 그대로 둔다');
});

test('사람이 고친 메모·태그·재활용 상태는 갱신에서 유지된다', () => {
  const once = mapUdongReferences(workspace(), udong).workspace;
  const target = once.references.find((r) => r.source === UDONG_SOURCE);
  target.memo = '내가 쓴 메모';
  target.tags = ['내태그'];
  target.reuseStatus = 'planned';
  const next = mapUdongReferences(once, { ...udong, retrievedAt: '2026-12-20T00:00:00+09:00' }).workspace;
  const updated = next.references.find((r) => r.id === target.id);
  assert.equal(updated.memo, '내가 쓴 메모');
  assert.deepEqual(updated.tags, ['내태그']);
  assert.equal(updated.reuseStatus, 'planned');
  assert.ok(updated.revision > target.revision);
});

test('파일에서 빠진 우동이 항목은 레퍼런스에서도 빠진다', () => {
  const once = mapUdongReferences(workspace(), udong).workspace;
  const trimmed = { ...udong, items: udong.items.slice(1), includedCount: udong.items.length - 1 };
  const next = mapUdongReferences(once, trimmed).workspace;
  assert.equal(next.references.filter((r) => r.source === UDONG_SOURCE).length, udong.items.length - 1);
});

test('형식이 깨진 파일은 적용하지 않는다', () => {
  assert.throws(() => mapUdongReferences(workspace(), { items: 'nope' }), /형식을 읽을 수 없습니다/);
});
