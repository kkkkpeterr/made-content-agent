import { h, mount, icon, formatNumber } from '../ui/dom.js';
import { signed, dateTimeLabel, ymdLabel, ymdOf, todayYmd } from '../ui/format.js';
import {
  METRIC_DEFS, computeDelta, latestObservedDate, seriesForPost, sparkPaths, shiftYmd, ymdOfIso,
} from '../domain/metrics.js';
import { channelColor, badge, emptyState, sectionTitle, formatBadge, FORMAT_LABEL, STAGE_LABEL } from '../ui/bits.js';
import { openDrawer } from '../ui/toast.js';
import { go } from '../router.js';

let ui = { channelId: 'ch_yt', range: 7 };

export function renderMetrics(root, ctx) {
  const ws = ctx.store.workspace;
  const live = ctx.store.live || null;
  const channels = ws.channels || [];
  if (!channels.some((c) => c.id === ui.channelId)) ui.channelId = channels[0]?.id;
  const channel = channels.find((c) => c.id === ui.channelId);
  const isLive = Boolean(channel?.live);
  // 미연결 채널은 아직 연동 전이다. 수치를 지어내지 않고 '—'/'연동 전'으로 둔다.
  const unlinked = !isLive;
  const posts = (ws.posts || []).filter((p) => p.channelId === channel?.id);
  const postIds = new Set(posts.map((p) => p.id));
  const channelSnapshots = (ws.metricSnapshots || []).filter((s) => postIds.has(s.postId));
  const asOf = latestObservedDate(channelSnapshots) || todayYmd();
  // 실측 채널은 '오늘 - N일' 이하에서 가장 최근 관측일을 비교 기준으로 쓴다(관측이 비는 날에도 비교가 유지된다).
  const baseDate = isLive && live ? (live.baseDates?.[ui.range] ?? null) : null;
  const from = isLive ? (baseDate || shiftYmd(asOf, -ui.range)) : shiftYmd(asOf, -ui.range);
  const pending = isLive && !baseDate;
  const lastCaptured = channelSnapshots
    .reduce((max, s) => (!max || s.capturedAt > max ? s.capturedAt : max), null);

  const deltas = METRIC_DEFS.map((def) => ({
    def,
    delta: computeDelta({ posts, snapshots: ws.metricSnapshots, metric: def.key, from, to: asOf, evidence: ws.evidence }),
  }));
  const tracked = deltas[0].delta;

  mount(root,
    h('div', { class: 'screen' },
      h('div', { class: 'screen-head' },
        h('h1', { text: '홈 · 성과' }),
        h('div', { class: 'head-meta' },
          h('span', { text: `기준일 ${ymdLabel(asOf)}` }),
          h('span', { class: 'sep', text: '·', 'aria-hidden': 'true' }),
          h('span', { text: lastCaptured ? `마지막 관측 ${dateTimeLabel(lastCaptured)}` : '관측 없음' }))),

      h('div', { class: 'chip-wrap', role: 'group', 'aria-label': '채널 선택' },
        channels.map((ch) => h('button', {
          class: 'chip',
          type: 'button',
          'aria-pressed': String(ch.id === ui.channelId),
          onclick: () => { ui.channelId = ch.id; ctx.rerender(); },
        }, h('span', { class: 'dot', style: { background: channelColor(ch.id) }, 'aria-hidden': 'true' }), `${ch.handle || ch.label}`,
        h('span', { class: `chip-tag${ch.live ? ' is-live' : ''}`, text: `${(ch.platforms || [ch.platform]).map((p) => p === 'youtube' ? 'YT' : 'IG').join('·')}·${ch.live ? '실측' : '미연동'}` })))),

      h('div', { class: 'note-line', style: { marginTop: '8px' } },
        h('b', { text: '실측' }), ' 유튜브 공개 페이지 자동 수집 · ',
        h('b', { text: '미연동' }), ` ${channels.filter((c) => c.dataSource === 'unlinked').length}개 채널(연동 전이라 수치를 표시하지 않습니다)`),

      isLive && live ? liveSummaryCard(live) : null,

      h('div', { class: 'section-title' },
        h('h2', { text: `${channel?.label || ''} · 최근 ${ui.range}일` }),
        h('span', { class: 'note-line', text: unlinked
          ? '연동 전 — 표시할 관측이 없습니다'
          : pending
            ? `${ymdLabel(asOf)} 첫 관측 · ${ui.range}일 비교 전`
            : `${mdLabel(from)} → ${mdLabel(asOf)} · ` + (tracked.eligible === 0 ? '기준점 없음' : `추적 ${tracked.tracked}/${tracked.eligible + tracked.later}개`) }),
        h('div', { class: 'seg', role: 'group', 'aria-label': '기간 선택' },
          [7, 28].map((n) => h('button', {
            type: 'button', 'aria-pressed': String(ui.range === n),
            onclick: () => { ui.range = n; ctx.rerender(); },
          }, `${n}일`)))),

      h('div', { class: 'kpi-grid' },
        deltas.map(({ def, delta }) => kpiCell(def, delta, from, asOf, { isLive, pending, unlinked }))),

      deltaNote(tracked, from, asOf, { isLive, pending, live, unlinked }),

      sectionTitle('게시물별 성과', unlinked
        ? '연동 전 — 게시물 0개'
        : isLive
          ? `게시물 ${posts.length}개 · 쇼츠 ${posts.filter((p) => p.format === 'short').length} · 롱폼 ${posts.filter((p) => p.format === 'video').length}`
          : `게시물 ${posts.length}개`),
      unlinked
        ? emptyState(`${channel?.label} · 아직 연동 전입니다`, `${channel?.handle || ''} 계정을 연결하면 게시물과 수치가 여기에 표시됩니다.${live ? ` 지금 보이는 실측은 유튜브 ${live.handle}뿐입니다.` : ''}`)
        : posts.length
          ? postTable(posts, ws, from, asOf, ctx, { isLive, pending })
          : emptyState('게시물이 없습니다', '이 채널에 추적 중인 게시물이 아직 없습니다.'),

      sectionTitle('연결된 기획', `카드 ${(ws.contentItems || []).filter((i) => i.channelId === channel?.id).length}개`),
      linkedItems(ws, channel?.id, ctx)
    )
  );
}

