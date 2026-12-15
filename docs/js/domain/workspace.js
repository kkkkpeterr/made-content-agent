/**
 * 실사용 작업공간의 출발점(스켈레톤).
 *
 * 이 앱은 실제로 수집한 것만 보여준다.
 *  - 유튜브 @메이드빌딩: docs/data/youtube-live.json 실측(공개 페이지 자동 수집)
 *  - 레퍼런스: docs/data/udong-references.json(우동이 저장 보관함) + docs/data/ai-picks.json(우동이 큐레이션)
 *  - 기획·제작·캘린더·가져오기: 사용자가 앱에서 직접 만든 것
 *  - 인스타그램 2채널(@madebuilding_official, @made.sale): 아직 연동 전. 수치를 지어내지 않는다.
 *
 * 그래서 빈 작업공간에는 게시물·지표·레퍼런스·카드가 하나도 없고, 채널 3개와
 * '값이 없을 때 쓰는 출처 표기'만 들어 있다. 처음부터 0건으로 시작한다.
 */
import { nowIso } from './merge.js';

export const WORKSPACE_SCHEMA_VERSION = '1.0.0';
export const WORKSPACE_ID = 'ws_made_content';

/** 채널 ID는 화면·수집 파일이 함께 쓰는 고정값이다. */
export const CHANNEL_YT = 'ch_yt';
export const CHANNEL_IG_BRAND = 'ch_ig_brand';
export const CHANNEL_IG_LISTING = 'ch_ig_listing';

/**
 * 값의 출처 표기. 실제로 값을 만든 경로가 아닌 것은 여기에 넣지 않는다.
 *  - e_manual: 사용자가 직접 입력
 *  - e_import: 사용자가 올린 JSON/CSV
 *  - e_plan: 앱 안에서 만든 기획 카드·협업 요청(외부 지표 아님)
 *  - e_unavailable / e_unsupported: 값이 없는 이유
 */
export function baseEvidence() {
  return {
    e_manual: {
      origin: 'manual', status: '확인', sourceLabel: '직접 입력', sourceUrl: null, asOf: null,
    },
    e_import: {
      origin: 'import', status: '확인', sourceLabel: '내가 올린 파일 가져오기', sourceUrl: null, asOf: null,
    },
    e_plan: {
      origin: 'internal', status: '내부', sourceLabel: '앱 안에서 만든 기획 카드', sourceUrl: null, asOf: null,
    },
    e_unavailable: {
      origin: 'unavailable', status: '미확인', reason: 'NOT_EXPORTED', sourceLabel: null, sourceUrl: null, asOf: null,
    },
    e_unsupported: {
      origin: 'unavailable', status: '미확인', reason: 'UNSUPPORTED', sourceLabel: null, sourceUrl: null, asOf: null,
    },
  };
}

export function baseChannels(now = nowIso()) {
  return [
    {
      id: CHANNEL_YT, platform: 'youtube', role: 'video', label: '메이드빌딩 YouTube',
      handle: '@메이드빌딩', externalId: null, connected: true, dataSource: 'live',
      live: false, updatedAt: now, revision: 1,
    },
    {
      id: CHANNEL_IG_BRAND, platform: 'instagram', role: 'brand', label: '브랜드 Instagram',
      handle: '@madebuilding_official', externalId: null, connected: false, dataSource: 'unlinked',
      updatedAt: now, revision: 1,
    },
    {
      id: CHANNEL_IG_LISTING, platform: 'instagram', role: 'listing', label: '매물 Instagram',
      handle: '@made.sale', externalId: null, connected: false, dataSource: 'unlinked',
      updatedAt: now, revision: 1,
    },
  ];
}

export function baseSettings() {
  return {
    timezone: 'Asia/Seoul',
    presentationNotes: '발표 모드: 홈·칸반에서 내부 메모와 편집 버튼을 숨깁니다.',
    slots: {
      'ig-brand': {
        label: '브랜드 Instagram', handle: '@madebuilding_official', externalId: null,
        connected: false, dataSource: 'unlinked',
      },
      'ig-listing': {
        label: '매물 Instagram', handle: '@made.sale', externalId: null,
        connected: false, dataSource: 'unlinked',
      },
      youtube: {
        label: 'YouTube', handle: '@메이드빌딩', channelId: null,
        connected: false, dataSource: 'live',
      },
    },
  };
}

/** 빈 실사용 작업공간. 화면이 기대하는 컬렉션은 모두 빈 배열로 준비한다. */
export function createWorkspace({ now = nowIso() } = {}) {
  return {
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    workspaceId: WORKSPACE_ID,
    timezone: 'Asia/Seoul',
    isSynthetic: false,
    source: 'live+manual',
    channels: baseChannels(now),
    posts: [],
    metricSnapshots: [],
    references: [],
    contentItems: [],
    assets: [],
    handoffs: [],
    evidence: baseEvidence(),
    settings: baseSettings(),
    activity: [],
    appliedBatchIds: [],
    updatedAt: now,
  };
}

/** 채널 목록이 비었거나 빠졌을 때 기본 채널을 채워 넣는다(기존 값 우선). */
export function ensureBaseChannels(channels, now = nowIso()) {
  const list = Array.isArray(channels) ? [...channels] : [];
  for (const base of baseChannels(now)) {
    if (!list.some((c) => c.id === base.id)) list.push(base);
  }
  return list;
}
