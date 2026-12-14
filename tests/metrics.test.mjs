import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { computeDelta, shiftYmd, latestObservedDate, seriesForPost, changeRate } from '../docs/js/domain/metrics.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(join(here, '../docs/fixtures/workspace.demo.json'), 'utf8'));
const postsOf = (channelId) => fixture.posts.filter((p) => p.channelId === channelId);

test('기준일은 마지막 관측일(2026-12-14)', () => {
  assert.equal(latestObservedDate(fixture.metricSnapshots), '2026-12-14');
  assert.equal(shiftYmd('2026-12-14', -7), '2026-12-07');
  assert.equal(shiftYmd('2026-12-14', -28), '2026-11-16');
});

test('브랜드 Instagram 7일 조회 차이 = +450', () => {
  const delta = computeDelta({
    posts: postsOf('ch_ig_brand'),
    snapshots: fixture.metricSnapshots,
    metric: 'views',
    from: '2026-12-07',
    to: '2026-12-14',
    evidence: fixture.evidence,
  });
  assert.equal(delta.value, 450);
  assert.equal(delta.tracked, 1);
  assert.equal(delta.later, 1, '기준일 이후 게시물 1개는 제외');
});

test('YouTube 28일 조회 차이 = +2,000', () => {
  const delta = computeDelta({
    posts: postsOf('ch_yt'),
    snapshots: fixture.metricSnapshots,
    metric: 'views',
    from: '2026-11-16',
    to: '2026-12-14',
    evidence: fixture.evidence,
  });
  assert.equal(delta.value, 2000);
  assert.equal(delta.tracked, 1);
});

test('기준점이 없는 기간은 0이 아니라 미확인(null)', () => {
  const delta = computeDelta({
    posts: postsOf('ch_ig_listing'),
    snapshots: fixture.metricSnapshots,
    metric: 'views',
    from: '2026-11-16',
    to: '2026-12-14',
    evidence: fixture.evidence,
  });
  assert.equal(delta.value, null);
  assert.equal(delta.fromMissing, true, '기준일 이전 게시물이 없으면 기준점 없음');
});

test('확인된 0은 0으로 계산되고 누락은 미확인으로 남는다', () => {
  const comments = seriesForPost(fixture.metricSnapshots, 'post_ig_03', 'comments');
  assert.equal(comments.at(-1).value, 0);
  const saves = seriesForPost(fixture.metricSnapshots, 'post_ig_03', 'saves');
  assert.equal(saves.at(-1).value, null);

  const delta = computeDelta({
    posts: postsOf('ch_ig_listing'),
    snapshots: fixture.metricSnapshots,
    metric: 'comments',
    from: '2026-12-07',
    to: '2026-12-14',
    evidence: fixture.evidence,
  });
  assert.equal(delta.value, 0, '0 댓글 변화는 0으로 표시');
});

test('YouTube 저장수는 미지원으로 분류된다', () => {
  const delta = computeDelta({
    posts: postsOf('ch_yt'),
    snapshots: fixture.metricSnapshots,
    metric: 'saves',
    from: '2026-12-07',
    to: '2026-12-14',
    evidence: fixture.evidence,
  });
  assert.equal(delta.value, null);
  assert.equal(delta.unsupported, true);
});

test('0을 분모로 쓰지 않는다', () => {
  assert.equal(changeRate(0, 10), null);
  assert.equal(changeRate(100, 150), 50);
});