function mdLabel(ymd) {
  if (!ymd) return '—';
  const [, m, d] = ymd.split('-');
  return `${Number(m)}.${Number(d)}`;
}

function liveSummaryCard(live) {
  const stat = (label, value, note = '') => h('div', { class: 'live-stat' },
    h('span', { class: 'live-stat-label', text: label }),
    h('strong', { text: value }),
    note ? h('span', { class: 'live-stat-note', text: note }) : null);

  const sub = live.subscribersText
    ? live.subscribersText.replace(/^구독자\s*/, '')
    : (live.subscribers != null ? formatNumber(live.subscribers) : '—');

  return h('section', { class: 'card live-card' },
    h('div', { class: 'live-head' },
      badge('실측', 'ok'),
      h('strong', { text: `${live.handle} 유튜브` }),
      h('span', { class: 'note-line', text: `자동 수집 ${dateTimeLabel(live.collectedAt)} 기준` }),
      h('a', { class: 'live-link', href: live.url, target: '_blank', rel: 'noopener noreferrer' }, '채널 열기 ↗')),
    h('div', { class: 'live-grid' },
      stat('구독자', sub, live.subscribersApproximate ? '유튜브 표시값(반올림)' : ''),
      stat('동영상', live.videoCountText ? live.videoCountText.replace(/^동영상\s*/, '') : '—', '채널 전체'),
      stat('채널 총 조회', live.totalViewsText ? live.totalViewsText.replace(/^조회수\s*/, '') : '—', '누적'),
      stat('수집 영상', `${live.videos}편`, `쇼츠 ${live.shorts} · 롱폼 ${live.longform}`)),
    h('div', { class: 'note-line', style: { marginTop: '10px' } },
      `누적 ${live.historyDays}일째 · `,
      live.baseDates?.[7]
        ? `7일 비교 ${mdLabel(live.baseDates[7])} 대비`
        : `7일 비교는 ${mdLabel(live.readyOn?.[7])}부터`,
      ' · 댓글 수는 유튜브가 비로그인 페이지에 노출하지 않아 미확인'));
}

