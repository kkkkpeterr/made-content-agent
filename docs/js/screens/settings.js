import { h, mount } from '../ui/dom.js';
import { dateTimeLabel, ymdOf } from '../ui/format.js';
import { badge, callout, field, sectionTitle } from '../ui/bits.js';
import { toast } from '../ui/toast.js';
import {
  buildMapping, detectKind, failedRowsCsv, downloadText, hashString, parseCSV, planCsvImport, planJsonImport,
} from '../domain/import.js';
import { REFERENCE_FIELDS, METRIC_FIELDS } from '../domain/import.js';
import { exportBackup, readBackupFile, backupSummary } from '../store/backup.js';
import { nowIso } from '../domain/merge.js';

let imp = null;
let jsonPreview = null;

export function renderSettings(root, ctx) {
  const ws = ctx.store.workspace;
  const pending = ws.channels.filter((c) => c.dataSource === 'unlinked').length;
  const slots = ws.settings?.slots || {};
  const live = ctx.store.live || null;
  const udong = ctx.store.udong || null;
  const aiPicks = ctx.store.aiPicks || null;
  const personalPicks = ctx.store.personalPicks || null;

  mount(root,
    h('div', { class: 'screen' },
      h('div', { class: 'screen-head' },
        h('h1', { text: '설정 · 가져오기' }),
        h('div', { class: 'head-actions' },
          badge(ctx.store.storage === 'indexeddb' ? 'IndexedDB 저장' : '메모리 저장(휘발)', ctx.store.storage === 'indexeddb' ? 'ok' : 'warn'))),

      h('div', { class: 'screen-two-col' },
        h('div', { class: 'stack' },

          h('section', { class: 'card' },
            h('div', { class: 'card-head' },
              h('h2', { text: '계정 슬롯' }),
              live ? badge('유튜브 실측 연결', 'ok') : badge('전부 미연결', 'warn')),
            h('div', { class: 'card-sub', style: { marginBottom: '6px' } },
              `유튜브는 공개 페이지에서 자동 수집합니다. 나머지 ${pending}개 채널은 연동 전입니다.`),
            h('p', { class: 'note-line' }, '개인 채널은 가칭입니다. 이름·핸들을 바꾸면 캘린더·성과·설정에 바로 반영됩니다.'),
            slotRow('personal', slots.personal || {}, '개인 채널', ctx),
            slotRow('ig-brand', slots['ig-brand'] || {}, 'instagram 계정', ctx),
            slotRow('ig-listing', slots['ig-listing'] || {}, '매물 계정', ctx),
            slotRow('youtube', slots.youtube || {}, 'YouTube 채널 ID', ctx, true),

            live ? h('div', { class: 'note-line', style: { marginTop: '10px' } },
              `유튜브 채널 ${live.externalId} · 마지막 수집 ${dateTimeLabel(live.collectedAt)} · 영상 ${live.videos}편(쇼츠 ${live.shorts}) · 누적 ${live.historyDays}일`) :
              h('div', { class: 'note-line', style: { marginTop: '10px' } }, `수집 파일을 읽지 못했습니다${ctx.store.liveError ? `: ${ctx.store.liveError}` : ''}`),

            udong ? h('div', { class: 'note-line', style: { marginTop: '6px' } },
              `우동이 저장 보관함 ${udong.account || ''} · ${dateTimeLabel(udong.retrievedAt)} 수집 · 전체 ${udong.totalSavedCount ?? '?'}건 중 최근 ${udong.collectedCount ?? '?'}건, 레퍼런스 반영 ${udong.includedCount}건`) :
              (ctx.store.udongError ? h('div', { class: 'note-line', style: { marginTop: '6px' } }, `우동이 저장 목록을 읽지 못했습니다: ${ctx.store.udongError}`) : null),

            aiPicks ? h('div', { class: 'note-line', style: { marginTop: '6px' } },
              `우동이 AI 추천 ${aiPicks.summary.total}건(릴스 ${aiPicks.summary.reels} · 캐러셀 ${aiPicks.summary.carousels}) · ${dateTimeLabel(aiPicks.summary.collectedAt)} 수집`) :
              (ctx.store.aiPicksError ? h('div', { class: 'note-line', style: { marginTop: '6px' } }, `AI 추천 파일을 읽지 못했습니다: ${ctx.store.aiPicksError}`) : null),

            personalPicks ? h('div', { class: 'note-line', style: { marginTop: '6px' } },
              `개인 채널 추천 ${personalPicks.summary.total}건 · ${personalPicks.summary.source} · ${dateTimeLabel(personalPicks.summary.collectedAt)} 수집`) :
              (ctx.store.personalPicksError ? h('div', { class: 'note-line', style: { marginTop: '6px' } }, `개인 채널 추천 파일을 읽지 못했습니다: ${ctx.store.personalPicksError}`) : null)),

          h('section', { class: 'card' },
            h('div', { class: 'card-head' },
              h('h2', { text: '유튜브 실측 수집' }),
              live ? badge(`${live.historyDays}일 누적`, 'gold') : badge('대기', 'warn')),
            live ? h('div', { class: 'stack' },
              liveStatRows(live),
              h('div', { class: 'note-line' },
                '수집: RSS · 채널 정보 탭 · 동영상 탭 · 쇼츠 경로 응답 (비로그인, API 키 없음). GitHub Actions가 매일 07:00(KST)에 새로 고칩니다.'),
              h('div', { class: 'row' },
                h('button', { class: 'btn btn-sm', type: 'button', onclick: async () => {
                  const res = await ctx.store.refreshLive();
                  toast(res.ok ? '수집 파일을 다시 읽었습니다.' : `다시 읽지 못했습니다: ${res.reason}`, res.ok ? 'ok' : 'warn');
                  ctx.rerender();
                } }, '수집 파일 다시 읽기'),
                h('a', { class: 'btn btn-sm', href: live.url, target: '_blank', rel: 'noopener noreferrer' }, '채널 열기 ↗'))) :
              h('div', { class: 'card-sub' }, 'docs/data/youtube-live.json 파일을 찾지 못했습니다. scripts/fetch-youtube.mjs를 실행해 주세요.')),

          h('section', { class: 'card' },
            h('div', { class: 'card-head' },
              h('h2', { text: '가져오기' }),
              imp ? badge(imp.duplicate ? '이미 적용된 batchId' : `${imp.kind.toUpperCase()} · 행 ${imp.items.length}개`, imp.duplicate ? 'danger' : 'gold') : null),
            h('div', { class: 'card-sub', style: { marginBottom: '10px' } },
              'JSON/CSV를 미리보기 → 열 매핑 → 건수 확인 → 적용 순서로 넣습니다. 같은 batchId는 다시 적용하지 않습니다.'),
            dropzone(ctx),
            imp ? importPreview(imp, ctx) : null),

          h('section', { class: 'card' },
            h('div', { class: 'card-head' }, h('h2', { text: '백업 · 복원' })),
            h('div', { class: 'card-sub', style: { marginBottom: '10px' } },
              '작업공간 전체(채널·레퍼런스·지표·카드·협업·설정)를 JSON 한 파일로 내려받고 되돌립니다.'),
            h('div', { class: 'row' },
              h('button', { class: 'btn btn-primary', type: 'button', onclick: () => {
                const payload = exportBackup(ctx.store.state);
                toast('백업 파일을 내려받았습니다.', 'ok');
                ctx.store.logAction(`백업 내려받기 · ${backupSummary(payload)}`);
              } }, '전체 백업 내려받기'),
              h('label', { class: 'btn', for: 'restore-file' }, '백업에서 복원'),
              h('input', {
                id: 'restore-file', type: 'file', accept: '.json,application/json', style: { display: 'none' },
                onchange: async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const payload = await readBackupFile(file);
                    await ctx.store.replace(payload);
                    toast(`복원했습니다 · ${backupSummary(payload)}`, 'ok');
                  } catch (err) {
                    toast(`복원 실패: ${err.message}`, 'error');
                  } finally {
                    e.target.value = '';
                  }
                },
              })))
        ),

        h('div', { class: 'stack' },
          h('section', { class: 'card' },
            h('div', { class: 'card-head' }, h('h2', { text: '저장소 상태' })),
            kv('저장 방식', ctx.store.storage === 'indexeddb' ? 'IndexedDB (이 브라우저)' : '메모리 (새로고침하면 초기화)'),
            kv('시작 데이터', ctx.store.seededFrom || '—'),
            kv('적용된 batch', `${(ws.appliedBatchIds || []).length}건`),
            kv('작업공간', `${ws.workspaceId} · schema ${ws.schemaVersion}`),
            kv('시간대', ws.timezone),
            kv('데이터 성격', `${live ? '유튜브 실측' : '직접 입력 · 가져오기'} · ${pending}개 채널 연동 전`),
            kv('외부 요청', [live ? 'youtube-live.json 1건' : null, ctx.store.udong ? 'udong-references.json 1건' : null, aiPicks ? 'ai-picks.json 1건' : null, personalPicks ? 'personal-picks.json 1건' : null].filter(Boolean).join(' · ') || '없음'),
            ctx.store.cleanup?.changed && Object.values(ctx.store.cleanup.removed).some(Boolean)
              ? h('div', { class: 'note-line', style: { marginTop: '8px' } },
                `이전 버전이 넣어 둔 표시용 데이터를 자동으로 정리했습니다 — 게시물 ${ctx.store.cleanup.removed.posts} · 지표 ${ctx.store.cleanup.removed.metricSnapshots} · 레퍼런스 ${ctx.store.cleanup.removed.references} · 기획 카드 ${ctx.store.cleanup.removed.contentItems}건`)
              : null,
            h('div', { class: 'row', style: { marginTop: '10px' } },
              h('button', { class: 'btn btn-sm', type: 'button', onclick: async () => {
                const ok = window.confirm('이 브라우저에 저장된 작업공간(카드·레퍼런스·가져오기 이력)을 모두 지우고 빈 상태로 돌립니다. 지우기 전에 위의 [전체 백업 내려받기]로 보관해 두세요. 계속할까요?');
                if (!ok) return;
                await ctx.store.resetWorkspace();
                imp = null;
                toast('작업공간을 빈 상태로 되돌렸습니다.', 'ok');
                ctx.rerender();
              } }, '작업공간 비우기'))),

          h('section', { class: 'card' },
            h('div', { class: 'card-head' }, h('h2', { text: '적용 이력' })),
            (ws.activity || []).length
              ? h('ul', { style: { display: 'grid', gap: '7px', fontSize: '12.5px', color: 'var(--muted)' } },
                ws.activity.slice(0, 8).map((a) => h('li', {},
                  h('span', { class: 'mono', style: { color: 'var(--muted-2)', marginRight: '6px' } }, dateTimeLabel(a.at)),
                  a.message)))
              : h('div', { class: 'card-sub' }, '이력 없음')),

          h('section', { class: 'card', style: { background: '#fffdf8' } },
            h('div', { class: 'card-head' }, h('h2', { text: '보안 메모' })),
            h('ul', { style: { display: 'grid', gap: '6px', fontSize: '12.5px', color: 'var(--muted)' } },
              h('li', {}, 'GitHub Pages 공개 주소입니다. API 키·토큰·실매물 개인정보·실 export는 올리지 않습니다.'),
              h('li', {}, '비밀값이 필요한 연동은 서버(Apps Script·인증 프록시)에서만 호출합니다.'),
              h('li', {}, '.gitignore가 .env·secrets·real-exports를 막습니다.'),
              h('li', {}, '가져온 텍스트는 textContent로만 렌더합니다(HTML 실행 없음).')))
        ))));
}

