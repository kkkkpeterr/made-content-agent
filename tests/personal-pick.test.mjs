import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  mapPersonalPicks, personalPickDraft, reactionRankLine, adFieldLine, personalPickLabel,
  PERSONAL_PICK_CHANNEL, PERSONAL_PICK_SOURCE_LABEL,
} from '../docs/js/domain/personal-pick.js';

const here = dirname(fileURLToPath(import.meta.url));
const raw = readFileSync(join(here, '../docs/data/personal-picks.json'), 'utf8');
const data = JSON.parse(raw);

const NOW = '2026-12-26T14:00:00+09:00';
const load = (now = NOW) => mapPersonalPicks(data, { now });

const FIELD_ORDER = [
  '기업·돈', '소비·물가·신상', '직장·연봉·커리어', '집·동네·주거 각도', '테크·AI·도구', '밈·엔터/사회 이슈',
];
const FORMAT_TAGS = ['차트·생키', '실사+막대', '사다리 차트', '실사+가로 막대', '알림·말풍선 UI', '알림·말풍선 밈 UI'];

test('2026-12-26 전원합의체 개인 채널 추천 6건이 6개 분야·6개 포맷 태그로 들어 있다', () => {
  assert.equal(data.batchId, 'ppick_20261226_1330');
  assert.match(data.source, /전원합의체 2026-12-26/);
  assert.equal(data.channel, PERSONAL_PICK_CHANNEL);
  assert.equal(data.picks.length, 6);
  assert.deepEqual(data.picks.map((p) => p.field), FIELD_ORDER);
  assert.deepEqual(data.picks.map((p) => p.formatTag), FORMAT_TAGS);
  assert.deepEqual(data.picks.map((p) => p.emoji), ['💰', '🛒', '💼', '🏠', '📱', '🔥']);
  for (const pick of data.picks) {
    assert.ok(pick.hook, `${pick.id} hook`);
    assert.ok(pick.headline, `${pick.id} headline`);
    assert.ok(pick.why && pick.angle, `${pick.id} why/angle`);
    assert.ok(Array.isArray(pick.facts) && pick.facts.length >= 3, `${pick.id} facts`);
    assert.ok(Array.isArray(pick.tags) && pick.tags.length >= 3, `${pick.id} tags`);
    assert.ok(pick.photo?.pageUrl?.startsWith('https://www.pexels.com/photo/'), `${pick.id} pexels page`);
    assert.ok(pick.photo?.downloadUrl?.startsWith('https://images.pexels.com/photos/'), `${pick.id} pexels download`);
    assert.ok(pick.photo?.photographer, `${pick.id} photographer`);
    assert.ok(Array.isArray(pick.sources) && pick.sources.length >= 1, `${pick.id} sources`);
    for (const s of pick.sources) assert.match(s.url, /^https:\/\//, `${pick.id} source url`);
  }
});

test('개인 채널 항목에는 회사명·회사 계정·실명이 없다', () => {
  assert.doesNotMatch(raw, /메이드빌딩|madebuilding|made\.sale|madesale|메이드빌딩의|영운|kkkkpeterr/i);
  assert.doesNotMatch(raw, /ch_ig_brand|ch_ig_listing|ch_yt/);
  assert.doesNotMatch(raw, /muse\.ai\/thread/, '비공개 뮤즈 스레드 주소는 공개 파일에 넣지 않는다');
});

test('우동이 결산 메타 — 반응 효율 순위·#광고 강세·권장 포맷·한계가 요약에 들어온다', () => {
  const { summary, excluded } = load();
  assert.equal(excluded.length, 0);
  assert.equal(summary.total, 6);
  assert.equal(summary.source, '전원합의체 2026-12-26');
  assert.ok(summary.collectedAt);
  assert.equal(summary.limitation, '연휴 스냅샷 / 저장·공유·단가 미확인');
  assert.match(summary.notes.roundup, /318건/);

  const r = summary.roundup;
  assert.equal(r.fieldShares.length, 7);
  assert.equal(r.fieldShares[0].field, '기타(연예·문화·썰)');
  assert.equal(r.fieldShares[0].share, 42.5);
  assert.equal(r.reactionRank.length, 7);
  assert.equal(r.reactionRank[0].field, '직장·연봉·커리어');
  assert.equal(r.reactionRank[0].commentMedian, 13);
  assert.equal(r.reactionRank[0].likeMedian, 556.5);
  assert.equal(r.reactionRank[1].field, '집·동네·주거 각도');
  assert.equal(r.adTotal, 37);
  assert.equal(r.adFields[0].field, '소비·물가·신상');
  assert.equal(r.adFields[0].count, 17);
  assert.equal(r.adFields[1].count, 10);
  assert.equal(r.adFields[2].field, '테크·AI·도구');
  assert.deepEqual(r.formatTags, FORMAT_TAGS);
  assert.equal(r.schedule.length, 4);
  assert.equal(r.blues.length, 2);
  assert.ok(summary.notes.editorial.some((line) => /좋아요 수 숨기기 ON/.test(line)));
  assert.ok(summary.notes.verified.includes('Pexels License'));

  assert.match(reactionRankLine(r), /^1위 직장·연봉·커리어\(댓글 13 · 좋아요 556\.5\) → 2위 집·동네·주거 각도/);
  assert.equal(adFieldLine(r), '소비·물가·신상 17건 → 기타(연예·문화·썰) 10건 → 테크·AI·도구 5건 → 기업·돈 3건');
  assert.equal(personalPickLabel(load().picks[0]), '💰 기업·돈');
});

test('카드로 옮기면 없는 값은 null, 분야·훅이 없으면 버린다', () => {
  const { picks } = load();
  assert.equal(picks.length, 6);
  assert.equal(picks[0].id, 'ppick_20261226_01');
  assert.equal(picks[0].rank, 1);
  assert.equal(picks[0].photo.thumbUrl, 'https://images.pexels.com/photos/37052613/pexels-photo-37052613.jpeg?auto=compress&cs=tinysrgb&w=600');
  assert.equal(picks[1].caution != null, true);
  assert.equal(picks[0].caution, null);

  const result = mapPersonalPicks({
    collectedAt: data.collectedAt,
    picks: [
      { field: '분야만', hook: '' },
      { field: '', hook: '훅만' },
      { field: '소비', hook: '훅', format: '포맷', photo: { pageUrl: 'http://insecure.example/x' }, sources: [{ label: 'x', url: 'javascript:alert(1)' }] },
    ],
  }, { now: NOW });
  assert.equal(result.picks.length, 1);
  assert.equal(result.picks[0].photo, null, 'https가 아닌 사진 URL은 버린다');
  assert.deepEqual(result.picks[0].sources, [], 'https가 아닌 출처 URL은 버린다');
  assert.equal(result.picks[0].slot, null);
  assert.equal(result.excluded.length, 2);
});

test('기간 만료 카드는 빼고 이유를 남긴다', () => {
  const expired = {
    ...data,
    picks: [{ ...data.picks[0], expiresAt: '2026-12-25T00:00:00+09:00' }, data.picks[1]],
  };
  const result = mapPersonalPicks(expired, { now: NOW });
  assert.equal(result.picks.length, 1);
  assert.equal(result.picks[0].id, 'ppick_20261226_02');
  assert.equal(result.excluded[0].reason, '기간 만료');
});

test('기획 카드는 개인 채널(ch_personal) 캐러셀로 만든다', () => {
  const pick = load().picks[0];
  const draft = personalPickDraft(pick);
  assert.equal(draft.channelId, PERSONAL_PICK_CHANNEL);
  assert.equal(draft.format, 'carousel');
  assert.equal(draft.stage, 'idea');
  assert.equal(draft.ownerId, 'role_editor');
  assert.ok(draft.title.startsWith('[개인 채널]'));
  assert.ok(draft.title.length <= 60);
  assert.match(draft.title, /기업·돈/);
  assert.equal(PERSONAL_PICK_SOURCE_LABEL, '개인 채널 추천 · 전원합의체');
});
