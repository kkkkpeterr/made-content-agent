import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createWorkspace, baseEvidence } from '../docs/js/domain/workspace.js';
import { removeLegacyDemoData, isDemoId, isSampleUrl } from '../docs/js/domain/migrate.js';

const NOW = '2026-12-15T09:00:00Z';

/** 예전 버전이 IndexedDB에 남기던 모양(가짜 채널 수치·게시물·레퍼런스·카드). */
function legacyWorkspace() {
  return {
    schemaVersion: '1.0.0',
    workspaceId: 'ws_demo',
    timezone: 'Asia/Seoul',
    isSynthetic: true,
    source: 'demo',
    batchId: 'batch_demo_01',
    exportedAt: '2026-12-14T01:00:00Z',
    channels: [
      { id: 'ch_yt', platform: 'youtube', label: '메이드빌딩 YouTube', handle: '@메이드빌딩', revision: 1 },
      { id: 'ch_ig_brand', platform: 'instagram', label: '브랜드 Instagram', handle: '@madebuilding_official', revision: 1 },
      { id: 'ch_ig_listing', platform: 'instagram', label: '매물 Instagram', handle: '@made.sale', revision: 1 },
      { id: 'ch_demo_tiktok', platform: 'tiktok', label: 'TikTok (가상)', handle: '@demo', revision: 1 },
    ],
    posts: [
      { id: 'post_ig_01', channelId: 'ch_ig_brand', externalId: 'demo_ig_media_01', url: 'https://example.invalid/reel/demo-ig-01', title: '월세보다 남는 돈', publishedAt: '2026-11-08T03:00:00Z', revision: 1 },
      { id: 'post_yt_BLuMhqeRPvM', channelId: 'ch_yt', externalId: 'BLuMhqeRPvM', url: 'https://www.youtube.com/watch?v=BLuMhqeRPvM', title: '실제 영상', publishedAt: '2026-12-10T07:10:04Z', live: true, evidenceRef: 'e_yt_live_2026-12-15', revision: 1 },
    ],
    metricSnapshots: [
      { id: 's_ig_01_1207', postId: 'post_ig_01', localDate: '2026-12-07', definitionVersion: 'demo-v1', values: { views: 1000 }, evidenceByMetric: { views: 'e_1207' } },
      { id: 's_yt_BLuMhqeRPvM_2026-12-15', postId: 'post_yt_BLuMhqeRPvM', localDate: '2026-12-15', definitionVersion: 'youtube-public-v1', values: { views: 345 }, evidenceByMetric: { views: 'e_yt_live_2026-12-15' } },
    ],
    references: [
      { id: 'ref_01', platform: 'instagram', externalId: 'demo_ext_ref_01', canonicalUrl: 'https://example.invalid/reel/ref-01', accountLabel: '타사 계정 A (가상)', revision: 1 },
      { id: 'ref_ud_Cabc123', platform: 'instagram', externalId: 'Cabc123', canonicalUrl: 'https://www.instagram.com/reel/Cabc123/', accountLabel: '@real_account', source: 'udong', revision: 1 },
      { id: 'ref_manual_01', platform: 'instagram', externalId: null, canonicalUrl: 'https://www.instagram.com/reel/Cmine001/', accountLabel: '내가 직접 넣은 계정', source: 'manual', evidenceRef: 'e_manual', revision: 1 },
    ],
    contentItems: [
      { id: 'item_01', channelId: 'ch_ig_brand', title: '가짜 카드', stage: 'idea', referenceIds: ['ref_01'], assetIds: [], taskIds: [], evidenceRef: 'e_plan', revision: 1, updatedAt: '2026-12-14T01:00:00Z' },
      { id: 'item_08', channelId: 'ch_ig_brand', title: '내가 만든 카드', stage: 'idea', referenceIds: ['ref_manual_01'], assetIds: [], taskIds: [], evidenceRef: 'e_plan', revision: 1, updatedAt: '2026-12-14T23:00:00Z' },
    ],
    assets: [
      { id: 'asset_01', kind: 'carousel_panel', title: '표지', url: 'https://example.invalid/files/panel-cover.png', revision: 1 },
    ],
    handoffs: [
      { id: 'task_01', itemId: 'item_01', kind: 'copy_draft', status: 'draft', revision: 1 },
      { id: 'task_06', itemId: 'item_08', kind: 'copy_draft', status: 'requested', revision: 1 },
    ],
    evidence: {
      e_snap: { origin: 'synthetic', status: '추정', sourceLabel: '가짜 관측 예시' },
      e_1207: { origin: 'synthetic', status: '추정', sourceLabel: '가짜 일별 스냅샷 (12/07)' },
      e_plan: { origin: 'synthetic', status: '추정', sourceLabel: '가짜 제작 예시' },
      'e_yt_live_2026-12-15': { origin: 'youtube', status: '확인', sourceLabel: '유튜브 공개 페이지 자동 수집' },
    },
    settings: {
      timezone: 'Asia/Seoul',
      slots: {
        'ig-brand': { handle: '@madebuilding_official', externalId: null, connected: false, dataSource: 'demo' },
        youtube: { handle: '@메이드빌딩', channelId: 'UCBrdNss5PCepvYU1o9ubysw', connected: true, dataSource: 'live' },
      },
    },
    activity: [
      { at: '2026-12-14T01:00:00Z', message: '가짜 fixture로 데모 작업공간을 만들었습니다.' },
      { at: '2026-12-14T23:00:00Z', message: '카드를 만들었습니다.' },
    ],
    appliedBatchIds: ['batch_demo_01', 'csv_abc'],
  };
}

