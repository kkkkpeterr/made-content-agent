/**
 * JSON/CSV 가져오기: 같은 엔벌로프로 정규화 → 검사 → 계획(신규/갱신/충돌/실패) → 적용.
 * 같은 batchId는 두 번 적용하지 않는다. 행 누락은 삭제가 아니다.
 */

export const REFERENCE_FIELDS = [
  { field: 'referenceId', aliases: ['referenceid', 'refid', 'id', '레퍼런스id'] },
  { field: 'platform', aliases: ['platform', '채널', '플랫폼'] },
  { field: 'externalId', aliases: ['externalid', 'mediaid', 'videoid', '외부id'] },
  { field: 'url', aliases: ['url', 'link', 'permalink', 'canonicalurl', '링크'] },
  { field: 'accountLabel', aliases: ['accountlabel', 'account', 'username', '계정'] },
  { field: 'capturedAt', aliases: ['capturedat', 'captured', 'date', '캡처일'] },
  { field: 'views', aliases: ['views', 'viewcount', '조회', '조회수'] },
  { field: 'likes', aliases: ['likes', 'likecount', '좋아요'] },
  { field: 'saves', aliases: ['saves', 'saved', 'savecount', '저장', '저장수'] },
  { field: 'tags', aliases: ['tags', 'tag', '태그'] },
  { field: 'hookText', aliases: ['hooktext', 'hook', 'first3s', '첫3초'] },
  { field: 'hookVisual', aliases: ['hookvisual', 'first3svisual', '화면'] },
  { field: 'reuseStatus', aliases: ['reusestatus', 'reuse', '재활용'] },
  { field: 'memo', aliases: ['memo', 'note', '메모'] },
];

export const METRIC_FIELDS = [
  { field: 'channelId', aliases: ['channelid', 'channel', '채널'] },
  { field: 'postExternalId', aliases: ['postexternalid', 'postid', 'mediaid', 'videoid', '게시물'] },
  { field: 'localDate', aliases: ['localdate', 'date', '날짜'] },
  { field: 'capturedAt', aliases: ['capturedat', 'captured', '관측시각'] },
  { field: 'metricScope', aliases: ['metricscope', 'scope', '범위'] },
  { field: 'definitionVersion', aliases: ['definitionversion', 'defversion', '정의버전'] },
  { field: 'views', aliases: ['views', '조회', '조회수'] },
  { field: 'likes', aliases: ['likes', '좋아요'] },
  { field: 'comments', aliases: ['comments', '댓글'] },
  { field: 'saves', aliases: ['saves', '저장', '저장수'] },
];

export function hashString(input) {
  let hash = 2166136261;
  const text = String(input);
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/** RFC4180에 가까운 단순 CSV 파서(따옴표·줄바꿈 지원). */
export function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const src = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === ',') { row.push(field); field = ''; continue; }
    if (ch === '\r') continue;
    if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; continue; }
    field += ch;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  const nonEmpty = rows.filter((r) => r.some((c) => String(c).trim() !== ''));
  if (nonEmpty.length === 0) return { headers: [], rows: [] };
  const headers = nonEmpty[0].map((h) => String(h).trim());
  const data = nonEmpty.slice(1).map((cells, index) => {
    const obj = { __row: index + 2 };
    headers.forEach((header, i) => { obj[header] = cells[i] == null ? '' : String(cells[i]).trim(); });
    return obj;
  });
  return { headers, rows: data };
}

export function normalizeHeader(header) {
  return String(header).toLowerCase().replace(/[\s_-]/g, '');
}

function autoMapFor(fields, headers) {
  const mapping = {};
  for (const header of headers) {
    const norm = normalizeHeader(header);
    const hit = fields.find((f) => f.aliases.includes(norm) || normalizeHeader(f.field) === norm);
    if (hit && !Object.values(mapping).includes(hit.field)) mapping[header] = hit.field;
  }
  return mapping;
}

