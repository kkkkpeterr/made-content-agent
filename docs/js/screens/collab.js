import { h, mount } from '../ui/dom.js';
import { dateTimeLabel } from '../ui/format.js';
import { badge, callout, emptyState, sectionTitle, STATUS_LABEL, KIND_LABEL, channelName } from '../ui/bits.js';
import { openDrawer, toast, closeDrawer } from '../ui/toast.js';
import { nowIso, nextId } from '../domain/merge.js';
import { go } from '../router.js';

let ui = { filter: 'all' };

const FILTERS = [
  { id: 'all', label: '전체' },
  { id: 'awaiting_review', label: '검토 대기' },
  { id: 'conflict', label: '충돌' },
  { id: 'approved', label: '승인' },
];

export function renderCollab(root, ctx) {
  const ws = ctx.store.workspace;
  const handoffs = [...(ws.handoffs || [])].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const itemOf = (t) => (ws.contentItems || []).find((i) => i.id === t.itemId) || null;
  const isConflict = (t) => {
    const item = itemOf(t);
    return t.status === 'conflict' || (item && Number(t.baseItemRevision) !== Number(item.revision));
  };

  const filtered = handoffs.filter((t) => {
    if (ui.filter === 'all') return true;
    if (ui.filter === 'conflict') return isConflict(t);
    return t.status === ui.filter;
  });

  const queues = [
    { id: 'research', label: '1. 우동이 · 리서치', items: handoffs.filter((t) => t.kind === 'research') },
    { id: 'copy', label: '2. 동동이 · 카피·대본', items: handoffs.filter((t) => t.kind === 'copy_draft') },
    { id: 'impl', label: '3. 코덱스 · 구현 요청', items: handoffs.filter((t) => t.kind === 'implementation') },
    { id: 'review', label: '4. 담당 검토 · 승인', items: handoffs.filter((t) => t.status === 'awaiting_review' || t.status === 'conflict') },
  ];

  mount(root,
    h('div', { class: 'screen' },
      h('div', { class: 'screen-head' },
        h('div', { style: { flex: '1 1 240px' } },
          h('div', { class: 'eyebrow', text: 'HANDOFF' }),
          h('h1', { text: 'AI 협업' })),
        h('div', { class: 'head-actions' },
          badge(`충돌 ${handoffs.filter(isConflict).length}건`, handoffs.some(isConflict) ? 'danger' : 'ghost'))),

      h('div', { class: 'kpi-grid', style: { marginBottom: '14px' } },
        queues.slice(0, 4).map((q) => h('div', { class: 'metric-card' },
          h('div', { class: 'metric-label', text: q.label }),
          h('div', { class: 'metric-value' }, String(q.items.length)),
          h('div', { class: 'metric-foot' }, q.items.length ? `${q.items.filter((t) => t.status === 'awaiting_review').length}건 검토 대기` : '대기 없음')))),

      h('div', { class: 'row', style: { marginBottom: '12px' } },
        FILTERS.map((f) => h('button', {
          class: 'chip', type: 'button', 'aria-pressed': String(ui.filter === f.id),
          onclick: () => { ui.filter = f.id; ctx.rerender(); },
        }, f.label))),

      filtered.length
        ? h('div', { class: 'queue' }, filtered.map((t) => handoffCard(t, ctx, itemOf(t), isConflict(t))))
        : emptyState('대기열이 비었습니다', '카드 상세에서 ‘AI 협업 요청’을 눌러 새 요청을 만들 수 있습니다.',
          h('button', { class: 'btn btn-gold', type: 'button', onclick: () => go('#/pipeline') }, '캘린더·제작으로 이동')),

      sectionTitle('쓰기 권한 분리', '누가 무엇을 쓸 수 있는지'),
      h('div', { class: 'card card-flat' },
        h('ul', { style: { display: 'grid', gap: '6px', fontSize: '13px', color: 'var(--muted)' } },
          h('li', {}, h('b', { style: { color: 'var(--navy)' } }, '우동이'), ' — imports/udong-* (레퍼런스·가져온 지표·일정 원본)'),
          h('li', {}, h('b', { style: { color: 'var(--navy)' } }, '동동이'), ' — handoff/copy-* 초안만. 원본 지표·발행 시각 수정 불가'),
          h('li', {}, h('b', { style: { color: 'var(--navy)' } }, '코덱스'), ' — 코드·fixture·검증 파일만. 실데이터 커밋 금지'),
          h('li', {}, h('b', { style: { color: 'var(--navy)' } }, '운영자'), ' — 승인·단계·자산 연결. 게시 실행은 별도 승인'))),

      h('div', { class: 'callout', style: { marginTop: '16px' } },
        h('span', { class: 'co-body' },
          '승인과 게시는 분리되어 있습니다. 여기서 승인해도 플랫폼에는 아무것도 올라가지 않습니다. 이 데모의 외부 호출은 0건입니다.')))
  );
}

