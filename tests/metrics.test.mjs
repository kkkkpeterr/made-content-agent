import { test } from 'node:test';
import assert from 'node:assert/strict';

import { computeDelta, shiftYmd, latestObservedDate, seriesForPost, changeRate } from '../docs/js/domain/metrics.js';

/* 단위 테스트용 관측값. 앱 데이터가 아니라 computeDelta 규칙만 확인하는 값이다. */
const POSTS = [
  { id: 'post_a', channelId: 'ch_a', publishedAt: '2026-11-30T00:00:00Z' },
  { id: 'post_b', channelId: 'ch_a', publishedAt: '2026-12-10T00:00:00Z' },
];

const snap = (postId, localDate, values, evidence = {}) => ({
  id: `s_${postId}_${localDate.replace(/-/g, '')}`,
  postId,
  localDate,
  metricScope: 'media.lifetime.observed',
  definitionVersion: 'test-v1',
  values: { views: null, likes: null, comments: null, saves: null, shares: null, ...values },
  evidenceByMetric: {
    views: 'e_test', likes: 'e_test', comments: 'e_test', saves: 'e_test', shares: 'e_test', ...evidence,
  },
});

const EVIDENCE = {
  e_test: { origin: 'manual', status: '확인', sourceLabel: '테스트 관측' },
  e_unsupported: { origin: 'unavailable', status: '미확인', reason: 'UNSUPPORTED' },
  e_unavailable: { origin: 'unavailable', status: '미확인', reason: 'NOT_EXPORTED' },
};

const SNAPSHOTS = [
  snap('post_a', '2026-12-07', { views: 1000, likes: 40, comments: 5 }),
  snap('post_a', '2026-12-14', { views: 1450, likes: 57, comments: 8 }),
  snap('post_b', '2026-12-14', { views: 300, likes: 10, comments: 0 }),
];

const postsOf = (list = POSTS) => list;

test('기준일은 마지막 관측일이고 기간은 달력일로 센다', () => {
  assert.equal(latestObservedDate(SNAPSHOTS), '2026-12-14');
  assert.equal(shiftYmd('2026-12-14', -7), '2026-12-07');
  assert.equal(shiftYmd('2026-12-14', -28), '2026-11-16');
});

test('7일 조회 차이: 두 기준일이 모두 있는 게시물만 더한다', () => {
  const delta = computeDelta({
    posts: postsOf(),
    snapshots: SNAPSHOTS,
    metric: 'views',
    from: '2026-12-07',
    to: '2026-12-14',
    evidence: EVIDENCE,
  });
  assert.equal(delta.value, 450);
  assert.equal(delta.tracked, 1);
  assert.equal(delta.later, 1, '기준일 이후 게시물 1개는 제외');
});

test('기준점이 없는 기간은 0이 아니라 미확인(null)', () => {
  const delta = computeDelta({
    posts: postsOf(),
    snapshots: SNAPSHOTS,
    metric: 'views',
    from: '2026-11-16',
    to: '2026-12-14',
    evidence: EVIDENCE,
  });
  assert.equal(delta.value, null);
  assert.equal(delta.fromMissing, true, '기준일 이전 게시물이 없으면 기준점 없음');
});

test('확인된 0은 0으로 계산되고 누락은 미확인으로 남는다', () => {
  const comments = seriesForPost(SNAPSHOTS, 'post_b', 'comments');
  assert.equal(comments.at(-1).value, 0);
  const saves = seriesForPost(SNAPSHOTS, 'post_b', 'saves');
  assert.equal(saves.at(-1).value, null);

  const delta = computeDelta({
    posts: postsOf(),
    snapshots: SNAPSHOTS,
    metric: 'comments',
    from: '2026-12-07',
    to: '2026-12-14',
    evidence: EVIDENCE,
  });
  assert.equal(delta.value, 3, '댓글 5→8 변화만 계산하고, 두 기준일이 다 있는 게시물만 센다');
  assert.equal(delta.tracked, 1);
});

test('값이 제공되지 않는 지표는 미지원으로 분류된다', () => {
  const unsupported = SNAPSHOTS.map((s) => ({ ...s, evidenceByMetric: { ...s.evidenceByMetric, saves: 'e_unsupported' } }));
  const delta = computeDelta({
    posts: postsOf(),
    snapshots: unsupported,
    metric: 'saves',
    from: '2026-12-07',
    to: '2026-12-14',
    evidence: EVIDENCE,
  });
  assert.equal(delta.value, null);
  assert.equal(delta.unsupported, true);
});

test('0을 분모로 쓰지 않는다', () => {
  assert.equal(changeRate(0, 10), null);
  assert.equal(changeRate(100, 150), 50);
});
