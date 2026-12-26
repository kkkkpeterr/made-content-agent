/**
 * 개인 채널 추천(docs/data/personal-picks.json)을 레퍼런스 탭 'AI 추천' 화면의
 * 개인 채널 섹션 카드로 옮기는 순수 함수. 화면과 테스트가 같은 규칙을 쓴다.
 *
 * 원칙
 *  - 개인 채널 자료에는 실명·소속·회사 계정을 넣지 않는다(1인 익명 운영).
 *  - 주제·수치·출처·사진 URL 은 조사 원문에 실제로 있는 값만 옮긴다. 없는 값은 null.
 *  - 우동이 결산 수치는 '연휴 스냅샷'이라는 한계를 summary.limitation 으로 항상 함께 보여 준다.
 *  - 기존 회사 AI 추천(docs/data/ai-picks.json)과 파일·카드·id 규칙을 분리한다.
 */
export const PERSONAL_PICK_SOURCE_LABEL = '개인 채널 추천 · 전원합의체';
export const PERSONAL_PICK_CHANNEL = 'ch_personal';
export const PERSONAL_PICK_FORMAT_LABEL = '카드뉴스';

function clean(value) {
  if (value == null) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

function toText(value) {
  const t = clean(value);
  return t || null;
}

function toNum(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function httpsUrl(value) {
  const raw = clean(value);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function normalizeList(value) {
  return (Array.isArray(value) ? value : []).map(clean).filter(Boolean);
}

function normalizeSources(value) {
  return (Array.isArray(value) ? value : [])
    .map((raw) => {
      if (!raw || typeof raw !== 'object') return null;
      const url = httpsUrl(raw.url);
      const label = toText(raw.label) || url;
      if (!url || !label) return null;
      return { label, url };
    })
    .filter(Boolean);
}

function normalizePhoto(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const pageUrl = httpsUrl(raw.pageUrl);
  if (!pageUrl) return null;
  const downloadUrl = httpsUrl(raw.downloadUrl);
  return {
    pexelsId: toText(raw.pexelsId),
    photographer: toText(raw.photographer),
    title: toText(raw.title),
    pageUrl,
    authorUrl: httpsUrl(raw.authorUrl),
    downloadUrl,
    thumbUrl: downloadUrl ? downloadUrl.replace(/([?&])w=\d+/, '$1w=600') : null,
    size: toText(raw.size),
    note: toText(raw.note),
  };
}

/** 우동이 결산 숫자 1건 → 화면용. 순위·수치가 없으면 버린다. */
function normalizeRankRow(raw, index) {
  if (!raw || typeof raw !== 'object') return null;
  const field = toText(raw.field);
  if (!field) return null;
  return {
    rank: toNum(raw.rank) ?? index + 1,
    field,
    commentMedian: toNum(raw.commentMedian),
    likeMedian: toNum(raw.likeMedian),
    sample: toNum(raw.sample),
    likePublic: toNum(raw.likePublic),
    note: toText(raw.note),
  };
}

function normalizeAdRow(raw, index) {
  if (!raw || typeof raw !== 'object') return null;
  const field = toText(raw.field);
  const count = toNum(raw.count);
  if (!field || count == null) return null;
  return { rank: toNum(raw.rank) ?? index + 1, field, count, note: toText(raw.note) };
}

function normalizeRoundup(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    sample: toText(raw.sample),
    limitation: toText(raw.limitation),
    fieldShares: (Array.isArray(raw.fieldShares) ? raw.fieldShares : [])
      .map((row) => {
        if (!row || typeof row !== 'object') return null;
        const field = toText(row.field);
        const share = toNum(row.share);
        return field && share != null ? { field, share } : null;
      })
      .filter(Boolean),
    reactionRank: (Array.isArray(raw.reactionRank) ? raw.reactionRank : []).map(normalizeRankRow).filter(Boolean)
      .sort((a, b) => a.rank - b.rank),
    adTotal: toNum(raw.adTotal),
    adFields: (Array.isArray(raw.adFields) ? raw.adFields : []).map(normalizeAdRow).filter(Boolean)
      .sort((a, b) => a.rank - b.rank),
    formatTags: normalizeList(raw.formatTags),
    schedule: (Array.isArray(raw.schedule) ? raw.schedule : [])
      .map((row) => {
        if (!row || typeof row !== 'object') return null;
        const slot = toText(row.slot);
        const pick = toText(row.pick);
        return slot && pick ? { slot, pick } : null;
      })
      .filter(Boolean),
    blues: normalizeList(raw.blues),
  };
}

/** 개인 채널 추천 1건 → 앱 카드. 분야(field)와 훅(hook)이 없으면 카드로 만들지 않는다. */
export function normalizePersonalPick(raw, index, { collectedAt } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const field = toText(raw.field);
  const hook = toText(raw.hook);
  if (!field || !hook) return null;
  const ymd = String(collectedAt || '').slice(0, 10).replace(/-/g, '') || 'unknown';
  return {
    id: toText(raw.id) || `ppick_${ymd}_${String(index + 1).padStart(2, '0')}`,
    rank: toNum(raw.rank) ?? index + 1,
    emoji: toText(raw.emoji),
    field,
    slot: toText(raw.slot),
    headline: toText(raw.headline),
    hook,
    altHooks: normalizeList(raw.altHooks),
    formatTag: toText(raw.formatTag),
    format: toText(raw.format),
    facts: normalizeList(raw.facts),
    why: toText(raw.why),
    angle: toText(raw.angle),
    caution: toText(raw.caution),
    photo: normalizePhoto(raw.photo),
    sources: normalizeSources(raw.sources),
    tags: normalizeList(raw.tags).slice(0, 6),
    collectedAt: collectedAt || null,
  };
}

/**
 * @param {object} data docs/data/personal-picks.json
 * @param {{now?: Date|string}} options
 * @returns {{picks: object[], summary: object, excluded: object[]}}
 */
export function mapPersonalPicks(data, { now = new Date() } = {}) {
  if (!data || !Array.isArray(data.picks)) throw new Error('personal-picks.json 형식을 읽을 수 없습니다');
  const collectedAt = data.collectedAt || null;
  const nowMs = new Date(now).getTime();
  const picks = [];
  const excluded = [];
  const seen = new Set();

  data.picks.forEach((raw, index) => {
    const pick = normalizePersonalPick(raw, index, { collectedAt });
    if (!pick) {
      excluded.push({ index, reason: '형식 불일치' });
      return;
    }
    if (seen.has(pick.id)) {
      excluded.push({ index, reason: '중복 id', id: pick.id });
      return;
    }
    const expiresAt = raw.expiresAt || data.expiresAt || null;
    if (expiresAt && Number.isFinite(nowMs) && new Date(expiresAt).getTime() < nowMs) {
      excluded.push({ index, reason: '기간 만료', id: pick.id });
      return;
    }
    seen.add(pick.id);
    picks.push(pick);
  });

  picks.sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));

  const notes = data.notes && typeof data.notes === 'object' ? data.notes : {};
  const roundup = normalizeRoundup(data.roundup);
  const summary = {
    batchId: data.batchId || null,
    source: data.source || '전원합의체 2026-12-26',
    channelId: data.channel || PERSONAL_PICK_CHANNEL,
    collectedAt,
    nextRefreshAt: data.nextRefreshAt || null,
    headline: data.headline || null,
    total: picks.length,
    limitation: toText(notes.limitation) || roundup?.limitation || null,
    notes: {
      scope: toText(notes.scope),
      roundup: toText(notes.roundup),
      limitation: toText(notes.limitation) || roundup?.limitation || null,
      limitationDetail: toText(notes.limitationDetail),
      verified: toText(notes.verified),
      editorial: normalizeList(notes.editorial),
      caution: toText(notes.caution),
    },
    roundup,
    excludedCount: excluded.length,
  };

  return { picks, summary, excluded };
}

