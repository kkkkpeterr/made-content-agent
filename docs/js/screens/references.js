import { h, mount, formatNumber } from '../ui/dom.js';
import { dateLabel, ymdOf } from '../ui/format.js';
import { badge, callout, emptyState, field, REUSE_LABEL, PLATFORM_LABEL } from '../ui/bits.js';
import { openDrawer, toast, closeDrawer } from '../ui/toast.js';
import { findDuplicate, normalizeUrl, mergeReference, referenceKey } from '../domain/normalize.js';
import { nextId } from '../domain/merge.js';
import { UDONG_SOURCE, UDONG_SOURCE_LABEL } from '../domain/udong.js';
import { go } from '../router.js';

let ui = { platform: 'all', tag: 'all', reuse: 'all', q: '' };

export function renderReferences(root, ctx) {
  const ws = ctx.store.workspace;
  const refs = ws.references || [];
  const tags = [...new Set(refs.flatMap((r) => r.tags || []))].sort();
  const filtered = refs.filter((r) => {
    if (ui.platform !== 'all' && r.platform !== ui.platform) return false;
    if (ui.reuse !== 'all' && r.reuseStatus !== ui.reuse) return false;
    if (ui.tag !== 'all' && !(r.tags || []).includes(ui.tag)) return false;
    if (ui.q) {
      const hay = [r.accountLabel, r.canonicalUrl, r.hook?.first3sText, r.hook?.visual, r.memo, ...(r.tags || [])].join(' ').toLowerCase();
      if (!hay.includes(ui.q.toLowerCase())) return false;
    }
    return true;
  });

  mount(root,
    h('div', { class: 'screen' },
      h('div', { class: 'screen-head' },
        h('h1', { text: '레퍼런스' }),
        h('div', { class: 'head-actions' },
          h('button', { class: 'btn', type: 'button', onclick: () => go('#/settings') }, '가져오기'),
          h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openAddRef(ctx) }, '레퍼런스 추가'))),

      h('div', { class: 'filter-bar' },
        h('div', { class: 'field grow' },
          h('label', { for: 'ref-q', text: '검색' }),
          h('input', {
            id: 'ref-q', type: 'search', placeholder: '계정·문구·태그·메모',
            value: ui.q,
            oninput: (e) => { ui.q = e.target.value; filterCards(ws); },
          })),
        h('div', { class: 'field' },
          h('label', { for: 'ref-platform', text: '채널' }),
          h('select', { id: 'ref-platform', onchange: (e) => { ui.platform = e.target.value; ctx.rerender(); } },
            h('option', { value: 'all', selected: ui.platform === 'all' }, '전체'),
            h('option', { value: 'instagram', selected: ui.platform === 'instagram' }, 'Instagram'),
            h('option', { value: 'youtube', selected: ui.platform === 'youtube' }, 'YouTube'))),
        h('div', { class: 'field' },
          h('label', { for: 'ref-tag', text: '태그' }),
          h('select', { id: 'ref-tag', onchange: (e) => { ui.tag = e.target.value; ctx.rerender(); } },
            h('option', { value: 'all', selected: ui.tag === 'all' }, '전체'),
            tags.map((t) => h('option', { value: t, selected: ui.tag === t }, t)))),
        h('div', { class: 'field' },
          h('label', { for: 'ref-reuse', text: '재활용' }),
          h('select', { id: 'ref-reuse', onchange: (e) => { ui.reuse = e.target.value; ctx.rerender(); } },
            h('option', { value: 'all', selected: ui.reuse === 'all' }, '전체'),
            Object.entries(REUSE_LABEL).map(([v, label]) => h('option', { value: v, selected: ui.reuse === v }, label))))),

      h('div', { class: 'toolbar', style: { marginBottom: '12px' } },
        h('span', { style: { fontSize: '13px', fontWeight: '650', color: 'var(--navy)' } },
          `${filtered.length}`, h('span', { style: { color: 'var(--muted)', fontWeight: '500' } }, ` / ${refs.length}건`)),
        h('span', { class: 'spacer' }),
        h('span', { class: 'note-line', text: sourceNote(ctx) })),

      filtered.length
        ? h('div', { class: 'ref-grid', id: 'ref-grid' }, filtered.map((ref) => {
          const card = refCard(ref, ws, ctx);
          card.dataset.search = [ref.accountLabel, ref.canonicalUrl, ref.hook?.first3sText, ref.hook?.visual, ref.memo, ...(ref.tags || [])].join(' ').toLowerCase();
          return card;
        }))
        : emptyState('조건에 맞는 레퍼런스가 없습니다', '필터를 풀거나 새 레퍼런스를 추가하세요.',
          h('button', { class: 'btn btn-gold', type: 'button', onclick: () => openAddRef(ctx) }, '레퍼런스 추가'))
    )
  );
}