function slotRow(key, slot, label, ctx, withChannelId = false) {
  const name = h('input', { id: `${key}-name`, value: slot.label });
  const handle = h('input', { id: `${key}-handle`, value: slot.handle, readonly: withChannelId });
  const idKey = withChannelId ? 'channelId' : 'externalId';
  const external = h('input', { id: `${key}-external`, value: slot[idKey] || '' });
  return h('div', { class: 'slot' },
    h('div', { class: 'slot-name' },
      h('strong', {}, slot.label || label),
      badge(slot.connected ? '연결됨 · 실측' : '미연결 · 연동 전', slot.connected ? 'ok' : 'warn')),
    h('div', { class: 'form-grid' },
      field('표시 이름', name),
      field('핸들', handle, withChannelId ? '유튜브 수집 시 자동 갱신됩니다.' : ''),
      field(withChannelId ? label : '외부 계정 ID', external)),
    h('button', { class: 'btn btn-sm', type: 'button', onclick: async () => {
      if (!name.value.trim() || !handle.value.trim()) return toast('이름과 핸들을 입력하세요.', 'warn');
      await ctx.store.editSlot(key, { label: name.value, handle: handle.value, [idKey]: external.value });
      toast('슬롯을 저장했습니다.', 'ok');
    } }, '저장'));
}

