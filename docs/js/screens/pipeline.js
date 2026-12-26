import { h, mount } from '../ui/dom.js';
import { ymdOf, ymdLabel, dateTimeLabel, todayYmd } from '../ui/format.js';
import {
  badge, callout, emptyState, field, sectionTitle, formatBadge, STAGE_LABEL, STAGE_ORDER, channelName, channelColor, channelSelect,
} from '../ui/bits.js';
import { openDrawer, toast, closeDrawer } from '../ui/toast.js';
import { nextId, nowIso } from '../domain/merge.js';

import { filterItemsByChannel } from '../domain/workspace.js';

let ui = { channelFilter: 'all', view: 'calendar', month: null, selected: null };

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export function renderPipeline(root, ctx) {
  const ws = ctx.store.workspace;
  const items = filterItemsByChannel(ws.contentItems || [], ui.channelFilter);
  const dated = items.filter((i) => i.scheduledAt);
  if (!ui.month) {
    const seed = dated.map((i) => ymdOf(i.scheduledAt)).sort().at(-1) || todayYmd();
    ui.month = seed.slice(0, 7);
    ui.selected = seed;
  }

  const brokenItems = items.filter((i) => hasBrokenRefs(i, ws));

  mount(root,
    h('div', { class: 'screen' },
      h('div', { class: 'screen-head' },
        h('h1', { text: '캘린더 · 제작' }),
        h('div', { class: 'head-actions' },
          h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openNewItem(ctx) }, '새 카드'))),

      h('div', { class: 'toolbar' },
        h('div', { class: 'seg', role: 'group', 'aria-label': '보기 방식' },
          h('button', { type: 'button', 'aria-pressed': String(ui.view === 'calendar'), onclick: () => { ui.view = 'calendar'; ctx.rerender(); } }, '달력'),
          h('button', { type: 'button', 'aria-pressed': String(ui.view === 'kanban'), onclick: () => { ui.view = 'kanban'; ctx.rerender(); } }, '칸반')),
        h('div', { class: 'chip-wrap', role: 'group', 'aria-label': '채널 필터' },
          [{ id: 'all', label: '전체' }, ...ws.channels].map((c) =>
            h('button', {
              class: 'chip', type: 'button', 'aria-pressed': String(ui.channelFilter === c.id),
              title: c.handle, onclick: () => { ui.channelFilter = c.id; ctx.rerender(); },
            }, c.id === 'all' ? null : h('span', { class: 'dot', style: { background: channelColor(c.id) } }), c.label))),
        h('span', { class: 'spacer' }),
        h('span', { class: 'note-line', text: `카드 ${items.length}개 · 발행은 확인한 링크·시각만 기록` })),

      !items.length && ui.channelFilter !== 'all'
        ? h('p', { class: 'note-line' }, '이 채널에는 아직 카드가 없습니다. 새 카드를 만들거나 전체를 선택하세요.') : null,
      ui.view === 'calendar' ? calendarView(items, ctx) : kanbanView(items, ctx),

      brokenItems.length ? reviewList(brokenItems, ws) : null
    )
  );
}

function reviewList(brokenItems, ws) {
  return h('div', { style: { marginTop: '18px' } },
    sectionTitle('검토 목록', `파일 누락·깨진 참조 ${brokenItems.length}건`),
    h('div', { class: 'stack' },
      brokenItems.map((item) => h('div', { class: 'callout danger' },
        h('span', { class: 'co-body', text: `${item.title} — ${describeBroken(item, ws)}` })))));
}

function hasBrokenRefs(item, ws) {
  return (item.assetIds || []).some((id) => !(ws.assets || []).some((a) => a.id === id));
}

function describeBroken(item, ws) {
  const missing = (item.assetIds || []).filter((id) => !(ws.assets || []).some((a) => a.id === id));
  if (missing.length) return `완성 파일 참조 ${missing.join(', ')} 를 찾을 수 없습니다.`;
  return '완성 파일이 연결되지 않았습니다.';
}

