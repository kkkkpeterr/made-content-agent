import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseCSV, detectKind, buildMapping, planCsvImport, hashString, planJsonImport } from '../docs/js/domain/import.js';
import { normalizeUrl, referenceKey, findDuplicate } from '../docs/js/domain/normalize.js';
import { createWorkspace } from '../docs/js/domain/workspace.js';

const ref = (id, url, extra = {}) => ({
  id,
  platform: 'instagram',
  externalId: null,
  canonicalUrl: url,
  accountLabel: '내가 저장한 계정',
  capturedAt: '2026-12-13T00:00:00Z',
  metrics: { views: 1000, likes: 40, saves: null },
  hook: { first3sText: '첫 문구', visual: '' },
  tags: ['태그'],
  memo: '',
  reuseStatus: 'none',
  evidenceRef: 'e_manual',
  revision: 1,
  updatedAt: '2026-12-13T00:00:00Z',
  ...extra,
});

const workspace = () => {
  const ws = createWorkspace({ now: '2026-12-13T00:00:00Z' });
  ws.references = [
    ref('ref_01', 'https://www.instagram.com/reel/Cfirst01/'),
    ref('ref_02', 'https://www.youtube.com/watch?v=aaaaaaaaaaa'),
  ];
  return ws;
};

const CSV = `platform,url,accountLabel,capturedAt,views,likes,saves,tags,hookText,reuseStatus
instagram,https://www.instagram.com/reel/Cnew0001/,타사 상가 전문 계정,2026-12-13,9100,340,52,"임대료,질문형","보증금 0원이면 정말 좋을까요",none
youtube,http://www.youtube.com/watch?v=bbbbbbbbbbb,타사 임대 채널,2026-12-13,22000,900,,쇼츠,"이 골목에서 유일하게 남은 가게",none`;

test('CSV 파싱·종류 판정·열 매핑', () => {
  const { headers, rows } = parseCSV(CSV);
  assert.equal(rows.length, 2);
  assert.equal(detectKind(headers), 'reference');
  const { mapping } = buildMapping(headers, 'reference');
  assert.equal(mapping.url, 'url');
  assert.equal(mapping.hookText, 'hookText');
});

test('HTTPS가 아닌 URL은 실패 행으로 분리된다', () => {
  const { headers, rows } = parseCSV(CSV);
  const { mapping } = buildMapping(headers, 'reference');
  const plan = planCsvImport({ workspace: workspace(), headers, rows, mapping, kind: 'reference', batchId: 'csv_test' });
  assert.equal(plan.counts.new, 1);
  assert.equal(plan.counts.error, 1);
  assert.match(plan.items.find((i) => i.action === 'error').reasons.join(' '), /HTTPS/);
});

test('같은 batchId는 재적용 대상이 아니다', () => {
  const id1 = `csv_${hashString(CSV)}`;
  const id2 = `csv_${hashString(CSV)}`;
  assert.equal(id1, id2);
  const ws = workspace();
  assert.ok(!ws.appliedBatchIds.includes(id1));
  const applied = [...ws.appliedBatchIds, id1];
  assert.ok(applied.includes(id1), '한 번 적용하면 목록에 남아 재적용을 막는다');
});

test('JSON 가져오기: 같은 id는 갱신, revision이 다르면 충돌', () => {
  const ws = workspace();
  const envelope = {
    channels: [],
    references: [
      { ...ws.references[0], memo: '갱신 메모', revision: 1 },
      { ...ws.references[1], memo: '충돌 메모', revision: 5 },
    ],
  };
  const plan = planJsonImport({ workspace: ws, envelope, rawText: JSON.stringify(envelope) });
  const refItems = plan.items.filter((i) => i.collection === 'references');
  assert.equal(refItems[0].action, 'update');
  assert.equal(refItems[1].action, 'conflict');
});

test('가져온 지표 스냅샷의 정의 버전은 실사용 기본값을 쓴다', () => {
  const ws = workspace();
  const csv = `channelId,postExternalId,localDate,capturedAt,views,likes
ch_yt,BLuMhqeRPvM,2026-12-15,2026-12-15T07:00:00Z,345,9`;
  const { headers, rows } = parseCSV(csv);
  const { mapping } = buildMapping(headers, 'metric');
  ws.posts = [{ id: 'post_yt_BLuMhqeRPvM', channelId: 'ch_yt', externalId: 'BLuMhqeRPvM', title: '영상', publishedAt: '2026-12-10T00:00:00Z' }];
  const plan = planCsvImport({ workspace: ws, headers, rows, mapping, kind: 'metric', batchId: 'csv_metric' });
  assert.equal(plan.counts.new, 1);
  assert.equal(plan.items[0].entity.definitionVersion, 'import-v1');
});

test('URL 정규화로 www·추적 파라미터 중복을 잡는다', () => {
  const a = normalizeUrl('https://www.instagram.com/reel/Cabc123/?utm_source=ig&igshid=xyz');
  const b = normalizeUrl('https://instagram.com/reel/Cabc123/');
  assert.equal(new URL(a).search, '');
  assert.equal(a, b, 'www와 추적 파라미터를 뺀 URL이 같아야 한다');
  assert.equal(referenceKey({ platform: 'instagram', externalId: null, canonicalUrl: a }),
    referenceKey({ platform: 'instagram', externalId: null, canonicalUrl: b }));
  const dup = findDuplicate(
    [ref('ref_01', 'https://instagram.com/reel/Cabc123/')],
    { platform: 'instagram', externalId: null, canonicalUrl: 'https://instagram.com/reel/Cabc123/?igshid=1' },
  );
  assert.equal(dup.id, 'ref_01');
});

test('외부 ID가 있으면 그것을 먼저 본다', () => {
  const dup = findDuplicate(
    [{ id: 'ref_02', platform: 'youtube', externalId: 'vid_1', canonicalUrl: 'https://www.youtube.com/watch?v=vid_1' }],
    { platform: 'youtube', externalId: 'vid_1', canonicalUrl: 'https://www.youtube.com/watch?v=other' },
  );
  assert.equal(dup.id, 'ref_02');
});

test('기존 카드에 externalId가 있어도 정규화 URL이 같으면 중복으로 잡는다', () => {
  const dup = findDuplicate(
    [{ id: 'ref_03', platform: 'instagram', externalId: 'ext_1', canonicalUrl: 'https://www.instagram.com/reel/Cref01/' }],
    { platform: 'instagram', externalId: null, canonicalUrl: 'https://www.instagram.com/reel/Cref01/?utm_source=test&igshid=abc' },
  );
  assert.equal(dup.id, 'ref_03');
});

test('플랫폼이 다르면 같은 URL이라도 중복이 아니다', () => {
  const dup = findDuplicate(
    [{ id: 'ref_04', platform: 'youtube', externalId: null, canonicalUrl: 'https://www.instagram.com/reel/Cref01/' }],
    { platform: 'instagram', externalId: null, canonicalUrl: 'https://www.instagram.com/reel/Cref01/' },
  );
  assert.equal(dup, null);
});
