import { data } from '../store/db.js';
import { put, uid, now } from '../domain/core.js';
import {
  el,
  row,
  btn,
  card,
  heading,
  modal,
  tag,
  field,
  form,
  save,
  diff,
  conflict,
} from '../ui/dom.js';
const kinds = {
  research: '우동이 리서치',
  copy_draft: '동동이 카피·대본',
  implementation: '구현 요청',
};
export function request(x) {
  const kind = field('작업 유형', 'research', kinds);
  modal(
    x.title,
    form(
      [
        kind,
        el('small', '구현 요청에는 가상 스키마와 합격 기준만 사용하세요.'),
      ],
      () =>
        save((w) => {
          const id = uid(),
            item = put(w, 'contentItems', {
              ...x,
              taskIds: [...x.taskIds, id],
            });
          put(w, 'handoffs', {
            id,
            itemId: x.id,
            kind: kind.value,
            from: 'operator',
            to: {
              research: 'udong',
              copy_draft: 'dongdong',
              implementation: 'codex',
            }[kind.value],
            status: 'requested',
            inputRefs: kind.value === 'implementation' ? [] : x.referenceIds,
            baseItemRevision: item.revision,
            output: { draftText: '' },
            approval: null,
          });
        }, 'AI 협업에 요청을 추가했습니다'),
      '요청 만들기',
    ),
  );
}
function review(t, x) {
  const draft = field('초안', t.output.draftText, 'area', true),
    who = field('승인자', '', 'text', true);
  const research = t.kind === 'research';
  const approve = t.status === 'awaiting_review';
  const action = approve
    ? '승인 및 카드 적용'
    : research
      ? '동동이에게 전달'
      : '담당 검토 요청';
  const compare = el('div');
  draft.oninput = () =>
    compare.replaceChildren(
      diff({ 대본: x.draftText || '' }, { 대본: draft.value }),
    );
  draft.oninput();
  function submit(choice, base = x.revision) {
    return save((w) => {
      const current = w.contentItems.find((v) => v.id === x.id);
      if (
        approve &&
        t.kind === 'copy_draft' &&
        (current.revision !== base ||
          (choice === undefined && base !== t.baseItemRevision))
      ) {
        throw Object.assign(Error('충돌'), { item: current });
      }
      const next = { ...t, output: { ...t.output, draftText: draft.value } };
      if (approve) {
        if (choice === 0) {
          next.status = 'rejected';
        } else {
          next.status = 'approved';
          next.approval = { by: who.value, at: now() };
          if (t.kind === 'copy_draft') {
            const changed = { ...current, draftText: draft.value };
            if (choice === 2) {
              const clone = put(
                w,
                'contentItems',
                {
                  ...changed,
                  id: uid(),
                  title: x.title + ' (복사본)',
                  stage: 'idea',
                  postId: null,
                  publishedAt: null,
                  publishedUrl: null,
                  taskIds: [],
                },
                0,
              );
              next.appliedItemId = clone.id;
            } else put(w, 'contentItems', changed, base);
          }
        }
      } else if (research) {
        Object.assign(next, {
          kind: 'copy_draft',
          from: 'udong',
          to: 'dongdong',
          status: 'draft',
          researchText: draft.value,
        });
      } else next.status = 'awaiting_review';
      put(w, 'handoffs', next);
    }).catch((e) => {
      if (!e.item) throw e;
      conflict(
        'contentItems',
        e.item,
        { draftText: draft.value, revision: t.baseItemRevision },
        (i) => submit(i, e.item.revision),
      );
    });
  }
  modal(
    x.title,
    form([draft, compare, ...(approve ? [who] : [])], () => submit(), action),
  );
}
export function collab() {
  const lanes = [
    '우동이 리서치',
    '동동이 카피·대본',
    '담당 검토',
    '승인',
    '구현 요청',
    '반려',
  ];
  const lane = (t) =>
    t.status === 'approved'
      ? 3
      : t.status === 'rejected'
        ? 5
        : t.status === 'awaiting_review'
          ? 2
          : t.kind === 'implementation'
            ? 4
            : t.kind === 'research'
              ? 0
              : 1;
  return el(
    'div.stack',
    row(
      btn(
        '제작 카드에서 협업 요청 만들기',
        () => (location.hash = '#/pipeline'),
        true,
      ),
      '승인해도 게시되지 않습니다.',
    ),
    el(
      'div.grid',
      lanes.map((name, i) => {
        const tasks = data.handoffs.filter((t) => lane(t) === i);
        return card(
          heading(name + ' · ' + tasks.length),
          !tasks.length && el('small', '대기 중인 작업이 없습니다.'),
          tasks.map((t) => {
            const x = data.contentItems.find((x) => x.id === t.itemId);
            return el(
              'section',
              el('b', x.title),
              el('p.muted', t.id, ' · baseItemRevision ', t.baseItemRevision),
              el('p', t.output.draftText),
              t.approval
                ? tag(t.approval.by + ' · ' + t.approval.at)
                : i !== 5 &&
                    row(
                      x.revision !== t.baseItemRevision && tag('버전 충돌'),
                      btn('초안 · 변경 비교', () => review(t, x)),
                    ),
            );
          }),
        );
      }),
    ),
  );
}
