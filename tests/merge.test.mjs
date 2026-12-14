import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyEdit, resolveConflict, buildDiff } from '../docs/js/domain/merge.js';

const base = { id: 'ref_01', title: 'a', memo: 'm', revision: 3, updatedAt: '2026-12-14T00:00:00Z' };

test('baseRevision이 같으면 revision+1', () => {
  const res = applyEdit(base, { memo: '새 메모' }, 3);
  assert.equal(res.status, 'ok');
  assert.equal(res.entity.revision, 4);
  assert.equal(res.entity.memo, '새 메모');
});

test('오래된 revision은 갱신 거부 + diff', () => {
  const res = applyEdit(base, { memo: '내 메모' }, 2);
  assert.equal(res.status, 'conflict');
  assert.equal(res.currentRevision, 3);
  assert.equal(res.attemptedRevision, 2);
  assert.equal(res.diff[0].key, 'memo');
  assert.equal(res.diff[0].before, 'm');
  assert.equal(res.diff[0].after, '내 메모');
});

test('충돌 3택: 내 값 유지 / 가져온 값 / 새 복사본', () => {
  const keep = resolveConflict('keep', { current: base, incoming: { memo: '내 값' } });
  assert.equal(keep.entity.memo, '내 값');
  assert.equal(keep.entity.revision, 4);

  const take = resolveConflict('take', { current: base, incoming: { memo: '내 값' } });
  assert.equal(take.entity.memo, 'm');
  assert.equal(take.entity.revision, 4);

  const copy = resolveConflict('copy', { current: base, incoming: { memo: '내 값' }, newId: 'ref_99' });
  assert.equal(copy.status, 'copy');
  assert.equal(copy.entity.id, 'ref_99');
  assert.equal(copy.entity.revision, 1);
});

test('바뀐 필드만 diff에 담긴다', () => {
  const diff = buildDiff(base, { memo: 'm', title: 'b' });
  assert.equal(diff.length, 1);
  assert.equal(diff[0].key, 'title');
});
