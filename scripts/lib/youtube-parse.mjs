/**
 * 유튜브 공개 페이지(비로그인) 응답을 해석하는 순수 함수 모음.
 *
 * 이 파일은 네트워크를 호출하지 않는다. scripts/fetch-youtube.mjs 가 받아온 문자열만 다룬다.
 * 수집 방법(설계):
 *   1) RSS  https://www.youtube.com/feeds/videos.xml?channel_id=…  → 최신 15편, 게시일·조회·좋아요
 *   2) 채널 동영상 탭 /videos                                        → 길이(재생시간)·추가 영상 ID
 *   3) 채널 정보 탭 /about                                           → 구독자·영상 수·총 조회·가입일
 *   4) /shorts/{id} HEAD 상태                                         → 200 쇼츠 / 303 롱폼
 *   5) (보조) watch 페이지 ytInitialData                               → RSS에 없는 값·정확한 게시일 보완
 */

const KST_OFFSET_MS = 9 * 3600 * 1000;

/* ── 공통 ─────────────────────────────────── */

export function decodeXml(text = '') {
  return String(text)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function stripTags(text = '') {
  return decodeXml(String(text).replace(/<[^>]*>/g, ''));
}

/** KST 기준 YYYY-MM-DD */
export function ymdFromIso(iso) {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return new Date(t + KST_OFFSET_MS).toISOString().slice(0, 10);
}

export function shiftYmd(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * 86400000).toISOString().slice(0, 10);
}

/** '2026. 12. 9.' · '2026. 4. 14.' → '2026-12-09' */
export function ymdFromDateText(text) {
  if (!text) return null;
  const m = String(text).match(/(\d{4})\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})/);
  if (!m) return null;
  return `${m[1]}-${String(Number(m[2])).padStart(2, '0')}-${String(Number(m[3])).padStart(2, '0')}`;
}

/** '7:03' · '1:02:03' · '47분 32초' · '10초' → 초 */
export function parseDurationText(text) {
  if (text == null) return null;
  const raw = String(text).trim();
  if (!raw) return null;
  let m = raw.match(/^(\d+):(\d{2})(?::(\d{2}))?$/);
  if (m) {
    const [a, b, c] = [Number(m[1]), Number(m[2]), m[3] == null ? null : Number(m[3])];
    return c == null ? a * 60 + b : a * 3600 + b * 60 + c;
  }
  m = raw.match(/^(?:(\d+)\s*시간)?\s*(?:(\d+)\s*분)?\s*(?:(\d+)\s*초)?$/);
  if (m && (m[1] || m[2] || m[3])) {
    return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
  }
  return null;
}

export function formatDuration(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return null;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

const UNIT = { '': 1, 천: 1e3, 만: 1e4, 억: 1e8 };

/**
 * '구독자 5.05천명' → { value: 5050, approximate: true }
 * '조회수 619,313회' → { value: 619313, approximate: false }
 * '동영상 664개' → { value: 664, approximate: false }
 */
export function parseAbbreviatedCount(text) {
  if (text == null) return null;
  const raw = String(text).replace(/\s/g, '');
  const m = raw.match(/([\d,]+(?:\.\d+)?)(천|만|억)?/);
  if (!m) return null;
  const base = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(base)) return null;
  const unit = m[2] || '';
  const value = Math.round(base * UNIT[unit]);
  return { value, approximate: Boolean(unit) && !Number.isInteger(base), unit, text: String(text).trim() };
}

/** ytInitialData JSON 덩어리 추출 */
export function extractInitialData(html) {
  if (!html) return null;
  const marker = html.indexOf('var ytInitialData');
  if (marker === -1) return null;
  const start = html.indexOf('{', marker);
  if (start === -1) return null;
  const end = html.indexOf(';</script>', start);
  const slice = html.slice(start, end === -1 ? undefined : end);
  try {
    return JSON.parse(slice);
  } catch {
    // 중괄호 균형으로 한 번 더 시도
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = 0; i < slice.length; i += 1) {
      const ch = slice[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          try { return JSON.parse(slice.slice(0, i + 1)); } catch { return null; }
        }
      }
    }
    return null;
  }
}

function collect(node, key, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collect(item, key, out);
    return out;
  }
  for (const [k, v] of Object.entries(node)) {
    if (k === key) out.push(v);
    collect(v, key, out);
  }
  return out;
}

function textOfRuns(node) {
  if (!node) return null;
  if (typeof node === 'string') return node;
  if (node.simpleText) return node.simpleText;
  if (Array.isArray(node.runs)) return node.runs.map((r) => r.text || '').join('');
  if (node.content) return node.content;
  return null;
}

/* ── 1) RSS ──────────────────────────────── */

