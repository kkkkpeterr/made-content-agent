import { h, mount, formatNumber } from '../ui/dom.js';
import { dateLabel, ymdOf, dateTimeLabel } from '../ui/format.js';
import { channelSelect, badge, callout, emptyState, field, REUSE_LABEL, PLATFORM_LABEL } from '../ui/bits.js';
import { openDrawer, toast, closeDrawer } from '../ui/toast.js';
import { findDuplicate, normalizeUrl, mergeReference, referenceKey } from '../domain/normalize.js';
import { nextId } from '../domain/merge.js';
import { UDONG_SOURCE, UDONG_SOURCE_LABEL } from '../domain/udong.js';
import {
  AI_PICK_SOURCE, AI_PICK_SOURCE_LABEL, AI_PICK_TYPE_LABEL, AI_PICK_RATIO, AI_PICK_CATEGORY_LABEL,
  filterAiPicks, findSavedReference, aiStructureSteps, aiPickDraft,
  aiPickToReference, aiPickHandleLabel,
} from '../domain/ai-pick.js';
import { go, currentQuery, goQuery } from '../router.js';
import {
  PERSONAL_PICK_SOURCE_LABEL, personalPickDraft, personalPickLabel, reactionRankLine, adFieldLine,
} from '../domain/personal-pick.js';

let ui = { platform: 'all', tag: 'all', reuse: 'all', q: '' };

export function renderReferences(root, ctx) {
  const query = currentQuery();
  const view = query.get('view') === 'saved' ? 'saved' : 'ai';
  const ws = ctx.store.workspace;
  const refs = ws.references || [];
  const ai = ctx.store.aiPicks || { picks: [], summary: null };
  const personal = ctx.store.personalPicks || { picks: [], summary: null };

  mount(root,
    h('div', { class: 'screen' },
      h('div', { class: 'screen-head' },
        h('h1', { text: '레퍼런스' }),
        h('div', { class: 'head-actions' },
          h('button', { class: 'btn', type: 'button', onclick: () => go('#/settings') }, '가져오기'),
          h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openAddRef(ctx) }, '레퍼런스 추가'))),

      h('div', { class: 'ref-tabs', role: 'tablist', 'aria-label': '레퍼런스 보기' },
        refTab(`#/references?view=ai`, view === 'ai', '✦ AI 추천', ai.picks.length),
        refTab(`#/references?view=saved`, view === 'saved', '저장한 레퍼런스', refs.length)),

      view === 'ai' ? renderAiSection(ctx, ws, ai, personal) : renderSavedSection(ctx, ws, refs)
    )
  );
}

function refTab(href, active, label, count) {
  return h('a', {
    class: `ref-tab ${active ? 'is-on' : ''}`.trim(),
    href,
    role: 'tab',
    'aria-selected': active ? 'true' : 'false',
  }, h('span', { text: label }), h('span', { class: 'ref-tab-count', text: formatNumber(count) }));
}

/* ── AI 추천 (우동이 큐레이션) ─────────────────────────────── */

