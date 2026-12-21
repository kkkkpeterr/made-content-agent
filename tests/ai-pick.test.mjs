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
import { createWorkspace } from '../docs/js/domain/workspace.js';

const here = dirname(fileURLToPath(import.meta.url));
const ai = JSON.parse(readFileSync(join(here, '../docs/data/ai-picks.json'), 'utf8'));

const NOW = '2026-12-20T00:00:00+09:00';
const load = (now = NOW) => mapAiPicks(ai, { now });

test('추천 파일은 좋아요 800+·댓글 50+ 릴스 5건 + 캐러셀 5건과 출처 메타를 갖는다', () => {
  assert.equal(ai.picks.length, 10);
  assert.equal(ai.picks.filter((p) => p.type === 'reel').length, 5);
  assert.equal(ai.picks.filter((p) => p.type === 'carousel').length, 5);
  assert.equal(ai.batchId, 'aipick_20261221_0910');
  assert.ok(ai.collectedAt);
  assert.match(ai.source, /우동이/);
  assert.equal(ai.sourceUrl, undefined, '비공개 뮤즈 스레드 주소는 공개 저장소에 넣지 않는다');
  assert.equal(ai.commentHooks.length, 6, '댓글 유도 훅 템플릿 6종');
  assert.ok(ai.autoDmFlow?.steps?.length >= 5, '자동 DM 흐름 단계');
  for (const pick of ai.picks) {
    assert.ok(AI_PICK_TYPES.includes(pick.type), `${pick.id} type`);
    assert.ok(pick.category, `${pick.id} category`);
    assert.ok(pick.formatName, `${pick.id} formatName`);
    assert.ok(pick.hook, `${pick.id} hook`);
    for (const key of ['hook', 'body', 'cta']) assert.ok(pick.structure?.[key], `${pick.id} structure.${key}`);
    assert.ok(pick.why && pick.applyPoint, `${pick.id} why/applyPoint`);
    assert.ok(Array.isArray(pick.tags) && pick.tags.length >= 3, `${pick.id} tags`);
    assert.ok(pick.evidence && pick.evidence.url, `${pick.id} evidence.url`);
    assert.ok(pick.evidence.account, `${pick.id} evidence.account`);
    assert.equal(pick.evidence.confidence, '확인', `${pick.id} confidence`);
    assert.ok(pick.evidence.asOf, `${pick.id} asOf`);
    assert.equal(typeof pick.evidence.likes, 'number', `${pick.id} likes`);
    // 좋아요 1,000+를 우선하되, 800~999 허용 구간(이번 배치 #8 925)을 인정한다.
    assert.ok(pick.evidence.likes >= 800, `${pick.id} likes >= 800`);
    assert.equal(typeof pick.evidence.comments, 'number', `${pick.id} comments`);
    assert.ok(pick.evidence.comments >= 50, `${pick.id} comments >= 50`);
    assert.equal(pick.evidence.views, undefined, '조회 수는 파일에 넣지 않는다(미확인)');
    assert.ok(pick.ctaTemplate?.id, `${pick.id} ctaTemplate.id`);
    assert.ok(pick.ctaTemplate?.copy, `${pick.id} ctaTemplate.copy`);
    assert.ok(ai.commentHooks.some((h) => h.id === pick.ctaTemplate.id), `${pick.id} 템플릿 id 연결`);
  }
});

test('댓글 유도 훅 템플릿은 화면용 문구·주의와 함께 넘어온다', () => {
  const { summary, picks } = load();
  assert.equal(summary.commentHooks.length, 6);
  const ids = summary.commentHooks.map((h) => h.id);
  for (const id of ['keyword-dm', 'debate-ab', 'story-share', 'quiz-price', 'guess-location', 'save-share']) {
    assert.ok(ids.includes(id), id);
  }
  for (const hook of summary.commentHooks) {
    assert.ok(hook.name && hook.copy.reelEnding && hook.copy.caption && hook.copy.pinnedComment, `${hook.id} copy`);
    assert.ok(hook.caution, `${hook.id} caution`);
  }
  assert.equal(picks.filter((p) => p.ctaTemplate).length, 10);
  const autoDm = summary.autoDmFlow;
  assert.ok(autoDm.principle.includes('공식 API'));
  assert.ok(autoDm.steps.length >= 5);
  assert.ok(autoDm.fallback.length >= 2);
});

test('카드로 옮기면 없는 수치는 0이 아니라 null', () => {
  const { picks, summary } = load();
  assert.equal(picks.length, 10);
  assert.equal(summary.reels, 5);
  assert.equal(summary.carousels, 5);
  assert.equal(summary.excludedCount, 0);

  const verified = picks.find((p) => p.evidence.likes != null);
  assert.ok(verified, '확인된 좋아요가 있는 카드가 있어야 한다');
  assert.equal(typeof verified.evidence.likes, 'number');

  const bare = mapAiPicks({
    collectedAt: ai.collectedAt,
    picks: [{ type: 'reel', formatName: '형식만 있는 카드', hook: '훅만 있음', structure: { hook: '훅만 있음' } }],
  }, { now: NOW });
  assert.equal(bare.picks.length, 1);
  const noEvidence = bare.picks[0];
  assert.equal(noEvidence.evidence.views, null);
  assert.equal(noEvidence.evidence.saves, null);
  assert.equal(noEvidence.evidence.likes, null);
  assert.equal(noEvidence.evidence.confidence, '미확인');
});

test('타입·카테고리·검색어로 거른다', () => {
  const { picks } = load();
  assert.equal(filterAiPicks(picks, { type: 'reel' }).length, 5);
  assert.equal(filterAiPicks(picks, { type: 'carousel' }).length, 5);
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
  const withoutUrl = mapAiPicks({
    collectedAt: ai.collectedAt,
    picks: [{ type: 'carousel', formatName: '근거 없는 형식', hook: '훅', structure: { hook: '훅' } }],
  }, { now: NOW }).picks[0];
  assert.equal(aiPickToReference(withoutUrl), null);
});

test('AI 추천을 읽어도 작업공간 레퍼런스는 건드리지 않는다', () => {
  const workspace = createWorkspace({ now: NOW });
  workspace.references = [{
    id: 'ref_01', platform: 'instagram', canonicalUrl: 'https://www.instagram.com/reel/Cmanual01/',
    accountLabel: '내가 저장한 계정', metrics: {}, revision: 1,
  }];
  const before = structuredClone(workspace.references);
  load();
  assert.deepEqual(workspace.references, before);
});
