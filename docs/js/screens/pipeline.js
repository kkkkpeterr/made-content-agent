import { data } from '../store/db.js';
import { stages, formats, put, kst, canonical, uid } from '../domain/core.js';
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
  choices,
  channel,
} from '../ui/dom.js';
import { request } from './collab.js';
let day = '2026-12-14',
  view = '월간';
const assets = (x) =>
  x.assetIds.map((id) => data.assets.find((a) => a.id === id));
const missing = (x) =>
  !x.assetIds.length ||
  assets(x).some((a) => !a?.url) ||
  x.referenceIds.some((id) => !data.references.some((r) => r.id === id));
const utc = (n) =>
  n.value ? new Date(n.value + '+09:00').toISOString() : null;
export function detail(x, show = false, ref) {
  x ??= {
    title: ref?.hook.first3sText || '',
    channelId:
      data.channels.find((c) => c.platform === ref?.platform)?.id ||
      data.channels[0].id,
    format: ref?.platform === 'youtube' ? 'short' : 'reel',
    stage: 'idea',
    scheduledAt: day + 'T01:00:00Z',
    referenceIds: ref ? [ref.id] : [],
    assetIds: [],
    taskIds: [],
    postId: null,
  };
  if (show) return modal(x.title, summary(x));
  const title = field('제목', x.title, 'text', true),
    ch = field('채널', x.channelId, choices(data.channels, 'label')),
    fmt = field('포맷', x.format, formats),
    owner = field('담당', x.ownerId),
    stage = field('상태', x.stage, stages),
    date = field('예정일 (KST)', kst(x.scheduledAt), 'datetime-local'),
    reason = field('차단 사유', x.blockedReason),
    copy = field('대본', x.draftText, 'area');
  const refs = field(
    '레퍼런스 (다중 선택)',
    null,
    choices(data.references, 'accountLabel'),
  );
  refs.multiple = true;
  for (const o of refs.options) o.selected = x.referenceIds.includes(o.value);
  const files = field(
    '완성 파일 HTTPS 주소 (순서대로 한 줄에 하나)',
    assets(x)
      .map((a) => a?.url)
      .join('\n'),
    'area',
  );
  const url = field('확인한 게시 링크', x.publishedUrl, 'url'),
    published = field(
      '확인한 발행 시각 (KST)',
      kst(x.publishedAt),
      'datetime-local',
    );
  stage.onchange = () => {
    url.required = published.required = stage.value === 'published';
    date.required = stage.value === 'scheduled';
  };
  stage.onchange();
  modal(
    x.id ? '제작 카드' : '새 기획 카드',
    x.id && btn('협업 요청 만들기', () => request(x)),
    form(
      [
        title,
        ch,
        fmt,
        owner,
        stage,
        el('small', '예약은 내부 일정이며 실제 게시하지 않습니다.'),
        date,
        refs,
        files,
        reason,
        copy,
        url,
        published,
      ],
      () =>
        save((w) => {
          const links = files.value
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean)
            .map(canonical);
          const added = [];
          const assetIds = links.map((link) => {
            const existing = w.assets.find((a) => a.url === link);
            if (existing) return existing.id;
            const a = {
              id: uid(),
              kind: {
                reel: 'video_9_16',
                short: 'video_9_16',
                video: 'video_long',
                carousel: 'carousel_panel',
                brief_pdf: 'daily_pdf',
              }[fmt.value],
              title: title.value,
              url: link,
              access: 'internal',
            };
            added.push(a);
            return a.id;
          });
          const referenceIds = Array.from(refs.selectedOptions, (o) => o.value);
          const next = {
            ...x,
            title: title.value,
            channelId: ch.value,
            format: fmt.value,
            stage: stage.value,
            ownerId: owner.value,
            scheduledAt: utc(date),
            publishedAt: utc(published),
            publishedUrl: url.value ? canonical(url.value) : null,
            referenceIds,
            assetIds,
            blockedReason: reason.value,
            draftText: copy.value,
          };
          try {
            put(w, 'contentItems', next);
          } catch (e) {
            e.added = added;
            throw e;
          }
          added.forEach((a) => put(w, 'assets', a));
          for (const r of w.references.filter((r) =>
            referenceIds.includes(r.id),
          )) {
            const status =
              next.stage === 'published'
                ? 'used'
                : r.reuseStatus === 'none'
                  ? 'planned'
                  : r.reuseStatus;
            if (status !== r.reuseStatus)
              put(w, 'references', { ...r, reuseStatus: status });
          }
          if (next.scheduledAt) day = kst(next.scheduledAt).slice(0, 10);
        }),
    ),
  );
}
function summary(x) {
  return el(
    'div',
    el('small', channel(x.channelId)),
    el('p', formats[x.format], ' · ', stages[x.stage]),
    el('p', kst(x.scheduledAt).replace('T', ' ') || '미정'),
    missing(x) && tag('파일 누락 / 참조 검토'),
  );
}
export function pipeline(show) {
  const items = data.contentItems,
    mode = show ? '칸반' : view;
  const tile = (x) =>
    card(
      btn(x.title, () => detail(x, show)),
      summary(x),
      !show && el('p', x.ownerId, x.blockedReason && ' · ' + x.blockedReason),
    );
  const list = (xs) =>
    xs.length ? xs.map(tile) : el('small', '등록된 카드 없음');
  const month = day.slice(0, 7),
    [y, m] = month.split('-').map(Number);
  const move = (n) => {
    day = new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
    render();
  };
  const scheduled = (d) =>
    items.filter((x) => kst(x.scheduledAt).startsWith(d));
  const calendar = () =>
    el(
      'div.grid',
      el(
        'div.stack',
        row(
          btn('이전 달', () => move(-1)),
          heading(month),
          btn('다음 달', () => move(1)),
        ),
        el(
          'div.calendar',
          ...'일월화수목금토',
          Array.from(
            { length: new Date(Date.UTC(y, m - 1, 1)).getUTCDay() },
            () => el('span'),
          ),
          Array.from(
            { length: new Date(Date.UTC(y, m, 0)).getUTCDate() },
            (_, i) => {
              const d = month + '-' + String(i + 1).padStart(2, '0'),
                b = btn(
                  i + 1,
                  () => {
                    day = d;
                    render();
                  },
                  day === d,
                ),
                count = scheduled(d).length;
              b.setAttribute('aria-label', d + ' 일정 ' + count + '건');
              if (count) b.classList.add('due');
              return b;
            },
          ),
        ),
      ),
      el('div.stack', heading(day + ' 일정'), list(scheduled(day))),
    );
  return el(
    'div.stack',
    !show &&
      row(
        ['월간', '목록', '칸반'].map((t) =>
          btn(
            t,
            () => {
              view = t;
              render();
            },
            view === t,
          ),
        ),
        btn('+ 기획 카드', () => detail()),
      ),
    el('small', '예약은 내부 일정입니다. 발행은 확인한 이력만 기록합니다.'),
    mode === '월간'
      ? calendar()
      : mode === '목록'
        ? el('div.grid', list(items))
        : el(
            'div.board',
            Object.entries(stages).map(([k, t]) => {
              const xs = items.filter((x) => x.stage === k);
              return el('section', heading(t + ' · ' + xs.length), list(xs));
            }),
          ),
    !show &&
      card(
        heading('검토 목록 · 파일 누락 / 깨진 참조'),
        row(items.filter(missing).map((x) => btn(x.title, () => detail(x)))),
      ),
  );
}
