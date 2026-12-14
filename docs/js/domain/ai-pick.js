/**
 * 우동이(에이전트 뮤즈, muse.ai)가 큐레이션한 부동산 릴스·캐러셀 추천(docs/data/ai-picks.json)을
 * 레퍼런스 탭의 'AI 추천' 카드로 옮기는 순수 함수. 화면과 테스트가 같은 규칙을 쓴다.
 *
 * 원칙
 *  - 추천은 '형식(포맷)' 단위다. 실제 게시물 근거가 있으면 계정·좋아요·댓글을 붙이고,
 *    없으면 null 로 두어 화면에 '미확인'으로 보이게 한다. 추정값을 숫자로 만들지 않는다.
 *  - 조회·저장 수는 인스타그램이 타 계정에 공개하지 않으므로 null 이 기본이다.
 *  - 훅 → 본문 → CTA 3단계 중 없는 단계는 지어내지 않고 비운다.
 *  - 추천 카드는 작업공간(references)과 분리해 두고, 사람이 '레퍼런스로 저장'할 때만 합친다.
 *  - 파일이 원본이다. 우동이가 새 큐레이션을 주면 ai-picks.json 만 갈아 끼운다.
 */
import { normalizeUrl, normalizeHandle } from './normalize.js';

export const AI_PICK_SOURCE = 'ai';
export const AI_PICK_SOURCE_LABEL = 'AI 추천 · 우동이';
export const AI_PICK_TYPES = ['reel', 'carousel'];
export const AI_PICK_TYPE_LABEL = { reel: '릴스', carousel: '캐러셀 카드뉴스' };
export const AI_PICK_RATIO = { reel: '9:16', carousel: '4:5' };
export const AI_PICK_CATEGORY_LABEL = {
  '빌딩매매': '빌딩 매매',
  '임대': '임대',
  '정책세무': '정책·세무',
  '상권분석': '상권 분석',
  '거래사례': '거래 사례',
  '청약분양': '청약·분양',
  '부동산상식': '부동산 상식',
};

/** 3단계 구조. 화면은 이 순서로만 보여 준다. */
export const AI_STRUCTURE_STEPS = [
  { key: 'hook', label: '훅', hint: '0~3초' },
  { key: 'body', label: '본문', hint: '전개' },
  { key: 'cta', label: 'CTA', hint: '마지막' },
];

export function aiPickEvidenceId(data) {
  const ymd = String(data?.collectedAt || '').slice(0, 10).replace(/-/g, '');
  return `e_aipick_${ymd || 'unknown'}`;
}

