/**
 * 누적(lifetime) 스냅샷 차이만 계산한다.
 * 규칙(설계서 ③): 같은 지표·범위·정의의 두 끝점이 있을 때만 차이를 낸다.
 * 끝점이 없으면 '미확인', 값이 제공되지 않는 지표는 '미지원', 0을 분모로 쓰지 않는다.
 */

export const METRIC_DEFS = [
  { key: 'views', label: '조회' },
  { key: 'likes', label: '좋아요' },
  { key: 'comments', label: '댓글' },
  { key: 'saves', label: '저장' },
];

export function shiftYmd(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * 86400000).toISOString().slice(0, 10);
}

export function ymdOfIso(iso) {
  if (!iso) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

export function latestObservedDate(snapshots) {
  return snapshots.reduce((max, s) => (!max || s.localDate > max ? s.localDate : max), null);
}

export function scopeOf(snapshots) {
  const s = snapshots[0];
  return s ? { metricScope: s.metricScope, definitionVersion: s.definitionVersion } : null;
}

/** 한 게시물의 지표 시계열(오래된 순). 같은 날짜 재관측은 관측 시각이 늦은 쪽. */
export function seriesForPost(snapshots, postId, metric) {
  const rows = snapshots
    .filter((s) => s.postId === postId)
    .sort((a, b) => (a.localDate === b.localDate ? (a.capturedAt || '').localeCompare(b.capturedAt || '') : a.localDate.localeCompare(b.localDate)));
  const byDate = new Map();
  for (const row of rows) byDate.set(row.localDate, row);
  return [...byDate.values()].map((row) => ({
    localDate: row.localDate,
    value: row.values?.[metric] ?? null,
    evidence: row.evidenceByMetric?.[metric] || row.evidenceRef || null,
    metricScope: row.metricScope,
    definitionVersion: row.definitionVersion,
  }));
}

function endpoint(series, ymd) {
  return series.find((p) => p.localDate === ymd) || null;
}

/**
 * 채널 단위 변화량.
 * @returns {{value:number|null, tracked:number, eligible:number, later:number, missing:string[], unavailable:string[], unsupported:boolean, fromMissing:boolean}}
 */
export function computeDelta({ posts, snapshots, metric, from, to, evidence = {} }) {
  const postIds = new Set(posts.map((p) => p.id));
  const metricEvidence = snapshots
    .filter((s) => postIds.has(s.postId))
    .map((s) => s.evidenceByMetric?.[metric])
    .filter(Boolean);
  const allUnsupported = metricEvidence.length > 0
    && metricEvidence.every((id) => evidence[id]?.reason === 'UNSUPPORTED');

  const eligiblePosts = posts.filter((p) => {
    const published = ymdOfIso(p.publishedAt);
    return published != null && published <= from;
  });
  const later = posts.length - eligiblePosts.length;

  let sum = 0;
  let tracked = 0;
  const missing = [];
  const unavailable = [];
  let unsupportedRows = 0;
  let unavailableRows = 0;

  for (const post of eligiblePosts) {
    const series = seriesForPost(snapshots, post.id, metric);
    const a = endpoint(series, from);
    const b = endpoint(series, to);
    if (!a || !b) {
      missing.push(post.id);
      continue;
    }
    if (a.value == null || b.value == null) {
      const ev = evidence[b.evidence] || evidence[a.evidence];
      if (ev?.reason === 'UNSUPPORTED') unsupportedRows += 1;
      else unavailableRows += 1;
      unavailable.push(post.id);
      continue;
    }
    sum += b.value - a.value;
    tracked += 1;
  }

  const unsupported = allUnsupported && tracked === 0;
  return {
    value: tracked > 0 ? sum : null,
    tracked,
    eligible: eligiblePosts.length,
    later,
    missing,
    unavailable,
    unsupported,
    fromMissing: eligiblePosts.length === 0,
    unavailableOnly: tracked === 0 && unavailableRows > 0 && missing.length === 0,
  };
}

/** 0을 분모로 쓰지 않는다. */
export function changeRate(previous, next) {
  if (previous == null || next == null) return null;
  if (previous === 0) return null;
  return ((next - previous) / previous) * 100;
}

/** 값이 없거나 관측 간격이 크게 벌어진 곳은 선을 끊는다. */
export function seriesSegments(series, maxGapDays = 14) {
  const segments = [];
  let current = [];
  let prev = null;
  for (const point of series) {
    if (point.value == null) {
      if (current.length) segments.push(current);
      current = [];
      prev = null;
      continue;
    }
    if (prev) {
      const gap = (Date.parse(point.localDate) - Date.parse(prev.localDate)) / 86400000;
      if (gap > maxGapDays) {
        if (current.length) segments.push(current);
        current = [];
      }
    }
    current.push(point);
    prev = point;
  }
  if (current.length) segments.push(current);
  return segments;
}

export function sparkPaths(series, width = 88, height = 26, pad = 2) {
  const points = series.filter((p) => p.value != null);
  if (points.length === 0) return { paths: [], last: null, min: null, max: null };
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const n = points.length;
  const xy = points.map((p, i) => {
    const x = pad + (n === 1 ? width / 2 - pad : (i * (width - pad * 2)) / (n - 1));
    const y = height - pad - ((p.value - min) / span) * (height - pad * 2);
    return [x, y];
  });
  const paths = seriesSegments(series, 14).map((segment) => {
    const coords = segment.map((p) => {
      const i = points.indexOf(p);
      return xy[i] ?? null;
    }).filter(Boolean);
    if (!coords.length) return '';
    return coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  }).filter(Boolean);
  return { paths, last: xy[xy.length - 1], min, max };
}

/** 채널 요약: 추적 게시물 n/N개 */
export function coverageLabel(delta) {
  const total = delta.eligible + delta.later;
  return `추적 ${delta.tracked}/${total}개`;
}
