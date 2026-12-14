/**
 * 우동이(에이전트 뮤즈) 큐레이션 추천 파일(docs/data/ai-picks.json)을 읽어오는 어댑터.
 * 우동이가 새 큐레이션을 주면 이 파일만 갈아 끼우면 되고, 앱은 켤 때마다 다시 읽는다.
 */
import { mapAiPicks } from '../domain/ai-pick.js';

export const AI_PICKS_URL = './data/ai-picks.json';

export async function fetchAiPicks(url = AI_PICKS_URL) {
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

export function applyAiPicks(data, options) {
  return mapAiPicks(data, options);
}
