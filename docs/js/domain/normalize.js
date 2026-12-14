/** URL·핸들 정규화와 중복 판정 (설계서 ③ 레퍼런스 중복 기준) */

const TRACKING = [
  /^utm_/i, /^fbclid$/i, /^igshid$/i, /^igsh$/i, /^gclid$/i, /^yclid$/i,
  /^mc_cid$/i, /^mc_eid$/i, /^ref_src$/i, /^ref_url$/i, /^si$/i, /^feature$/i,
];

/** 추적 파라미터·해시를 제거한다. 영상 식별 쿼리(v, list 등)는 유지. */
export function normalizeUrl(raw) {
  if (!raw) return '';
  let url;
  try {
    url = new URL(String(raw).trim());
  } catch {
    return String(raw).trim().toLowerCase();
  }
  url.hash = '';
  const keep = new URLSearchParams();
  for (const [key, value] of url.searchParams.entries()) {
    if (TRACKING.some((re) => re.test(key))) continue;
    keep.append(key, value);
  }
  url.search = keep.toString();
  if (url.pathname.length > 1 && url.pathname.endsWith('/')) url.pathname = url.pathname.replace(/\/+$/, '');
  return url.toString();
}

export function normalizeHandle(raw) {
  if (!raw) return '';
  return String(raw).trim().replace(/^https?:\/\/(www\.)?(instagram\.com|youtube\.com)\//i, '').replace(/^@/, '').toLowerCase();
}

/** platform + externalId 우선, 없으면 정규화 URL */
export function referenceKey(ref) {
  if (ref.externalId) return `${ref.platform}:ext:${String(ref.externalId).trim()}`;
  const url = normalizeUrl(ref.canonicalUrl || ref.url);
  return url ? `${ref.platform || 'unknown'}:url:${url}` : null;
}

export function findDuplicate(list, candidate) {
  const key = referenceKey(candidate);
  if (!key) return null;
  return list.find((item) => referenceKey(item) === key) || null;
}

export function dedupeReferences(list) {
  const seen = new Map();
  const duplicates = [];
  for (const ref of list) {
    const key = referenceKey(ref);
    if (key && seen.has(key)) {
      duplicates.push({ kept: seen.get(key), dropped: ref });
      continue;
    }
    if (key) seen.set(key, ref);
  }
  return { unique: [...seen.values()], duplicates };
}

export function mergeReference(target, incoming) {
  return {
    ...target,
    metrics: { ...target.metrics, ...Object.fromEntries(Object.entries(incoming.metrics || {}).filter(([, v]) => v != null)) },
    tags: Array.from(new Set([...(target.tags || []), ...(incoming.tags || [])])),
    memo: target.memo || incoming.memo || '',
    hook: {
      first3sText: target.hook?.first3sText || incoming.hook?.first3sText || '',
      visual: target.hook?.visual || incoming.hook?.visual || '',
    },
  };
}

export function parseTags(raw) {
  if (Array.isArray(raw)) return raw.map((t) => String(t).trim()).filter(Boolean);
  return String(raw || '')
    .split(/[,|#]/)
    .map((t) => t.trim())
    .filter(Boolean);
}