/* ── 달력 ───────────────────────────── */
function calendarView(items, ctx) {
  const [year, month] = ui.month.split('-').map(Number);
  const first = new Date(Date.UTC(year, month - 1, 1));
  const startOffset = first.getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = [];
  for (let i = 0; i < startOffset; i += 1) cells.push({ out: true, ymd: null });
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push({ out: false, ymd: `${ui.month}-${String(d).padStart(2, '0')}`, day: d });
  }
  while (cells.length % 7) cells.push({ out: true, ymd: null });

  const byDay = new Map();
  for (const item of items) {
    const ymd = ymdOf(item.scheduledAt);
    if (!ymd) continue;
    if (!byDay.has(ymd)) byDay.set(ymd, []);
    byDay.get(ymd).push(item);
  }

  const selectedItems = (byDay.get(ui.selected) || []).sort((a, b) => (a.title || '').localeCompare(b.title || ''));

  return h('div', { class: 'screen-two-col' },
    h('div', { class: 'card' },
      h('div', { class: 'cal-head' },
        h('button', { class: 'btn btn-sm', type: 'button', 'aria-label': '이전 달', onclick: () => shiftMonth(-1, ctx) }, '‹'),
        h('div', { class: 'cal-title', text: `${year}년 ${month}월` }),
        h('button', { class: 'btn btn-sm', type: 'button', 'aria-label': '다음 달', onclick: () => shiftMonth(1, ctx) }, '›')),
      h('div', { class: 'cal-grid', role: 'grid', 'aria-label': `${month}월 달력` },
        WEEKDAYS.map((w, i) => h('div', { class: `cal-dow ${i === 0 ? 'sun' : ''}`.trim(), text: w })),
        cells.map((cell) => {
          if (cell.out) return h('div', { class: 'cal-day is-out', 'aria-hidden': 'true' });
          const events = byDay.get(cell.ymd) || [];
          return h('button', {
            class: `cal-day ${cell.ymd === todayYmd() ? 'is-today' : ''}`.trim(),
            type: 'button',
            'aria-pressed': String(ui.selected === cell.ymd),
            'aria-label': `${cell.day}일, 카드 ${events.length}개 ${events.map((i) => channelName(ctx.store.workspace, i.channelId)).join(', ')}`,
            onclick: () => { ui.selected = cell.ymd; ctx.rerender(); },
          },
          events.length ? h('span', { class: 'cal-count', text: String(events.length) }) : null,
          h('span', { class: 'cal-num', text: String(cell.day) }),
          h('span', { class: 'cal-events' }, events.slice(0, 4).map((item) =>
            h('span', { class: 'ev-dot', title: channelName(ctx.store.workspace, item.channelId),
              style: { background: channelColor(item.channelId) } }))));
        }))),

    h('div', { class: 'stack' },
      h('div', { class: 'card' },
        h('div', { class: 'card-head' },
          h('h2', { text: `${ymdLabel(ui.selected)} 일정` }),
          badge(`${selectedItems.length}건`, 'gold')),
        selectedItems.length
          ? h('div', { class: 'stack' }, selectedItems.map((item) => itemRow(item, ctx.store.workspace, ctx)))
          : emptyState('이 날은 일정이 없습니다', '카드를 눌러 예정일을 옮기거나 새 카드를 만드세요.',
            h('button', { class: 'btn btn-sm btn-gold', type: 'button', onclick: () => openNewItem(ctx, ui.selected) }, '이 날 새 카드'))),
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', { text: '단계별 현황' })),
        h('div', { class: 'stage-counts' }, STAGE_ORDER.map((stage) => {
          const count = items.filter((i) => i.stage === stage).length;
          return h('span', {}, STAGE_LABEL[stage], h('b', { text: String(count) }));
        })))));
}

function shiftMonth(delta, ctx) {
  const [year, month] = ui.month.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  ui.month = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  ctx.rerender();
}