function clean(value) {
  if (value == null) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

function toNum(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toText(value) {
  const t = clean(value);
  return t || null;
}

function normalizeStatus(value) {
  const v = clean(value);
  if (v === '확인' || v === '추정' || v === '미확인') return v;
  return '미확인';
}

function shortcodeOf(url) {
  const m = String(url || '').match(/instagram\.com\/(?:reel|p|tv)\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

function normalizeStructure(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    hook: toText(src.hook),
    body: toText(src.body),
    cta: toText(src.cta),
  };
}

function normalizeCtaTemplate(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = toText(raw.id);
  const copy = toText(raw.copy);
  if (!id || !copy) return null;
  return { id, name: toText(raw.name) || id, copy };
}

/** 댓글 유도 훅 템플릿(자동 DM 키워드형·찬반 투표형 등)을 화면이 쓸 수 있게 정리한다. */
export function mapCommentHooks(data) {
  const list = Array.isArray(data?.commentHooks) ? data.commentHooks : [];
  return list.map((raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const id = toText(raw.id);
    const name = toText(raw.name);
    if (!id || !name) return null;
    const copy = raw.copy && typeof raw.copy === 'object' ? raw.copy : {};
    return {
      id,
      name,
      type: toText(raw.type) || 'keyword',
      copy: {
        reelEnding: toText(copy.reelEnding),
        caption: toText(copy.caption),
        pinnedComment: toText(copy.pinnedComment),
      },
      bestFor: (Array.isArray(raw.bestFor) ? raw.bestFor : []).map(clean).filter(Boolean),
      why: toText(raw.why),
      caution: toText(raw.caution),
    };
  }).filter(Boolean);
}

function normalizeEvidence(raw, { confidence } = {}) {
  if (!raw || typeof raw !== 'object') {
    return {
      account: null,
      url: null,
      likes: null,
      comments: null,
      views: null,
      saves: null,
      confidence: normalizeStatus(confidence),
      sourceLabel: null,
    };
  }
  return {
    account: toText(raw.account) || null,
    url: toText(raw.url) || null,
    likes: toNum(raw.likes),
    comments: toNum(raw.comments),
    views: toNum(raw.views),
    saves: toNum(raw.saves),
    confidence: normalizeStatus(raw.confidence || confidence),
    sourceLabel: toText(raw.sourceLabel) || null,
  };
}

/** 우동이 JSON 1건 → 앱 카드. 형식(type)과 이름이 없으면 카드로 만들지 않는다. */
export function normalizeAiPick(raw, index, { collectedAt, evidenceId } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const type = clean(raw.type);
  if (!AI_PICK_TYPES.includes(type)) return null;
  const formatName = toText(raw.formatName);
  const hook = toText(raw.hook) || toText(raw.structure?.hook);
  if (!formatName || !hook) return null;

  const evidence = normalizeEvidence(raw.evidence, { confidence: raw.confidence });
  const category = toText(raw.category);
  const ymd = String(collectedAt || '').slice(0, 10).replace(/-/g, '') || 'unknown';
  const id = toText(raw.id) || `aipick_${ymd}_${String(index + 1).padStart(2, '0')}`;

  return {
    id,
    rank: toNum(raw.rank) ?? index + 1,
    type,
    category,
    formatName,
    platform: clean(raw.platform) || 'instagram',
    hook,
    structure: normalizeStructure(raw.structure),
    why: toText(raw.why),
    applyPoint: toText(raw.applyPoint),
    tags: (Array.isArray(raw.tags) ? raw.tags : []).map(clean).filter(Boolean).slice(0, 6),
    evidence,
    ctaTemplate: normalizeCtaTemplate(raw.ctaTemplate),
    evidenceId: evidenceId || null,
    collectedAt: collectedAt || null,
    expiresAt: toText(raw.expiresAt),
  };
}

/**
 * @param {object} data docs/data/ai-picks.json
 * @param {{now?: Date|string}} options
 * @returns {{picks: object[], summary: object, excluded: object[]}}
 */
export function mapAiPicks(data, { now = new Date() } = {}) {
  if (!data || !Array.isArray(data.picks)) throw new Error('ai-picks.json 형식을 읽을 수 없습니다');
  const collectedAt = data.collectedAt || null;
  const evidenceId = aiPickEvidenceId(data);
  const nowMs = new Date(now).getTime();
  const picks = [];
  const excluded = [];
  const seen = new Set();

  data.picks.forEach((raw, index) => {
    const pick = normalizeAiPick(raw, index, { collectedAt, evidenceId });
    if (!pick) {
      excluded.push({ index, reason: '형식 불일치' });
      return;
    }
    if (seen.has(pick.id)) {
      excluded.push({ index, reason: '중복 id', id: pick.id });
      return;
    }
    const expiresAt = pick.expiresAt || data.expiresAt || null;
    if (expiresAt && Number.isFinite(nowMs) && new Date(expiresAt).getTime() < nowMs) {
      excluded.push({ index, reason: '기간 만료', id: pick.id });
      return;
    }
    seen.add(pick.id);
    picks.push({ ...pick, evidenceId });
  });

  picks.sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));

  const categories = [...new Set(picks.map((p) => p.category).filter(Boolean))];
  const summary = {
    batchId: data.batchId || null,
    curator: data.source || '우동이(에이전트 뮤즈)',
    curatorUrl: data.sourceUrl || null,
    collectedAt,
    nextRefreshAt: data.nextRefreshAt || null,
    total: picks.length,
    reels: picks.filter((p) => p.type === 'reel').length,
    carousels: picks.filter((p) => p.type === 'carousel').length,
    categories,
    excludedCount: excluded.length,
    evidenceId,
    notes: data.notes || null,
    commentHooks: mapCommentHooks(data),
    autoDmFlow: data.autoDmFlow && typeof data.autoDmFlow === 'object'
      ? {
        principle: toText(data.autoDmFlow.principle),
        steps: (Array.isArray(data.autoDmFlow.steps) ? data.autoDmFlow.steps : []).map(clean).filter(Boolean),
        fallback: (Array.isArray(data.autoDmFlow.fallback) ? data.autoDmFlow.fallback : []).map(clean).filter(Boolean),
      }
      : null,
  };

  return { picks, summary, excluded };
}

/** 타입·카테고리·검색어로 추천 카드를 거른다. */
export function filterAiPicks(picks, { type = 'all', category = 'all', q = '' } = {}) {
  const needle = String(q || '').trim().toLowerCase();
  return (picks || []).filter((pick) => {
    if (type !== 'all' && pick.type !== type) return false;
    if (category !== 'all' && pick.category !== category) return false;
    if (needle) {
      const hay = [pick.formatName, pick.hook, pick.why, pick.applyPoint,
        pick.structure?.hook, pick.structure?.body, pick.structure?.cta,
        pick.evidence?.account, ...(pick.tags || [])].join(' ').toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
}

/** 이미 저장한 레퍼런스에 같은 게시물이 있는지(같은 정규화 URL). */
export function findSavedReference(pick, references) {
  const url = normalizeUrl(pick?.evidence?.url || '');
  if (!url) return null;
  return (references || []).find((ref) => normalizeUrl(ref.canonicalUrl) === url) || null;
}

/** 구조 3단계를 값이 있는 것만 돌려준다. 단계 힌트와 같은 말머리(예: '0~3초')는 한 번만 보이게 한다. */
export function aiStructureSteps(pick) {
  return AI_STRUCTURE_STEPS
    .map((step) => {
      const raw = pick?.structure?.[step.key] || null;
      // 시간 표기 힌트('0~3초')만 말머리에서 한 번 덜어 낸다. '마지막' 같은 단어는 문장 일부일 수 있어 건드리지 않는다.
      const dedupe = step.hint && step.hint.includes('초') && raw && raw.startsWith(step.hint);
      const text = dedupe ? raw.slice(step.hint.length).trim() : raw;
      return { ...step, text };
    })
    .filter((step) => step.text);
}

/** 한 줄 성과 표기: 확인된 값만. 없으면 null(화면은 '미확인'). */
export function aiPickMetricLine(pick) {
  const ev = pick?.evidence || {};
  const parts = [];
  if (ev.account) parts.push(ev.account);
  if (ev.likes != null) parts.push(`좋아요 ${Number(ev.likes).toLocaleString('ko-KR')}`);
  if (ev.comments != null) parts.push(`댓글 ${Number(ev.comments).toLocaleString('ko-KR')}`);
  if (ev.views != null) parts.push(`조회 ${Number(ev.views).toLocaleString('ko-KR')}`);
  return parts.length ? parts.join(' · ') : null;
}

/** '이 포맷으로 기획하기' → 캘린더·제작에 넣을 기획 카드(작업공간 스키마 필드만). */
export function aiPickDraft(pick) {
  const format = pick?.type === 'carousel' ? 'carousel' : 'reel';
  const title = `[AI 추천] ${pick?.formatName || '레퍼런스'} · ${pick?.hook || ''}`.slice(0, 60);
  return {
    channelId: 'ch_ig_brand',
    format,
    title,
    stage: 'idea',
    ownerId: 'role_editor',
    scheduledAt: null,
    publishedAt: null,
    postId: null,
    referenceIds: [],
    assetIds: [],
    taskIds: [],
    evidenceRef: pick?.evidenceId || null,
  };
}

/** '레퍼런스로 저장' → 실제 게시물 근거(URL)가 있을 때만 만든다. */
export function aiPickToReference(pick) {
  const url = normalizeUrl(pick?.evidence?.url || '');
  if (!url) return null;
  const shortcode = shortcodeOf(url);
  return {
    id: `ref_ai_${shortcode || url.slice(-12)}`,
    platform: pick.platform || 'instagram',
    externalId: shortcode,
    canonicalUrl: url,
    accountLabel: pick.evidence?.account || '계정 미상',
    capturedAt: null,
    postedAt: null,
    metrics: {
      views: pick.evidence?.views ?? null,
      likes: pick.evidence?.likes ?? null,
      saves: pick.evidence?.saves ?? null,
      comments: pick.evidence?.comments ?? null,
    },
    hook: { first3sText: pick.hook, visual: pick.structure?.hook || '' },
    tags: pick.tags || [],
    memo: `AI 추천(${pick.formatName}) · 우동이 큐레이션 · ${pick.why || ''}`.trim(),
    reuseStatus: 'none',
    source: AI_PICK_SOURCE,
    evidenceRef: pick.evidenceId || null,
  };
}

export function aiPickHandleLabel(pick) {
  const account = pick?.evidence?.account;
  return account ? `@${normalizeHandle(account)}` : null;
}