export function detectKind(headers) {
  const norm = headers.map(normalizeHeader);
  if (norm.some((h) => ['localdate', 'metricscope'].includes(h)) || norm.includes('postexternalid')) return 'metric';
  if (norm.some((h) => ['url', 'canonicalurl', 'referenceid', 'accountlabel'].includes(h))) return 'reference';
  return 'unknown';
}

export function buildMapping(headers, kind) {
  const fields = kind === 'metric' ? METRIC_FIELDS : REFERENCE_FIELDS;
  const mapping = autoMapFor(fields, headers);
  const unknown = headers.filter((h) => !mapping[h]);
  return { mapping, unknown };
}

function isHttps(url) {
  try { return new URL(url).protocol === 'https:'; } catch { return false; }
}

function toInt(value) {
  if (value == null || value === '') return null;
  const n = Number(String(value).replace(/[,\s]/g, ''));
  return Number.isFinite(n) ? Math.round(n) : null;
}

function applyRowMapping(row, mapping) {
  const out = {};
  for (const [header, field] of Object.entries(mapping)) {
    if (!field) continue;
    out[field] = row[header];
  }
  return out;
}

export function planCsvImport({ workspace, headers, rows, mapping, kind, batchId, fileName = '' }) {
  const posts = workspace.posts || [];
  const references = workspace.references || [];
  const items = [];

  for (const row of rows) {
    const mapped = applyRowMapping(row, mapping);

    if (kind === 'reference') {
      const url = mapped.url || mapped.canonicalUrl || '';
      const ref = {
        id: mapped.referenceId || null,
        platform: (mapped.platform || 'instagram').toLowerCase().trim(),
        externalId: mapped.externalId || null,
        canonicalUrl: url,
        accountLabel: mapped.accountLabel || '',
        capturedAt: mapped.capturedAt || '',
        metrics: { views: toInt(mapped.views), likes: toInt(mapped.likes), saves: toInt(mapped.saves) },
        hook: { first3sText: mapped.hookText || '', visual: mapped.hookVisual || '' },
        tags: String(mapped.tags || '').split(/[,|#]/).map((t) => t.trim()).filter(Boolean),
        memo: mapped.memo || '',
        reuseStatus: ['none', 'planned', 'used'].includes(mapped.reuseStatus) ? mapped.reuseStatus : 'none',
        evidenceRef: 'e_import',
        __row: row.__row,
      };
      const errors = [];
      if (!url) errors.push('url 없음');
      else if (!isHttps(url)) errors.push('HTTPS URL 아님');
      if (!['instagram', 'youtube', 'tiktok', 'blog'].includes(ref.platform)) errors.push('platform 값 확인');
      if (!ref.capturedAt || Number.isNaN(Date.parse(ref.capturedAt))) errors.push('capturedAt 날짜 형식 오류');

      if (errors.length) {
        items.push({ collection: 'references', row: row.__row, action: 'error', reasons: errors, entity: ref, raw: row });
        continue;
      }

      const known = references.find((r) => (ref.externalId && r.externalId === ref.externalId && r.platform === ref.platform)
        || (!ref.externalId && r.canonicalUrl && r.canonicalUrl.includes(url.replace(/^https:\/\//, ''))));
      if (known) items.push({ collection: 'references', row: row.__row, action: 'update', existingId: known.id, baseRevision: known.revision, entity: ref, raw: row });
      else items.push({ collection: 'references', row: row.__row, action: 'new', entity: ref, raw: row });
      continue;
    }

    if (kind === 'metric') {
      const channel = (workspace.channels || []).find((c) => c.id === mapped.channelId || c.handle === mapped.channelId);
      const post = posts.find((p) => p.externalId === mapped.postExternalId);
      const errors = [];
      if (!channel) errors.push('알 수 없는 channelId');
      if (!post) errors.push('알 수 없는 postExternalId');
      if (!mapped.localDate || Number.isNaN(Date.parse(mapped.localDate))) errors.push('localDate 형식 오류');
      const entity = {
        postId: post?.id || null,
        localDate: mapped.localDate,
        capturedAt: mapped.capturedAt || `${mapped.localDate}T00:00:00Z`,
        metricScope: mapped.metricScope || 'media.lifetime.observed',
        definitionVersion: mapped.definitionVersion || 'demo-v1',
        values: { views: toInt(mapped.views), likes: toInt(mapped.likes), comments: toInt(mapped.comments), saves: toInt(mapped.saves), shares: null },
        evidenceByMetric: { views: 'e_import', likes: 'e_import', comments: 'e_import', saves: 'e_unavailable', shares: 'e_unavailable' },
        evidenceRef: 'e_import',
        __row: row.__row,
      };
      if (errors.length) {
        items.push({ collection: 'metricSnapshots', row: row.__row, action: 'error', reasons: errors, entity, raw: row });
      } else {
        items.push({ collection: 'metricSnapshots', row: row.__row, action: 'new', entity, raw: row });
      }
      continue;
    }

    items.push({ collection: null, row: row.__row, action: 'error', reasons: ['열을 해석할 수 없음'], raw: row });
  }

  return { batchId, fileName, kind, items, counts: countItems(items) };
}

export function planJsonImport({ workspace, envelope, rawText, fileName = '' }) {
  const items = [];
  const arrays = {
    channels: envelope.channels || [],
    posts: envelope.posts || [],
    references: envelope.references || [],
    metricSnapshots: envelope.metricSnapshots || [],
    contentItems: envelope.contentItems || [],
    assets: envelope.assets || [],
    handoffs: envelope.handoffs || [],
  };

  for (const [collection, rows] of Object.entries(arrays)) {
    const existingList = workspace[collection] || [];
    for (const row of rows) {
      const reasons = [];
      if (row.url && !isHttps(row.url) && row.url.includes('://')) reasons.push('HTTPS URL 아님');
      if (row.canonicalUrl && !isHttps(row.canonicalUrl)) reasons.push('canonicalUrl이 HTTPS 아님');
      if (!row.id) reasons.push('id 없음');
      if (reasons.length) {
        items.push({ collection, action: 'error', reasons, entity: row, raw: row });
        continue;
      }
      const known = existingList.find((e) => e.id === row.id);
      if (!known) {
        items.push({ collection, action: 'new', entity: { ...row, revision: row.revision || 1 }, raw: row });
        continue;
      }
      if (Number(row.revision || 1) !== Number(known.revision || 1)) {
        items.push({
          collection, action: 'conflict', existingId: known.id, baseRevision: row.revision,
          currentRevision: known.revision, entity: row, raw: row,
        });
        continue;
      }
      items.push({ collection, action: 'update', existingId: known.id, baseRevision: known.revision, entity: row, raw: row });
    }
  }

  const batchId = envelope.batchId || `json_${hashString(rawText || JSON.stringify(envelope))}`;
  return { batchId, fileName, kind: 'json', envelope, items, counts: countItems(items) };
}

export function countItems(items) {
  const counts = { new: 0, update: 0, conflict: 0, error: 0, total: items.length };
  for (const item of items) counts[item.action] += 1;
  return counts;
}

export function failedRowsCsv(plan) {
  const failed = plan.items.filter((i) => i.action === 'error' || i.action === 'conflict');
  if (!failed.length) return '';
  const headerSet = new Set();
  failed.forEach((i) => Object.keys(i.raw || {}).forEach((k) => { if (k !== '__row') headerSet.add(k); }));
  const headers = [...headerSet];
  const line = (cells) => cells.map((c) => {
    const s = c == null ? '' : String(c);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',');
  const out = [line(['row', ...headers])];
  for (const item of failed) {
    out.push(line([item.row ?? '', ...headers.map((h) => item.raw?.[h] ?? '')]));
  }
  return out.join('\n');
}

export function downloadText(filename, text, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
