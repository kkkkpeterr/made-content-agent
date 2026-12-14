import { data } from '../store/db.js';
import {
  keys,
  labels,
  number,
  canonical,
  duplicate,
  put,
  kst,
  now,
} from '../domain/core.js';
import {
  el,
  row,
  btn,
  card,
  heading,
  render,
  modal,
  tag,
  field,
  form,
  save,
  diff,
} from '../ui/dom.js';
import { detail } from './pipeline.js';
const platforms = { instagram: 'Instagram', youtube: 'YouTube' },
  statuses = { none: '미사용', planned: '기획 중', used: '사용 완료' };
const filters = ['', '', '', ''];
let query = '';
function edit(r = {}) {
  const p = field('채널', r.platform || 'instagram', platforms),
    url = field('URL', r.canonicalUrl, 'url', true),
    ext = field('외부 ID', r.externalId),
    account = field('계정', r.accountLabel, 'text', true);
  const date = field(
      '캡처 시각 (KST)',
      kst(r.capturedAt || now()),
      'datetime-local',
      true,
    ),
    nums = [0, 1, 3].map((i) => {
      const n = field(labels[i], r.metrics?.[keys[i]], 'number');
      n.min = 0;
      return n;
    });
  const text = field('첫 3초 문구', r.hook?.first3sText),
    visual = field('화면 설명', r.hook?.visual),
    tags = field('태그 (쉼표 구분)', r.tags?.join(', ')),
    memo = field('메모', r.memo, 'area'),
    status = field('재활용', r.reuseStatus || 'none', statuses);
  modal(
    '레퍼런스 ' + (r.id ? '편집' : '추가'),
    form(
      [p, url, ext, account, date, ...nums, text, visual, tags, memo, status],
      () => {
        const next = {
          ...r,
          platform: p.value,
          canonicalUrl: canonical(url.value),
          externalId: ext.value.trim() || null,
          accountLabel: account.value,
          capturedAt: new Date(date.value + '+09:00').toISOString(),
          metrics: Object.fromEntries(
            nums.map((n, i) => [
              ['views', 'likes', 'saves'][i],
              n.value === '' ? null : Number(n.value),
            ]),
          ),
          tags: tags.value
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
          hook: { first3sText: text.value, visual: visual.value },
          memo: memo.value,
          reuseStatus: status.value,
        };
        return save((w) => {
          const old = duplicate(
            w.references.filter((x) => x.id !== r.id),
            next,
          );
          if (old) throw Object.assign(Error('중복'), { old });
          put(w, 'references', next);
        }).catch((e) => {
          if (!e.old) throw e;
          const old = e.old,
            merged = {
              ...old,
              ...next,
              id: old.id,
              revision: old.revision,
              externalId: next.externalId || old.externalId,
              tags: [...new Set([...old.tags, ...next.tags])],
              memo: [old.memo, next.memo].filter(Boolean).join('\n'),
            };
          for (const k of Object.keys(merged.metrics))
            merged.metrics[k] ??= old.metrics[k];
          modal(
            '중복 레퍼런스',
            heading(old.accountLabel),
            diff(old, merged),
            row(
              btn('기존 카드 열기', () => edit(old)),
              btn(
                '병합',
                () => save((w) => put(w, 'references', merged)),
                true,
              ),
            ),
          );
        });
      },
    ),
  );
}
export function references() {
  const all = data.references;
  const fields = [
    ['채널', platforms],
    ['계정', all.map((x) => x.accountLabel)],
    ['태그', all.flatMap((x) => x.tags)],
    ['재활용', statuses],
  ].map(([label, opts], i) => {
    const f = field(label, filters[i], {
      '': '전체',
      ...(Array.isArray(opts)
        ? Object.fromEntries(opts.map((x) => [x, x]))
        : opts),
    });
    f.onchange = () => {
      filters[i] = f.value;
      render();
    };
    return f.box;
  });
  const search = field('검색', query, 'search');
  search.onsearch = () => {
    query = search.value.trim();
    render();
  };
  search.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      query = search.value.trim();
      render();
    }
  };
  const list = all.filter(
    (r) =>
      [
        r.accountLabel,
        r.canonicalUrl,
        r.memo,
        r.hook.first3sText,
        r.hook.visual,
        ...r.tags,
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      [r.platform, r.accountLabel, r.tags, r.reuseStatus].every(
        (v, i) => !filters[i] || [v].flat().includes(filters[i]),
      ),
  );
  return el(
    'div.stack',
    row(
      btn('+ 수동 추가', () => edit(), true),
      btn('가져오기', () => (location.hash = '#/settings')),
      ...fields,
      search.box,
      btn('검색 적용', () => {
        query = search.value.trim();
        render();
      }),
    ),
    !list.length &&
      '일치하는 자료가 없습니다. 필터를 바꾸거나 수동 추가하세요.',
    el(
      'div.grid',
      list.map((r) =>
        card(
          row(
            tag(platforms[r.platform]),
            tag(statuses[r.reuseStatus]),
            kst(r.capturedAt).slice(0, 10),
          ),
          heading(r.accountLabel),
          el('small', r.canonicalUrl),
          el(
            'p',
            row(
              [0, 1, 3].map(
                (i) =>
                  labels[i] +
                  ' ' +
                  number(
                    r.metrics[keys[i]],
                    data.evidence[r.evidenceByMetric?.[keys[i]]]?.reason,
                  ),
              ),
            ),
          ),
          el('b', '첫 3초 · ', r.hook.first3sText),
          el('p', r.hook.visual),
          row(r.tags.map((t) => tag('#' + t))),
          el('p.muted', '메모 · ', r.memo),
          row(
            btn('편집', () => edit(r)),
            btn('우리 콘텐츠에 연결', () => detail(undefined, false, r), true),
          ),
        ),
      ),
    ),
  );
}
