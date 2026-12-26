import { idbGet, idbSet, idbClear } from './indexed-db.js';
import { applyEdit, nextId, nowIso } from '../domain/merge.js';
import { applySlotUpdate, createWorkspace } from '../domain/workspace.js';
import { removeLegacyDemoData } from '../domain/migrate.js';
import { fetchLiveYoutube, applyLiveYoutube } from '../adapters/youtube-live.js';
import { fetchUdongReferences, applyUdongReferences } from '../adapters/udong-references.js';
import { fetchAiPicks, applyAiPicks } from '../adapters/ai-picks.js';
import { fetchPersonalPicks, applyPersonalPicks } from '../adapters/personal-picks.js';

const KEY = 'workspace';

const listeners = new Set();

export const store = {
  state: null,
  storage: 'memory', // 'indexeddb' | 'memory'
  seededFrom: null,
  live: null, // 유튜브 실측 수집 요약(없으면 null)
  liveError: null,
  udong: null, // 우동이 저장 보관함 연동 요약(없으면 null)
  udongError: null,
  aiPicks: null, // 우동이 큐레이션 AI 추천(없으면 null)
  aiPicksError: null,
  aiPicksLoadedAt: null, // 마지막으로 성공한 시각(실패해도 이전 카드는 유지)
  personalPicks: null, // 개인 채널 추천(전원합의체, 없으면 null)
  personalPicksError: null,
  cleanup: null, // 예전 샘플 정리 요약({changed, removed})

  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  notify() {
    for (const fn of listeners) fn(this.state);
  },

  async init() {
    const saved = await idbGet(KEY);
    if (saved.ok && saved.value && saved.value.workspace) {
      // 예전에 이 브라우저에 저장된 작업공간. 이전 버전이 넣어 둔 표시용 레코드만 골라 지운다.
      const result = removeLegacyDemoData(saved.value.workspace);
      this.cleanup = { changed: result.changed, removed: result.removed };
      this.state = result.changed ? { ...saved.value, workspace: result.workspace } : saved.value;
      this.storage = 'indexeddb';
      this.seededFrom = result.changed ? '저장된 작업공간 (업데이트됨)' : '저장된 작업공간';
      if (result.changed) await this.persist();
    } else {
      this.state = seed();
      this.storage = saved.ok ? 'indexeddb' : 'memory';
      this.seededFrom = '새 작업공간';
      await this.persist();
    }
    await this.refreshLive();
    await this.refreshUdong();
    await this.refreshAiPicks();
    await this.refreshPersonalPicks();
    return this.state;
  },

  /** 유튜브 실측 파일을 다시 읽어 ch_yt 게시물·스냅샷을 교체한다. */
  async refreshLive() {
    const res = await fetchLiveYoutube();
    if (!res.ok) {
      this.live = null;
      this.liveError = res.reason;
      return { ok: false, reason: res.reason };
    }
    try {
      const { workspace, summary } = applyLiveYoutube(this.state.workspace, res.data);
      this.state = { ...this.state, workspace };
      this.live = summary;
      this.liveError = null;
      await this.persist();
      return { ok: true, summary };
    } catch (err) {
      this.live = null;
      this.liveError = err?.message || '적용 실패';
      return { ok: false, reason: this.liveError };
    }
  },

  /** 우동이 저장 게시물 파일을 다시 읽어 레퍼런스 탭의 우동이 항목을 맞춘다. */
  async refreshUdong() {
    const res = await fetchUdongReferences();
    if (!res.ok) {
      this.udong = null;
      this.udongError = res.reason;
      return { ok: false, reason: res.reason };
    }
    try {
      const { workspace, summary } = applyUdongReferences(this.state.workspace, res.data);
      this.state = { ...this.state, workspace };
      this.udong = summary;
      this.udongError = null;
      await this.persist();
      return { ok: true, summary };
    } catch (err) {
      this.udong = null;
      this.udongError = err?.message || '적용 실패';
      return { ok: false, reason: this.udongError };
    }
  },

  /** 우동이 큐레이션 추천 파일을 다시 읽는다. 실패해도 직전에 읽은 카드는 지우지 않는다. */
  async refreshAiPicks() {
    const res = await fetchAiPicks();
    if (!res.ok) {
      this.aiPicksError = res.reason;
      return { ok: false, reason: res.reason };
    }
    try {
      const { picks, summary } = applyAiPicks(res.data);
      this.aiPicks = { picks, summary };
      this.aiPicksError = null;
      this.aiPicksLoadedAt = new Date().toISOString();
      return { ok: true, summary };
    } catch (err) {
      this.aiPicksError = err?.message || '적용 실패';
      return { ok: false, reason: this.aiPicksError };
    }
  },

  /** 개인 채널 추천 파일을 다시 읽는다. 실패해도 직전에 읽은 카드는 지우지 않는다. */
  async refreshPersonalPicks() {
    const res = await fetchPersonalPicks();
    if (!res.ok) {
      this.personalPicksError = res.reason;
      return { ok: false, reason: res.reason };
    }
    try {
      const { picks, summary } = applyPersonalPicks(res.data);
      this.personalPicks = { picks, summary };
      this.personalPicksError = null;
      return { ok: true, summary };
    } catch (err) {
      this.personalPicksError = err?.message || '적용 실패';
      return { ok: false, reason: this.personalPicksError };
    }
  },

  async persist() {
    if (!this.state) return false;
    const ok = await idbSet(KEY, this.state);
    this.storage = ok ? 'indexeddb' : 'memory';
    return ok;
  },

  /** 이 브라우저에 저장된 작업공간을 지우고 빈 실사용 작업공간으로 되돌린다. */
  async resetWorkspace() {
    await idbClear(KEY);
    this.state = seed();
    this.seededFrom = '새 작업공간';
    this.cleanup = null;
    await this.refreshLive();
    await this.refreshUdong();
    await this.refreshAiPicks();
    await this.refreshPersonalPicks();
    await this.persist();
    this.notify();
  },

  async replace(nextState) {
    this.state = { ...nextState, workspace: removeLegacyDemoData(nextState.workspace).workspace };
    await this.persist();
    // 백업 복원 뒤에도 유튜브 실측값이 유지되도록 다시 붙인다.
    if (this.channel('ch_yt')) await this.refreshLive();
    this.notify();
  },

  get workspace() {
    return this.state.workspace;
  },

  collection(name) {
    return this.state.workspace[name] || [];
  },

  channel(id) {
    return this.collection('channels').find((c) => c.id === id) || null;
  },

  item(id) {
    return this.collection('contentItems').find((i) => i.id === id) || null;
  },

  handoff(id) {
    return this.collection('handoffs').find((t) => t.id === id) || null;
  },

  /** revision 검증 후 저장. 실패하면 아무것도 바꾸지 않는다. */
  async edit(collectionName, id, patch, baseRevision) {
    const list = this.collection(collectionName);
    const current = list.find((e) => e.id === id);
    const result = applyEdit(current, patch, baseRevision);
    if (result.status === 'ok') {
      const idx = list.indexOf(current);
      list[idx] = result.entity;
      await this.persist();
      this.notify();
    }
    return result;
  },

  async insert(collectionName, entity) {
    const list = this.collection(collectionName);
    const withMeta = { revision: 1, updatedAt: nowIso(), ...entity, id: entity.id || nextId(collectionName.slice(0, 4), list) };
    list.push(withMeta);
    await this.persist();
    this.notify();
    return withMeta;
  },

  async insertMany(collectionName, entities) {
    const list = this.collection(collectionName);
    list.push(...entities);
    await this.persist();
    this.notify();
  },

  async markBatch(batchId) {
    if (!this.state.workspace.appliedBatchIds.includes(batchId)) {
      this.state.workspace.appliedBatchIds.push(batchId);
      await this.persist();
    }
  },

  async editSlot(slotKey, patch) {
    this.state.workspace = applySlotUpdate(this.state.workspace, slotKey, patch);
    await this.persist();
    this.notify();
  },

  async logAction(message) {
    this.state.workspace.activity.unshift({ at: nowIso(), message });
    this.state.workspace.activity = this.state.workspace.activity.slice(0, 30);
    await this.persist();
  },

  /** 가져오기 계획을 한 번에 적용하고 저장은 마지막에 한 번만 한다. */
  async applyImport(plan) {
    const ws = this.state.workspace;
    const applied = { new: 0, update: 0, conflict: 0, error: 0 };
    for (const item of plan.items) {
      const list = ws[item.collection];
      if (!Array.isArray(list)) { applied.error += 1; continue; }
      if (item.action === 'new') {
        const prefix = item.collection === 'metricSnapshots' ? 's' : item.collection === 'contentItems' ? 'item' : 'row';
        const id = item.entity.id || nextId(prefix, list);
        list.push({ ...item.entity, id, revision: 1, updatedAt: nowIso() });
        applied.new += 1;
      } else if (item.action === 'update') {
        const current = list.find((e) => e.id === item.existingId);
        const res = applyEdit(current, item.entity, item.baseRevision);
        if (res.status === 'ok') {
          list[list.indexOf(current)] = res.entity;
          applied.update += 1;
        } else {
          applied.conflict += 1;
        }
      } else if (item.action === 'conflict') {
        applied.conflict += 1;
      } else {
        applied.error += 1;
      }
    }
    ws.appliedBatchIds.push(plan.batchId);
    ws.activity.unshift({
      at: nowIso(),
      message: `가져오기 ${plan.batchId} 적용: 신규 ${applied.new} · 갱신 ${applied.update} · 충돌 ${applied.conflict} · 실패 ${applied.error}`,
    });
    ws.activity = ws.activity.slice(0, 30);
    await this.persist();
    this.notify();
    return applied;
  },
};

function seed() {
  return {
    workspace: createWorkspace(),
    meta: { createdAt: nowIso(), storage: 'indexeddb' },
  };
}