function handoffCard(t, ctx, item, conflict) {
  const diff = conflict && item ? buildHandoffDiff(t, item) : [];
  return h('article', { class: `handoff-card ${conflict ? 'is-conflict' : ''}`.trim() },
    h('div', { class: 'h-top' },
      h('span', { class: 'h-id mono', text: t.id }),
      badge(KIND_LABEL[t.kind] || t.kind, 'ghost'),
      badge(STATUS_LABEL[t.status] || t.status, t.status === 'approved' ? 'ok' : t.status === 'conflict' ? 'danger' : 'warn'),
      conflict ? badge('revision 충돌', 'danger') : null,
      h('span', { class: 'h-flow', text: `${t.from} → ${t.to}` })),
    h('div', { class: 'h-title', text: item ? item.title : '(삭제된 카드 참조)' }),
    h('div', { class: 'card-sub' },
      `카드 revision ${item ? item.revision : '—'} · 요청 기준 revision ${t.baseItemRevision} · ${channelName(ctx.store.workspace, item?.channelId)} · ${dateTimeLabel(t.updatedAt)}`),

    t.output
      ? h('div', { class: 'draft-box' },
        t.output.title ? h('div', { style: { fontWeight: '700', marginBottom: '4px' } }, t.output.title) : null,
        t.output.draftText || '', t.output.notes ? h('div', { class: 'card-sub', style: { marginTop: '6px' } }, `비고: ${t.output.notes}`) : null)
      : h('div', { class: 'card-sub' }, '아직 초안이 없습니다.'),

    conflict ? h('div', {},
      h('div', { class: 'callout danger', style: { marginBottom: '8px' } },
        h('span', { class: 'co-body' }, '요청을 만든 뒤 카드가 바뀌었습니다. 그대로 덮어쓰지 않고 차이를 보여줍니다.')),
      h('table', { class: 'diff-table' },
        h('thead', {}, h('tr', {}, h('th', {}, '항목'), h('th', {}, '초안'), h('th', {}, '지금 카드'))),
        h('tbody', {}, diff.map((d) => h('tr', {},
          h('td', {}, d.label),
          h('td', { class: 'diff-from' }, d.incoming),
          h('td', { class: 'diff-to' }, d.current))))),
      h('div', { class: 'row', style: { marginTop: '8px' } },
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => resolve(t, 'keep', ctx) }, '내 값 유지'),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => resolve(t, 'take', ctx) }, '가져온 값으로 교체'),
        h('button', { class: 'btn btn-sm btn-gold', type: 'button', onclick: () => resolve(t, 'copy', ctx) }, '새 복사본')))
      : h('div', { class: 'row' },
        t.status === 'approved'
          ? badge(`승인 ${t.approval?.approver || ''} · ${dateTimeLabel(t.approval?.at)}`, 'ok')
          : h('button', { class: 'btn btn-sm btn-primary', type: 'button', disabled: !t.output, onclick: () => approve(t, ctx) }, '승인'),
        t.status !== 'approved' && t.status !== 'rejected'
          ? h('button', { class: 'btn btn-sm', type: 'button', disabled: !t.output, onclick: () => applyDraft(t, ctx) }, '카드에 적용')
          : null,
        t.status !== 'approved' && t.status !== 'rejected'
          ? h('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => reject(t, ctx) }, '반려')
          : null,
        h('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => go('#/pipeline') }, '카드 열기')));
}

function buildHandoffDiff(t, item) {
  const rows = [];
  const incomingTitle = t.output?.title;
  if (incomingTitle && incomingTitle !== item.title) {
    rows.push({ label: '제목', incoming: incomingTitle, current: item.title });
  }
  if (t.output?.notes && t.output.notes !== item.blocker) {
    rows.push({ label: '비고/차단', incoming: t.output.notes, current: item.blocker || '—' });
  }
  if (!rows.length) rows.push({ label: '카드 revision', incoming: `요청 기준 ${t.baseItemRevision}`, current: `지금 ${item.revision}` });
  return rows;
}

async function approve(t, ctx) {
  const current = ctx.store.handoff(t.id);
  const res = await ctx.store.edit('handoffs', t.id, {
    status: 'approved',
    approval: { approver: '영운', at: nowIso() },
  }, current.revision);
  if (res.status === 'conflict') { toast('작업이 먼저 바뀌어 승인하지 못했습니다.', 'warn'); return; }
  toast('승인했습니다. 게시는 실행되지 않습니다.', 'ok');
}

async function reject(t, ctx) {
  const current = ctx.store.handoff(t.id);
  await ctx.store.edit('handoffs', t.id, { status: 'rejected' }, current.revision);
  toast('반려했습니다.');
}

async function applyDraft(t, ctx) {
  const item = ctx.store.item(t.itemId);
  if (!item) { toast('카드를 찾을 수 없습니다.', 'warn'); return; }
  const patch = {};
  if (t.output?.title) patch.title = t.output.title;
  const res = await ctx.store.edit('contentItems', t.itemId, patch, item.revision);
  if (res.status === 'conflict') { toast('카드 revision이 달라 적용하지 못했습니다.', 'warn'); return; }
  toast('초안을 카드에 적용했습니다.', 'ok');
}

async function resolve(t, choice, ctx) {
  const item = ctx.store.item(t.itemId);
  if (!item) { toast('카드를 찾을 수 없습니다.', 'warn'); return; }
  if (choice === 'keep') {
    // 내 값(지금 카드) 유지, revision만 올리고 작업은 반려 처리
    const res = await ctx.store.edit('contentItems', t.itemId, {}, item.revision);
    if (res.status === 'ok') {
      const h0 = ctx.store.handoff(t.id);
      await ctx.store.edit('handoffs', t.id, { status: 'rejected' }, h0.revision);
      toast('내 값을 유지했습니다. 작업은 반려 처리됩니다.');
    }
    return;
  }
  if (choice === 'take') {
    const patch = {};
    if (t.output?.title) patch.title = t.output.title;
    const res = await ctx.store.edit('contentItems', t.itemId, patch, item.revision);
    if (res.status === 'ok') {
      const h0 = ctx.store.handoff(t.id);
      await ctx.store.edit('handoffs', t.id, {
        status: 'approved', approval: { approver: '영운', at: nowIso() }, baseItemRevision: res.entity.revision,
      }, h0.revision);
      toast('가져온 값으로 교체했습니다.', 'ok');
    }
    return;
  }
  if (choice === 'copy') {
    const ws = ctx.store.workspace;
    const id = nextId('item', ws.contentItems);
    await ctx.store.insert('contentItems', {
      id,
      channelId: item.channelId,
      format: item.format,
      title: `${t.output?.title || item.title} (복사본)`,
      stage: 'idea',
      ownerId: item.ownerId,
      scheduledAt: null,
      publishedAt: null,
      postId: null,
      referenceIds: [...(item.referenceIds || [])],
      assetIds: [],
      taskIds: [],
      evidenceRef: 'e_plan',
    });
    const h0 = ctx.store.handoff(t.id);
    if (h0) {
      await ctx.store.edit('handoffs', t.id, {
        status: 'approved', approval: { approver: '영운', at: nowIso(), note: '새 복사본으로 분리' },
      }, h0.revision);
    }
    toast('새 복사본 카드를 만들었습니다.', 'ok');
  }
}