/** '기획 카드로' → 개인 채널(ch_personal) 기획 카드. 작업공간 스키마 필드만 넣는다. */
export function personalPickDraft(pick) {
  const head = [pick?.field, pick?.headline].filter(Boolean).join(' · ') || pick?.formatTag || '개인 채널 추천';
  return {
    channelId: PERSONAL_PICK_CHANNEL,
    format: 'carousel',
    title: `[개인 채널] ${head}`.slice(0, 60),
    stage: 'idea',
    ownerId: 'role_editor',
    scheduledAt: null,
    publishedAt: null,
    postId: null,
    referenceIds: [],
    assetIds: [],
    taskIds: [],
    evidenceRef: null,
  };
}

/** 결산 한 줄: 건당 반응 효율 순위 (댓글 중앙값 · 좋아요 중앙값). */
export function reactionRankLine(roundup) {
  const rows = roundup?.reactionRank || [];
  if (!rows.length) return '';
  return rows.map((r, i) => {
    const nums = [r.commentMedian == null ? null : `댓글 ${r.commentMedian}`, r.likeMedian == null ? null : `좋아요 ${r.likeMedian}`]
      .filter(Boolean).join(' · ');
    return `${r.rank ?? i + 1}위 ${r.field}${nums ? `(${nums})` : ''}`;
  }).join(' → ');
}

/** 결산 한 줄: #광고 강세 분야 (건수). */
export function adFieldLine(roundup) {
  const rows = roundup?.adFields || [];
  if (!rows.length) return '';
  return rows.map((r) => `${r.field} ${r.count}건`).join(' → ');
}

/** 카드 한 장의 형식 라벨: 분야 이모지 + 분야 + 추천 포맷 태그. */
export function personalPickLabel(pick) {
  return [pick?.emoji, pick?.field].filter(Boolean).join(' ').trim() || pick?.field || '개인 채널';
}
