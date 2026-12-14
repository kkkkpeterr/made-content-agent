import { data } from '../store/db.js';
import {
  keys,
  labels,
  shift,
  change,
  signed,
  number,
  kst,
} from '../domain/core.js';
import { el, row, btn, card, heading, render, modal, tag } from '../ui/dom.js';
import { detail } from './pipeline.js';
let index = 0,
  days = 7;
function chart(series) {
  const canvas = el('canvas');
  canvas.width = 220;
  canvas.height = 88;
  canvas.setAttribute(
    'aria-label',
    '일별 누적 조회 ' + series.map((v) => number(v)).join(' / '),
  );
  const ctx = canvas.getContext('2d'),
    values = series.filter(Number.isFinite),
    min = Math.min(...values);
  ctx.strokeStyle = '#997132';
  ctx.lineWidth = 4;
  series.forEach((v, i) => {
    if (!Number.isFinite(v)) return;
    const x = 6 + (208 * i) / days,
      y = 80 - (72 * (v - min)) / (Math.max(...values) - min || 1);
    if (!Number.isFinite(series[i - 1])) ctx.beginPath();
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillRect(x - 4, y - 4, 8, 8);
  });
  return canvas;
}
export function metrics(show) {
  const c = data.channels[index],
    posts = data.posts.filter((p) => p.channelId === c.id);
  const snapshots = data.metricSnapshots
    .filter(
      (s) =>
        s.metricScope === 'media.lifetime.observed' &&
        posts.some((p) => p.id === s.postId),
    )
    .sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt));
  const end = snapshots[0]?.localDate,
    start = end && shift(end, -days);
  const rows = posts.map((p) => {
    const history = snapshots.filter((s) => s.postId === p.id);
    const last = history[0],
      at = (d) =>
        history.find(
          (s) =>
            s.localDate === d &&
            s.definitionVersion === last?.definitionVersion,
        );
    const b = at(end),
      a = at(start);
    const stale = (s, k) =>
      data.evidence[s?.evidenceByMetric?.[k]]?.reason === 'STALE';
    const deltas = keys.map((k) =>
      stale(a, k) || stale(b, k) ? null : change(a, b, k, days),
    );
    function display(i) {
      const k = keys[i],
        reason = data.evidence[last?.evidenceByMetric?.[k]]?.reason;
      return deltas[i] ? signed(deltas[i].delta) : number(null, reason);
    }
    const item = data.contentItems.find((x) => x.postId === p.id);
    const open = () =>
      modal(
        p.title,
        el('p', p.url),
        el('p', '마지막 누적값 · ', kst(last?.capturedAt), ' KST'),
        keys.map((k, i) =>
          el(
            'p',
            labels[i],
            ' ',
            number(
              last?.values[k],
              data.evidence[last?.evidenceByMetric?.[k]]?.reason,
            ),
          ),
        ),
        item && btn('연결된 기획 카드', () => detail(item, show)),
      );
    return {
      deltas,
      display,
      cells: [
        el(
          'div',
          btn(p.title, open),
          last &&
            (last.localDate !== end || keys.some((k) => stale(last, k))) &&
            el(
              'p',
              '이전 관측 ',
              last.localDate,
              ' · 조회 ',
              number(last.values.views),
            ),
        ),
        ...labels.slice(0, 4).map((_, i) => display(i)),
        end &&
          chart(
            Array.from(
              { length: days + 1 },
              (_, i) => at(shift(start, i))?.values.views,
            ),
          ),
      ],
    };
  });
  const columns = ['게시물', ...labels.slice(0, 4), '누적 조회 추이'];
  return el(
    'div.stack',
    row(
      data.channels.map((x, i) =>
        btn(
          x.label,
          () => {
            index = i;
            render();
          },
          index === i,
        ),
      ),
    ),
    row(
      [7, 28].map((n) =>
        btn(
          n + '일',
          () => {
            days = n;
            render();
          },
          days === n,
        ),
      ),
      tag(
        '추적 게시물 ' +
          rows.filter((r) => r.deltas[0]).length +
          '/' +
          posts.length +
          '개',
      ),
      end
        ? '마지막 관측 ' +
            kst(snapshots[0].capturedAt).replace('T', ' ') +
            ' KST'
        : '관측 기록 없음',
    ),
    el(
      'div.stats',
      labels.slice(0, 4).map((label, i) => {
        const valid = rows.map((r) => r.deltas[i]).filter(Boolean),
          sum = (k) => valid.reduce((s, x) => s + x[k], 0);
        const value = valid.length
          ? signed(sum('delta'))
          : rows.length && rows.every((r) => r.display(i) === '미지원')
            ? '미지원'
            : '미확인';
        return card(
          el('b', label + ' 변화'),
          el('div.stat', value),
          el(
            'small',
            sum('base')
              ? signed(Math.round((sum('delta') * 1000) / sum('base')) / 10) +
                  '%'
              : '—',
            ' · ',
            valid.length,
            '개 집계',
          ),
        );
      }),
    ),
    card(
      heading('게시물별 변화'),
      end && el('p.muted', start, ' — ', end, ' · 동일 정의의 누적값 비교'),
      rows.length
        ? el(
            'table',
            el(
              'thead',
              el(
                'tr',
                columns.map((t) => el('th', t)),
              ),
            ),
            el(
              'tbody',
              rows.map((r) =>
                el(
                  'tr',
                  r.cells.map((v, i) => {
                    const td = el('td', v);
                    td.dataset.label = columns[i];
                    return td;
                  }),
                ),
              ),
            ),
          )
        : '이 채널에는 추적 게시물이 없습니다.',
    ),
    el(
      'small',
      '양 끝 관측값이 있는 게시물만 집계합니다. 선이 끊긴 날은 관측이 없으며 음수는 검증·취소에 따른 순감소일 수 있습니다.',
    ),
  );
}
