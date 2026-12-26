import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  parseRssFeed, parseChannelAbout, parseChannelVideoGrid, parseWatchPage, parseShortsLength,
  parseAbbreviatedCount, parseDurationText, ymdFromDateText, formatFromShortsStatus,
  mergeHistory, computeDeltas, baseDateForRange,
} from '../scripts/lib/youtube-parse.mjs';
import { mapLiveWorkspace, LIVE_YT_CHANNEL_ID } from '../docs/js/domain/live.js';
import { createWorkspace, applySlotUpdate } from '../docs/js/domain/workspace.js';

const here = dirname(fileURLToPath(import.meta.url));
const live = JSON.parse(readFileSync(join(here, '../docs/data/youtube-live.json'), 'utf8'));
const emptyWorkspace = () => createWorkspace({ now: '2026-12-14T00:00:00Z' });

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <yt:channelId>UCBrdNss5PCepvYU1o9ubysw</yt:channelId>
 <title>메이드빌딩 [㈜메이드부동산중개법인]</title>
 <entry>
  <yt:videoId>BLuMhqeRPvM</yt:videoId>
  <title>능력만 있다면 대표이사 &amp; 파트너 모집</title>
  <published>2026-12-10T07:10:04+00:00</published>
  <media:group>
   <media:thumbnail url="https://i3.ytimg.com/vi/BLuMhqeRPvM/hqdefault.jpg"/>
   <media:community>
    <media:starRating count="9" average="5.00" min="1" max="5"/>
    <media:statistics views="345"/>
   </media:community>
  </media:group>
 </entry>
 <entry>
  <yt:videoId>Uox_QpRi3AI</yt:videoId>
  <title>풀영상 링크</title>
  <published>2026-08-26T02:00:00+00:00</published>
  <media:group><media:statistics views="1302"/></media:group>
 </entry>