function liveStatRows(live) {
  const row = (label, value) => h('div', { class: 'row', style: { justifyContent: 'space-between', gap: '10px', fontSize: '12.5px' } },
    h('span', { style: { color: 'var(--muted)' } }, label),
    h('span', { style: { fontWeight: '650', textAlign: 'right', minWidth: '0' } }, value));
  return h('div', { class: 'stack', style: { gap: '4px' } },
    row('채널', `${live.handle} · ${live.externalId}`),
    row('구독자', `${live.subscribersText || '—'}${live.subscribersApproximate ? ' (표시값)' : ''}`),
    row('영상 수', `${live.videoCountText || '—'}`),
    row('총 조회', `${live.totalViewsText || '—'}`),
    row('가입일', live.joinedAt || '—'),
    row('수집 범위', `${live.localDate} 기준 · 영상 ${live.videos}편(쇼츠 ${live.shorts} · 롱폼 ${live.longform})`),
    row('7일 비교', live.baseDates?.[7] ? `${live.baseDates[7]} 관측 대비 가능` : '아직 비교 전(누적 대기)'),
    row('댓글 수', '유튜브 비로그인 페이지 미노출 · 미확인'));
}

function dropzone(ctx) {
  const input = h('input', {
    id: 'import-file', type: 'file', accept: '.json,.csv,text/csv,application/json', style: { display: 'none' },
    onchange: async (e) => {
      const file = e.target.files?.[0];
      if (file) await handleFile(file, ctx);
      e.target.value = '';
    },
  });

  const zone = h('div', {
    class: 'dropzone',
    ondragover: (e) => { e.preventDefault(); zone.classList.add('is-over'); },
    ondragleave: () => zone.classList.remove('is-over'),
    ondrop: async (e) => {
      e.preventDefault();
      zone.classList.remove('is-over');
      const file = e.dataTransfer?.files?.[0];
      if (file) await handleFile(file, ctx);
    },
  },
  h('div', { style: { fontWeight: '650', color: 'var(--navy)' } }, 'JSON 또는 CSV 파일을 여기에 놓거나 선택하세요'),
  h('div', { class: 'card-sub' }, '레퍼런스: referenceId, platform, url, accountLabel, capturedAt, views, likes, saves, tags, hookText …'),
  h('div', { class: 'row' },
    h('label', { class: 'btn', for: 'import-file' }, '파일 선택'),
    h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => loadSample(ctx) }, 'CSV 예시 양식 넣기')),
  input);
  return zone;
}