export function parseRssFeed(xml) {
  if (!xml || !/<feed[\s>]/.test(xml)) throw new Error('RSS 피드 XML이 아닙니다');
  const head = xml.split(/<entry[\s>]/)[0];
  const channelTitle = decodeXml((head.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').trim();
  const channelId = (head.match(/<yt:channelId>([^<]+)<\/yt:channelId>/) || [])[1] || null;

  const entries = [];
  const re = /<entry>([\s\S]*?)<\/entry>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const block = m[1];
    const videoId = (block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1];
    if (!videoId) continue;
    const views = (block.match(/<media:statistics views="(\d+)"/) || [])[1];
    const likes = (block.match(/<media:starRating count="(\d+)"/) || [])[1];
    const thumbnail = (block.match(/<media:thumbnail url="([^"]+)"/) || [])[1];
    entries.push({
      videoId,
      title: stripTags((block.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').trim(),
      publishedAt: (block.match(/<published>([^<]+)<\/published>/) || [])[1] || null,
      updatedAt: (block.match(/<updated>([^<]+)<\/updated>/) || [])[1] || null,
      views: views == null ? null : Number(views),
      likes: likes == null ? null : Number(likes),
      thumbnail: thumbnail ? decodeXml(thumbnail) : null,
      url: `https://www.youtube.com/watch?v=${videoId}`,
    });
  }
  return { channelId, channelTitle, entries };
}

/* ── 3) 채널 정보 ────────────────────────── */

export function parseChannelAbout(html) {
  if (!html) return null;
  const pick = (key) => {
    const m = html.match(new RegExp(`"${key}"\\s*:\\s*"([^"]*)"`));
    return m ? decodeXml(JSON.parse(`"${m[1]}"`)) : null;
  };
  const subscribersText = pick('subscriberCountText');
  const videoCountText = pick('videoCountText');
  const totalViewsText = pick('viewCountText');
  const joinedText = (html.match(/"joinedDateText":\s*\{\s*"content":\s*"([^"]+)"/) || [])[1] || null;
  const handleRaw = (html.match(/"canonicalBaseUrl":\s*"(\/@[^"]+)"/) || [])[1] || null;

  const sub = parseAbbreviatedCount(subscribersText);
  const videos = parseAbbreviatedCount(videoCountText);
  const views = parseAbbreviatedCount(totalViewsText);

  return {
    subscribers: sub ? sub.value : null,
    subscribersText,
    subscribersApproximate: sub ? sub.approximate : null,
    videoCount: videos ? videos.value : null,
    videoCountText,
    totalViews: views ? views.value : null,
    totalViewsText,
    joinedAt: ymdFromDateText(joinedText),
    joinedText,
    handle: handleRaw ? decodeURIComponent(handleRaw).replace(/^\//, '') : null,
  };
}

/* ── 2) 채널 동영상 탭 ───────────────────── */

export function parseChannelVideoGrid(html) {
  const data = extractInitialData(html);
  if (!data) return [];
  const items = [];
  for (const lockup of collect(data, 'lockupViewModel')) {
    const videoId = lockup?.contentId;
    if (!videoId || !/^[\w-]{11}$/.test(videoId)) continue;
    const title = textOfRuns(lockup?.metadata?.lockupMetadataViewModel?.title);
    const overlays = collect(lockup?.contentImage, 'thumbnailBadgeViewModel');
    let durationText = null;
    for (const badge of overlays) {
      const candidate = badge?.text || badge?.rendererContext?.accessibilityContext?.label;
      if (candidate && parseDurationText(candidate) != null) {
        durationText = badge.text || candidate;
        break;
      }
    }
    const parts = [];
    for (const row of lockup?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || []) {
      for (const part of row.metadataParts || []) {
        if (part.accessibilityLabel) parts.push(part.accessibilityLabel);
        else if (part.text?.content) parts.push(part.text.content);
      }
    }
    const viewsPart = parts.find((p) => /조회수/.test(p)) || parts[0] || null;
    items.push({
      videoId,
      title: title || null,
      durationText,
      durationSeconds: parseDurationText(durationText),
      viewsText: viewsPart,
      relativeDateText: parts.find((p) => /(전|어제|오늘)$/.test(p)) || null,
    });
  }
  return items;
}

/* ── 5) watch 페이지 ─────────────────────── */

export function parseWatchPage(html) {
  const data = extractInitialData(html);
  if (!data) return null;
  const primary = collect(data, 'videoPrimaryInfoRenderer')[0] || null;
  const header = collect(data, 'commentsHeaderRenderer')[0] || null;

  const title = primary ? textOfRuns(primary.title) : null;
  const viewRenderer = primary?.viewCount?.videoViewCountRenderer || null;
  const viewsRaw = viewRenderer?.originalViewCount
    ?? parseAbbreviatedCount(textOfRuns(viewRenderer?.viewCount))?.value
    ?? null;

  let likes = null;
  const likeButton = collect(primary?.videoActions, 'likeButtonViewModel')[0] || null;
  const likeTitle = likeButton?.likeButtonViewModel?.toggleButtonViewModel?.toggleButtonViewModel?.defaultButtonViewModel?.buttonViewModel?.title;
  if (likeTitle != null) likes = parseAbbreviatedCount(likeTitle)?.value ?? null;

  const commentText = header ? textOfRuns(header.countText) : null;
  const commentCount = commentText && /\d/.test(commentText) ? parseAbbreviatedCount(commentText)?.value ?? null : null;

  const dateText = primary ? textOfRuns(primary.dateText) : null;

  return {
    title,
    views: viewsRaw == null ? null : Number(viewsRaw),
    likes,
    commentCount,
    commentText,
    dateText,
    publishedYmd: ymdFromDateText(dateText),
  };
}

/* ── 4) 쇼츠 판별 ────────────────────────── */

/** /shorts/{id} 는 쇼츠면 200, 롱폼이면 303 으로 /watch 로 돌린다. */
export function formatFromShortsStatus(status) {
  if (status === 200) return 'short';
  if (status === 301 || status === 302 || status === 303 || status === 307 || status === 308) return 'long';
  return null;
}

/** 쇼츠 시청 페이지(200 응답)의 재생시간 */
export function parseShortsLength(html) {
  if (!html) return null;
  const m = html.match(/"lengthSeconds":"(\d+)"/) || html.match(/"lengthSeconds":(\d+)/);
  return m ? Number(m[1]) : null;
}

/* ── 스냅샷 누적·변화량 ──────────────────── */

/**
 * history 배열에 오늘 스냅샷을 넣는다. 같은 날짜는 최신 관측으로 교체.
 * @param {Array} history 이전 스냅샷 배열
 * @param {object} snapshot { localDate, capturedAt, channel, videos }
 * @param {{maxDays?: number}} options
 */
export function mergeHistory(history, snapshot, { maxDays = 120 } = {}) {
  const list = Array.isArray(history) ? history.filter((h) => h && h.localDate && h.localDate !== snapshot.localDate) : [];
  list.push(snapshot);
  list.sort((a, b) => String(a.localDate).localeCompare(String(b.localDate)));
  return list.slice(Math.max(0, list.length - maxDays));
}

/**
 * 7일·28일 변화량. 기준일(baseDate)은 '오늘 - N일' 이하에서 가장 최근 관측일이다.
 * 비교할 과거 관측이 없으면 available:false 로 두고 사유를 남긴다.
 */
export function computeDeltas(history, { todayYmd, ranges = [7, 28] } = {}) {
  const sorted = (history || []).slice().sort((a, b) => String(a.localDate).localeCompare(String(b.localDate)));
  const latest = sorted.at(-1) || null;
  const today = todayYmd || latest?.localDate;
  const out = {};
  if (!latest) return out;

  for (const range of ranges) {
    const target = shiftYmd(today, -range);
    const base = sorted.filter((h) => h.localDate <= target).at(-1) || null;
    if (!base) {
      out[range] = {
        baseDate: null,
        available: false,
        note: `첫 관측 ${latest.localDate} · ${range}일 비교 전`,
        channel: null,
        videos: {},
      };
      continue;
    }
    const currentById = new Map((latest.videos || []).map((v) => [v.videoId, v]));
    const videos = {};
    for (const prev of base.videos || []) {
      const cur = currentById.get(prev.videoId);
      if (!cur) continue;
      const views = prev.views == null || cur.views == null ? null : cur.views - prev.views;
      const likes = prev.likes == null || cur.likes == null ? null : cur.likes - prev.likes;
      videos[prev.videoId] = { views, likes };
    }
    const sum = (key) => {
      let total = 0;
      let tracked = 0;
      for (const prev of base.videos || []) {
        const cur = currentById.get(prev.videoId);
        if (!cur || prev[key] == null || cur[key] == null) continue;
        total += cur[key] - prev[key];
        tracked += 1;
      }
      return { value: tracked > 0 ? total : null, tracked };
    };
    out[range] = {
      baseDate: base.localDate,
      available: true,
      note: `${base.localDate} → ${latest.localDate}`,
      channel: { views: sum('views'), likes: sum('likes') },
      videos,
    };
  }
  return out;
}

/** 앱이 비교 기준일을 고를 때 쓰는 규칙과 같은 함수. */
export function baseDateForRange(history, todayYmd, range) {
  const sorted = (history || []).filter((h) => h?.localDate).slice().sort((a, b) => a.localDate.localeCompare(b.localDate));
  const target = shiftYmd(todayYmd, -range);
  return sorted.filter((h) => h.localDate <= target).at(-1)?.localDate || null;
}