function kpiCell(def, delta, from, to, { isLive = false, pending = false, unlinked = false } = {}) {
  if (unlinked) {
    return h('div', { class: 'kpi' },
      h('div', { class: 'kpi-label' }, def.label),
      h('div', { class: 'kpi-value is-unknown' }, '—'),
      h('div', { class: 'kpi-note', text: '연동 전' }));
  }
  const unknown = delta.value == null;
  const commentsHidden = isLive && def.key === 'comments';
  const unsupported = delta.unsupported || (isLive && def.key === 'saves');
  const unknownLabel = unsupported ? '미지원' : commentsHidden ? '미확인' : pending ? '비교 전' : '미확인';
  const note = unknown
    ? (unsupported
      ? '유튜브 미제공 지표'
      : commentsHidden
        ? '공개 페이지 미노출'
        : pending
          ? `첫 관측 ${mdLabel(to)}`
          : delta.fromMissing
            ? '기준 관측 없음'
            : '가져온 값 없음')
    : `${mdLabel(from)} → ${mdLabel(to)}`;
  const tone = unknown ? '' : delta.value > 0 ? ' is-up' : delta.value < 0 ? ' is-down' : '';
  return h('div', { class: 'kpi' },
    h('div', { class: 'kpi-label' }, def.label),
    h('div', { class: `kpi-value${unknown ? ' is-unknown' : tone}` }, unknown ? unknownLabel : signed(delta.value)),
    h('div', { class: 'kpi-note', text: note }));
}

function deltaNote(delta, from, to, { isLive = false, pending = false, live = null, unlinked = false } = {}) {
  if (unlinked) {
    return h('div', { class: 'note-line', style: { marginTop: '8px' } },
      h('b', { text: '연동 전' }), ' · 이 채널은 아직 수집하지 않습니다. 연결하기 전까지 수치는 비워 둡니다.');
  }
  const parts = [];
  if (pending) parts.push(`${mdLabel(to)} 첫 관측 — 같은 채널의 다음 수집부터 변화량을 셉니다`);
  if (delta.later) parts.push(`기준일 이후 게시물 ${delta.later}개 제외`);
  if (delta.missing.length) parts.push(`끝점 없는 게시물 ${delta.missing.length}개는 미확인`);
  if (delta.unavailable.length) parts.push(`값 없는 게시물 ${delta.unavailable.length}개 포함`);
  if (isLive && live && !pending) parts.push(`비교 기준 ${mdLabel(from)} 관측(가장 최근 기준일 이전 관측)`);
  if (!parts.length) return null;
  return h('div', { class: 'note-line', style: { marginTop: '8px' } },
    h('b', { text: pending ? '비교 전' : `${mdLabel(from)} → ${mdLabel(to)}` }), ' · ', parts.join(' · '));
}

function postMeta(ws, post, from, asOf) {
  const series = {};
  for (const def of METRIC_DEFS) series[def.key] = seriesForPost(ws.metricSnapshots, post.id, def.key);
  const viewsSeries = series.views;
  const a = viewsSeries.find((p) => p.localDate === from);
  const b = viewsSeries.find((p) => p.localDate === asOf);
  const delta = a && b && a.value != null && b.value != null ? b.value - a.value : null;
  const last = viewsSeries.filter((p) => p.value != null).at(-1) || null;
  return { series, delta, last };
}

function postSubLine(post) {
  const parts = [ymdOf(post.publishedAt) || '발행일 미상'];
  if (post.durationText) parts.push(post.durationText);
  parts.push(FORMAT_LABEL[post.format] || post.format || '—');
  return parts.join(' · ');
}

