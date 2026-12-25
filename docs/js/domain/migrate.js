/**
 * 예전 샘플(가짜 fixture) 작업공간 정리.
 *
 * 앱 첫 버전은 docs/fixtures/workspace.demo.json 을 읽어 가짜 채널 수치·게시물·레퍼런스·
 * 기획 카드를 깔아 두었다. 지금은 그 파일을 쓰지 않으므로, 예전에 앱을 열었던 브라우저의
 * IndexedDB에는 그때 들어간 기록이 남아 있다. 이 함수는 화면을 열 때 한 번 돌면서
 * 그 잔여 기록만 골라 지운다. 새로고침 한 번이면 정리된다.
 *
 * 지우는 기준(가짜임을 알아볼 수 있는 표식만 본다)
 *  - id / externalId 에 demo 토막이 들어간 것 (ws_demo, ch_demo_*, demo_ig_media_*, ref_demo_09, batch_demo_01 …)
 *  - URL 호스트가 example.invalid 인 것
 *  - 값의 출처가 synthetic(가짜)로 적힌 지표 스냅샷
 *  - 위 가짜 레코드를 가리키는 카드·파일·협업 작업(끊어진 참조)
 *
 * 지우지 않는 것
 *  - 사용자가 앱에서 직접 만든 기획·제작·캘린더 카드, 레퍼런스, 가져오기 기록
 *  - 우동이 저장 보관함·AI 추천에서 온 레퍼런스(파일이 원본이라 다음 수집에서 다시 맞춰진다)
 *  - 유튜브 실측(youtube-live.json)에서 온 채널·게시물·스냅샷
 */
import { nowIso } from './merge.js';
import {
  WORKSPACE_ID, baseEvidence, ensureBaseChannels, ensureBaseSettings,
} from './workspace.js';

/** 'demo' 가 id 토막으로 들어간 값 (ws_demo, ch_demo_brand, demo_ig_media_01, ref_demo_09 …) */
const DEMO_TOKEN = /(^|_)demo(_|$)/i;
/** 예전 샘플이 쓰던 자리표시 URL */
const SAMPLE_URL = /^(https?:)?\/\/([^/]*\.)?example\.(invalid|com|net|org)(\/|$)/i;

export function isDemoId(value) {
  return typeof value === 'string' && DEMO_TOKEN.test(value);
}

export function isSampleUrl(value) {
  return typeof value === 'string' && SAMPLE_URL.test(value.trim());
}

function isSyntheticEvidence(entry) {
  if (!entry || typeof entry !== 'object') return false;
  if (entry.origin === 'synthetic') return true;
  return typeof entry.sourceLabel === 'string' && entry.sourceLabel.includes('가짜');
}

function looksLikeSampleMessage(text) {
  if (typeof text !== 'string') return false;
  return /가짜|데모|demo|fixture/i.test(text);
}

function dropByIdentity(list, predicate) {
  const kept = [];
  const removed = [];
  for (const row of list || []) {
    if (row && predicate(row)) removed.push(row);
    else kept.push(row);
  }
  return { kept, removed };
}

/**
 * @param {object} workspace 저장된 작업공간
 * @param {{now?: string}} options
 * @returns {{workspace: object, changed: boolean, removed: object}}
 */