const SAMPLE_CSV = `referenceId,platform,url,accountLabel,capturedAt,views,likes,saves,tags,hookText,reuseStatus
,instagram,https://www.instagram.com/reel/REEL_CODE_1/,타사 상가 전문 계정,2026-12-13,9100,340,52,"임대료,질문형","보증금 0원이면 정말 좋을까요",none
,youtube,https://www.youtube.com/watch?v=VIDEO_ID,타사 임대 전문 채널,2026-12-13,22000,900,,쇼츠,"이 골목에서 유일하게 남은 가게",none`;

async function loadSample(ctx) {
  await ingest({ name: 'reference-format-example.csv', text: async () => SAMPLE_CSV }, ctx);
}

async function handleFile(file, ctx) {
  await ingest(file, ctx);
}

async function ingest(file, ctx) {
  const raw = await file.text();
  const ws = ctx.store.workspace;
  try {
    if (/\.json$/i.test(file.name)) {
      const parsed = JSON.parse(raw);
      const plan = planJsonImport({ workspace: ws, envelope: parsed, rawText: raw, fileName: file.name });
      const duplicate = (ws.appliedBatchIds || []).includes(plan.batchId);
      imp = { file: file.name, kind: 'json', items: plan.items, plan, duplicate, counts: plan.counts, envelope: parsed, raw };
      jsonPreview = parsed;
      toast(duplicate ? '이미 적용된 batchId입니다. 다시 적용하지 않습니다.' : `미리보기: 신규 ${plan.counts.new} · 갱신 ${plan.counts.update} · 충돌 ${plan.counts.conflict} · 실패 ${plan.counts.error}`, duplicate ? 'warn' : 'ok');
    } else {
      const { headers, rows } = parseCSV(raw);
      const kind = detectKind(headers);
      const { mapping, unknown } = buildMapping(headers, kind);
      const batchId = `csv_${hashString(raw)}`;
      const plan = planCsvImport({ workspace: ws, headers, rows, mapping, kind, batchId, fileName: file.name });
      const duplicate = (ws.appliedBatchIds || []).includes(batchId);
      imp = {
        file: file.name, kind, headers, rows, mapping, unknown, plan, duplicate,
        items: plan.items, counts: plan.counts, batchId, raw,
      };
      toast(duplicate ? '같은 파일을 이미 적용했습니다(batchId 동일).' : `미리보기: 행 ${rows.length}개 · 신규 ${plan.counts.new} · 갱신 ${plan.counts.update} · 충돌 ${plan.counts.conflict} · 실패 ${plan.counts.error}`, duplicate ? 'warn' : 'ok');
    }
  } catch (err) {
    imp = null;
    toast(`파일을 읽지 못했습니다: ${err.message}`, 'error');
  }
  ctx.rerender();
}