</feed>`;

const ABOUT = `<script>var x = {"aboutChannelViewModel": {"description": "설명", "country": "대한민국", "subscriberCountText": "구독자 5.05천명", "viewCountText": "조회수 619,313회", "videoCountText": "동영상 664개", "joinedDateText": {"content": "가입일: 2022. 4. 14.", "styleRuns": []}, "canonicalBaseUrl": "/@%EB%A9%94%EC%9D%B4%EB%93%9C%EB%B9%8C%EB%94%A9"}};</script>`;

const GRID = `<script>var ytInitialData = {"contents":{"richItemRenderer":[{"content":{"lockupViewModel":{
  "contentId":"BLuMhqeRPvM",
  "contentImage":{"thumbnailViewModel":{"overlays":[{"thumbnailBottomOverlayViewModel":{"badges":[{"thumbnailBadgeViewModel":{"text":"7:03","rendererContext":{"accessibilityContext":{"label":"7분 3초"}}}}]}}]}},
  "metadata":{"lockupMetadataViewModel":{"title":{"content":"능력만 있다면 대표이사 자리까지"},"metadata":{"contentMetadataViewModel":{"metadataRows":[{"metadataParts":[{"text":{"content":"345"},"accessibilityLabel":"조회수 345회"},{"text":{"content":"3일 전"},"accessibilityLabel":"3일 전"}]}]}}}}
}}}]}};</script>`;

const WATCH = `<script>var ytInitialData = {"contents":{"twoColumnWatchNextResults":{"results":{"results":{"contents":[{
  "videoPrimaryInfoRenderer":{
    "title":{"runs":[{"text":"능력만 있다면 대표이사 자리까지"}]},
    "viewCount":{"videoViewCountRenderer":{"viewCount":{"simpleText":"조회수 345회"},"originalViewCount":"345"}},
    "dateText":{"simpleText":"2026. 12. 9."},
    "videoActions":{"menuRenderer":{"topLevelButtons":[{"segmentedLikeDislikeButtonViewModel":{"likeButtonViewModel":{"likeButtonViewModel":{"toggleButtonViewModel":{"toggleButtonViewModel":{"defaultButtonViewModel":{"buttonViewModel":{"title":"9"}}}}}}}}]}}
  }},
  {"itemSectionRenderer":{"header":{"commentsHeaderRenderer":{"countText":{"runs":[{"text":"댓글"}]},"screenReaderOnly":true}}}}
]}}}}}};</script>`;

/* ── 파서 ───────────────────────────────── */

test('RSS: 영상 ID·제목·게시일·조회·좋아요를 뽑고 XML 엔티티를 푼다', () => {
  const feed = parseRssFeed(RSS);
  assert.equal(feed.channelId, 'UCBrdNss5PCepvYU1o9ubysw');
  assert.equal(feed.channelTitle, '메이드빌딩 [㈜메이드부동산중개법인]');
  assert.equal(feed.entries.length, 2);
  assert.deepEqual(
    { id: feed.entries[0].videoId, views: feed.entries[0].views, likes: feed.entries[0].likes },
    { id: 'BLuMhqeRPvM', views: 345, likes: 9 },
  );
  assert.equal(feed.entries[0].title, '능력만 있다면 대표이사 & 파트너 모집');
  assert.equal(feed.entries[0].publishedAt, '2026-12-10T07:10:04+00:00');
  assert.equal(feed.entries[1].likes, null, '좋아요가 없으면 null');
});

test('RSS: 피드가 아니면 오류를 낸다', () => {
  assert.throws(() => parseRssFeed('<html><body>로그인</body></html>'), /RSS/);
});

test('채널 정보: 구독자(반올림)·영상 수·총 조회·가입일', () => {
  const about = parseChannelAbout(ABOUT);
  assert.equal(about.subscribers, 5050);
  assert.equal(about.subscribersApproximate, true);
  assert.equal(about.subscribersText, '구독자 5.05천명');
  assert.equal(about.videoCount, 664);
  assert.equal(about.totalViews, 619313);
  assert.equal(about.joinedAt, '2022-04-14');
  assert.equal(about.handle, '@메이드빌딩');
});

test('축약 수치: 만/천 단위는 근사, 쉼표 숫자는 정확', () => {
  assert.deepEqual(parseAbbreviatedCount('구독자 5.05천명'), { value: 5050, approximate: true, unit: '천', text: '구독자 5.05천명' });
  assert.equal(parseAbbreviatedCount('조회수 619,313회').value, 619313);
  assert.equal(parseAbbreviatedCount('조회수 619,313회').approximate, false);
  assert.equal(parseAbbreviatedCount('동영상 664개').value, 664);
  assert.equal(parseAbbreviatedCount('1.2만회').value, 12000);
  assert.equal(parseAbbreviatedCount('댓글'), null);
});

test('재생시간: 7:03 · 1:02:03 · 47분 32초', () => {
  assert.equal(parseDurationText('7:03'), 423);
  assert.equal(parseDurationText('1:02:03'), 3723);
  assert.equal(parseDurationText('47분 32초'), 2852);
  assert.equal(parseDurationText('10초'), 10);
  assert.equal(parseDurationText('—'), null);
});

test('게시일 문자열 정규화', () => {
  assert.equal(ymdFromDateText('2026. 12. 9.'), '2026-12-09');
  assert.equal(ymdFromDateText('가입일: 2022. 4. 14.'), '2022-04-14');
  assert.equal(ymdFromDateText('3일 전'), null);
});

test('동영상 탭: ID·길이·조회 텍스트를 뽑는다', () => {
  const items = parseChannelVideoGrid(GRID);
  assert.equal(items.length, 1);
  assert.deepEqual(
    { videoId: items[0].videoId, seconds: items[0].durationSeconds, title: items[0].title },
    { videoId: 'BLuMhqeRPvM', seconds: 423, title: '능력만 있다면 대표이사 자리까지' },
  );
  assert.equal(items[0].viewsText, '조회수 345회');
});

test('시청 페이지: 조회·좋아요·게시일 (댓글 수는 노출되지 않아 null)', () => {
  const watch = parseWatchPage(WATCH);
  assert.equal(watch.views, 345);
  assert.equal(watch.likes, 9);
  assert.equal(watch.publishedYmd, '2026-12-09');
  assert.equal(watch.commentCount, null);
});

test('쇼츠 판별: 200=쇼츠, 303=롱폼', () => {
  assert.equal(formatFromShortsStatus(200), 'short');
  assert.equal(formatFromShortsStatus(303), 'long');
  assert.equal(formatFromShortsStatus(302), 'long');
  assert.equal(formatFromShortsStatus(500), null);
});

test('쇼츠 페이지에서 재생시간', () => {
  assert.equal(parseShortsLength('<script>{"lengthSeconds":"31"}</script>'), 31);
  assert.equal(parseShortsLength('<html></html>'), null);
});

/* ── 스냅샷 누적 ─────────────────────────── */

const snap = (localDate, views, videoId = 'vid1') => ({
  localDate, capturedAt: `${localDate}T00:00:00+09:00`,
  channel: { subscribers: 5000 }, videos: [{ videoId, views, likes: 1 }],
});

test('히스토리: 같은 날짜는 교체, 날짜순 정렬, 최대 일수 유지', () => {
  const history = mergeHistory([snap('2026-12-12', 100), snap('2026-12-13', 200)], snap('2026-12-13', 260));
  assert.equal(history.length, 2);
  assert.equal(history.at(-1).videos[0].views, 260);

  const capped = mergeHistory(
    Array.from({ length: 5 }, (_, i) => snap(`2026-12-${String(i + 1).padStart(2, '0')}`, i)),
    snap('2026-12-20', 9),
    { maxDays: 3 },
  );
  assert.equal(capped.length, 3);
  assert.equal(capped.at(-1).localDate, '2026-12-20');
});

test('변화량: 첫 관측은 비교 전, 7일 뒤에는 7일 전 관측과 비교', () => {
  const first = computeDeltas([snap('2026-12-14', 100)], { todayYmd: '2026-12-14' });
  assert.equal(first[7].available, false);
  assert.match(first[7].note, /비교 전/);

  const history = [snap('2026-12-07', 100), snap('2026-12-14', 260)];
  const later = computeDeltas(history, { todayYmd: '2026-12-14' });
  assert.equal(later[7].available, true);
  assert.equal(later[7].baseDate, '2026-12-07');
  assert.equal(later[7].channel.views.value, 160);
  assert.equal(later[7].videos.vid1.views, 160);
  assert.equal(later[28].available, false);
});

test('비교 기준일: 관측이 하루 빠져도 N일 이전 관측을 고른다', () => {
  const history = [snap('2026-12-05', 10), snap('2026-12-06', 20), snap('2026-12-14', 90)];
  assert.equal(baseDateForRange(history, '2026-12-14', 7), '2026-12-06');
  assert.equal(baseDateForRange(history, '2026-12-14', 28), null);
});

/* ── 작업공간 반영 ───────────────────────── */

test('실측 반영: ch_yt 게시물은 실제 영상으로 완전히 교체된다', () => {
  const { workspace } = mapLiveWorkspace(emptyWorkspace(), live);
  const ytPosts = workspace.posts.filter((p) => p.channelId === LIVE_YT_CHANNEL_ID);
  assert.equal(ytPosts.length, live.videos.length);
  assert.ok(ytPosts.every((p) => p.live === true && live.videos.some((v) => v.videoId === p.externalId)));
  assert.ok(!workspace.posts.some((p) => p.id.startsWith('post_yt_0')), '예전 게시물이 남지 않는다');
  assert.equal(workspace.posts.filter((p) => p.channelId === 'ch_ig_brand').length, 0, '인스타 게시물은 만들지 않는다');
  assert.equal(workspace.posts.filter((p) => p.channelId === 'ch_ig_listing').length, 0);
});

test('실측 반영: 인스타 채널은 연동 전 상태 그대로', () => {
  const { workspace, summary } = mapLiveWorkspace(emptyWorkspace(), live);
  const ig = workspace.channels.find((c) => c.id === 'ch_ig_brand');
  assert.equal(ig.live, undefined);
  assert.equal(ig.connected, false);
  assert.equal(workspace.dataSourceByChannel.ch_ig_brand, 'unlinked');
  assert.equal(workspace.dataSourceByChannel.ch_ig_listing, 'unlinked');
  assert.equal(workspace.source, 'live+manual');
  assert.equal(workspace.isSynthetic, false);
  assert.equal(workspace.dataSourceByChannel[LIVE_YT_CHANNEL_ID], 'live');
  assert.equal(summary.externalId, 'UCBrdNss5PCepvYU1o9ubysw');
  assert.equal(summary.subscribersText, live.channel.subscribersText);
  assert.match(summary.subscribersText, /^구독자\s/);
});

test('실측 반영: 스냅샷·출처가 붙고 댓글은 사유와 함께 미확인', () => {
  const { workspace } = mapLiveWorkspace(emptyWorkspace(), live);
  const lastDate = live.localDate;
  const snaps = workspace.metricSnapshots.filter((s) => s.postId.startsWith('post_yt_') && s.localDate === lastDate);
  assert.equal(snaps.length, live.videos.length);
  assert.equal(snaps[0].definitionVersion, 'youtube-public-v1');
  assert.equal(snaps[0].values.views, live.videos.find((v) => `post_yt_${v.videoId}` === snaps[0].postId).views);
  const ev = workspace.evidence[`e_yt_live_${lastDate}`];
  assert.equal(ev.status, '확인');
  assert.equal(ev.origin, 'youtube');
  assert.equal(workspace.evidence.e_yt_comments.reason, 'NOT_PUBLIC');
  assert.equal(snaps[0].evidenceByMetric.comments, 'e_yt_comments');
});

test('실측 반영: 첫 수집일에는 7·28일 비교가 아직 없다', () => {
  const { summary } = mapLiveWorkspace(emptyWorkspace(), live);
  assert.equal(summary.baseDates[7], live.deltas['7'].baseDate);
  assert.equal(summary.baseDates[28], null);
  assert.equal(summary.historyDays, live.history.length);
});

test('실측 반영: 기획 카드의 끊어진 게시물 연결을 지운다', () => {
  const ws = {
    ...emptyWorkspace(),
    contentItems: [
      { id: 'item_01', channelId: LIVE_YT_CHANNEL_ID, postId: 'post_yt_old', title: '예전 연결', stage: 'published', revision: 1, updatedAt: '2026-12-14T00:00:00Z' },
    ],
  };
  const { workspace } = mapLiveWorkspace(ws, live);
  assert.equal(workspace.contentItems.find((i) => i.id === 'item_01').postId, null);
});

test('실측 수집 파일 자체가 실제 형식이다 (영상 15편 이상, 쇼츠 포함, 실제 수치)', () => {
  assert.ok(live.videos.length >= 15, '최소 15편');
  assert.ok(live.videos.some((v) => v.format === 'short'), '쇼츠 포함');
  assert.ok(live.videos.some((v) => v.format === 'long'), '롱폼 포함');
  assert.ok(live.videos.every((v) => Number.isFinite(v.views) && v.views >= 0), '조회수는 실제 숫자');
  assert.ok(live.videos.every((v) => /^https:\/\/www\.youtube\.com\/watch\?v=/.test(v.url)), '영상 URL');
  assert.equal(live.channel.id, 'UCBrdNss5PCepvYU1o9ubysw');
  assert.ok(live.history.length >= 1);
  assert.equal(live.history.at(-1).localDate, live.localDate);
});

test('유튜브 수집은 편집한 이름을 유지하고 개인 채널에 실측을 추가하지 않는다', () => {
  const ws = applySlotUpdate(emptyWorkspace(), 'personal', { label: '주택 정보' });
  const source = applySlotUpdate(ws, 'youtube', { label: '영상' });
  const { workspace } = mapLiveWorkspace(source, live);
  assert.equal(workspace.settings.slots.youtube.label, '영상');
  assert.deepEqual(workspace.channels[3], ws.channels[3]);
  assert.deepEqual(workspace.settings.slots.personal, ws.settings.slots.personal);
  assert.equal(workspace.dataSourceByChannel.ch_personal, 'unlinked');
  assert.ok(workspace.posts.every((p) => p.channelId === LIVE_YT_CHANNEL_ID));
  const ids = new Set(workspace.posts.map((p) => p.id));
  assert.ok(workspace.metricSnapshots.every((s) => ids.has(s.postId) && s.channelId !== 'ch_personal'));
});