export function removeLegacyDemoData(workspace, { now = nowIso() } = {}) {
  if (!workspace || typeof workspace !== 'object') {
    return { workspace, changed: false, removed: emptyRemoved() };
  }

  /* ── 출처: 가짜로 적힌 것은 빼고, 기본 출처 표기는 실사용 정의로 되돌린다 ── */
  const evidence = { ...(workspace.evidence || {}) };
  const syntheticKeys = new Set();
  for (const [key, entry] of Object.entries(evidence)) {
    if (isSyntheticEvidence(entry)) syntheticKeys.add(key);
  }
  for (const key of syntheticKeys) delete evidence[key];
  for (const [key, entry] of Object.entries(baseEvidence())) {
    const current = evidence[key];
    if (!current || isSyntheticEvidence(current) || current.status === '추정') evidence[key] = entry;
  }

  /* ── 게시물: 자리표시 URL·demo 외부 ID ── */
  const postsResult = dropByIdentity(workspace.posts, (p) => isDemoId(p.id) || isDemoId(p.externalId) || isSampleUrl(p.url) || syntheticKeys.has(p.evidenceRef));
  const keptPostIds = new Set(postsResult.kept.map((p) => p.id));

  /* ── 지표 스냅샷: 사라진 게시물에 붙은 것, 가짜 출처만 가진 것 ── */
  const snapshotsResult = dropByIdentity(workspace.metricSnapshots, (s) => {
    if (isDemoId(s.id)) return true;
    if (s.definitionVersion === 'demo-v1') return true;
    if (s.postId && !keptPostIds.has(s.postId)) return true;
    const refs = Object.values(s.evidenceByMetric || {}).filter(Boolean);
    return refs.length > 0 && refs.every((id) => syntheticKeys.has(id)) && !s.postId;
  });

  /* ── 레퍼런스: 자리표시 URL·demo 외부 ID ── */
  const refsResult = dropByIdentity(workspace.references, (r) => isDemoId(r.id) || isDemoId(r.externalId) || isSampleUrl(r.canonicalUrl));

  /* ── 파일: 자리표시 URL ── */
  const assetsResult = dropByIdentity(workspace.assets, (a) => isDemoId(a.id) || isSampleUrl(a.url) || isSampleUrl(a.thumbUrl));

  const removedIds = new Set([
    ...postsResult.removed.map((p) => p.id),
    ...refsResult.removed.map((r) => r.id),
    ...assetsResult.removed.map((a) => a.id),
  ]);

  /* ── 기획 카드: 사라진 레퍼런스·파일을 가리키던 카드 ── */
  const itemsResult = dropByIdentity(workspace.contentItems, (i) => {
    if (isDemoId(i.id)) return true;
    if (isDemoId(i.postId)) return true;
    const linked = [...(i.referenceIds || []), ...(i.assetIds || []), ...(i.taskIds || [])];
    return linked.some((id) => removedIds.has(id));
  });
  const keptItemIds = new Set(itemsResult.kept.map((i) => i.id));

  /* ── 협업 작업: 사라진 카드에 붙은 것 ── */
  const handoffsResult = dropByIdentity(workspace.handoffs, (t) => isDemoId(t.id) || (t.itemId && !keptItemIds.has(t.itemId)));

  /* ── 카드에 남은 끊어진 연결 정리 ── */
  const contentItems = itemsResult.kept.map((item) => {
    if (item.postId && !keptPostIds.has(item.postId)) return { ...item, postId: null };
    return item;
  });

  /* ── 채널: demo 채널을 빼고 기본 3채널을 보장. 'demo' 표기는 '연동 전'으로 ── */
  const channelsResult = dropByIdentity(workspace.channels, (c) => isDemoId(c.id));
  const channels = ensureBaseChannels(channelsResult.kept, now).map((c) => (c.dataSource === 'demo' ? { ...c, dataSource: 'unlinked', connected: false } : c));

  /* ── 작업공간 머리말 ── */
  const remaining = { ...workspace };
  delete remaining.batchId;
  delete remaining.exportedAt;
  const next = {
    ...remaining,
    workspaceId: !workspace.workspaceId || isDemoId(workspace.workspaceId) ? WORKSPACE_ID : workspace.workspaceId,
    isSynthetic: false,
    source: workspace.source === 'demo' || workspace.source === 'demo+live' || !workspace.source ? 'live+manual' : workspace.source,
    evidence,
    channels,
    posts: postsResult.kept,
    metricSnapshots: snapshotsResult.kept,
    references: refsResult.kept,
    contentItems,
    assets: assetsResult.kept,
    handoffs: handoffsResult.kept,
    appliedBatchIds: (workspace.appliedBatchIds || []).filter((id) => !isDemoId(id)),
    activity: (workspace.activity || []).filter((a) => !looksLikeSampleMessage(a?.message)),
    settings: ensureBaseSettings({
      ...(workspace.settings || {}),
      slots: Object.fromEntries(Object.entries(workspace.settings?.slots || {}).map(([key, slot]) => [
        key,
        slot?.dataSource === 'demo' ? { ...slot, dataSource: 'unlinked', connected: false } : slot,
      ])),
    }),
  };

  const removed = {
    posts: postsResult.removed.length,
    metricSnapshots: snapshotsResult.removed.length,
    references: refsResult.removed.length,
    assets: assetsResult.removed.length,
    contentItems: itemsResult.removed.length,
    handoffs: handoffsResult.removed.length,
    channels: channelsResult.removed.length,
    evidence: syntheticKeys.size,
    activity: (workspace.activity || []).length - next.activity.length,
    batches: (workspace.appliedBatchIds || []).length - next.appliedBatchIds.length,
  };
  const cleaned = Object.values(removed).some((n) => n > 0)
    || workspace.isSynthetic === true
    || workspace.source === 'demo'
    || workspace.source === 'demo+live'
    || isDemoId(workspace.workspaceId || '')
    || 'batchId' in workspace
    || 'exportedAt' in workspace;

  const changed = cleaned || channels.length !== channelsResult.kept.length
    || Object.keys(next.settings.slots).some((key) => !Object.hasOwn(workspace.settings?.slots || {}, key));
  if (changed) next.updatedAt = now;
  if (cleaned) {
    next.activity = [
      { at: now, message: `이전 버전 표시용 데이터를 정리했습니다 — 게시물 ${removed.posts} · 지표 ${removed.metricSnapshots} · 레퍼런스 ${removed.references} · 파일 ${removed.assets} · 기획 카드 ${removed.contentItems} · 협업 작업 ${removed.handoffs}건` },
      ...next.activity,
    ].slice(0, 30);
  }

  return { workspace: changed ? next : workspace, changed, removed };
}

export function emptyRemoved() {
  return {
    posts: 0, metricSnapshots: 0, references: 0, assets: 0,
    contentItems: 0, handoffs: 0, channels: 0, evidence: 0, activity: 0, batches: 0,
  };
}