function importPreview(state, ctx) {
  const { counts, duplicate } = state;
  const countBox = (label, value, tone = '') => h('div', { class: `count-box ${tone}`.trim() },
    h('span', {}, label), h('b', {}, String(value)));

  return h('div', { class: 'stack', style: { marginTop: '12px' } },
    h('div', { class: 'row' },
      h('span', { class: 'badge badge-ghost' }, state.file),
      duplicate ? badge('이미 적용된 batchId — 재적용 금지', 'danger') : badge(`batchId ${state.batchId || state.plan.batchId}`, 'ghost')),
    h('div', { class: 'counts' },
      countBox('신규', counts.new, 'is-new'),
      countBox('갱신', counts.update),
      countBox('충돌', counts.conflict, 'is-conflict'),
      countBox('실패', counts.error, 'is-error')),

    state.kind === 'reference' || state.kind === 'metric' ? mappingTable(state, ctx) : null,
    state.unknown?.length ? callout(`해석하지 못한 열: ${state.unknown.join(', ')} — 무시됩니다. 비밀키·개인정보 열은 내보내지 마세요.`) : null,

    previewTable(state),

    h('div', { class: 'row' },
      h('button', {
        class: 'btn btn-primary', type: 'button', disabled: duplicate || counts.total === 0,
        onclick: async () => {
          const plan = state.plan;
          const result = await ctx.store.applyImport(plan);
          imp = { ...state, duplicate: true, applied: result };
          toast(`적용: 신규 ${result.new} · 갱신 ${result.update} · 충돌 ${result.conflict} · 실패 ${result.error}`, result.error || result.conflict ? 'warn' : 'ok');
          ctx.rerender();
        },
      }, duplicate ? '이미 적용됨' : '적용'),
      h('button', {
        class: 'btn', type: 'button',
        disabled: counts.error + counts.conflict === 0,
        onclick: () => {
          const csv = failedRowsCsv(state.plan);
          if (!csv) return;
          downloadText(`failed-rows-${nowIso().slice(0, 10)}.csv`, csv, 'text/csv;charset=utf-8');
          toast('실패·충돌 행만 CSV로 내려받았습니다.');
        },
      }, '실패 행만 다시 받기'),
      h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => { imp = null; ctx.rerender(); } }, '닫기')),

    state.applied ? callout(`적용 완료 — 신규 ${state.applied.new} · 갱신 ${state.applied.update} · 충돌 ${state.applied.conflict} · 실패 ${state.applied.error}`, 'info') : null);
}

