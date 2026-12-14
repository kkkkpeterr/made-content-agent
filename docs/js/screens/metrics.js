import { h, mount, icon, formatNumber } from '../ui/dom.js';
import { signed, dateTimeLabel, ymdLabel, ymdOf, todayYmd } from '../ui/format.js';
import {
  METRIC_DEFS, computeDelta, latestObservedDate, seriesForPost, sparkPaths, shiftYmd, ymdOfIso,
} from '../domain/metrics.js';
import { badge, callout, emptyState, sectionTitle, formatBadge, STAGE_LABEL } from '../ui/bits.js';
import { openDrawer } from '../ui/toast.js';
import { go } from '../router.js';

let ui = { channelId: 'ch_ig_brand', range: 7 };

export function renderMetrics(root, ctx) {
  const ws = ctx.store.workspace;
  const channels = ws.channels || [];
  if (!channels.some((c) => c.id === ui.channelId)) ui.channelId = channels[0]?.id;
  const channel = channels.find((c) => c.id === ui.channelId);
  const asOf = latestObservedDate(ws.metricSnapshots) || todayYmd();
  const from = shiftYmd(asOf, -ui.range);
  const posts = (ws.posts || []).filter((p) => p.channelId === channel?.id);
  const lastCaptured = (ws.metricSnapshots || [])
    .filter((s) => posts.some((p) => p.id === s.postId))
    .reduce((max, s) => (!max || s.capturedAt > max ? s.capturedAt : max), null);

  const deltas = METRIC_DEFS.map((def) => ({
    def,
    delta: computeDelta({ posts, snapshots: ws.metricSnapshots, metric: def.key, from, to: asOf, evidence: ws.evidence }),
  }));
  const tracked = deltas[0].delta;

  mount(root,
    h('div', { class: 'screen' },
      h('div', { class: 'screen-head' },
        h('div', { style: { flex: '1 1 240px' } },
          h('div', { class: 'eyebrow', text: 'HOME · METRICS' }),
          h('h1', { text: '홈 · 성과' })),
        h('div', { class: 'head-actions' },
          badge(`기준일 ${ymdLabel(asOf)}`, 'gold'),
          badge(lastCaptured ? `마지막 관측 ${dateTimeLabel(lastCaptured)}` : '관측 없음', 'ghost'))),

      h('div', { class: 'chip-scroll', role: 'group', 'aria-label': '채널 선택' },
        channels.map((ch) => h('button', {
          class: 'chip',
          type: 'button',
          'aria-pressed': String(ch.id === ui.channelId),
          onclick: () => { ui.channelId = ch.id; ctx.rerender(); },
        }, h('span', { class: 'dot' }), `${ch.handle || ch.label}`, h('span', { class: 'badge badge-ghost', style: { marginLeft: '2px' } }, ch.platform === 'youtube' ? 'YT' : 'IG')))),

      h('div', { class: 'section-title' },
        h('div', { class: 'row', style: { flex: '1 1 auto' } },
          h('h2', { text: `${channel?.label || ''} · 최근 ${ui.range}일` }),
          badge(tracked.eligible === 0 ? '기준점 없음' : `추적 ${tracked.tracked}/${tracked.eligible + tracked.later}개`, tracked.tracked ? 'ok' : 'warn')),
        h('div', { class: 'row' },
          [7, 28].map((n) => h('button', {
            class: 'chip', type: 'button', 'aria-pressed': String(ui.range === n),
            onclick: () => { ui.range = n; ctx.rerender(); },
          }, `${n}일`)))),

      h('div', { class: 'kpi-grid', style: { marginBottom: '14px' } },
        deltas.map(({ def, delta }) => metricCard(def, delta, from, asOf))),

      deltaNote(tracked, from, asOf),

      sectionTitle('게시물별 성과', `게시물 ${posts.length}개 · 누적 스냅샷 차이 기준`),
      posts.length ? postTable(posts, ws, from, asOf, ctx) : emptyState('게시물이 없습니다', '이 채널에 추적 중인 게시물이 아직 없습니다.'),

      sectionTitle('연결된 기획', '이 채널의 제작 카드'),
      linkedItems(ws, channel?.id, ctx),

      h('div', { class: 'callout info', style: { marginTop: '16px' } },
        h('span', { class: 'co-body' },
          '일별 이력·공유·저장수는 1단계 가짜 데이터 기준입니다. 실제 연동(2단계)에서는 YouTube Analytics 승인 없이는 기간별 정확한 값이 나오지 않아 ‘미확인’으로 남습니다.'))
    )
  );
}

function metricCard(def, delta, from, to) {
  const unknown = delta.value == null;
  const unknownLabel = delta.unsupported ? '미지원' : '미확인';
  const foot = unknown
    ? (delta.unsupported
      ? '이 지표는 연동에서 제공되지 않습니다'
      : delta.fromMissing
        ? '기준이 될 관측이 없습니다'
        : delta.unavailable.length
          ? '가져온 값에 이 지표가 없습니다'
          : delta.tracked
            ? `${delta.tracked}개 게시물만 추적`
            : '값이 있는 게시물이 없습니다')
    : `${ymdLabel(from)} → ${ymdLabel(to)} · 추적 ${delta.tracked}/${delta.eligible + delta.later}개`;
  return h('div', { class: 'metric-card' },
    h('div', { class: 'metric-label' }, def.label,
      def.key === 'saves' && delta.unsupported ? h('span', { class: 'badge badge-ghost' }, '미지원') : null),
    h('div', { class: `metric-value ${unknown ? 'is-unknown' : ''}` }, unknown ? unknownLabel : signed(delta.value)),
    h('div', { class: 'metric-foot' }, foot));
}