function itemRow(item, ws, ctx) {
  return h('button', {
    class: 'kcard', style: { borderLeft: `3px solid ${channelColor(item.channelId)}` }, type: 'button', onclick: () => openItem(item.id, ctx),
  },
  h('div', { class: 'kcard-title', text: item.title }),
  h('div', { class: 'kcard-meta' },
    formatBadge(item.format),
    h('span', {}, channelName(ws, item.channelId)),
    h('span', {}, STAGE_LABEL[item.stage] || item.stage),
    h('span', {}, ymdOf(item.scheduledAt) || '일정 없음')),
  (item.blocker || hasBrokenRefs(item, ws)) ? h('div', { class: 'kcard-flags' },
    item.blocker ? badge(`차단: ${item.blocker}`, 'warn') : null,
    hasBrokenRefs(item, ws) ? badge('파일 누락', 'danger') : null) : null);
}

/* ── 칸반 ───────────────────────────── */
function kanbanView(items, ctx) {
  return h('div', { class: 'kanban' }, STAGE_ORDER.map((stage) => {
    const colItems = items.filter((i) => i.stage === stage);
    return h('section', { class: 'kanban-col', 'aria-label': STAGE_LABEL[stage] },
      h('header', {},
        h('span', { text: STAGE_LABEL[stage] }),
        h('span', { class: 'count', text: String(colItems.length) })),
      h('div', { class: 'kanban-cards' },
        colItems.length
          ? colItems.map((item) => h('button', {
            class: 'kcard', style: { borderLeft: `3px solid ${channelColor(item.channelId)}` }, type: 'button', onclick: () => openItem(item.id, ctx),
          },
          h('div', { class: 'kcard-title', text: item.title }),
          h('div', { class: 'kcard-meta' },
            formatBadge(item.format),
            h('span', {}, channelName(ctx.store.workspace, item.channelId)),
            h('span', {}, ymdOf(item.scheduledAt) || '일정 없음')),
          h('div', { class: 'kcard-flags' },
            item.blocker ? badge('차단', 'warn') : null,
            hasBrokenRefs(item, ctx.store.workspace) ? badge('파일 누락', 'danger') : null,
            (item.taskIds || []).length ? badge(`협업 ${item.taskIds.length}`, 'ghost') : null)))
          : h('div', { class: 'card-sub', style: { padding: '6px 4px' } }, '카드 없음')));
  }));
}

