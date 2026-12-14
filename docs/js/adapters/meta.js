/**
 * Instagram(Meta) 어댑터 — 1단계에서는 연결하지 않는다.
 * 3단계에서 우동이 export 우선, 그다음 본인이 권한을 준 프로 계정 인사이트.
 * 남의 릴스 지표는 원칙적으로 '미확인'으로 남는다.
 */
export const meta = {
  id: 'meta',
  label: 'Instagram 인사이트',
  connected: false,
  status() {
    return {
      connected: false,
      reason: 'NOT_CONNECTED',
      note: '우동이 export로 먼저 받고, 필요할 때만 본인 계정 인사이트를 붙입니다.',
    };
  },
  async listMedia() {
    return { ok: false, reason: 'NOT_CONNECTED' };
  },
};
