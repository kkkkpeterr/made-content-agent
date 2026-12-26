/**
 * 유튜브 실측 수집 결과(docs/data/youtube-live.json)를 작업공간에 반영하는 순수 함수.
 * 화면(app.js)과 테스트(tests/)가 같은 규칙을 쓰도록 여기에 모은다.
 *
 * 원칙
 *  - ch_yt 게시물은 수집 파일의 영상으로 완전히 교체한다(남은 옛 게시물을 섞지 않는다).
 *  - 인스타 채널(@madebuilding_official, @made.sale)은 연동 전이라 게시물·수치를 만들지 않는다.
 *  - 실측 값에는 출처 evidence(확인 · 유튜브 공개 페이지)를 붙이고, 댓글·저장처럼
 *    유튜브가 공개하지 않는 지표는 값 없이 사유만 남긴다.
 */
import { shiftYmd } from './metrics.js';

export const LIVE_YT_CHANNEL_ID = 'ch_yt';
export const YT_CHANNEL_EXTERNAL_ID = 'UCBrdNss5PCepvYU1o9ubysw';
export const EVIDENCE_COMMENTS = 'e_yt_comments';

/** 수집 시각·기준일을 붙이는 근거 ID */
export function liveEvidenceId(localDate) {
  return `e_yt_live_${localDate}`;
}

/** 7일·28일 비교 기준일: '기준일 - N일' 이하에서 가장 최근 관측일 (없으면 null = 비교 전). */
export function baseDateForRange(history, localDate, range) {
  const target = shiftYmd(localDate, -range);
  const candidates = (history || [])
    .map((h) => h?.localDate)
    .filter((d) => d && d <= target)
    .sort();
  return candidates.at(-1) || null;
}

/** 실측 채널의 다음 비교 가능 시점까지 남은 일수 */
export function daysUntilRange(history, localDate, range) {
  if (baseDateForRange(history, localDate, range)) return 0;
  const first = (history || []).map((h) => h?.localDate).filter(Boolean).sort()[0];
  if (!first) return null;
  const readyOn = shiftYmd(first, range);
  const diff = Math.round((Date.parse(`${readyOn}T00:00:00Z`) - Date.parse(`${localDate}T00:00:00Z`)) / 86400000);
  return Math.max(0, diff);
}

function ymdOfLocalDate(value) {
  if (!value) return null;
  return String(value).slice(0, 10);
}

/** 게시일: RSS는 시각까지, 채널 탭 보충분은 날짜만 알 수 있다. */
function publishedIso(video) {
  if (video.publishedAt) return video.publishedAt;
  if (video.publishedYmd) return `${video.publishedYmd}T00:00:00+09:00`;
  return null;
}

/**
 * @param {object} workspace 기존 작업공간
 * @param {object} live docs/data/youtube-live.json
 * @param {{appliedAt?: string}} options
 * @returns {{workspace: object, summary: object}}
 */