function mappingTable(state, ctx) {
  const fields = state.kind === 'metric' ? METRIC_FIELDS : REFERENCE_FIELDS;
  return h('div', {},
    h('div', { class: 'card-sub', style: { margin: '6px 0' } }, '열 매핑 (자동 추정값을 바꿀 수 있습니다)'),
    h('div', { class: 'table-wrap', style: { display: 'block' } },
      h('table', { class: 'data', style: { minWidth: '520px' } },
        h('thead', {}, h('tr', {}, h('th', {}, '파일 열'), h('th', {}, '들어갈 항목'))),
        h('tbody', {}, state.headers.map((header) => h('tr', {},
          h('td', {}, header),
          h('td', {}, h('select', {
            'aria-label': `${header} 매핑`,
            onchange: (e) => {
              const next = { ...state.mapping };
              if (e.target.value) next[header] = e.target.value;
              else delete next[header];
              const plan = planCsvImport({
                workspace: ctx.store.workspace, headers: state.headers, rows: state.rows,
                mapping: next, kind: state.kind, batchId: state.batchId, fileName: state.file,
              });
              Object.assign(state, { mapping: next, plan, items: plan.items, counts: plan.counts });
              ctx.rerender();
            },
          },
          h('option', { value: '' }, '무시'),
          fields.map((f) => h('option', { value: f.field, selected: state.mapping[header] === f.field }, f.field))))))))));
}

function previewTable(state) {
  const rows = state.items.slice(0, 8);
  const label = (item) => {
    if (item.action === 'error') return item.reasons?.join(', ') || '오류';
    const e = item.entity || {};
    return e.title || e.accountLabel || e.canonicalUrl || e.localDate || e.id || '—';
  };
  return h('div', {},
    h('div', { class: 'card-sub', style: { margin: '6px 0' } }, `미리보기 (앞 ${rows.length}개 / 전체 ${state.items.length}개)`),
    h('div', { class: 'table-wrap', style: { display: 'block' } },
      h('table', { class: 'data', style: { minWidth: '520px' } },
        h('thead', {}, h('tr', {}, h('th', {}, '행'), h('th', {}, '판정'), h('th', {}, '내용 / 사유'))),
        h('tbody', {}, rows.map((item) => h('tr', {},
          h('td', {}, String(item.row ?? '—')),
          h('td', {}, badge({ new: '신규', update: '갱신', conflict: '충돌', error: '실패' }[item.action] || item.action,
            { new: 'ok', update: 'ghost', conflict: 'warn', error: 'danger' }[item.action])),
          h('td', { style: { whiteSpace: 'normal', maxWidth: '280px' } }, label(item))))))));
}

function kv(label, value) {
  return h('div', { class: 'row', style: { justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid var(--line)', fontSize: '13px' } },
    h('span', { style: { color: 'var(--muted)' } }, label),
    h('span', { style: { fontWeight: '650', textAlign: 'right' } }, value));
}