test('새 작업공간은 실사용 빈 상태에서 시작한다', () => {
  const ws = createWorkspace({ now: NOW });
  assert.equal(ws.isSynthetic, false);
  assert.equal(ws.workspaceId, 'ws_made_content');
  assert.deepEqual(ws.posts, []);
  assert.deepEqual(ws.metricSnapshots, []);
  assert.deepEqual(ws.references, []);
  assert.deepEqual(ws.contentItems, []);
  assert.deepEqual(ws.handoffs, []);
  assert.equal(ws.channels.length, 4);
  assert.deepEqual(ws.channels.map((c) => c.handle), ['@메이드빌딩', '@madebuilding_official', '@made.sale', '@home.land.money']);
  assert.ok(ws.channels.every((c) => c.dataSource !== 'demo'));
  assert.equal(ws.settings.slots['ig-brand'].connected, false);

  const text = JSON.stringify(ws);
  for (const word of ['데모', '가짜', 'example.invalid', 'demo', '가상']) {
    assert.ok(!text.includes(word), `새 작업공간에 '${word}' 표시가 없다`);
  }
});

test('기본 출처 표기는 가짜가 아니라 실제 경로를 가리킨다', () => {
  const evidence = baseEvidence();
  for (const [key, entry] of Object.entries(evidence)) {
    assert.notEqual(entry.origin, 'synthetic', key);
    assert.ok(!String(entry.sourceLabel || '').includes('가짜'), key);
  }
  assert.equal(evidence.e_unsupported.reason, 'UNSUPPORTED');
  assert.equal(evidence.e_manual.status, '확인');
});

test('예전 샘플 잔여 기록만 골라 지운다', () => {
  const { workspace, changed, removed } = removeLegacyDemoData(legacyWorkspace(), { now: NOW });
  assert.equal(changed, true);
  assert.equal(removed.posts, 1);
  assert.equal(removed.metricSnapshots, 1);
  assert.equal(removed.references, 1);
  assert.equal(removed.assets, 1);
  assert.equal(removed.contentItems, 1);
  assert.equal(removed.handoffs, 1);
  assert.equal(removed.channels, 1);
  assert.equal(removed.batches, 1);

  assert.deepEqual(workspace.posts.map((p) => p.id), ['post_yt_BLuMhqeRPvM']);
  assert.deepEqual(workspace.metricSnapshots.map((s) => s.id), ['s_yt_BLuMhqeRPvM_2026-12-15']);
  assert.deepEqual(workspace.references.map((r) => r.id).sort(), ['ref_manual_01', 'ref_ud_Cabc123']);
  assert.deepEqual(workspace.contentItems.map((i) => i.id), ['item_08']);
  assert.deepEqual(workspace.handoffs.map((t) => t.id), ['task_06']);
  assert.deepEqual(workspace.assets, []);
  assert.deepEqual(workspace.appliedBatchIds, ['csv_abc']);

  assert.equal(workspace.workspaceId, 'ws_made_content');
  assert.equal(workspace.isSynthetic, false);
  assert.equal(workspace.source, 'live+manual');
  assert.equal('batchId' in workspace, false);
  assert.equal('exportedAt' in workspace, false);
  assert.equal(workspace.channels.length, 4);
  assert.ok(workspace.channels.every((c) => c.dataSource !== 'demo'));
  assert.equal(workspace.settings.slots['ig-brand'].dataSource, 'unlinked');

  assert.equal(workspace.evidence['e_yt_live_2026-12-15'].origin, 'youtube');
  assert.equal(workspace.evidence.e_snap, undefined);
  assert.equal(workspace.evidence.e_plan.origin, 'internal');

  assert.ok(workspace.activity.every((a) => !a.message.includes('가짜')));
  assert.equal(workspace.activity.at(-1).message, '카드를 만들었습니다.');
  assert.match(workspace.activity[0].message, /이전 버전 표시용 데이터를 정리했습니다/);
});

test('정리한 작업공간을 다시 정리해도 바뀌지 않는다', () => {
  const once = removeLegacyDemoData(legacyWorkspace(), { now: NOW }).workspace;
  const twice = removeLegacyDemoData(once, { now: NOW });
  assert.equal(twice.changed, false);
  assert.deepEqual(twice.workspace, once);
});

test('이미 깨끗한 작업공간은 그대로 둔다', () => {
  const clean = createWorkspace({ now: NOW });
  clean.references = [{ id: 'ref_01', platform: 'instagram', canonicalUrl: 'https://www.instagram.com/reel/Cabc123/', accountLabel: '내 계정', revision: 1 }];
  const before = structuredClone(clean);
  const { workspace, changed } = removeLegacyDemoData(clean, { now: NOW });
  assert.equal(changed, false);
  assert.deepEqual(workspace, before);
});

test('가짜 표식 판별', () => {
  for (const id of ['ws_demo', 'batch_demo_01', 'demo_ig_media_01', 'ch_demo_brand', 'ref_demo_09', 'post_demo_yt']) {
    assert.equal(isDemoId(id), true, id);
  }
  for (const id of ['ch_yt', 'ref_ud_Cabc123', 'post_yt_BLuMhqeRPvM', 'item_01', 's_yt_01_1116', 'ws_made_content']) {
    assert.equal(isDemoId(id), false, id);
  }
  assert.equal(isSampleUrl('https://example.invalid/reel/demo-09'), true);
  assert.equal(isSampleUrl('https://www.instagram.com/reel/Cabc123/'), false);
});