function postTable(posts, ws, from, asOf, ctx, { isLive = false, pending = false } = {}) {
  const head = h('thead', {},
    h('tr', {},
      h('th', { text: '게시물' }),
      h('th', { text: '형식' }),
      h('th', { class: 'num', text: '조회' }),
      h('th', { class: 'num', text: '좋아요' }),
      h('th', { class: 'num', text: '댓글' }),
      h('th', { class: 'num', text: '저장' }),
      h('th', { class: 'num', text: `조회 변화 (${ui.range}일)` }),
      h('th', { text: '추이' })));

  const body = h('tbody', {}, posts.map((post) => {
    const meta = postMeta(ws, post, from, asOf);
    const savesEvidence = ws.evidence?.[ws.metricSnapshots.find((s) => s.postId === post.id)?.evidenceByMetric?.saves];
    const savesUnsupported = savesEvidence?.reason === 'UNSUPPORTED';
    const lastValues = lastSnapshotFor(ws.metricSnapshots, post.id)?.values || {};
    const unknownDelta = meta.delta == null;
    return h('tr', { style: { cursor: 'pointer' }, onclick: () => openPost(post, ws, ctx) },
      h('td', { class: 'col-title' }, h('div', { style: { fontWeight: '650' }, text: post.title }), h('div', { class: 'card-sub', text: postSubLine(post) })),
      h('td', {}, formatBadge(post.format)),
      h('td', { class: 'num' }, valueOrUnknown(lastValues.views)),
      h('td', { class: 'num' }, valueOrUnknown(lastValues.likes)),
      h('td', { class: 'num' }, commentsCell(lastValues.comments, isLive)),
      h('td', { class: 'num' }, savesUnsupported ? h('span', { class: 'cell-unknown' }, '미지원') : valueOrUnknown(lastValues.saves)),
      h('td', { class: 'num' }, unknownDelta
        ? h('span', { class: 'cell-unknown', title: pending ? '첫 관측이라 비교할 이전 값이 없습니다' : '같은 지표의 두 기준일 관측이 있어야 변화량을 셉니다' }, pending ? '비교 전' : '미확인')
        : h('span', { style: { fontWeight: '650', color: meta.delta >= 0 ? 'var(--ok)' : 'var(--danger)' } }, signed(meta.delta))),
      h('td', {}, sparkline(meta.series.views)));
  }));

  const cards = h('div', { class: 'list-cards' }, posts.map((post) => {
    const meta = postMeta(ws, post, from, asOf);
    const lastValues = lastSnapshotFor(ws.metricSnapshots, post.id)?.values || {};
    return h('button', { class: 'mini-row', type: 'button', onclick: () => openPost(post, ws, ctx) },
      h('div', {},
        h('div', { class: 'mini-title', text: post.title }),
        h('div', { class: 'mini-sub', text: postSubLine(post) })),
      h('div', { style: { textAlign: 'right' } }, sparkline(meta.series.views)),
      h('div', { class: 'mini-metrics' },
        h('span', {}, '조회 ', h('b', {}, valueOrUnknown(lastValues.views))),
        h('span', {}, '좋아요 ', h('b', {}, valueOrUnknown(lastValues.likes))),
        h('span', {}, '댓글 ', h('b', {}, isLive ? '미확인' : valueOrUnknown(lastValues.comments))),
        h('span', {}, `변화 ${ui.range}일 `, h('b', {}, meta.delta == null ? (isLive ? '비교 전' : '미확인') : signed(meta.delta)))));
  }));

  return h('div', {},
    h('div', { class: 'table-wrap' }, h('table', { class: 'data' },
      h('caption', { class: 'sr-only', text: '게시물별 성과. 행을 누르면 게시물 상세가 열립니다.' }),
      head, body)),
    cards);
}

function commentsCell(value, isLive) {
  if (value == null) {
    return h('span', {
      class: 'cell-unknown',
      title: isLive ? '유튜브가 비로그인 페이지에 댓글 수를 공개하지 않습니다' : '관측값이 없습니다',
    }, '미확인');
  }
  return h('span', { class: 'num' }, formatNumber(value));
}

function lastSnapshotFor(snapshots, postId) {
  return snapshots.filter((s) => s.postId === postId).sort((a, b) => a.localDate.localeCompare(b.localDate)).at(-1) || null;
}

function valueOrUnknown(value) {
  if (value == null) return h('span', { class: 'cell-unknown' }, '미확인');
  return h('span', { class: 'num' }, formatNumber(value));
}