function deltaNote(delta, from, to) {
  const parts = [];
  if (delta.later) parts.push(`기준일(${ymdLabel(from)}) 이후 게시물 ${delta.later}개는 변화량에서 제외`);
  if (delta.missing.length) parts.push(`끝점이 없는 게시물 ${delta.missing.length}개는 ‘미확인’`);
  if (delta.unavailable.length) parts.push(`값이 제공되지 않는 게시물 ${delta.unavailable.length}개 포함`);
  if (!parts.length) return null;
  return h('div', { class: 'callout', style: { marginBottom: '4px' } },
    h('span', { class: 'co-body' },
      `${ymdLabel(from)} → ${ymdLabel(to)} 계산 규칙: `, parts.join(' · '),
      ' — 확인된 0은 0으로, 누락은 0이 아니라 ‘미확인’으로 표시합니다.'));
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

function postTable(posts, ws, from, asOf, ctx) {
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
      h('td', {}, h('div', { style: { fontWeight: '650' }, text: post.title }), h('div', { class: 'card-sub', text: ymdOf(post.publishedAt) || '' })),
      h('td', {}, formatBadge(post.format)),
      h('td', { class: 'num' }, valueOrUnknown(lastValues.views)),
      h('td', { class: 'num' }, valueOrUnknown(lastValues.likes)),
      h('td', { class: 'num' }, valueOrUnknown(lastValues.comments)),
      h('td', { class: 'num' }, savesUnsupported ? h('span', { class: 'cell-unknown' }, '미지원') : valueOrUnknown(lastValues.saves)),
      h('td', { class: 'num' }, unknownDelta ? h('span', { class: 'cell-unknown' }, '미확인') : h('span', { style: { fontWeight: '650', color: meta.delta >= 0 ? 'var(--ok)' : 'var(--danger)' } }, signed(meta.delta))),
      h('td', {}, sparkline(meta.series.views)));
  }));

  const cards = h('div', { class: 'list-cards' }, posts.map((post) => {
    const meta = postMeta(ws, post, from, asOf);
    const lastValues = lastSnapshotFor(ws.metricSnapshots, post.id)?.values || {};
    return h('button', { class: 'mini-row', type: 'button', onclick: () => openPost(post, ws, ctx) },
      h('div', {},
        h('div', { class: 'mini-title', text: post.title }),
        h('div', { class: 'mini-sub', text: `${ymdOf(post.publishedAt)} · ${post.format && post.format.toUpperCase()}` })),
      h('div', { style: { textAlign: 'right' } }, sparkline(meta.series.views)),
      h('div', { class: 'mini-metrics' },
        h('span', {}, '조회 ', h('b', {}, valueOrUnknown(lastValues.views))),
        h('span', {}, '좋아요 ', h('b', {}, valueOrUnknown(lastValues.likes))),
        h('span', {}, '댓글 ', h('b', {}, valueOrUnknown(lastValues.comments))),
        h('span', {}, `변화 ${ui.range}일 `, h('b', {}, meta.delta == null ? '미확인' : signed(meta.delta)))));
  }));

  return h('div', {},
    h('div', { class: 'table-wrap' }, h('table', { class: 'data' },
      h('caption', { text: '행을 누르면 게시물 상세가 열립니다. 값은 마지막으로 확인된 누적값입니다.' }),
      head, body)),
    cards);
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
    h('td', { class: 'num' }, valueOrUnknown(s.values?.comments)),
    h('td', { class: 'num' }, evidenceOf(ws, s.evidenceByMetric?.saves) === 'UNSUPPORTED' ? h('span', { class: 'cell-unknown' }, '미지원') : valueOrUnknown(s.values?.saves)),
    h('td', {}, evidenceLabel(ws, s.evidenceByMetric?.views))));

  openDrawer(post.title,
    h('div', { class: 'row' },
      formatBadge(post.format),
      badge(ymdOf(post.publishedAt) || '발행일 미상', 'ghost'),
      post.externalId ? badge(`외부 ID ${post.externalId}`, 'ghost') : null),
    h('div', { class: 'card-sub' }, 'URL: ', post.url || '—'),
    h('table', { class: 'data', style: { minWidth: '0' } },
      h('thead', {}, h('tr', {},
        h('th', {}, '기준일'), h('th', { class: 'num' }, '조회'), h('th', { class: 'num' }, '좋아요'),
        h('th', { class: 'num' }, '댓글'), h('th', { class: 'num' }, '저장'), h('th', {}, '출처'))),
      h('tbody', {}, rows)),
    h('div', { class: 'callout info' },
      h('span', { class: 'co-body' }, '누적값 스냅샷입니다. 두 기준일의 같은 지표·정의 차이만 변화량으로 셉니다. 저장수는 인스타 연동 전까지 ‘미확인’, 유튜브는 ‘미지원’입니다.')),
    h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { go('#/pipeline'); } }, '연결된 기획 보기'));
}

function evidenceOf(ws, evidenceId) {
  return ws.evidence?.[evidenceId]?.reason || null;
}

function evidenceLabel(ws, evidenceId) {
  const ev = ws.evidence?.[evidenceId];
  if (!ev) return h('span', { class: 'cell-unknown' }, '출처 없음');
  const tone = ev.status === '확인' ? 'ok' : ev.status === '미확인' ? 'warn' : 'ghost';
  return badge(`${ev.status} · ${ev.origin}`, tone);
}
