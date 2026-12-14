#!/usr/bin/env node
/**
 * 유튜브 @메이드빌딩 채널의 실제 성과를 API 키 없이 수집해 docs/data/youtube-live.json 에 쌓는다.
 *
 *   node scripts/fetch-youtube.mjs                 # 최신 20편 수집 → JSON 갱신(히스토리 누적)
 *   node scripts/fetch-youtube.mjs --max 15        # 편 수 줄이기
 *   node scripts/fetch-youtube.mjs --dry-run       # 파일을 쓰지 않고 결과만 출력
 *   node scripts/fetch-youtube.mjs --skip-watch    # watch 페이지 보완 요청 생략(가장 가볍게)
 *
 * 수집 경로(모두 비로그인 공개 HTML/RSS):
 *   RSS → 채널 /about → 채널 /videos → /shorts/{id} HEAD → (보조) /watch
 * 댓글 수는 유튜브가 비로그인 페이지에 노출하지 않아 null + 사유를 남긴다.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseRssFeed, parseChannelAbout, parseChannelVideoGrid, parseWatchPage, parseShortsLength,
  formatFromShortsStatus, mergeHistory, computeDeltas, ymdFromIso, ymdFromDateText,
  parseDurationText, formatDuration,
} from './lib/youtube-parse.mjs';

const CHANNEL_ID = process.env.YT_CHANNEL_ID || 'UCBrdNss5PCepvYU1o9ubysw';
const CHANNEL_HANDLE = process.env.YT_CHANNEL_HANDLE || '@메이드빌딩';
const CHANNEL_URL = `https://www.youtube.com/channel/${CHANNEL_ID}`;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_OUT = path.join(ROOT, 'docs/data/youtube-live.json');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function parseArgs(argv) {
  const opts = { out: DEFAULT_OUT, max: 20, dryRun: false, skipWatch: false, verbose: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out') opts.out = path.resolve(argv[++i]);
    else if (arg === '--max') opts.max = Math.max(1, Number(argv[++i]) || 20);
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '--skip-watch') opts.skipWatch = true;
    else if (arg === '--verbose') opts.verbose = true;
  }
  return opts;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function log(...args) {
  const stamp = new Date().toISOString().slice(11, 19);
  console.log(`[${stamp}]`, ...args);
}

async function request(url, { method = 'GET', attempts = 3, timeoutMs = 30000 } = {}) {
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await fetch(url, {
        method,
        redirect: 'manual',
        headers: {
          'User-Agent': UA,
          'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.6',
          Accept: method === 'HEAD' ? '*/*' : 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      return { status: res.status, ok: res.status >= 200 && res.status < 400, text: method === 'HEAD' ? '' : await res.text() };
    } catch (err) {
      lastError = err;
      if (attempt < attempts) await sleep(1200 * attempt);
    }
  }
  throw new Error(`${method} ${url} 실패: ${lastError?.message || 'unknown'}`);
}

/** 예의상 요청 사이 간격을 둔다(한 번에 몰아 쏘지 않는다). */
async function politePause() {
  await sleep(320 + Math.floor(Math.random() * 380));
}

/**
 * 선택 보강: YT_API_KEY 가 있으면 Data API 로 댓글 수·정확한 구독자 수를 채운다.
 * 키가 없으면 호출하지 않으므로 기본 수집은 키 없이도 그대로 돈다.
 */
