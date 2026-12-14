import { downloadText } from '../domain/import.js';
import { nowIso } from '../domain/merge.js';

/** 전체 백업: 작업공간 전체를 JSON으로 내려받는다. */
export function exportBackup(state) {
  const payload = {
    kind: 'made-content-agent.backup',
    schemaVersion: state.workspace.schemaVersion,
    exportedAt: nowIso(),
    workspace: state.workspace,
  };
  const stamp = nowIso().slice(0, 10);
  downloadText(`made-content-agent-backup-${stamp}.json`, JSON.stringify(payload, null, 2), 'application/json');
  return payload;
}

export async function readBackupFile(file) {
  const text = await file.text();
  const parsed = JSON.parse(text);
  if (!parsed || !parsed.workspace || !Array.isArray(parsed.workspace.channels)) {
    throw new Error('백업 파일 형식이 아닙니다 (workspace.channels 없음)');
  }
  if (!parsed.workspace.appliedBatchIds) parsed.workspace.appliedBatchIds = [];
  if (!parsed.workspace.settings) parsed.workspace.settings = { slots: {} };
  if (!parsed.workspace.activity) parsed.workspace.activity = [];
  return parsed;
}

export function backupSummary(payload) {
  const w = payload.workspace || {};
  return [
    `${(w.channels || []).length}채널`,
    `${(w.references || []).length}레퍼런스`,
    `${(w.contentItems || []).length}제작 카드`,
    `${(w.handoffs || []).length}협업 작업`,
    `${(w.metricSnapshots || []).length}지표 스냅샷`,
  ].join(' · ');
}
