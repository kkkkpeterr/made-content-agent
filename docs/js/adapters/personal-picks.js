/**
 * 개인 채널 추천 파일(docs/data/personal-picks.json)을 읽어오는 어댑터.
 * 전원합의체 조사분이 새로 나오면 이 파일만 갈아 끼우면 되고, 앱은 켤 때마다 다시 읽는다.
 */
import { mapPersonalPicks } from '../domain/personal-pick.js';

export const PERSONAL_PICKS_URL = './data/personal-picks.json';

export async function fetchPersonalPicks(url = PERSONAL_PICKS_URL) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const data = await res.json();
    if (!data || !Array.isArray(data.picks)) return { ok: false, reason: '형식 불일치' };
    return { ok: true, data };
  } catch (err) {
    return { ok: false, reason: err?.message || 'fetch 실패' };
  }
}

export function applyPersonalPicks(data, options) {
  return mapPersonalPicks(data, options);
}
