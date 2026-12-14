import {
  keys,
  put,
  canonical,
  duplicate,
  seen,
  formats,
  stages,
  kst,
} from './core.js';
export const columns =
  'id referenceId platform externalId url canonicalUrl accountLabel capturedAt views likes comments saves shares tags hookText hookVisual reuseStatus channelId postExternalId postId localDate metricScope definitionVersion sourceLabel baseRevision revision title format scheduledAt itemId baseItemRevision draftText kind'.split(
    ' ',
  );
export function csv(text) {
  const rows = [],
    cells = [];
  let quote = false,
    value = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quote && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quote = !quote;
    } else if (!quote && (c === ',' || c === '\n' || c === '\r')) {
      cells.push(value);
      value = '';
      if (c !== ',') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        if (cells.some(Boolean)) rows.push([...cells]);
        cells.length = 0;
      }
    } else value += c;
  }
  if (quote) throw Error('CSV 따옴표를 확인하세요');
  if (value || cells.length) rows.push([...cells, value]);
  return rows;
}
function check(ok, msg) {
  if (!ok) throw Error(msg);
}
const str = (v) => typeof v === 'string' && !!v.trim();
const time = (v) =>
  str(v) &&
  /^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(v) &&
  Number.isFinite(Date.parse(v));
const integer = (v) => Number.isSafeInteger(v) && v > 0;
const types = ['references', 'metricSnapshots', 'contentItems', 'handoffs'];
export function envelope(d, w) {
  check(
    d.schemaVersion === '1.0.0' &&
      d.workspaceId === w.workspaceId &&
      d.timezone === 'Asia/Seoul' &&
      d.isSynthetic === true &&
      str(d.source) &&
      str(d.batchId) &&
      time(d.exportedAt),
    '가상 워크스페이스의 버전·ID·KST·출처·시각을 확인하세요',
  );
}
export function readJSON(d, w) {
  envelope(d, w);
  const entries = types.flatMap((type) =>
    (d[type] || []).map((r) => ({
      type,
      r: r?.evidenceByMetric
        ? {
            ...r,
            sourceLabel:
              r.sourceLabel ||
              d.evidence?.[r.evidenceByMetric.views]?.sourceLabel ||
              d.source,
          }
        : r,
    })),
  );
  return { entries, batchId: d.batchId };
}
function metrics(r) {
  return Object.fromEntries(
    keys.map((k) => {
      const v = (r.values || r.metrics || r)[k];
      check(
        v == null ||
          v === '' ||
          ((typeof v === 'number' ||
            (typeof v === 'string' && /^\d+$/.test(v))) &&
            Number.isSafeInteger(+v) &&
            +v >= 0),
        k + ' 숫자 오류',
      );
      return [k, v == null || v === '' ? null : +v];
    }),
  );
}
function validRef(r) {
  check(
    ['instagram', 'youtube'].includes(r.platform) &&
      str(r.accountLabel) &&
      time(r.capturedAt) &&
      (!r.externalId || str(r.externalId)),
    '채널·계정·캡처 시각 확인',
  );
  check(
    ['none', 'planned', 'used'].includes(r.reuseStatus) &&
      Array.isArray(r.tags) &&
      r.tags.every(str) &&
      typeof r.hook?.first3sText === 'string' &&
      typeof r.hook.visual === 'string',
    '태그·훅·재활용 오류',
  );
  canonical(r.canonicalUrl);
  metrics(r.metrics);
}
function validSnapshot(r, w) {
  check(
    w.posts.some((p) => p.id === r.postId) &&
      time(r.capturedAt) &&
      kst(r.capturedAt).slice(0, 10) === r.localDate,
    '게시물 또는 KST 날짜 오류',
  );
  check(
    r.metricScope === 'media.lifetime.observed' && str(r.definitionVersion),
    '누적 범위 또는 정의 오류',
  );
  metrics(r.values);
}
function importRow(w, type, r, batchId, n, choice) {
  const id = r.id || r.referenceId || batchId + '-' + n;
  check(
    (r.baseRevision == null ||
      r.baseRevision === '' ||
      integer(+r.baseRevision) ||
      +r.baseRevision === 0) &&
      str(id) &&
      (!('revision' in r) || integer(+r.revision)),
    'ID·버전 오류',
  );
  const old = w[type].find((x) => x.id === id);
  let next = { ...old, id },
    base = Number(r.baseRevision ?? r.revision ?? 0);
  check(Number.isSafeInteger(base) && base >= 0, '기준 버전 오류');
  if (type === 'references') {
    Object.assign(next, {
      canonicalUrl: canonical(r.canonicalUrl || r.url),
      platform: r.platform,
      accountLabel: r.accountLabel,
      capturedAt: r.capturedAt,
      externalId: r.externalId || null,
      metrics: metrics(r),
      tags: Array.isArray(r.tags)
        ? r.tags
        : String(r.tags || '')
            .split(/[,|]/)
            .map((x) => x.trim())
            .filter(Boolean),
      hook: {
        first3sText: r.hook?.first3sText ?? r.hookText ?? '',
        visual: r.hook?.visual ?? r.hookVisual ?? '',
      },
      reuseStatus: old?.reuseStatus || r.reuseStatus || 'none',
      memo: old?.memo || '',
    });
    validRef(next);
    const match = duplicate(
      w.references.filter((x) => x.id !== id),
      next,
    );
    if (match) {
      check(!old, '다른 카드와 중복');
      next = {
        ...match,
        ...next,
        id: match.id,
        memo: match.memo,
        reuseStatus: match.reuseStatus,
        externalId: next.externalId || match.externalId,
      };
      base = -1;
    }
  } else if (type === 'metricSnapshots') {
    const post = w.posts.find((p) =>
      r.postId
        ? p.id === r.postId
        : p.channelId === r.channelId && p.externalId === r.postExternalId,
    );
    const { localDate, capturedAt, metricScope, definitionVersion } = r;
    Object.assign(next, {
      postId: post?.id,
      localDate,
      capturedAt,
      metricScope,
      definitionVersion,
      values: metrics(r),
    });
    validSnapshot(next, w);
    const same = w.metricSnapshots.find((s) =>
      ['postId', 'localDate', 'metricScope', 'definitionVersion'].every(
        (k) => s[k] === next[k],
      ),
    );
    check(!old || same === old, '관측 자연키 변경 불가');
    if (same) {
      check(
        Date.parse(capturedAt) > Date.parse(same.capturedAt),
        '기존 관측과 같거나 오래된 시각',
      );
      next.id = same.id;
      if (!old && r.baseRevision == null) base = same.revision;
    }
    check(str(r.sourceLabel), '관측 출처 누락');
  } else if (type === 'contentItems') {
    check(
      str(r.title) &&
        w.channels.some((c) => c.id === r.channelId) &&
        Object.hasOwn(formats, r.format) &&
        time(r.scheduledAt),
      '채널·제목·포맷·예정일 확인',
    );
    next = {
      stage: 'idea',
      ownerId: '',
      referenceIds: [],
      assetIds: [],
      taskIds: [],
      publishedAt: null,
      postId: null,
      ...next,
      title: r.title,
      channelId: r.channelId,
      format: r.format,
      scheduledAt: r.scheduledAt,
    };
  } else {
    check(
      old &&
        old.kind === 'copy_draft' &&
        !old.approval &&
        old.status !== 'rejected' &&
        old.itemId === r.itemId &&
        str(r.output?.draftText ?? r.draftText) &&
        integer(+r.baseItemRevision),
      '기존 카피 요청·초안·버전 확인',
    );
    next.output = { draftText: r.output?.draftText ?? r.draftText };
    next.status = 'awaiting_review';
    next.baseItemRevision = +r.baseItemRevision;
  }
  const current = w[type].find((x) => x.id === next.id);
  if (current && current.revision !== base) {
    if (!choice || choice.revision !== current.revision)
      return { status: '충돌', current, next };
    if (choice.action === 0) return { status: '유지' };
    if (choice.action === 2) {
      check(
        ['references', 'contentItems'].includes(type),
        '고유 관측·작업은 복사 불가',
      );
      next.id = batchId + '-copy-' + n;
      check(!w[type].some((x) => x.id === next.id), '복사본 ID 중복');
      if (type === 'references') next.externalId = null;
      else
        Object.assign(next, {
          taskIds: [],
          stage: 'idea',
          postId: null,
          publishedAt: null,
          publishedUrl: null,
        });
    }
  }
  const existing = w[type].find((x) => x.id === next.id);
  if (type === 'metricSnapshots' || type === 'references') {
    const key = 'import-' + batchId + '-' + n;
    w.evidence[key] = {
      origin: 'import',
      status: '추정',
      sourceLabel: str(r.sourceLabel) ? r.sourceLabel : '가져오기',
      sourceUrl: null,
      asOf: r.capturedAt,
    };
    next.evidenceByMetric = Object.fromEntries(
      keys.map((k) => [
        k,
        (next.values || next.metrics)[k] == null &&
        w.evidence[existing?.evidenceByMetric?.[k]]?.reason === 'UNSUPPORTED'
          ? existing.evidenceByMetric[k]
          : key,
      ]),
    );
  }
  put(w, type, next, existing?.revision || 0);
  return { status: existing ? '갱신' : '신규' };
}
export function apply(target, batch, choices = {}) {
  const w = structuredClone(target);
  const { entries, batchId } = batch;
  if (seen(w, batchId)) return { duplicate: true, rows: [] };
  const rows = entries.map(({ type, r, error }, i) => {
    try {
      if (error) throw Error(error);
      return { ...importRow(w, type, r, batchId, i, choices[i]), i, type, r };
    } catch (e) {
      return { i, type, r, status: '실패', reason: e.message };
    }
  });
  if (
    rows.some((x) => ['신규', '갱신', '유지'].includes(x.status)) &&
    !rows.some((x) => x.status === '충돌')
  )
    (w.batches ??= []).push(batchId);
  if (!rows.some((x) => x.status === '충돌')) Object.assign(target, w);
  return { rows };
}
export function restore(d, w) {
  envelope(d, w);
  check(
    !/\"(?:api[_-]?key|access[_-]?token|password|secret|phone|email|address)\"\s*:/i.test(
      JSON.stringify(d),
    ),
    '민감 열을 제거하세요',
  );
  check(
    d.evidence &&
      typeof d.evidence === 'object' &&
      !Array.isArray(d.evidence) &&
      Array.isArray(d.batches ?? []) &&
      d.channels.length === 3,
    '백업 구조 오류',
  );
  for (const type of [...types, 'channels', 'posts', 'assets']) {
    const ids = new Set();
    check(Array.isArray(d[type]), '백업 배열 오류');
    for (const r of d[type]) {
      check(
        str(r.id) && !ids.has(r.id) && integer(r.revision) && time(r.updatedAt),
        '잘못된 레코드 ' + type,
      );
      ids.add(r.id);
    }
  }
  const has = (type, id) => d[type].some((x) => x.id === id);
  for (const c of d.channels)
    check(hasChannel(w, c) && str(c.label), '채널 오류');
  for (const p of d.posts) {
    check(has('channels', p.channelId) && str(p.title), '게시물 오류');
    canonical(p.url);
  }
  for (const a of d.assets) canonical(a.url);
  d.references.forEach(validRef);
  d.metricSnapshots.forEach((r) => validSnapshot(r, d));
  for (const x of d.contentItems) {
    check(
      has('channels', x.channelId) &&
        str(x.title) &&
        Object.hasOwn(formats, x.format) &&
        Object.hasOwn(stages, x.stage) &&
        [x.taskIds, x.assetIds, x.referenceIds].every(Array.isArray) &&
        (!x.scheduledAt || time(x.scheduledAt)) &&
        (!x.publishedAt || time(x.publishedAt)),
      '제작 카드 오류',
    );
    if (x.stage === 'published') {
      check(time(x.publishedAt), '발행 시각 오류');
      canonical(x.publishedUrl || d.posts.find((p) => p.id === x.postId)?.url);
    }
  }
  for (const t of d.handoffs)
    check(
      has('contentItems', t.itemId) &&
        integer(t.baseItemRevision) &&
        typeof t.output?.draftText === 'string',
      '협업 참조 오류',
    );
  return d;
}
function hasChannel(w, c) {
  return w.channels.some((x) => x.id === c.id && x.platform === c.platform);
}
