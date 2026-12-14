/**
 * 유튜브 실측 수집 파일(docs/data/youtube-live.json)을 읽어 작업공간에 반영하는 어댑터.
 * GitHub Actions(scripts/fetch-youtube.mjs)가 하루 한 번 이 파일을 갱신하고,
 * 앱은 화면을 열 때마다 이 파일을 다시 읽어 최신 수치를 붙인다.
 */
import { mapLiveWorkspace } from '../domain/live.js';

export const LIVE_URL = './data/youtube-live.json';

export async function fetchLiveYoutube(url = LIVE_URL) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const data = await res.json();
    if (!data || !Array.isArray(data.videos)) return { ok: false, reason: '형식 불일치' };
    return { ok: true, data };
  } catch (err) {
    return { ok: false, reason: err?.message || 'fetch 실패' };
  }
}

export function applyLiveYoutube(workspace, data, options) {
  return mapLiveWorkspace(workspace, data, options);
}