/* ── 카드 상세 ───────────────────────── */
function openItem(itemId, ctx) {
  const item = ctx.store.item(itemId);
  if (!item) return;
  const ws = ctx.store.workspace;
  const assets = (item.assetIds || []).map((id) => (ws.assets || []).find((a) => a.id === id)).filter(Boolean);
  const refs = (item.referenceIds || []).map((id) => (ws.references || []).find((r) => r.id === id)).filter(Boolean);
  const tasks = (item.taskIds || []).map((id) => (ws.handoffs || []).find((t) => t.id === id)).filter(Boolean);

  const channel = channelSelect(ws, 'item-channel', item.channelId);
  const stageSelect = h('select', { id: 'item-stage' },
    STAGE_ORDER.map((s) => h('option', { value: s, selected: item.stage === s }, STAGE_LABEL[s])));
  const ownerSelect = h('select', { id: 'item-owner' },
    [['role_manager', '담당(관리)'], ['role_editor', '편집 담당'], ['role_writer', '작성 담당']].map(([v, l]) =>
      h('option', { value: v, selected: item.ownerId === v }, l)));
  const dateInput = h('input', { id: 'item-date', type: 'date', value: ymdOf(item.scheduledAt) || '' });
  const blockerInput = h('input', { id: 'item-blocker', type: 'text', value: item.blocker || '', placeholder: '차단 사유 (없으면 비움)' });
  const linkInput = h('input', { id: 'item-link', type: 'url', value: '', placeholder: 'https:// 게시 링크 (확인한 경우만)' });
  const publishedInput = h('input', { id: 'item-published', type: 'datetime-local', value: '' });

  openDrawer(item.title,
    h('div', { class: 'row' },
      formatBadge(item.format),
      badge(channelName(ws, item.channelId), 'ghost'),
      badge(`revision ${item.revision}`, 'ghost'),
      item.postId ? badge(`게시물 연결 ${item.postId}`, 'ok') : null),

    h('div', { class: 'form-grid' },
      field('채널', channel),
      field('단계', stageSelect),
      field('담당', ownerSelect),
      field('예정일 (내부 일정)', dateInput),
      field('차단 사유', blockerInput)),

    h('div', { class: 'row' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
        const current = ctx.store.item(itemId);
        const res = await ctx.store.edit('contentItems', itemId, {
          channelId: channel.value,
          stage: stageSelect.value,
          ownerId: ownerSelect.value,
          scheduledAt: dateInput.value ? `${dateInput.value}T00:00:00Z` : null,
          blocker: blockerInput.value.trim() || null,
        }, current.revision);
        if (res.status === 'conflict') {
          toast('다른 곳에서 먼저 바뀌어 저장을 거부했습니다.', 'warn');
          return;
        }
        toast('카드를 저장했습니다.', 'ok');
        closeDrawer();
      } }, '저장'),
      h('button', { class: 'btn', type: 'button', onclick: () => { closeDrawer(); openRequestTask(itemId, ctx); } }, 'AI 협업 요청'),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => closeDrawer() }, '닫기')),

    sectionTitle('레퍼런스', `${refs.length}개`),
    refs.length ? h('div', { class: 'stack' }, refs.map((ref) => h('div', { class: 'ref-hook', style: { fontSize: '12.5px' } },
      `“${ref.hook?.first3sText || ref.accountLabel}”`))) : h('div', { class: 'card-sub' }, '연결된 레퍼런스 없음'),

    sectionTitle('완성 파일', `${assets.length}개`),
    assets.length
      ? h('div', { class: 'stack' }, assets.map((asset) => h('div', { class: 'slot' },
        h('div', { class: 'slot-name' },
          h('strong', {}, asset.title),
          h('span', {}, `${asset.kind} · ${asset.mimeType}${asset.durationMs ? ` · ${Math.round(asset.durationMs / 1000)}초` : ''}`)),
        badge(`접근 ${asset.access}`, 'ghost'))))
      : callout('완성 파일 참조가 없습니다. 파일은 참조만 저장합니다(바이너리 업로드 없음).', 'danger'),

    sectionTitle('발행 기록', '예약과 분리'),
    h('div', { class: 'note-line', text: '플랫폼에서 직접 올린 뒤, 확인한 게시 링크와 시각을 입력해야 기록됩니다. 이 앱은 발행을 실행하지 않습니다.' }),
    h('div', { class: 'form-grid' },
      field('게시 링크', linkInput),
      field('게시 시각', publishedInput)),
    h('div', { class: 'row' },
      h('button', { class: 'btn btn-sm', type: 'button', onclick: async () => {
        if (!linkInput.value.trim() || !/^https:\/\//i.test(linkInput.value.trim())) {
          toast('확인한 게시 링크(https)를 입력해야 기록할 수 있습니다.', 'warn');
          return;
        }
        if (!publishedInput.value) {
          toast('게시 시각을 입력하세요.', 'warn');
          return;
        }
        const current = ctx.store.item(itemId);
        await ctx.store.edit('contentItems', itemId, {
          stage: 'published',
          publishedAt: new Date(publishedInput.value).toISOString(),
          postId: current.postId || null,
        }, current.revision);
        toast('발행 기록을 저장했습니다. (외부 발행 실행 없음)', 'ok');
        closeDrawer();
      } }, '발행 기록 저장')),

    tasks.length ? sectionTitle('협업 작업', `${tasks.length}건`) : null,
    tasks.length ? h('div', { class: 'stack' }, tasks.map((t) => h('div', { class: 'handoff-card' },
      h('div', { class: 'h-top' }, badge(t.kind, 'ghost'), badge(t.status, t.status === 'approved' ? 'ok' : t.status === 'conflict' ? 'danger' : 'warn')),
      h('div', { class: 'h-title', text: t.output?.title || t.output?.draftText || '초안 없음' })))) : null,

    h('div', { class: 'card-sub internal-only', style: { marginTop: '8px' } },
      `카드 ID ${item.id} · 갱신 ${dateTimeLabel(item.updatedAt)} · 내부 메모는 발표 모드에서 숨겨집니다.`));
}

