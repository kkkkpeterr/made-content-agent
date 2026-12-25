import { h } from './dom.js';

export const FORMAT_LABEL = {
  reel: '릴스', short: '쇼츠', video: '롱폼', carousel: '카드뉴스', brief_pdf: '브리핑 PDF',
};

export const STAGE_LABEL = {
  idea: '기획', script_shoot: '스크립트·촬영', editing: '편집', scheduled: '예약', published: '발행',
};

export const STAGE_ORDER = ['idea', 'script_shoot', 'editing', 'scheduled', 'published'];

export const REUSE_LABEL = { none: '재활용 없음', planned: '재활용 예정', used: '재활용함' };

export const PLATFORM_LABEL = { instagram: 'Instagram', youtube: 'YouTube', tiktok: 'TikTok', blog: '블로그' };

export const STATUS_LABEL = {
  requested: '요청', draft: '초안', awaiting_review: '검토 대기', approved: '승인', rejected: '반려', conflict: '충돌',
};

export const KIND_LABEL = { research: '리서치', copy_draft: '카피·대본', implementation: '구현 요청' };

export function badge(text, tone = '') {
  return h('span', { class: `badge ${tone ? `badge-${tone}` : ''}`.trim() }, text);
}

export function formatBadge(format) {
  return h('span', { class: 'badge badge-ghost' }, FORMAT_LABEL[format] || format || '—');
}

export function callout(nodeOrText, tone = '') {
  return h('div', { class: `callout ${tone}`.trim() },
    h('span', { class: 'co-body' }, typeof nodeOrText === 'string' ? nodeOrText : nodeOrText));
}

export function emptyState(title, body, action = null) {
  return h('div', { class: 'empty' },
    h('strong', { text: title }),
    h('div', { text: body }),
    action ? h('div', { style: { marginTop: '10px' } }, action) : null);
}

export function sectionTitle(title, hint = '') {
  return h('div', { class: 'section-title' },
    h('h2', { text: title }),
    hint ? h('span', { class: 'hint', text: hint }) : null);
}

export function field(label, input, help = '') {
  return h('div', { class: 'field' },
    h('label', { text: label, for: input.id || undefined }),
    input,
    help ? h('span', { class: 'help', text: help }) : null);
}

export function textInput(props = {}) {
  return h('input', { type: 'text', ...props });
}

export function select(options, props = {}) {
  const el = h('select', props);
  for (const opt of options) {
    el.append(h('option', { value: opt.value, selected: opt.selected ? true : null }, opt.label));
  }
  return el;
}

export function channelName(workspace, channelId) {
  const ch = (workspace.channels || []).find((c) => c.id === channelId);
  return ch ? ch.handle || ch.label : '—';
}

export function channelLabel(workspace, channelId) {
  const ch = (workspace.channels || []).find((c) => c.id === channelId);
  if (!ch) return '—';
  return ch.label;
}

export function channelSelect(ws, id, selectedId) {
  return h('select', { id }, ws.channels.map((c) =>
    h('option', { value: c.id, selected: c.id === selectedId }, `${c.label} (${c.handle})`)));
}

export function channelColor(id) {
  return ({
    ch_yt: 'var(--danger)', ch_ig_brand: 'var(--navy)',
    ch_ig_listing: 'var(--gold)', ch_personal: 'var(--ch-personal)',
  })[id] || 'var(--muted)';
}
