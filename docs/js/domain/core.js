export const keys = ['views', 'likes', 'comments', 'saves', 'shares'];
export const labels = ['조회', '좋아요', '댓글', '저장', '공유'];
export const stages = {
  idea: '기획',
  script_shoot: '스크립트/촬영',
  editing: '편집',
  scheduled: '예약',
  published: '발행',
};
export const formats = {
  reel: '릴스',
  short: '쇼츠',
  video: '롱폼',
  carousel: '카드뉴스',
  brief_pdf: '브리핑 PDF',
};
export const now = () => new Date().toISOString();
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
export const kst = (t) =>
  t ? new Date(Date.parse(t) + 32400000).toISOString().slice(0, 16) : '';
export const shift = (date, n) =>
  new Date(Date.parse(date) + 86400000 * n).toISOString().slice(0, 10);
export const number = (v, reason) =>
  Number.isFinite(v)
    ? v.toLocaleString('ko-KR')
    : reason === 'UNSUPPORTED'
      ? '미지원'
      : '미확인';
export const signed = (v) =>
  Number.isFinite(v) && v > 0 ? '+' + number(v) : number(v);
export function change(a, b, k, days) {
  if (
    !a ||
    !b ||
    a.postId !== b.postId ||
    a.metricScope !== 'media.lifetime.observed' ||
    a.metricScope !== b.metricScope ||
    a.definitionVersion !== b.definitionVersion ||
    shift(a.localDate, days) !== b.localDate
  )
    return null;
  const x = a.values[k],
    y = b.values[k];
  return Number.isFinite(x) && Number.isFinite(y)
    ? {
        delta: y - x,
        base: x,
        rate: x ? signed(Math.round(((y - x) * 1000) / x) / 10) + '%' : '—',
      }
    : null;
}
export function canonical(raw) {
  const u = new URL(raw);
  if (u.protocol !== 'https:' || u.username || u.password)
    throw Error('HTTPS 주소 필요');
  u.hash = '';
  for (const k of [...u.searchParams.keys()])
    if (/^(utm_.*|fbclid|gclid|igsh|si)$/i.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  u.pathname = u.pathname.replace(/\/+$/, '');
  return u.href;
}
export function duplicate(rows, r) {
  return (
    rows.find(
      (x) =>
        r.externalId &&
        x.platform === r.platform &&
        x.externalId === r.externalId,
    ) ||
    rows.find(
      (x) =>
        (!x.externalId || !r.externalId) &&
        canonical(x.canonicalUrl) === canonical(r.canonicalUrl),
    )
  );
}
export const seen = (w, id) => w.batchId === id || w.batches?.includes(id);
export function put(w, type, row, base = row.revision ?? 0) {
  const rows = w[type],
    i = rows.findIndex((x) => x.id === row.id),
    current = rows[i];
  if ((current?.revision ?? 0) !== base)
    throw Object.assign(Error('버전 충돌'), { type, current, row });
  const value = {
    ...row,
    id: row.id || uid(),
    revision: base + 1,
    updatedAt: now(),
  };
  rows[i < 0 ? rows.length : i] = value;
  return value;
}
