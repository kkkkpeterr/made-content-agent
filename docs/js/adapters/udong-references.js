/**
 * 우동이(메타 뮤즈, muse.ai) 저장 게시물 파일(docs/data/udong-references.json)을 읽어오는 어댑터.
 * 우동이가 새 목록을 내려 주면 이 파일만 갈아 끼우면 되고, 앱은 화면을 열 때마다
 * 이 파일을 다시 읽어 레퍼런스 탭을 최신 상태로 맞춘다.
 */
import { mapUdongReferences } from '../domain/udong.js';

export const UDONG_URL = './data/udong-references.json';

export async function fetchUdongReferences(url = UDONG_URL) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const data = await res.json();
    if (!data || !Array.isArray(data.items)) return { ok: false, reason: '형식 불일치' };
    return { ok: true, data };
  } catch (err) {
    return { ok: false, reason: err?.message || 'fetch 실패' };
  }
}

export function applyUdongReferences(workspace, data, options) {
  return mapUdongReferences(workspace, data, options);
}