function renderAiSection(ctx, ws, ai, personal = { picks: [], summary: null }) {
  const picks = ai.picks || [];
  const summary = ai.summary;
  const personalPicks = personal?.picks || [];
  const query = currentQuery();
  const type = ['reel', 'carousel'].includes(query.get('type')) ? query.get('type') : 'all';
  const category = query.get('category') || 'all';
  const shown = filterAiPicks(picks, { type, category });
  const counts = {
    all: picks.length,
    reel: picks.filter((p) => p.type === 'reel').length,
    carousel: picks.filter((p) => p.type === 'carousel').length,
  };
  const categories = [...new Set(picks.map((p) => p.category).filter(Boolean))];

  const typeHref = (value) => {
    const params = new URLSearchParams({ view: 'ai' });
    if (value !== 'all') params.set('type', value);
    if (category !== 'all') params.set('category', category);
    return `#/references?${params.toString()}`;
  };

  return [
    personalPicks.length ? renderPersonalSection(ctx, personal) : null,
    personalPicks.length
      ? h('div', { class: 'section-title' },
        h('h2', { text: '회사 채널 · AI 추천' }),
        h('span', { class: 'hint', text: `우동이 큐레이션 · 부동산 고성과 ${summary?.total ?? picks.length}건` }))
      : null,

    h('div', { class: 'ai-bar' },
      h('div', { class: 'ai-bar-main' },
        h('span', { class: 'ai-bar-kicker', text: '✦ 우동이 큐레이션' }),
        summary
          ? h('span', { class: 'ai-bar-meta' },
            `${summary.total}건 · 릴스 ${summary.reels} · 캐러셀 ${summary.carousels} · 좋아요 800+·댓글 50+ 확인 · ${dateTimeLabel(summary.collectedAt)} 수집`)
          : h('span', { class: 'ai-bar-meta', text: '추천 파일을 읽는 중입니다' })),
      h('div', { class: 'ai-bar-actions' },
        h('button', { class: 'btn btn-sm', type: 'button', onclick: async () => {
          const res = await ctx.store.refreshAiPicks();
          ctx.rerender();
          toast(res.ok ? '우동이 추천을 새로 읽었습니다.' : '추천 파일을 읽지 못했습니다. 이전 카드를 유지합니다.', res.ok ? 'ok' : 'warn');
        } }, '새로 고침'),
        h('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => openAiCriteria(ctx, ai) }, '추천 기준'))),

    ctx.store.aiPicksError
      ? callout(`추천 파일을 새로 읽지 못했습니다(${ctx.store.aiPicksError}). 마지막으로 읽은 ${picks.length}건을 보여 줍니다.`, 'warn')
      : null,

    picks.length
      ? h('div', { class: 'ai-typebar', role: 'tablist', 'aria-label': '추천 형식' },
        h('a', { class: `ai-type ${type === 'all' ? 'is-on' : ''}`.trim(), href: typeHref('all'), role: 'tab', 'aria-selected': type === 'all' ? 'true' : 'false' },
          '전체', h('span', { class: 'ai-type-count', text: formatNumber(counts.all) })),
        h('a', { class: `ai-type ${type === 'reel' ? 'is-on' : ''}`.trim(), href: typeHref('reel'), role: 'tab', 'aria-selected': type === 'reel' ? 'true' : 'false' },
          '릴스', h('span', { class: 'ai-type-count', text: formatNumber(counts.reel) })),
        h('a', { class: `ai-type ${type === 'carousel' ? 'is-on' : ''}`.trim(), href: typeHref('carousel'), role: 'tab', 'aria-selected': type === 'carousel' ? 'true' : 'false' },
          '캐러셀 카드뉴스', h('span', { class: 'ai-type-count', text: formatNumber(counts.carousel) })),
        categories.length > 1
          ? h('span', { class: 'ai-type-spacer' }, h('select', {
            id: 'ai-category',
            'aria-label': '추천 카테고리',
            onchange: (e) => goQuery('#/references', { view: 'ai', type: type === 'all' ? null : type, category: e.target.value === 'all' ? null : e.target.value }),
          },
          h('option', { value: 'all', selected: category === 'all' }, '카테고리 전체'),
          categories.map((c) => h('option', { value: c, selected: category === c }, AI_PICK_CATEGORY_LABEL[c] || c))))
          : null)
      : null,

    shown.length
      ? h('div', { class: 'ref-grid' }, shown.map((pick) => aiPickCard(pick, ws, ctx)))
      : emptyState(
        picks.length ? '조건에 맞는 추천이 없습니다' : '추천을 불러오지 못했습니다',
        picks.length
          ? '형식이나 카테고리 필터를 풀어 보세요.'
          : (ctx.store.aiPicksError || 'docs/data/ai-picks.json 파일이 있는지 확인하세요.'),
        picks.length
          ? h('a', { class: 'btn btn-gold', href: '#/references?view=ai' }, '필터 풀기')
          : h('button', { class: 'btn btn-gold', type: 'button', onclick: async () => { await ctx.store.refreshAiPicks(); ctx.rerender(); } }, '다시 불러오기')),
  ];
}

function aiPickCard(pick, ws, ctx) {
  const ev = pick.evidence || {};
  const steps = aiStructureSteps(pick);
  const saved = findSavedReference(pick, ws.references);
  const handle = aiPickHandleLabel(pick);

  return h('article', { class: 'ref-card ai-card' },
    h('div', { class: 'ai-card-head' },
      h('div', { class: `ai-thumb ai-thumb-${pick.type}` },
        h('span', { class: 'ai-thumb-glyph', 'aria-hidden': 'true', text: pick.type === 'reel' ? '▶' : '▤' }),
        h('span', { class: 'ai-thumb-ratio', text: AI_PICK_RATIO[pick.type] })),
      h('div', { class: 'ai-head-body' },
        h('div', { class: 'ref-top' },
          badge('✦ AI 픽', 'gold'),
          badge(AI_PICK_TYPE_LABEL[pick.type], 'ghost'),
          saved ? badge('저장됨', 'ghost') : null),
        h('h3', { class: 'ai-format', text: pick.formatName }),
        h('div', { class: 'ai-meta' },
          pick.category ? `${AI_PICK_CATEGORY_LABEL[pick.category] || pick.category} · ` : '',
          handle ? h('span', { class: 'mono', text: handle }) : h('span', { text: '게시물 근거 없음' }),
          ` · ${ev.confidence || '미확인'}`,
          ev.likes != null ? ` · 좋아요 ${formatNumber(ev.likes)}` : '',
          ev.comments != null ? ` · 댓글 ${formatNumber(ev.comments)}` : ''))),

    h('div', { class: 'ref-hook', text: `“${pick.hook}”` }),

    steps.length
      ? h('ol', { class: 'ai-steps' }, steps.map((step) => h('li', {},
        h('span', { class: 'ai-step-key', text: step.label }),
        h('span', { class: 'ai-step-hint', text: step.hint }),
        h('p', { class: 'ai-step-text', text: step.text }))))
      : null,

    pick.why ? h('div', { class: 'ai-note' }, h('b', { text: '왜 먹히나' }), h('span', { text: pick.why })) : null,
    pick.applyPoint ? h('div', { class: 'ai-note ai-note-apply' }, h('b', { text: '적용' }), h('span', { text: pick.applyPoint })) : null,
    pick.ctaTemplate ? h('div', { class: 'ai-note' }, h('b', { text: '댓글 훅' }), h('span', { text: `${pick.ctaTemplate.name} · “${pick.ctaTemplate.copy}”` })) : null,

    (pick.tags || []).length
      ? h('div', { class: 'row', style: { gap: '4px' } }, pick.tags.map((t) => h('span', { class: 'tag', text: t })))
      : null,

    h('div', { class: 'ref-actions' },
      h('button', { class: 'btn btn-sm btn-gold', type: 'button', onclick: () => linkPickToPlan(pick, ctx) }, '이 포맷으로 기획하기'),
      h('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => openPickDetail(pick, ws, ctx) }, '자세히'),
      ev.url ? h('a', { class: 'btn btn-sm btn-quiet', href: ev.url, target: '_blank', rel: 'noopener noreferrer' }, '원본') : null));
}

function linkPickToPlan(pick, ctx) {
  const draft = aiPickDraft(pick);
  ctx.store.insert('contentItems', { ...draft, id: nextId('item', ctx.store.workspace.contentItems) }).then(() => {
    closeDrawer();
    toast(`${AI_PICK_TYPE_LABEL[pick.type]} 기획 카드를 만들었습니다. 캘린더·제작에서 이어가세요.`, 'ok');
  });
}

function openPickDetail(pick, ws, ctx) {
  const ev = pick.evidence || {};
  const saved = findSavedReference(pick, ws.references);
  const steps = aiStructureSteps(pick);
  const metric = (label, value) => h('div', { class: 'ai-kv' },
    h('span', { class: 'ai-kv-k', text: label }),
    h('b', { class: value == null ? 'unknown' : '' }, value == null ? '미확인' : formatNumber(value)));

  openDrawer(pick.formatName,
    h('div', { class: 'row' },
      badge('✦ AI 픽', 'gold'),
      badge(AI_PICK_TYPE_LABEL[pick.type], 'ghost'),
      pick.category ? badge(AI_PICK_CATEGORY_LABEL[pick.category] || pick.category, 'ghost') : null,
      badge(ev.confidence || '미확인', ev.confidence === '확인' ? 'ok' : 'ghost'),
      saved ? badge('이미 저장한 레퍼런스', 'ok') : null),

    h('div', { class: 'ref-hook', style: { marginTop: '12px' }, text: `“${pick.hook}”` }),

    h('div', { class: 'card-sub', text: '구조 3단계' }),
    steps.length
      ? h('ol', { class: 'ai-steps ai-steps-drawer' }, steps.map((step) => h('li', {},
        h('span', { class: 'ai-step-key', text: step.label }),
        h('span', { class: 'ai-step-hint', text: step.hint }),
        h('p', { class: 'ai-step-text', text: step.text }))))
      : h('div', { class: 'card-sub', text: '구조 설명이 오지 않았습니다.' }),

    pick.why ? h('div', {}, h('div', { class: 'card-sub', text: '왜 먹히나' }), h('div', { class: 'draft-box', text: pick.why })) : null,
    pick.applyPoint ? h('div', {}, h('div', { class: 'card-sub', text: '메이드빌딩 적용' }), h('div', { class: 'draft-box', text: pick.applyPoint })) : null,
    pick.ctaTemplate
      ? h('div', {}, h('div', { class: 'card-sub', text: `댓글 유도 훅 — ${pick.ctaTemplate.name}` }), h('div', { class: 'draft-box', text: pick.ctaTemplate.copy }))
      : null,

    h('div', { class: 'card-sub', text: '근거와 수치' }),
    h('div', { class: 'ai-kv-grid' },
      metric('좋아요', ev.likes),
      metric('댓글', ev.comments),
      metric('조회', ev.views),
      metric('저장', ev.saves)),
    h('div', { class: 'note-line' },
      ev.account ? `계정 ${ev.account} · ` : '',
      `신뢰도 ${ev.confidence || '미확인'}`,
      ev.sourceLabel ? ` · ${ev.sourceLabel}` : ''),
    h('div', { class: 'note-line' },
      `수집 ${dateTimeLabel(pick.collectedAt)} · ${AI_PICK_SOURCE_LABEL}`),
    ev.url ? h('div', { style: { wordBreak: 'break-all' } }, h('a', { href: ev.url, target: '_blank', rel: 'noopener noreferrer' }, ev.url)) : null,
    h('div', { class: 'callout' }, h('span', { class: 'co-body' },
      'AI가 고른 이유와 수치는 참고용입니다. 집행 전 원본을 1회 확인하고, 가격·수익률에는 산정 기준과 기준일을 함께 표기하세요(광고법 준수).')),

    h('div', { class: 'row' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => linkPickToPlan(pick, ctx) }, '이 포맷으로 기획하기'),
      ev.url && !saved
        ? h('button', { class: 'btn', type: 'button', onclick: () => savePickAsReference(pick, ctx) }, '레퍼런스로 저장')
        : null,
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => closeDrawer() }, '닫기')));
}

async function savePickAsReference(pick, ctx) {
  const ref = aiPickToReference(pick);
  if (!ref) return;
  const { id, ...payload } = ref;
  const dup = findDuplicate(ctx.store.workspace.references, payload);
  if (dup) {
    toast('이미 저장된 레퍼런스입니다.', 'warn');
    return;
  }
  await ctx.store.insert('references', { ...payload, id: nextId('ref', ctx.store.workspace.references) });
  closeDrawer();
  toast('저장한 레퍼런스로 담았습니다.', 'ok');
}

function openAiCriteria(ctx, ai) {
  const summary = ai.summary;
  openDrawer('AI 추천 기준',
    h('div', { class: 'card-sub', text: '누가 고르나' }),
    h('div', {}, `우동이(에이전트 뮤즈)가 인스타그램에서 상업용 빌딩·상가 매매/임대, 정책·세무 콘텐츠를 직접 조회해 형식 단위로 추립니다. 아래 데이터는 우동이 응답을 그대로 정형화한 것입니다.`),
    summary?.curatorUrl
      ? h('div', { class: 'note-line' }, h('a', { href: summary.curatorUrl, target: '_blank', rel: 'noopener noreferrer' }, '우동이 조사 스레드 열기'))
      : null,

    h('div', { class: 'card-sub', text: '수치를 읽는 법' }),
    h('ul', { class: 'ai-rules' },
      h('li', {}, '이번 배치는 좋아요 800 이상(1,000 이상 우선, 800~999 허용)·댓글 50 이상이 실제 게시물에서 확인된 것만 담았습니다(릴스 5 · 캐러셀 5).'),
      h('li', {}, '조회·저장 수는 인스타그램이 타 계정에 공개하지 않아 대부분 미확인입니다. 좋아요·댓글만 실제 게시물에서 확인한 값입니다.'),
      h('li', {}, '숫자를 지어내지 않습니다. 값이 없으면 0이 아니라 미확인으로 표시합니다.')),

    h('div', { class: 'card-sub', text: '댓글 유도 훅 템플릿 6종' }),
    h('div', {}, '카드마다 붙은 댓글 훅은 아래 템플릿 중 하나입니다. 문구는 그대로 복사해 릴스 엔딩·캡션·고정 댓글에 쓸 수 있습니다(자동 DM은 인스타 공식 API·공식 파트너 도구만).'),
    (summary?.commentHooks || []).length
      ? h('ul', { class: 'ai-rules' }, summary.commentHooks.map((hook) => h('li', {},
        h('b', { text: hook.name }),
        hook.copy.reelEnding ? ` — “${hook.copy.reelEnding}”` : '',
        hook.bestFor.length ? h('div', { class: 'note-line', text: `쓰는 곳: ${hook.bestFor.join(' · ')}` }) : null,
        hook.caution ? h('div', { class: 'note-line', text: `주의: ${hook.caution}` }) : null)))
      : null,
    summary?.autoDmFlow
      ? h('div', {},
        h('div', { class: 'card-sub', text: '자동 DM 흐름' }),
        h('div', { class: 'note-line', text: summary.autoDmFlow.principle || '' }),
        summary.autoDmFlow.steps.length ? h('ol', { class: 'ai-rules' }, summary.autoDmFlow.steps.map((step) => h('li', {}, step))) : null,
        summary.autoDmFlow.fallback.length ? h('div', { class: 'note-line', text: `대체: ${summary.autoDmFlow.fallback.join(' / ')}` }) : null)
      : null,

    h('div', { class: 'card-sub', text: '갱신' }),
    h('div', {},
      `이번 배치 ${summary?.batchId || '—'} · ${dateTimeLabel(summary?.collectedAt)} 수집`,
      summary?.nextRefreshAt ? ` · 다음 갱신 ${dateTimeLabel(summary.nextRefreshAt)}` : ''),
    h('div', { class: 'note-line', text: '우동이가 새 큐레이션을 주면 docs/data/ai-picks.json 을 교체하고 [새로 고침]을 누르면 반영됩니다. 인스타 요청 제한 때문에 주 1회 갱신이 안전합니다.' }),

    h('div', { class: 'card-sub', text: '쓸 때 주의' }),
    h('div', {}, '형식 참고용입니다. 실제 매물에 적용할 때는 가격·면적·거래형태·층수 등 법정 명시사항과 수익률 산정 기준을 게시물 안에 표기해야 합니다. 지번은 동 단위+층수 원칙을 유지합니다.'));
}

/* ── 개인 채널 추천 (전원합의체 2026-12-26) ─────────────────── */

function renderPersonalSection(ctx, personal) {
  const picks = personal?.picks || [];
  if (!picks.length) return null;
  const summary = personal.summary;
  const roundup = summary?.roundup;
  return h('section', { class: 'pp-section', 'aria-label': '개인 채널 추천' },
    h('div', { class: 'ai-bar pp-bar' },
      h('div', { class: 'ai-bar-main' },
        h('span', { class: 'ai-bar-kicker', text: `✦ 개인 채널 추천 · ${summary?.source || '전원합의체 2026-12-26'}` }),
        h('span', { class: 'ai-bar-meta',
          text: `${picks.length}개 분야 · ${dateTimeLabel(summary?.collectedAt)} 수집${summary?.limitation ? ` · ${summary.limitation}` : ''}` })),
      h('div', { class: 'ai-bar-actions' },
        h('button', { class: 'btn btn-sm', type: 'button', onclick: async () => {
          const res = await ctx.store.refreshPersonalPicks();
          ctx.rerender();
          toast(res.ok ? '개인 채널 추천을 새로 읽었습니다.' : '개인 채널 추천 파일을 읽지 못했습니다. 이전 카드를 유지합니다.', res.ok ? 'ok' : 'warn');
        } }, '새로 고침'),
        h('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => openRoundupDetail(summary) }, '결산 요약'))),

    ctx.store.personalPicksError
      ? callout(`개인 채널 추천 파일을 새로 읽지 못했습니다(${ctx.store.personalPicksError}). 마지막으로 읽은 ${picks.length}건을 보여 줍니다.`, 'warn')
      : null,

    roundup ? h('div', { class: 'pp-summary' },
      h('div', { class: 'pp-sum-row' },
        h('b', { text: '건당 반응 효율' }),
        h('span', { text: reactionRankLine(roundup) })),
      h('div', { class: 'pp-sum-row' },
        h('b', { text: '#광고 강세' }),
        h('span', { text: adFieldLine(roundup) })),
      h('div', { class: 'pp-sum-row' },
        h('b', { text: '권장 포맷' }),
        h('span', { class: 'row', style: { gap: '4px' } }, roundup.formatTags.map((t) => h('span', { class: 'tag', text: t })))),
      h('div', { class: 'pp-sum-row pp-sum-limit' },
        h('b', { text: '한계' }),
        h('span', { text: summary.limitation || '연휴 스냅샷 / 저장·공유·단가 미확인' }))) : null,

    h('div', { class: 'ref-grid' }, picks.map((pick) => personalPickCard(pick, ctx))));
}

function personalPickCard(pick, ctx) {
  const photo = pick.photo;
  const firstSource = pick.sources[0] || null;
  return h('article', { class: 'ref-card ai-card pp-card' },
    h('div', { class: 'ai-card-head' },
      photo?.thumbUrl
        ? h('div', { class: 'pp-thumb' }, h('img', {
          src: photo.thumbUrl, alt: photo.title || 'Pexels 실사 사진', loading: 'lazy',
          onerror: (e) => { const box = e.target.closest('.pp-thumb'); if (box) box.style.display = 'none'; },
        }))
        : null,
      h('div', { class: 'ai-head-body' },
        h('div', { class: 'ref-top' },
          badge('✦ 개인 채널', 'gold'),
          pick.formatTag ? badge(pick.formatTag, 'ok') : null,
          pick.slot ? badge(pick.slot, 'ghost') : null),
        h('h3', { class: 'ai-format', text: personalPickLabel(pick) }),
        pick.headline ? h('div', { class: 'pp-headline', text: pick.headline }) : null,
        h('div', { class: 'ai-meta',
          text: [photo?.pexelsId ? `Pexels #${photo.pexelsId}` : null, pick.sources.length ? `출처 ${pick.sources.length}건` : null]
            .filter(Boolean).join(' · ') }))),

    h('div', { class: 'ref-hook', text: `“${pick.hook}”` }),

    pick.why ? h('div', { class: 'ai-note' }, h('b', { text: '왜 먹히나' }), h('span', { text: pick.why })) : null,
    pick.angle ? h('div', { class: 'ai-note ai-note-apply' }, h('b', { text: '각도' }), h('span', { text: pick.angle })) : null,
    pick.format ? h('div', { class: 'ai-note' }, h('b', { text: '포맷' }), h('span', { text: pick.format })) : null,

    pick.tags.length
      ? h('div', { class: 'row', style: { gap: '4px' } }, pick.tags.map((t) => h('span', { class: 'tag', text: t })))
      : null,

    h('div', { class: 'ref-actions' },
      h('button', { class: 'btn btn-sm btn-gold', type: 'button', onclick: () => createPersonalPlan(pick, ctx) }, '이 포맷으로 기획하기'),
      h('button', { class: 'btn btn-sm btn-quiet', type: 'button', onclick: () => openPersonalPickDetail(pick, ctx) }, '자세히'),
      firstSource ? h('a', { class: 'btn btn-sm btn-quiet', href: firstSource.url, target: '_blank', rel: 'noopener noreferrer' }, '출처') : null,
      photo ? h('a', { class: 'btn btn-sm btn-quiet', href: photo.pageUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Pexels 사진') : null));
}

function createPersonalPlan(pick, ctx) {
  const draft = personalPickDraft(pick);
  ctx.store.insert('contentItems', { ...draft, id: nextId('item', ctx.store.workspace.contentItems) }).then(() => {
    toast('개인 채널 기획 카드를 만들었습니다. 캘린더·제작에서 이어가세요.', 'ok');
  });
}

function openPersonalPickDetail(pick, ctx) {
  const photo = pick.photo;
  const sub = (text) => h('div', { class: 'card-sub', text });
  openDrawer(`${pick.emoji ? `${pick.emoji} ` : ''}${pick.field}${pick.headline ? ` — ${pick.headline}` : ''}`,
    h('div', { class: 'row' },
      badge('✦ 개인 채널 추천', 'gold'),
      pick.formatTag ? badge(`포맷 ${pick.formatTag}`, 'ok') : null,
      pick.slot ? badge(`${pick.slot} 편성`, 'ghost') : null),

    h('div', { class: 'ref-hook', style: { marginTop: '12px' }, text: `“${pick.hook}”` }),
    pick.altHooks.length
      ? h('div', {}, sub('대안 훅'), h('ul', { class: 'ai-rules' }, pick.altHooks.map((t) => h('li', { text: t }))))
      : null,

    pick.facts.length
      ? h('div', {}, sub('확인한 팩트'), h('ul', { class: 'ai-rules' }, pick.facts.map((t) => h('li', { text: t }))))
      : null,

    pick.format ? h('div', {}, sub('추천 포맷'), h('div', { class: 'draft-box', text: pick.format })) : null,
    pick.why ? h('div', {}, sub('왜 먹히나'), h('div', { class: 'draft-box', text: pick.why })) : null,
    pick.angle ? h('div', {}, sub('각도 · 편성'), h('div', { class: 'draft-box', text: pick.angle })) : null,
    pick.caution ? h('div', {}, sub('주의'), h('div', { class: 'draft-box', text: pick.caution })) : null,

    photo ? h('div', {}, sub('Pexels 무료 실사 사진'),
      h('div', { class: 'note-line' },
        `Pexels #${photo.pexelsId || '—'}${photo.photographer ? ` · ${photo.photographer}` : ''}${photo.title ? ` — ${photo.title}` : ''}${photo.size ? ` · ${photo.size}` : ''}`),
      photo.note ? h('div', { class: 'note-line', text: photo.note }) : null,
      h('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } },
        h('a', { class: 'btn btn-sm btn-quiet', href: photo.pageUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Pexels 페이지'),
        photo.downloadUrl ? h('a', { class: 'btn btn-sm btn-quiet', href: photo.downloadUrl, target: '_blank', rel: 'noopener noreferrer' }, '원본 다운로드 URL') : null,
        photo.authorUrl ? h('a', { class: 'btn btn-sm btn-quiet', href: photo.authorUrl, target: '_blank', rel: 'noopener noreferrer' }, '작가') : null),
      h('div', { class: 'note-line', text: 'Pexels License — 상업 이용 무료 · 수정 가능 · 출처 표기 의무 없음.' })) : null,

    pick.sources.length ? h('div', {}, sub('출처'),
      h('ul', { class: 'ai-rules' }, pick.sources.map((s) => h('li', {},
        h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', text: s.label }))))) : null,

    h('div', { class: 'note-line', style: { marginTop: '10px' } },
      `수집 ${dateTimeLabel(pick.collectedAt)} · ${PERSONAL_PICK_SOURCE_LABEL} · 개인 채널(ch_personal)`),
    h('div', { class: 'callout' }, h('span', { class: 'co-body' },
      '개인 채널용 추천입니다. 실명·소속·계정 이름을 넣지 않고, 상업 이용 무료 사진(Pexels License)만 씁니다. 수치는 조회 시점 값이라 게시 전 원문을 1회 확인하세요.')),

    h('div', { class: 'row' },
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => createPersonalPlan(pick, ctx) }, '이 포맷으로 기획하기'),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => closeDrawer() }, '닫기')));
}

function openRoundupDetail(summary) {
  const roundup = summary?.roundup;
  const notes = summary?.notes || {};
  const sub = (text) => h('div', { class: 'card-sub', text });
  openDrawer(`결산 요약 · ${summary?.source || '전원합의체 2026-12-26'}`,
    h('div', {}, sub('표본과 한계'),
      h('div', { text: roundup?.sample || '—' }),
      h('div', { class: 'note-line', text: `한계: ${summary?.limitation || '연휴 스냅샷 / 저장·공유·단가 미확인'}` }),
      notes.limitationDetail ? h('div', { class: 'note-line', text: notes.limitationDetail }) : null),

    roundup?.fieldShares?.length ? h('div', {}, sub('분야 비중 (1차 318건)'),
      h('ul', { class: 'ai-rules' }, roundup.fieldShares.map((r) => h('li', { text: `${r.field} ${r.share}%` })))) : null,

    roundup?.reactionRank?.length ? h('div', {}, sub('건당 반응 효율 순위 (댓글 중앙값 · 좋아요 중앙값)'),
      h('ol', { class: 'ai-rules' }, roundup.reactionRank.map((r) => h('li', {},
        `${r.field} — 댓글 ${r.commentMedian ?? '—'} · 좋아요 ${r.likeMedian ?? '—'}`,
        r.sample != null ? ` (표본 ${r.sample}건, 좋아요 공개 ${r.likePublic ?? '—'}건)` : '',
        r.note ? h('div', { class: 'note-line', text: r.note }) : null)))) : null,

    roundup?.adFields?.length ? h('div', {}, sub(`#광고 강세 분야 (광고 표기 총 ${roundup.adTotal ?? '—'}건)`),
      h('ol', { class: 'ai-rules' }, roundup.adFields.map((r) => h('li', {},
        `${r.field} ${r.count}건`, r.note ? h('div', { class: 'note-line', text: r.note }) : null)))) : null,

    roundup?.formatTags?.length ? h('div', {}, sub('권장 포맷 태그'),
      h('div', { class: 'row', style: { gap: '4px' } }, roundup.formatTags.map((t) => h('span', { class: 'tag', text: t })))) : null,

    roundup?.schedule?.length ? h('div', {}, sub('하루 편성표'),
      h('ul', { class: 'ai-rules' }, roundup.schedule.map((r) => h('li', { text: `${r.slot}: ${r.pick}` })))) : null,

    roundup?.blues?.length ? h('div', {}, sub('블루오션 (해석)'),
      h('ul', { class: 'ai-rules' }, roundup.blues.map((t) => h('li', { text: t })))) : null,

    notes.editorial?.length ? h('div', {}, sub('편집 기준'),
      h('ul', { class: 'ai-rules' }, notes.editorial.map((t) => h('li', { text: t })))) : null,

    notes.verified ? h('div', {}, sub('검증'), h('div', { class: 'note-line', text: notes.verified })) : null,
    notes.caution ? h('div', {}, sub('쓸 때 주의'), h('div', { class: 'note-line', text: notes.caution })) : null,

    h('div', { class: 'note-line', style: { marginTop: '10px' } },
      `수집 ${dateTimeLabel(summary?.collectedAt)} · ${summary?.batchId || '—'} · 다음 갱신 ${summary?.nextRefreshAt ? dateTimeLabel(summary.nextRefreshAt) : '—'}`));
}

/* ── 저장한 레퍼런스 ─────────────────────────────────────── */

function renderSavedSection(ctx, ws, refs) {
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

  return [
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
        h('button', { class: 'btn btn-gold', type: 'button', onclick: () => openAddRef(ctx) }, '레퍼런스 추가')),
  ];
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
      ref.source === AI_PICK_SOURCE ? badge('AI 추천에서 저장', 'ghost') : null,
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
  const channel = channelSelect(ws, 'plan-channel', ref.platform === 'youtube' ? 'ch_yt' : 'ch_ig_brand');
  openDrawer('기획에 연결', field('채널', channel),
    h('button', { class: 'btn btn-primary', type: 'button', onclick: () => {
      createPlan(ref, ws, ctx, channel.value);
      closeDrawer();
    } }, '기획 카드 만들기'));
}

function createPlan(ref, ws, ctx, channelId) {
  const title = ref.hook?.first3sText ? `[레퍼런스] ${ref.hook.first3sText}` : `[레퍼런스] ${ref.accountLabel || '새 기획'}`;
  const id = nextId('item', ws.contentItems);
  ctx.store.insert('contentItems', {
    id,
    channelId,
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
  const url = h('input', { id: 'add-url', type: 'url', placeholder: 'https://www.instagram.com/reel/…' });
  const platform = h('select', { id: 'add-platform' },
    h('option', { value: 'instagram' }, 'Instagram'),
    h('option', { value: 'youtube' }, 'YouTube'));
  const account = h('input', { id: 'add-account', type: 'text', placeholder: '계정 라벨 (예: 타사 상가 전문 계정)' });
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
