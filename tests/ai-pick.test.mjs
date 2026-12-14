import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  mapAiPicks, aiPickEvidenceId, filterAiPicks, findSavedReference, aiStructureSteps,
  aiPickDraft, aiPickToReference, AI_PICK_TYPES,
} from '../docs/js/domain/ai-pick.js';
import { normalizeUrl } from '../docs/js/domain/normalize.js';

const here = dirname(fileURLToPath(import.meta.url));
const ai = JSON.parse(readFileSync(join(here, '../docs/data/ai-picks.json'), 'utf8'));
const fixture = JSON.parse(readFileSync(join(here, '../docs/fixtures/workspace.demo.json'), 'utf8'));

const NOW = '2026-12-20T00:00:00+09:00';
const load = (now = NOW) => mapAiPicks(ai, { now });

test('추천 파일은 릴스 4건 + 캐러셀 3건과 출처 메타를 갖는다', () => {
  assert.equal(ai.picks.length, 7);
  assert.equal(ai.picks.filter((p) => p.type === 'reel').length, 4);
  assert.equal(ai.picks.filter((p) => p.type === 'carousel').length, 3);
  assert.ok(ai.collectedAt);
  assert.match(ai.source, /우동이/);
  assert.equal(ai.sourceUrl, undefined, '비공개 뮤즈 스레드 주소는 공개 저장소에 넣지 않는다');
  for (const pick of ai.picks) {
    assert.ok(AI_PICK_TYPES.includes(pick.type), `${pick.id} type`);
    assert.ok(pick.category, `${pick.id} category`);
    assert.ok(pick.formatName, `${pick.id} formatName`);
    assert.ok(pick.hook, `${pick.id} hook`);
    for (const key of ['hook', 'body', 'cta']) assert.ok(pick.structure?.[key], `${pick.id} structure.${key}`);
    assert.ok(pick.why && pick.applyPoint, `${pick.id} why/applyPoint`);
    assert.ok(Array.isArray(pick.tags) && pick.tags.length >= 3, `${pick.id} tags`);
    if (pick.evidence && pick.evidence.url) {
      assert.ok(pick.evidence.account, `${pick.id} evidence.account`);
      assert.equal(typeof pick.evidence.likes, 'number', `${pick.id} likes`);
      assert.equal(pick.evidence.views, undefined, '조회 수는 파일에 넣지 않는다(미확인)');
    }
  }
});

test('카드로 옮기면 없는 수치는 0이 아니라 null', () => {
  const { picks, summary } = load();
  assert.equal(picks.length, 7);
  assert.equal(summary.reels, 4);
  assert.equal(summary.carousels, 3);
  assert.equal(summary.excludedCount, 0);

  const verified = picks.find((p) => p.evidence.likes != null);
  assert.ok(verified, '확인된 좋아요가 있는 카드가 있어야 한다');
  assert.equal(typeof verified.evidence.likes, 'number');
  const noEvidence = picks.find((p) => !p.evidence.url);
  assert.ok(noEvidence, '게시물 근거가 없는 형식 카드가 있어야 한다');
  assert.equal(noEvidence.evidence.views, null);
  assert.equal(noEvidence.evidence.saves, null);
  assert.equal(noEvidence.evidence.likes, null);
  assert.equal(noEvidence.evidence.confidence, '추정');
});

test('타입·카테고리·검색어로 거른다', () => {
  const { picks } = load();
  assert.equal(filterAiPicks(picks, { type: 'reel' }).length, 4);
  assert.equal(filterAiPicks(picks, { type: 'carousel' }).length, 3);
  assert.ok(filterAiPicks(picks, { type: 'carousel' }).every((p) => p.type === 'carousel'));
  const category = picks[0].category;
  assert.ok(filterAiPicks(picks, { category }).every((p) => p.category === category));
  const hit = filterAiPicks(picks, { q: picks[0].formatName.slice(0, 2) });
  assert.ok(hit.length >= 1);
  assert.equal(filterAiPicks(picks, { q: '없는검색어zzz' }).length, 0);
});

test('기간 만료 카드는 빼고 이유를 남긴다', () => {
  const expired = {
    ...ai,
    picks: [{ ...ai.picks[0], expiresAt: '2026-12-15T00:00:00+09:00' }],
  };
  const result = mapAiPicks(expired, { now: NOW });
  assert.equal(result.picks.length, 0);
  assert.equal(result.summary.excludedCount, 1);
  assert.equal(result.excluded[0].reason, '기간 만료');
});

test('3단계 중 없는 단계는 지어내지 않는다', () => {
  const steps = aiStructureSteps({ structure: { hook: '훅만 있음', body: null, cta: '' } });
  assert.deepEqual(steps.map((s) => s.key), ['hook']);
  assert.equal(aiStructureSteps({}).length, 0);
});

test('단계 힌트와 같은 말머리는 본문에서 한 번만 보인다', () => {
  const steps = aiStructureSteps({ structure: { hook: '0~3초 외관과 숫자', body: '3~9초 강점', cta: '마지막에 댓글' } });
  assert.equal(steps.find((s) => s.key === 'hook').text, '외관과 숫자');
  assert.equal(steps.find((s) => s.key === 'body').text, '3~9초 강점');
  const { picks } = load();
  for (const pick of picks) {
    for (const step of aiStructureSteps(pick)) {
      if (!step.hint.includes('초')) continue;
      assert.ok(!step.text.startsWith(`${step.hint} `), `${pick.id} ${step.key} 중복 힌트`);
    }
  }
});

test('이미 저장한 레퍼런스는 같은 URL로 찾는다', () => {
  const pick = load().picks.find((p) => p.evidence.url);
  const refs = [{
    id: 'ref_test', platform: 'instagram', canonicalUrl: `${pick.evidence.url}?igsh=abc`,
  }];
  assert.equal(findSavedReference(pick, refs)?.id, 'ref_test');
  assert.equal(findSavedReference(pick, []), null);
});

test('기획 카드는 형식에 맞는 채널·포맷으로 만든다', () => {
  const { picks } = load();
  const reel = picks.find((p) => p.type === 'reel');
  const carousel = picks.find((p) => p.type === 'carousel');
  const reelDraft = aiPickDraft(reel);
  assert.equal(reelDraft.format, 'reel');
  assert.equal(reelDraft.channelId, 'ch_ig_brand');
  assert.equal(reelDraft.stage, 'idea');
  assert.ok(reelDraft.title.startsWith('[AI 추천]'));
  assert.equal(aiPickDraft(carousel).format, 'carousel');
  assert.equal(aiPickDraft(reel).evidenceRef, aiPickEvidenceId(ai));
});

test('레퍼런스로 저장은 실제 게시물 URL이 있을 때만 만든다', () => {
  const { picks } = load();
  const withUrl = picks.find((p) => p.evidence.url);
  const ref = aiPickToReference(withUrl);
  assert.ok(ref);
  assert.equal(ref.platform, 'instagram');
  assert.equal(ref.source, 'ai');
  assert.equal(ref.canonicalUrl, normalizeUrl(withUrl.evidence.url));
  assert.equal(ref.metrics.views, null);
  assert.equal(ref.metrics.likes, withUrl.evidence.likes);
  const withoutUrl = picks.find((p) => !p.evidence.url);
  assert.equal(aiPickToReference(withoutUrl), null);
});

test('기존 작업공간 레퍼런스는 건드리지 않는다', () => {
  const before = structuredClone(fixture.references);
  load();
  assert.deepEqual(fixture.references, before);
});
