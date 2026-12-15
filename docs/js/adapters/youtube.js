/**
 * YouTube 어댑터 — 1단계에서는 연결하지 않는다.
 * 2단계에서 channels.list → playlistItems.list → videos.list 읽기 전용으로 붙일 자리.
 * 이 파일은 네트워크를 호출하지 않는다.
 */
export const youtube = {
  id: 'youtube',
  label: 'YouTube Data API (읽기 전용)',
  connected: false,
  status() {
    return {
      connected: false,
      reason: 'NOT_CONNECTED',
      note: '유튜브 수치는 공개 페이지 자동 수집(docs/data/youtube-live.json)으로 읽습니다. 이 어댑터는 Data API를 쓰지 않습니다.',
    };
  },
  async listChannels() {
    return { ok: false, reason: 'NOT_CONNECTED' };
  },
  async listVideos() {
    return { ok: false, reason: 'NOT_CONNECTED' };
  },
};