function openNewItem(ctx, defaultDate = '') {
  const ws = ctx.store.workspace;
  const title = h('input', { id: 'new-title', type: 'text', placeholder: '예: 12월 4주 카드뉴스 — 공실' });
  const channel = channelSelect(ws, 'new-channel', ui.channelFilter);
  const format = h('select', { id: 'new-format' },
    Object.entries({ carousel: '카드뉴스', reel: '릴스', short: '쇼츠', video: '롱폼', brief_pdf: '브리핑 PDF' }).map(([v, l]) => h('option', { value: v }, l)));
  const date = h('input', { id: 'new-date', type: 'date', value: defaultDate || '' });
  const owner = h('select', { id: 'new-owner' },
    [['role_manager', '담당(관리)'], ['role_editor', '편집 담당'], ['role_writer', '작성 담당']].map(([v, l]) => h('option', { value: v }, l)));
  const refs = h('select', { id: 'new-ref' },
    h('option', { value: '' }, '연결 안 함'),
    (ws.references || []).map((r) => h('option', { value: r.id }, r.hook?.first3sText || r.accountLabel || r.id)));

  openDrawer('새 제작 카드',
    field('제목', title),
    h('div', { class: 'form-grid' },
      field('채널', channel),
      field('포맷', format),
      field('예정일', date),
      field('담당', owner)),
    field('레퍼런스', refs),
    h('div', { class: 'row' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
        if (!title.value.trim()) { toast('제목을 입력하세요.', 'warn'); return; }
        const id = nextId('item', ws.contentItems);
        await ctx.store.insert('contentItems', {
          id,
          channelId: channel.value,
          format: format.value,
          title: title.value.trim(),
          stage: 'idea',
          ownerId: owner.value,
          scheduledAt: date.value ? `${date.value}T00:00:00Z` : null,
          publishedAt: null,
          postId: null,
          referenceIds: refs.value ? [refs.value] : [],
          assetIds: [],
          taskIds: [],
          evidenceRef: 'e_plan',
        });
        toast('카드를 만들었습니다.', 'ok');
        closeDrawer();
      } }, '만들기'),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => closeDrawer() }, '취소')));
}

function openRequestTask(itemId, ctx) {
  const ws = ctx.store.workspace;
  const item = ctx.store.item(itemId);
  const kind = h('select', { id: 'req-kind' },
    [['research', '리서치 (우동이)'], ['copy_draft', '카피·대본 (동동이)'], ['implementation', '구현 요청 (코덱스)']]
      .map(([v, l]) => h('option', { value: v }, l)));
  const note = h('textarea', { id: 'req-note', rows: '3', placeholder: '요청 내용' });

  openDrawer('AI 협업 요청',
    h('div', { class: 'card-sub' }, `카드: ${item.title} · baseRevision ${item.revision}`),
    field('종류', kind),
    field('요청 메모', note),
    h('div', { class: 'note-line', text: 'AI는 초안만 씁니다. 승인과 게시는 분리되어 있고, 승인해도 발행은 실행되지 않습니다.' }),
    h('div', { class: 'row' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
        const id = nextId('task', ws.handoffs);
        const from = kind.value === 'research' ? '우동이' : kind.value === 'implementation' ? '코덱스' : '동동이';
        await ctx.store.insert('handoffs', {
          id,
          itemId,
          kind: kind.value,
          from,
          to: '담당 검토',
          status: 'requested',
          inputRefs: item.referenceIds || [],
          baseItemRevision: item.revision,
          output: note.value.trim() ? { draftText: note.value.trim(), notes: '요청 메모' } : null,
          approval: null,
          evidenceRef: 'e_plan',
        });
        const current = ctx.store.item(itemId);
        await ctx.store.edit('contentItems', itemId, { taskIds: [...(current.taskIds || []), id] }, current.revision);
        toast('협업 요청을 만들었습니다.', 'ok');
        closeDrawer();
      } }, '요청 만들기'),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => closeDrawer() }, '취소')));
}
