/**
 * 우동이(메타 뮤즈, muse.ai) '저장한 게시물' 보관함을 레퍼런스로 옮기는 순수 함수.
 * 화면(app.js)과 테스트(tests/)가 같은 규칙을 쓰도록 여기에 모은다.
 *
 * 원칙
 *  - 우동이에서 받은 항목은 source:'udong' 으로 표시하고, 앱을 열 때마다
 *    docs/data/udong-references.json 기준으로 새로 맞춘다(파일이 원본).
 *  - 조회수·저장 수처럼 우동이가 주지 않은 값은 0이 아니라 null(미확인)로 둔다.
 *  - 저장일(saved_at)이 없으면 capturedAt 을 비워 '캡처일 미상'으로 보이게 한다.
 *  - 사람이 고친 메모·태그·재활용 상태는 다음 갱신에서 덮어쓰지 않는다.
 */
import { normalizeUrl } from './normalize.js';

export const UDONG_SOURCE = 'udong';
export const UDONG_SOURCE_LABEL = '우동이 저장';

/** 수집 시점을 근거 ID로 만든다. 예: e_udong_20261214 */
export function udongEvidenceId(data) {
  const ymd = String(data?.retrievedAt || '').slice(0, 10).replace(/-/g, '');
  return `e_udong_${ymd || 'unknown'}`;
}

function shortcodeOf(url) {
  const m = String(url || '').match(/instagram\.com\/(?:reel|p|tv)\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

function clean(value) {
  if (value == null) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

/** 우동이 항목 → 앱 레퍼런스 (메모·태그는 기존 값이 있으면 유지) */
function toReference(item, prev, { retrievedAt, evidenceId }) {
  const url = normalizeUrl(item.url);
  const shortcode = item.shortcode || shortcodeOf(url);
  const title = clean(item.title).slice(0, 110);
  const collections = (item.collections || []).map(clean).filter(Boolean);
  const caption = clean(item.captionExcerpt).slice(0, 120);
  const memoParts = [
    collections.length ? `우동이 컬렉션: ${collections.join(', ')}` : '우동이 컬렉션: 미확인',
    item.postedAt ? `게시 ${String(item.postedAt).slice(0, 10)}` : '게시일 미확인',
    '화면 구성 메모: 미수집(인스타 요청 제한)',
    caption ? `캡션: ${caption}` : '',
  ].filter(Boolean);
  return {
    id: `ref_ud_${shortcode || url.slice(-12)}`,
    platform: 'instagram',
    externalId: shortcode,
    canonicalUrl: url,
    accountLabel: clean(item.handle) || '계정 미상',
    capturedAt: item.savedAt || null,
    postedAt: item.postedAt || null,
    metrics: {
      views: item.views ?? null,
      likes: item.likes ?? null,
      saves: item.saves ?? null,
      comments: item.comments ?? null,
    },
    hook: {
      first3sText: title,
      visual: prev?.hook?.visual || '',
    },
    tags: prev?.tags?.length ? prev.tags : (item.tags || []).map(clean).filter(Boolean).slice(0, 5),
    memo: prev?.memo || memoParts.join(' · '),
    reuseStatus: prev?.reuseStatus || 'none',
    source: UDONG_SOURCE,
    collection: collections[0] || null,
    evidenceRef: evidenceId,
    updatedAt: retrievedAt,
  };
}

function sameContent(a, b) {
  const pick = (r) => JSON.stringify({
    platform: r.platform,
    externalId: r.externalId,
    canonicalUrl: r.canonicalUrl,
    accountLabel: r.accountLabel,
    capturedAt: r.capturedAt,
    postedAt: r.postedAt,
    metrics: r.metrics,
    hook: r.hook,
    tags: r.tags,
    memo: r.memo,
    reuseStatus: r.reuseStatus,
    source: r.source,
    collection: r.collection,
    evidenceRef: r.evidenceRef,
  });
  return pick(a) === pick(b);
}

/**
 * @param {object} workspace 기존 작업공간
 * @param {object} data docs/data/udong-references.json
 * @param {{appliedAt?: string}} options
 * @returns {{workspace: object, summary: object}}
 */
export function mapUdongReferences(workspace, data, { appliedAt = new Date().toISOString() } = {}) {
  if (!data || !Array.isArray(data.items)) throw new Error('udong-references.json 형식을 읽을 수 없습니다');
  const retrievedAt = data.retrievedAt || appliedAt;
  const evidenceId = udongEvidenceId(data);
  const existing = workspace.references || [];
  const prevById = new Map(existing.map((r) => [r.id, r]));

  const udongRefs = [];
  const seen = new Set();
  for (const item of data.items) {
    const candidate = toReference(item, prevById.get(`ref_ud_${item.shortcode || shortcodeOf(item.url) || ''}`), { retrievedAt, evidenceId });
    if (!candidate.canonicalUrl || !/^https?:\/\//i.test(candidate.canonicalUrl)) continue;
    if (seen.has(candidate.id)) continue;
    const prev = prevById.get(candidate.id);
    seen.add(candidate.id);
    udongRefs.push(prev && sameContent(prev, candidate)
      ? prev
      : { ...candidate, revision: prev ? (prev.revision || 1) + 1 : 1 });
  }

  /* 우동이 출처가 아닌 레퍼런스는 그대로 두고, 우동이 출처는 파일 기준으로 교체한다. */
  const references = [
    ...existing.filter((r) => r.source !== UDONG_SOURCE),
    ...udongRefs,
  ];

  const evidence = {
    ...(workspace.evidence || {}),
    [evidenceId]: {
      origin: UDONG_SOURCE_LABEL,
      status: '확인',
      sourceLabel: `${data.source || 'muse.ai 저장 보관함'} (${data.account || '계정 미상'}) · 전체 ${data.totalSavedCount ?? '?'}건 중 최근 ${data.collectedCount ?? udongRefs.length}건 수집`,
      sourceUrl: 'https://muse.ai/',
      asOf: retrievedAt,
      method: '우동이(에이전트 뮤즈) 대화에서 저장 보관함 목록을 JSON으로 받아 반영 (인스타그램 연동 계정 읽기 권한)',
    },
  };

  const summary = {
    account: data.account || null,
    retrievedAt,
    totalSavedCount: data.totalSavedCount ?? null,
    collectedCount: data.collectedCount ?? udongRefs.length,
    includedCount: udongRefs.length,
    excludedCount: data.excludedCount ?? Math.max(0, (data.collectedCount ?? udongRefs.length) - udongRefs.length),
    collections: data.collectionsSummary || [],
    notes: data.notes || {},
    evidenceId,
  };

  return {
    workspace: {
      ...workspace,
      references,
      evidence,
      udong: summary,
      updatedAt: retrievedAt,
    },
    summary,
  };
}