async function enrichWithApiKey({ apiKey, videos, warnings }) {
  const get = async (url) => {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error?.message || `HTTP ${res.status}`);
    return body;
  };

  const channel = {};
  const chRes = await get(`https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${CHANNEL_ID}&key=${apiKey}`);
  const stats = chRes.items?.[0]?.statistics;
  if (stats) {
    if (stats.subscriberCount != null) {
      channel.subscribers = Number(stats.subscriberCount);
      channel.subscribersApproximate = false;
      channel.subscribersText = `구독자 ${Number(stats.subscriberCount).toLocaleString('ko-KR')}명`;
    }
    if (stats.videoCount != null) {
      channel.videoCount = Number(stats.videoCount);
      channel.videoCountText = `동영상 ${Number(stats.videoCount).toLocaleString('ko-KR')}개`;
    }
    if (stats.viewCount != null) {
      channel.totalViews = Number(stats.viewCount);
      channel.totalViewsText = `조회수 ${Number(stats.viewCount).toLocaleString('ko-KR')}회`;
    }
  }

  const ids = videos.map((v) => v.videoId);
  let comments = 0;
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const res = await get(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${chunk.join(',')}&key=${apiKey}`);
    for (const item of res.items || []) {
      const video = videos.find((v) => v.videoId === item.id);
      if (!video || !item.statistics) continue;
      const st = item.statistics;
      if (st.viewCount != null) video.views = Number(st.viewCount);
      if (st.likeCount != null) video.likes = Number(st.likeCount);
      if (st.commentCount != null) {
        video.comments = Number(st.commentCount);
        video.commentsStatus = 'observed';
        comments += 1;
      }
    }
    await sleep(200);
  }
  if (!comments) warnings.push('Data API 응답에 댓글 수가 없습니다(댓글 사용 중지 영상일 수 있습니다).');

  return { channel, comments, subscribers: channel.subscribers ?? null };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const warnings = [];
  const apiKey = process.env.YT_API_KEY || '';

  log(`RSS 수집: ${CHANNEL_ID}`);
  const rssRes = await request(`https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`);
  if (!rssRes.ok) throw new Error(`RSS 응답 ${rssRes.status}`);
  const rss = parseRssFeed(rssRes.text);
  log(`RSS 영상 ${rss.entries.length}편 · 채널명 ${rss.channelTitle || '(없음)'}`);

  await politePause();
  let about = null;
  try {
    const aboutRes = await request(`${CHANNEL_URL}/about`);
    about = aboutRes.ok ? parseChannelAbout(aboutRes.text) : null;
    if (!about) warnings.push(`채널 정보(/about) 응답 ${aboutRes.status}`);
  } catch (err) {
    warnings.push(`채널 정보 수집 실패: ${err.message}`);
  }
  if (about) log(`채널: ${about.subscribersText || '-'} · ${about.videoCountText || '-'} · ${about.totalViewsText || '-'}`);

  await politePause();
  let grid = [];
  try {
    const gridRes = await request(`${CHANNEL_URL}/videos`);
    grid = gridRes.ok ? parseChannelVideoGrid(gridRes.text) : [];
    if (!grid.length) warnings.push(`동영상 탭에서 길이 정보를 얻지 못했습니다(응답 ${gridRes.status})`);
  } catch (err) {
    warnings.push(`동영상 탭 수집 실패: ${err.message}`);
  }
  const gridById = new Map(grid.map((g) => [g.videoId, g]));
  log(`동영상 탭 ${grid.length}편 · 길이 확보 ${grid.filter((g) => g.durationSeconds != null).length}편`);

  // 1차 후보: RSS(정확한 게시일·조회·좋아요). 부족하면 동영상 탭에서 최신순으로 보충한다.
  const candidates = [];
  const seen = new Set();
  for (const entry of rss.entries) {
    if (seen.has(entry.videoId)) continue;
    seen.add(entry.videoId);
    candidates.push({ ...entry, fromRss: true });
  }
  for (const g of grid) {
    if (candidates.length >= opts.max) break;
    if (seen.has(g.videoId)) continue;
    seen.add(g.videoId);
    candidates.push({
      videoId: g.videoId,
      title: g.title,
      publishedAt: null,
      publishedYmd: null,
      views: null,
      likes: null,
      thumbnail: null,
      url: `https://www.youtube.com/watch?v=${g.videoId}`,
      fromRss: false,
    });
  }

  const picked = candidates.slice(0, opts.max);
  log(`수집 대상 ${picked.length}편 (RSS ${picked.filter((p) => p.fromRss).length} · 보충 ${picked.filter((p) => !p.fromRss).length})`);

  const videos = [];
  let watchCalls = 0;
  for (const item of picked) {
    const detail = { ...item };

    // 게시일 정규화
    if (detail.publishedAt) {
      detail.publishedYmd = ymdFromIso(detail.publishedAt);
    }

    // 쇼츠/롱폼 판별 — 쇼츠면 200(페이지 본문에 재생시간), 롱폼이면 303(/watch 로 이동)
    let format = null;
    let shortsLength = null;
    try {
      const shortsRes = await request(`https://www.youtube.com/shorts/${detail.videoId}`);
      format = formatFromShortsStatus(shortsRes.status);
      if (format === 'short') shortsLength = parseShortsLength(shortsRes.text);
    } catch (err) {
      warnings.push(`${detail.videoId} 쇼츠 판별 실패: ${err.message}`);
    }
    await politePause();

    // RSS에 없는 값(게시일·조회·좋아요)은 watch 페이지로 보완
    const needsWatch = !opts.skipWatch && (
      !detail.publishedYmd || detail.views == null || detail.likes == null || !detail.title
    );
    if (needsWatch) {
      try {
        const watchRes = await request(`${detail.url}`);
        watchCalls += 1;
        const watch = watchRes.ok ? parseWatchPage(watchRes.text) : null;
        if (watch) {
          if (!detail.title) detail.title = watch.title;
          if (detail.views == null) detail.views = watch.views;
          if (detail.likes == null) detail.likes = watch.likes;
          if (!detail.publishedYmd) {
            detail.publishedYmd = watch.publishedYmd;
            detail.publishedAt = watch.publishedYmd ? `${watch.publishedYmd}T00:00:00+09:00` : null;
            detail.publishedPrecision = 'date';
          }
          detail.commentCount = watch.commentCount ?? null;
        }
      } catch (err) {
        warnings.push(`${detail.videoId} watch 보완 실패: ${err.message}`);
      }
      await politePause();
    }

    const gridItem = gridById.get(detail.videoId) || null;
    const durationSeconds = gridItem?.durationSeconds ?? parseDurationText(gridItem?.durationText) ?? shortsLength;
    if (!format) {
      // 판별 실패 시 길이 60초 이하이면 쇼츠로 본다(추정).
      if (durationSeconds != null && durationSeconds <= 60) format = 'short';
      else if (durationSeconds != null) format = 'long';
    }
    if (format && !detail.title) detail.title = gridItem?.title || null;

    videos.push({
      videoId: detail.videoId,
      title: detail.title || '(제목 미확인)',
      url: `https://www.youtube.com/watch?v=${detail.videoId}`,
      thumbnail: detail.thumbnail || `https://i.ytimg.com/vi/${detail.videoId}/hqdefault.jpg`,
      format: format || 'unknown',
      durationSeconds: durationSeconds ?? null,
      durationText: durationSeconds != null ? formatDuration(durationSeconds) : null,
      publishedAt: detail.publishedAt || null,
      publishedYmd: detail.publishedYmd || null,
      publishedPrecision: detail.publishedPrecision || (detail.publishedAt ? 'datetime' : 'unknown'),
      views: detail.views ?? null,
      likes: detail.likes ?? null,
      comments: detail.commentCount ?? null,
      commentsStatus: detail.commentCount == null ? 'unavailable' : 'observed',
    });
  }

  // 최신순 정렬(게시일 없으면 뒤로)
  videos.sort((a, b) => String(b.publishedYmd || '').localeCompare(String(a.publishedYmd || '')));

  /* 선택: YouTube Data API 키가 있으면 댓글 수·정확한 구독자 수까지 채운다.
     키가 없어도 수집은 그대로 동작한다(댓글은 미확인). */
  let apiStats = null;
  if (apiKey) {
    try {
      apiStats = await enrichWithApiKey({ apiKey, videos, about, warnings });
      if (apiStats.channel) about = { ...(about || {}), ...apiStats.channel };
      log(`Data API 보강: 댓글 ${apiStats.comments}개 · 구독자 ${apiStats.subscribers ?? '—'}`);
    } catch (err) {
      warnings.push(`Data API 보강 실패(키를 확인해 주세요): ${err.message}`);
    }
  }

  const now = new Date();
  const collectedAt = now.toISOString();
  const localDate = ymdFromIso(collectedAt);

  // 기존 파일의 히스토리를 이어받는다.
  let previous = null;
  try {
    previous = JSON.parse(await fs.readFile(opts.out, 'utf8'));
  } catch { previous = null; }

  const snapshot = {
    localDate,
    capturedAt: collectedAt,
    channel: {
      subscribers: about?.subscribers ?? null,
      videoCount: about?.videoCount ?? null,
      totalViews: about?.totalViews ?? null,
    },
    videos: videos.map((v) => ({ videoId: v.videoId, views: v.views, likes: v.likes, comments: v.comments })),
  };
  const history = mergeHistory(previous?.history || [], snapshot, { maxDays: 120 });
  const deltas = computeDeltas(history, { todayYmd: localDate, ranges: [7, 28] });

  const output = {
    schemaVersion: '1.0.0',
    kind: 'youtube-live',
    source: 'youtube-public-html',
    channel: {
      id: CHANNEL_ID,
      handle: about?.handle || CHANNEL_HANDLE,
      title: rss.channelTitle || null,
      url: CHANNEL_URL,
      subscribers: about?.subscribers ?? previous?.channel?.subscribers ?? null,
      subscribersText: about?.subscribersText ?? previous?.channel?.subscribersText ?? null,
      subscribersApproximate: about?.subscribersApproximate ?? previous?.channel?.subscribersApproximate ?? null,
      videoCount: about?.videoCount ?? previous?.channel?.videoCount ?? null,
      videoCountText: about?.videoCountText ?? previous?.channel?.videoCountText ?? null,
      totalViews: about?.totalViews ?? previous?.channel?.totalViews ?? null,
      totalViewsText: about?.totalViewsText ?? previous?.channel?.totalViewsText ?? null,
      joinedAt: about?.joinedAt ?? previous?.channel?.joinedAt ?? null,
    },
    collectedAt,
    localDate,
    historyDays: history.length,
    firstCollectedAt: history[0]?.capturedAt || collectedAt,
    videos,
    history,
    deltas,
    methods: [
      { id: 'rss', label: 'RSS 피드', url: `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`, gives: '게시일·조회·좋아요·제목' },
      { id: 'about', label: '채널 정보 탭', url: `${CHANNEL_URL}/about`, gives: '구독자·영상 수·총 조회·가입일' },
      { id: 'grid', label: '동영상 탭', url: `${CHANNEL_URL}/videos`, gives: '재생시간·보충 영상 ID' },
      { id: 'shorts', label: '쇼츠 경로 응답', url: 'https://www.youtube.com/shorts/{id}', gives: '쇼츠/롱폼 구분' },
      { id: 'watch', label: '시청 페이지', url: 'https://www.youtube.com/watch?v={id}', gives: 'RSS 누락값 보완' },
      ...(apiStats ? [{ id: 'data-api', label: 'YouTube Data API (선택)', url: 'https://www.googleapis.com/youtube/v3/videos?part=statistics', gives: '댓글 수·정확한 구독자 수' }] : []),
    ],
    apiKeyUsed: Boolean(apiStats),
    limitations: [
      apiStats
        ? '댓글 수는 YouTube Data API(키)로 수집했습니다. 저장·공유 수는 유튜브가 제공하지 않는 지표입니다(미지원).'
        : '댓글 수: 유튜브가 비로그인 페이지에 댓글 수를 노출하지 않아 미확인(null) 처리합니다. YT_API_KEY를 넣으면 자동으로 채워집니다.',
      '저장·공유 수: 유튜브가 제공하지 않는 지표입니다(미지원).',
      apiStats ? '구독자 수: Data API의 정확한 값입니다.' : '구독자 수: 유튜브가 5.05천명처럼 반올림해 표시하므로 근사값입니다.',
      '조회·좋아요는 누적(lifetime) 값이며, 수집 시점 기준입니다.',
    ],
    stats: {
      videoCount: videos.length,
      shorts: videos.filter((v) => v.format === 'short').length,
      longform: videos.filter((v) => v.format === 'long').length,
      withDuration: videos.filter((v) => v.durationSeconds != null).length,
      withComments: videos.filter((v) => v.comments != null).length,
      watchCalls,
    },
    warnings,
  };

  if (opts.verbose || opts.dryRun) {
    console.log(JSON.stringify({ channel: output.channel, stats: output.stats, deltas: output.deltas, warnings }, null, 2));
  }

  if (opts.dryRun) {
    log('--dry-run: 파일을 쓰지 않았습니다.');
    return;
  }

  await fs.mkdir(path.dirname(opts.out), { recursive: true });
  await fs.writeFile(opts.out, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  log(`저장: ${path.relative(ROOT, opts.out)} · 영상 ${videos.length}편 · 히스토리 ${history.length}일 · 경고 ${warnings.length}건`);
}

main().catch((err) => {
  console.error('수집 실패:', err.message);
  process.exit(1);
});
