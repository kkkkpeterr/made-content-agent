const KST = 'Asia/Seoul';

/** YYYY-MM-DD (KST) */
export function todayYmd(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: KST, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function shiftYmd(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  const base = Date.UTC(y, m - 1, d);
  const next = new Date(base + days * 86400000);
  return next.toISOString().slice(0, 10);
}

export function ymdOf(iso) {
  if (!iso) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: KST, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

export function dateLabel(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return new Intl.DateTimeFormat('ko-KR', { timeZone: KST, month: 'long', day: 'numeric' }).format(d);
}

export function dateTimeLabel(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: KST, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d);
}

export function ymdLabel(ymd) {
  if (!ymd) return '—';
  const [, m, d] = ymd.split('-');
  return `${Number(m)}월 ${Number(d)}일`;
}

export function fmt(n) {
  if (n == null || Number.isNaN(n)) return null;
  return Number(n).toLocaleString('ko-KR');
}

export function signed(n) {
  if (n == null) return null;
  const s = Number(n).toLocaleString('ko-KR');
  return n > 0 ? `+${s}` : s;
}

export function pct(n, digits = 1) {
  if (n == null || !Number.isFinite(n)) return null;
  return `${n > 0 ? '+' : ''}${n.toFixed(digits)}%`;
}

export function relTime(iso) {
  if (!iso) return '—';
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (Math.abs(min) < 60) return `${min}분 전`;
  const hr = Math.round(min / 60);
  if (Math.abs(hr) < 24) return `${hr}시간 전`;
  return `${Math.round(hr / 24)}일 전`;
}

export function weekdayLabel(iso) {
  return new Intl.DateTimeFormat('ko-KR', { timeZone: KST, weekday: 'short' }).format(new Date(iso));
}
