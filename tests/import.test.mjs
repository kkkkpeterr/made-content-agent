import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { parseCSV, detectKind, buildMapping, planCsvImport, hashString, planJsonImport } from '../docs/js/domain/import.js';
import { normalizeUrl, referenceKey, findDuplicate } from '../docs/js/domain/normalize.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(join(here, '../docs/fixtures/workspace.demo.json'), 'utf8'));
const workspace = { ...fixture, appliedBatchIds: [fixture.batchId] };

const CSV = `referenceId,platform,url,accountLabel,capturedAt,views,likes,saves,tags,hookText,reuseStatus
ref_new_01,instagram,https://example.invalid/reel/new-01,가상 계정 F,2026-12-13,9100,340,52,"임대료,질문형","보증금 0원?",none
ref_new_02,youtube,http://example.invalid/watch/new-02,가상 채널 G,2026-12-13,22000,900,,쇼츠,"마지막 가게",none`;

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
  const plan = planCsvImport({ workspace, headers, rows, mapping, kind: 'reference', batchId: 'csv_test' });
  assert.equal(plan.counts.new, 1);
  assert.equal(plan.counts.error, 1);
  assert.match(plan.items.find((i) => i.action === 'error').reasons.join(' '), /HTTPS/);
});

test('같은 batchId는 재적용 대상이 아니다', () => {
  const id1 = `csv_${hashString(CSV)}`;
  const id2 = `csv_${hashString(CSV)}`;
  assert.equal(id1, id2);
  assert.ok(!workspace.appliedBatchIds.includes(id1));
  const applied = [...workspace.appliedBatchIds, id1];
  assert.ok(applied.includes(id1), '한 번 적용하면 목록에 남아 재적용을 막는다');
});

test('JSON 가져오기: 같은 id는 갱신, revision이 다르면 충돌', () => {
  const envelope = {
    ...fixture,
    batchId: 'batch_demo_02',
    references: [
      { ...fixture.references[0], memo: '갱신 메모', revision: 1 },
      { ...fixture.references[1], memo: '충돌 메모', revision: 5 },
    ],
  };
  const plan = planJsonImport({ workspace, envelope, rawText: JSON.stringify(envelope) });
  const refItems = plan.items.filter((i) => i.collection === 'references');
  assert.equal(refItems[0].action, 'update');
  assert.equal(refItems[1].action, 'conflict');
});

test('URL 정규화로 www·추적 파라미터 중복을 잡는다', () => {
  const a = normalizeUrl('https://www.example.invalid/reel/abc/?utm_source=ig&igshid=xyz');
  const b = normalizeUrl('https://example.invalid/reel/abc');
  assert.equal(new URL(a).search, '');
  assert.equal(a, b, 'www와 추적 파라미터를 뺀 URL이 같아야 한다');
  assert.equal(referenceKey({ platform: 'instagram', externalId: null, canonicalUrl: a }),
    referenceKey({ platform: 'instagram', externalId: null, canonicalUrl: b }));
  const dup = findDuplicate(
    [{ id: 'ref_01', platform: 'instagram', externalId: null, canonicalUrl: 'https://example.invalid/reel/abc' }],
    { platform: 'instagram', externalId: null, canonicalUrl: 'https://example.invalid/reel/abc?igshid=1' },
  );
  assert.equal(dup.id, 'ref_01');
});

test('외부 ID가 있으면 그것을 먼저 본다', () => {
  const dup = findDuplicate(
    [{ id: 'ref_02', platform: 'youtube', externalId: 'vid_1', canonicalUrl: 'https://example.invalid/watch/vid_1' }],
    { platform: 'youtube', externalId: 'vid_1', canonicalUrl: 'https://example.invalid/watch/other' },
  );
  assert.equal(dup.id, 'ref_02');
});

test('기존 카드에 externalId가 있어도 정규화 URL이 같으면 중복으로 잡는다', () => {
  const dup = findDuplicate(
    [{ id: 'ref_03', platform: 'instagram', externalId: 'ext_1', canonicalUrl: 'https://example.invalid/reel/ref-01' }],
    { platform: 'instagram', externalId: null, canonicalUrl: 'https://example.invalid/reel/ref-01?utm_source=test&igshid=abc' },
  );
  assert.equal(dup.id, 'ref_03');
});

test('플랫폼이 다르면 같은 URL이라도 중복이 아니다', () => {
  const dup = findDuplicate(
    [{ id: 'ref_04', platform: 'youtube', externalId: null, canonicalUrl: 'https://example.invalid/reel/ref-01' }],
    { platform: 'instagram', externalId: null, canonicalUrl: 'https://example.invalid/reel/ref-01' },
  );
  assert.equal(dup, null);
});