function sparkline(series) {
  const { paths } = sparkPaths(series);
  if (!paths.length) {
    const points = (series || []).filter((p) => p.value != null).length;
    return h('span', { class: 'cell-unknown', title: points === 1 ? '관측 1회 — 추이는 수집이 쌓이면 그려집니다' : '관측값 없음' }, '—');
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'spark');
  svg.setAttribute('viewBox', '0 0 88 26');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', '조회 추이');
  for (const d of paths) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function linkedItems(ws, channelId, ctx) {
  const items = (ws.contentItems || []).filter((i) => i.channelId === channelId);
  if (!items.length) return emptyState('연결된 기획이 없습니다', '캘린더·제작 화면에서 새 카드를 만들면 여기에 표시됩니다.');
  return h('div', { class: 'grid-3' }, items.map((item) => h('button', {
    class: 'kcard', type: 'button', onclick: () => go('#/pipeline'),
  },
  h('div', { class: 'kcard-title', text: item.title }),
  h('div', { class: 'kcard-meta' },
    h('span', {}, STAGE_LABEL[item.stage] || item.stage),
    h('span', {}, ymdOf(item.scheduledAt) || '일정 없음')),
  item.blocker ? h('div', { class: 'kcard-flags' }, badge(`차단: ${item.blocker}`, 'warn')) : null)));
}

function openPost(post, ws, ctx) {
  const snapshots = ws.metricSnapshots.filter((s) => s.postId === post.id).sort((a, b) => a.localDate.localeCompare(b.localDate));
  const rows = snapshots.map((s) => h('tr', {},
    h('td', {}, s.localDate),
    h('td', { class: 'num' }, valueOrUnknown(s.values?.views)),
    h('td', { class: 'num' }, valueOrUnknown(s.values?.likes)),
    h('td', { class: 'num' }, commentsCell(s.values?.comments, post.live)),
    h('td', { class: 'num' }, evidenceOf(ws, s.evidenceByMetric?.saves) === 'UNSUPPORTED' ? h('span', { class: 'cell-unknown' }, '미지원') : valueOrUnknown(s.values?.saves)),
    h('td', { class: 'col-src' }, evidenceLabel(ws, s.evidenceByMetric?.views))));

  openDrawer(post.title,
    h('div', { class: 'row' },
      formatBadge(post.format),
      badge(ymdOf(post.publishedAt) || '발행일 미상', 'ghost'),
      post.durationText ? badge(`길이 ${post.durationText}`, 'ghost') : null,
      post.live ? badge('실측', 'ok') : null,
      post.externalId ? badge(`외부 ID ${post.externalId}`, 'ghost') : null),
    h('div', { class: 'card-sub' }, 'URL: ', post.url || '—'),
    h('div', { class: 'table-scroll' },
      h('table', { class: 'data', style: { minWidth: '430px' } },
        h('thead', {}, h('tr', {},
          h('th', {}, '기준일'), h('th', { class: 'num' }, '조회'), h('th', { class: 'num' }, '좋아요'),
          h('th', { class: 'num' }, '댓글'), h('th', { class: 'num' }, '저장'), h('th', { class: 'col-src' }, '출처'))),
        h('tbody', {}, rows))),
    h('div', { class: 'note-line' },
      post.live
        ? '유튜브 공개 페이지 자동 수집 누적값 · 댓글 수는 비로그인 페이지에 노출되지 않아 미확인 · 저장수는 유튜브 미제공'
        : '누적값 스냅샷 · 같은 지표의 두 기준일 차이만 변화량으로 셈 · 저장 수는 인스타그램이 타 계정에 공개하지 않아 미확인'),
    h('div', { class: 'row' },
      post.url ? h('a', { class: 'btn', href: post.url, target: '_blank', rel: 'noopener noreferrer' }, '유튜브에서 보기 ↗') : null,
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { go('#/pipeline'); } }, '연결된 기획 보기')));
}

function evidenceOf(ws, evidenceId) {
  return ws.evidence?.[evidenceId]?.reason || null;
}

function evidenceLabel(ws, evidenceId) {
  const ev = ws.evidence?.[evidenceId];
  if (!ev) return h('span', { class: 'cell-unknown' }, '출처 없음');
  const tone = ev.status === '확인' ? 'ok' : ev.status === '미확인' ? 'warn' : 'ghost';
  return h('span', { title: ev.method || ev.sourceLabel || '' }, badge(`${ev.status} · ${ev.origin}`, tone));
}