export function mapLiveWorkspace(workspace, live, { appliedAt = new Date().toISOString() } = {}) {
  if (!live || !Array.isArray(live.videos)) throw new Error('youtube-live.json 형식을 읽을 수 없습니다');
  const channelInfo = live.channel || {};
  const collectedAt = live.collectedAt || appliedAt;
  const localDate = ymdOfLocalDate(live.localDate) || collectedAt.slice(0, 10);
  const history = Array.isArray(live.history) ? live.history : [];
  const firstDate = [live.localDate, ...history.map((h) => h?.localDate)].filter(Boolean).map((d) => String(d).slice(0, 10)).sort()[0] || localDate;

  const videos = live.videos.filter((v) => v && v.videoId);
  const videoIds = new Set(videos.map((v) => v.videoId));
  const postIdOf = (videoId) => `post_yt_${videoId}`;

  /* ── 채널 ── */
  const channels = (workspace.channels || []).map((c) => (c.id === LIVE_YT_CHANNEL_ID ? {
    ...c,
    label: c.label || '메이드빌딩 YouTube',
    handle: channelInfo.handle || c.handle || '@메이드빌딩',
    externalId: channelInfo.id || YT_CHANNEL_EXTERNAL_ID,
    live: true,
    dataSource: 'live',
    collectedAt,
    updatedAt: collectedAt,
    revision: (c.revision || 1) + 1,
  } : c));
  if (!channels.some((c) => c.id === LIVE_YT_CHANNEL_ID)) {
    channels.push({
      id: LIVE_YT_CHANNEL_ID, platform: 'youtube', role: 'video', label: '메이드빌딩 YouTube',
      handle: channelInfo.handle || '@메이드빌딩', externalId: channelInfo.id || YT_CHANNEL_EXTERNAL_ID,
      live: true, dataSource: 'live', collectedAt, updatedAt: collectedAt, revision: 1,
    });
  }

  /* ── 게시물: ch_yt 는 실측으로 완전히 교체 ── */
  const posts = [];
  for (const post of workspace.posts || []) {
    if (post.channelId !== LIVE_YT_CHANNEL_ID) posts.push(post);
  }
  for (const video of videos) {
    posts.push({
      id: postIdOf(video.videoId),
      channelId: LIVE_YT_CHANNEL_ID,
      externalId: video.videoId,
      format: video.format === 'short' ? 'short' : video.format === 'long' ? 'video' : 'video',
      title: video.title || '(제목 미확인)',
      publishedAt: publishedIso(video),
      publishedPrecision: video.publishedPrecision || (video.publishedAt ? 'datetime' : 'date'),
      durationSeconds: video.durationSeconds ?? null,
      durationText: video.durationText ?? null,
      url: video.url || `https://www.youtube.com/watch?v=${video.videoId}`,
      thumbnail: video.thumbnail || null,
      live: true,
      evidenceRef: liveEvidenceId(localDate),
      updatedAt: collectedAt,
      revision: 1,
    });
  }

  /* ── 관측 스냅샷 ── */
  const metricSnapshots = (workspace.metricSnapshots || []).filter((s) => !String(s.postId || '').startsWith('post_yt_'));
  for (const snap of history) {
    const snapDate = ymdOfLocalDate(snap.localDate);
    if (!snapDate) continue;
    for (const row of snap.videos || []) {
      if (!videoIds.has(row.videoId)) continue;
      metricSnapshots.push({
        id: `s_yt_${row.videoId}_${snapDate}`,
        postId: postIdOf(row.videoId),
        localDate: snapDate,
        capturedAt: snap.capturedAt || `${snapDate}T00:00:00+09:00`,
        metricScope: 'video.lifetime.observed',
        definitionVersion: 'youtube-public-v1',
        values: {
          views: row.views ?? null,
          likes: row.likes ?? null,
          comments: row.comments ?? null,
          saves: null,
          shares: null,
        },
        evidenceByMetric: {
          views: liveEvidenceId(snapDate),
          likes: liveEvidenceId(snapDate),
          comments: EVIDENCE_COMMENTS,
          saves: 'e_unsupported',
          shares: 'e_unsupported',
        },
      });
    }
  }

  /* ── 출처 ── */
  const evidence = { ...(workspace.evidence || {}) };
  for (const snap of history) {
    const snapDate = ymdOfLocalDate(snap.localDate);
    if (!snapDate) continue;
    evidence[liveEvidenceId(snapDate)] = {
      origin: 'youtube',
      status: '확인',
      sourceLabel: `유튜브 공개 페이지 자동 수집 (${snapDate})`,
      sourceUrl: channelInfo.url || `https://www.youtube.com/channel/${YT_CHANNEL_EXTERNAL_ID}`,
      asOf: snap.capturedAt || `${snapDate}T00:00:00+09:00`,
      method: 'RSS + 채널 정보·동영상 탭 + /shorts 응답 (비로그인, API 키 없음)',
    };
  }
  evidence[EVIDENCE_COMMENTS] = {
    origin: 'unavailable',
    status: '미확인',
    reason: 'NOT_PUBLIC',
    sourceLabel: '유튜브가 비로그인 페이지에 댓글 수를 노출하지 않음',
    sourceUrl: null,
    asOf: null,
  };

  /* ── 기획 카드의 끊어진 게시물 연결 정리 ── */
  const postIds = new Set(posts.map((p) => p.id));
  const contentItems = (workspace.contentItems || []).map((item) => {
    if (item.channelId === LIVE_YT_CHANNEL_ID && item.postId && !postIds.has(item.postId)) {
      return { ...item, postId: null, updatedAt: collectedAt };
    }
    return item;
  });

  const settings = {
    ...(workspace.settings || {}),
    slots: {
      ...(workspace.settings?.slots || {}),
      youtube: {
        ...(workspace.settings?.slots?.youtube || {}),
        label: workspace.settings?.slots?.youtube?.label || 'YouTube',
        handle: channelInfo.handle || '@메이드빌딩',
        channelId: channelInfo.id || YT_CHANNEL_EXTERNAL_ID,
        connected: true,
        dataSource: 'live',
        collectedAt,
      },
    },
  };

  const summary = {
    channelId: LIVE_YT_CHANNEL_ID,
    externalId: channelInfo.id || YT_CHANNEL_EXTERNAL_ID,
    handle: channelInfo.handle || '@메이드빌딩',
    title: channelInfo.title || null,
    url: channelInfo.url || `https://www.youtube.com/channel/${YT_CHANNEL_EXTERNAL_ID}`,
    subscribers: channelInfo.subscribers ?? null,
    subscribersText: channelInfo.subscribersText ?? null,
    subscribersApproximate: channelInfo.subscribersApproximate ?? null,
    videoCount: channelInfo.videoCount ?? null,
    videoCountText: channelInfo.videoCountText ?? null,
    totalViews: channelInfo.totalViews ?? null,
    totalViewsText: channelInfo.totalViewsText ?? null,
    joinedAt: channelInfo.joinedAt ?? null,
    collectedAt,
    localDate,
    firstCollectedAt: live.firstCollectedAt || history[0]?.capturedAt || collectedAt,
    historyDays: history.length,
    videos: videos.length,
    shorts: videos.filter((v) => v.format === 'short').length,
    longform: videos.filter((v) => v.format === 'long').length,
    withDuration: videos.filter((v) => v.durationSeconds != null).length,
    withComments: videos.filter((v) => v.comments != null).length,
    baseDates: {
      7: baseDateForRange(history, localDate, 7),
      28: baseDateForRange(history, localDate, 28),
    },
    daysUntil: {
      7: daysUntilRange(history, localDate, 7),
      28: daysUntilRange(history, localDate, 28),
    },
    readyOn: {
      7: shiftYmd(firstDate, 7),
      28: shiftYmd(firstDate, 28),
    },
    warnings: live.warnings || [],
    limitations: live.limitations || [],
    methods: live.methods || [],
  };

  return {
    workspace: {
      ...workspace,
      isSynthetic: false,
      source: 'live+manual',
      dataSourceByChannel: {
        [LIVE_YT_CHANNEL_ID]: 'live',
        // 인스타 2채널은 아직 연동 전이다. '연동 전'과 '표시용 값'을 섞지 않는다.
        ...Object.fromEntries(channels.filter((c) => c.id !== LIVE_YT_CHANNEL_ID).map((c) => [c.id, 'unlinked'])),
      },
      channels,
      posts,
      metricSnapshots,
      evidence,
      contentItems,
      settings,
      updatedAt: collectedAt,
    },
    summary,
  };
}
