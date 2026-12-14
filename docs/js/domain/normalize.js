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
  url.protocol = url.protocol.toLowerCase();
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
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

export function referenceKeys(ref) {
  const keys = [];
  if (ref.externalId) keys.push(`${ref.platform}:ext:${String(ref.externalId).trim()}`);
  const url = normalizeUrl(ref.canonicalUrl || ref.url);
  if (url) keys.push(`${ref.platform || 'unknown'}:url:${url}`);
  return keys;
}

/** platform + externalId 우선, 없으면 정규화 URL (둘 중 하나라도 같으면 같은 레퍼런스) */
export function referenceKey(ref) {
  return referenceKeys(ref)[0] || null;
}

export function findDuplicate(list, candidate) {
  const candidateUrl = normalizeUrl(candidate.canonicalUrl || candidate.url);
  return list.find((item) => {
    if (candidate.platform && item.platform && candidate.platform !== item.platform) return false;
    if (candidate.externalId && item.externalId
      && String(candidate.externalId).trim() === String(item.externalId).trim()) return true;
    const itemUrl = normalizeUrl(item.canonicalUrl || item.url);
    return Boolean(candidateUrl && itemUrl && candidateUrl === itemUrl);
  }) || null;
}

export function dedupeReferences(list) {
  const seen = new Set();
  const unique = [];
  const duplicates = [];
  for (const ref of list) {
    const keys = referenceKeys(ref);
    const hit = keys.find((k) => seen.has(k));
    if (hit) {
      duplicates.push({ kept: list.find((r) => referenceKeys(r).includes(hit)), dropped: ref });
      continue;
    }
    keys.forEach((k) => seen.add(k));
    unique.push(ref);
  }
  return { unique, duplicates };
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