/** 검색은 카드 표시 여부만 바꾼다(포커스 유지). */function filterCards() {
  const grid = document.getElementById('ref-grid');
  if (!grid) return;
  const q = ui.q.trim().toLowerCase();
  for (const card of grid.children) {
    const hit = !q || (card.dataset.search || '').includes(q);
    card.style.display = hit ? '' : 'none';
  }
}

function sourceNote(ctx) {
  const udong = ctx?.store?.udong;
  const base = '외부 계정 지표는 공식 API 미제공 · 없는 값은 0이 아니라 미확인';
  if (!udong) return base;
  const retrieved = String(udong.retrievedAt || '').slice(0, 10);
  const total = udong.totalSavedCount == null ? '?' : formatNumber(udong.totalSavedCount);
  return `우동이 저장 보관함 연동 · 전체 ${total}건 중 최근 ${udong.collectedCount ?? '?'}건 수집, 공개 반영 ${udong.includedCount}건${retrieved ? ` (${retrieved} 기준)` : ''} · ${base}`;
}

function refCard(ref, ws, ctx) {
  const metricCell = (label, value) => h('div', { class: value == null ? 'unknown' : '' },
    label, h('b', {}, value == null ? '미확인' : formatNumber(value)));

  return h('article', { class: 'ref-card' },
    h('div', { class: 'ref-top' },
      badge(PLATFORM_LABEL[ref.platform] || ref.platform, 'ghost'),
      ref.source === UDONG_SOURCE ? badge(UDONG_SOURCE_LABEL, 'gold') : null,
      h('span', { class: 'ref-account', text: ref.accountLabel || '계정 미상' }),
      badge(REUSE_LABEL[ref.reuseStatus] || ref.reuseStatus, ref.reuseStatus === 'planned' ? 'ok' : 'ghost')),
    ref.hook?.first3sText ? h('div', { class: 'ref-hook' }, `“${ref.hook.first3sText}”`) : h('div', { class: 'ref-hook', style: { color: 'var(--muted)' } }, '첫 3초 문구 미입력'),
    ref.hook?.visual ? h('div', { class: 'ref-memo' }, '화면: ', ref.hook.visual) : null,
    h('div', { class: 'ref-metrics' },
      metricCell('조회', ref.metrics?.views),
      metricCell('좋아요', ref.metrics?.likes),
      metricCell('저장', ref.metrics?.saves)),
    (ref.tags || []).length ? h('div', { class: 'row', style: { gap: '4px' } }, (ref.tags || []).map((t) => h('span', { class: 'tag', text: t }))) : null,
    ref.memo ? h('div', { class: 'ref-memo internal-only' }, '메모: ', ref.memo) : null,
    h('div', { class: 'note-line' },
      ref.postedAt ? `게시 ${ymdOf(ref.postedAt)} · ` : `${ymdOf(ref.capturedAt) || '캡처일 미상'} · `,
      ref.canonicalUrl ? h('a', { href: ref.canonicalUrl, target: '_blank', rel: 'noopener noreferrer' }, '원본 링크') : '링크 없음'),
    h('div', { class: 'ref-actions' },
      h('button', { class: 'btn btn-sm', type: 'button', onclick: () => linkToPlan(ref, ws, ctx) }, '기획에 연결'),
      h('button', { class: 'btn btn-sm internal-only', type: 'button', onclick: () => openEditRef(ref, ctx) }, '메모·태그 수정'),
      h('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => openDetail(ref, ws) }, '자세히')));
}

function openDetail(ref, ws) {
  const ev = ws.evidence?.[ref.evidenceRef];
  openDrawer(ref.hook?.first3sText || ref.accountLabel || '레퍼런스',
    h('div', { class: 'row' },
      badge(PLATFORM_LABEL[ref.platform] || ref.platform, 'gold'),
      badge(`정규화 URL 기준 중복 판정`, 'ghost')),
    h('div', { class: 'card-sub' }, 'URL'),
    h('div', { style: { wordBreak: 'break-all' } }, ref.canonicalUrl || '—'),
    h('div', { class: 'card-sub' }, '중복 판정 키'),
    h('div', { class: 'mono', style: { fontSize: '12.5px', wordBreak: 'break-all' } }, referenceKey(ref) || '—'),
    h('div', { class: 'card-sub' }, '출처'),
    h('div', {}, ev ? `${ev.origin} · ${ev.status}${ev.reason ? ` (${ev.reason})` : ''} · ${ev.sourceLabel || '라벨 없음'}` : '출처 없음'),
    ref.memo ? h('div', {}, h('div', { class: 'card-sub' }, '메모'), h('div', { class: 'draft-box' }, ref.memo)) : null);
}

function linkToPlan(ref, ws, ctx) {
  const title = ref.hook?.first3sText ? `[레퍼런스] ${ref.hook.first3sText}` : `[레퍼런스] ${ref.accountLabel || '새 기획'}`;
  const id = nextId('item', ws.contentItems);
  ctx.store.insert('contentItems', {
    id,
    channelId: ref.platform === 'youtube' ? 'ch_yt' : 'ch_ig_brand',
    format: ref.platform === 'youtube' ? 'short' : 'reel',
    title: title.slice(0, 60),
    stage: 'idea',
    ownerId: 'role_editor',
    scheduledAt: null,
    publishedAt: null,
    postId: null,
    referenceIds: [ref.id],
    assetIds: [],
    taskIds: [],
    evidenceRef: 'e_plan',
  }).then(() => {
    toast('기획 카드를 만들었습니다. 캘린더·제작에서 확인하세요.', 'ok');
  });
}

function openEditRef(ref, ctx) {
  const memo = h('textarea', { id: 'ref-memo', rows: '4' }, ref.memo || '');
  const tags = h('input', { id: 'ref-tags', type: 'text', value: (ref.tags || []).join(', ') });
  const body = openDrawer('메모·태그 수정',
    h('div', { class: 'note-line', text: `지금 revision ${ref.revision} 기준으로 저장합니다. 그 사이 바뀌었으면 갱신을 거부하고 차이를 보여줍니다.` }),
    field('메모', memo),
    field('태그', tags, '쉼표로 구분'),
    h('div', { class: 'row' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: async () => {
        const nextTags = tags.value.split(',').map((t) => t.trim()).filter(Boolean);
        const result = await ctx.store.edit('references', ref.id, { memo: memo.value, tags: nextTags }, ref.revision);
        if (result.status === 'conflict') {
          toast('revision이 달라 갱신을 거부했습니다. 차이를 확인하세요.', 'warn');
          closeDrawer();
          showConflict(ref, result, ctx);
          return;
        }
        closeDrawer();
        toast('저장했습니다.', 'ok');
      } }, '저장'),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => closeDrawer() }, '취소')));
  return body;
}

