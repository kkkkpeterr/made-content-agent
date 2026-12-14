/**
 * revision 기반 편집 규칙 (설계서 ③ 충돌).
 * 제출한 baseRevision이 현재와 같을 때만 revision+1. 다르면 갱신 거부 + diff.
 * updatedAt은 최신성 판단·감사용이며 승자 결정에 단독으로 쓰지 않는다.
 */

export function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function stable(value) {
  if (value == null) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function buildDiff(current, incoming) {
  const keys = Object.keys(incoming || {});
  const rows = [];
  for (const key of keys) {
    if (key === 'revision' || key === 'updatedAt' || key === 'id') continue;
    const before = current?.[key];
    const after = incoming[key];
    if (stable(before) === stable(after)) continue;
    rows.push({ key, before, after });
  }
  return rows;
}

/** @returns {{status:'ok',entity:object}|{status:'conflict',current:object,incoming:object,diff:Array,attemptedRevision:number}} */
export function applyEdit(current, incoming, baseRevision, stamps = nowIso()) {
  if (!current) return { status: 'missing' };
  const currentRevision = Number(current.revision ?? 1);
  if (Number(baseRevision) !== currentRevision) {
    return {
      status: 'conflict',
      current,
      incoming,
      diff: buildDiff(current, incoming),
      attemptedRevision: Number(baseRevision),
      currentRevision,
    };
  }
  return {
    status: 'ok',
    entity: {
      ...current,
      ...incoming,
      id: current.id,
      revision: currentRevision + 1,
      updatedAt: stamps,
    },
  };
}

/** 충돌 3택 */
export function resolveConflict(kind, { current, incoming, newId }) {
  const stamp = nowIso();
  if (kind === 'keep') {
    // 내 값 유지: 내가 제출한 값을 현재 revision 위에 다시 올린다.
    return {
      status: 'ok',
      entity: { ...current, ...incoming, id: current.id, revision: Number(current.revision ?? 1) + 1, updatedAt: stamp },
    };
  }
  if (kind === 'take') {
    // 가져온 값으로 교체: 상대(현재 저장본) 값을 유지하고 revision만 올린다.
    return {
      status: 'ok',
      entity: { ...current, revision: Number(current.revision ?? 1) + 1, updatedAt: stamp },
    };
  }
  if (kind === 'copy') {
    return {
      status: 'copy',
      entity: {
        ...incoming,
        id: newId,
        revision: 1,
        updatedAt: stamp,
        title: `${incoming.title || current.title || '카드'} (복사본)`,
      },
    };
  }
  return { status: 'cancelled' };
}

export function nextId(prefix, existing = []) {
  const used = new Set(existing.map((e) => e.id));
  let i = 1;
  while (used.has(`${prefix}_${String(i).padStart(2, '0')}`)) i += 1;
  return `${prefix}_${String(i).padStart(2, '0')}`;
}