function showConflict(ref, result, ctx) {
  openDrawer('충돌 · 갱신 거부',
    h('div', { class: 'callout danger' }, h('span', { class: 'co-body' },
      `내가 읽은 revision ${result.attemptedRevision} · 지금 revision ${result.currentRevision}. 저장하지 않았습니다.`)),
    h('table', { class: 'diff-table' },
      h('thead', {}, h('tr', {}, h('th', {}, '항목'), h('th', {}, '내 값'), h('th', {}, '지금 값'))),
      h('tbody', {}, result.diff.map((d) => h('tr', {},
        h('td', {}, d.key),
        h('td', { class: 'diff-from' }, stringify(d.after)),
        h('td', { class: 'diff-to' }, stringify(d.before)))))));
}

function stringify(v) {
  if (v == null) return '—';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function openAddRef(ctx) {
  const ws = ctx.store.workspace;
  const url = h('input', { id: 'add-url', type: 'url', placeholder: 'https://example.invalid/reel/...' });
  const platform = h('select', { id: 'add-platform' },
    h('option', { value: 'instagram' }, 'Instagram'),
    h('option', { value: 'youtube' }, 'YouTube'));
  const account = h('input', { id: 'add-account', type: 'text', placeholder: '계정 라벨 (가상)' });
  const captured = h('input', { id: 'add-captured', type: 'date', value: new Date().toISOString().slice(0, 10) });
  const views = h('input', { id: 'add-views', type: 'number', min: '0', placeholder: '비우면 미확인' });
  const likes = h('input', { id: 'add-likes', type: 'number', min: '0', placeholder: '비우면 미확인' });
  const saves = h('input', { id: 'add-saves', type: 'number', min: '0', placeholder: '비우면 미확인' });
  const hookText = h('input', { id: 'add-hook', type: 'text', placeholder: '첫 3초 문구' });
  const hookVisual = h('input', { id: 'add-visual', type: 'text', placeholder: '첫 화면 설명' });
  const tags = h('input', { id: 'add-tags', type: 'text', placeholder: '쉼표로 구분' });
  const memo = h('textarea', { id: 'add-memo', rows: '2', placeholder: '내부 메모 (발표 모드에서 숨김)' });
  const reuse = h('select', { id: 'add-reuse' },
    Object.entries(REUSE_LABEL).map(([v, label]) => h('option', { value: v }, label)));

  const body = openDrawer('레퍼런스 추가',
    field('URL', url, 'https만 허용합니다.'),
    h('div', { class: 'form-grid' },
      field('채널', platform),
      field('계정 라벨', account),
      field('캡처일', captured),
      field('재활용', reuse)),
    h('div', { class: 'form-grid' },
      field('조회', views), field('좋아요', likes), field('저장', saves)),
    field('첫 3초 문구', hookText),
    field('첫 화면', hookVisual),
    field('태그', tags),
    field('메모', memo),
    h('div', { id: 'add-result' }),
    h('div', { class: 'row' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => submit() }, '추가'),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => closeDrawer() }, '취소')));

  function candidate() {
    return {
      platform: platform.value,
      externalId: null,
      canonicalUrl: url.value.trim(),
      accountLabel: account.value.trim(),
      capturedAt: captured.value ? `${captured.value}T00:00:00Z` : '',
      metrics: { views: toNum(views.value), likes: toNum(likes.value), saves: toNum(saves.value) },
      hook: { first3sText: hookText.value.trim(), visual: hookVisual.value.trim() },
      tags: tags.value.split(',').map((t) => t.trim()).filter(Boolean),
      memo: memo.value.trim(),
      reuseStatus: reuse.value,
      evidenceRef: 'e_manual',
    };
  }

  function submit({ merge = false } = {}) {
    const base = candidate();
    const result = document.getElementById('add-result');
    if (!base.canonicalUrl || !/^https:\/\//i.test(base.canonicalUrl)) {
      result.replaceChildren(callout('URL은 https로 시작해야 합니다.', 'danger'));
      return;
    }
    if (!base.capturedAt) {
      result.replaceChildren(callout('캡처일을 입력하세요.', 'danger'));
      return;
    }
    const dup = findDuplicate(ctx.store.workspace.references, base);
    if (dup && !merge) {
      result.replaceChildren(
        h('div', { class: 'callout danger' }, h('span', { class: 'co-body' },
          `이미 저장된 레퍼런스입니다 (${dup.accountLabel || dup.id}). 새로 만들지 않고 기존 카드를 열거나 값을 병합할 수 있습니다.`)),
        h('div', { class: 'row' },
          h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { closeDrawer(); openDetail(dup, ctx.store.workspace); } }, '기존 카드 열기'),
          h('button', { class: 'btn btn-sm btn-gold', type: 'button', onclick: () => submit({ merge: true }) }, '이 카드에 병합'))
      );
      return;
    }
    if (dup && merge) {
      const merged = mergeReference(dup, base);
      ctx.store.edit('references', dup.id, merged, dup.revision).then((res) => {
        if (res.status === 'conflict') {
          closeDrawer();
          showConflict(dup, res, ctx);
          return;
        }
        closeDrawer();
        toast('기존 카드에 병합했습니다.', 'ok');
      });
      return;
    }
    ctx.store.insert('references', { ...base, id: nextId('ref', ctx.store.workspace.references) }).then(() => {
      closeDrawer();
      toast('레퍼런스를 추가했습니다.', 'ok');
    });
  }

  return body;
}

function toNum(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
