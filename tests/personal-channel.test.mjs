import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createWorkspace, CHANNEL_PERSONAL, applySlotUpdate, filterItemsByChannel,
} from '../docs/js/domain/workspace.js';
import { removeLegacyDemoData } from '../docs/js/domain/migrate.js';

test('개인 슬롯에는 가칭과 미연동 정보만 있고 작업공간은 비어 있다', () => {
  const ws = createWorkspace();
  assert.equal(ws.channels.length, 4);
  const slot = {
    label: '개인 채널', handle: '@home.land.money', externalId: null,
    connected: false, dataSource: 'unlinked',
  };
  assert.deepEqual(ws.settings.slots.personal, slot);
  assert.deepEqual(ws.channels[3], {
    ...slot, id: 'ch_personal', role: 'personal', platform: 'instagram',
    platforms: ['instagram', 'youtube'], revision: 1, updatedAt: ws.updatedAt,
  });
  assert.doesNotMatch(slot.label + slot.handle, /\d/);
  for (const list of [ws.posts, ws.metricSnapshots, ws.contentItems]) assert.deepEqual(list, []);
});

test('채널과 슬롯 중 하나만 누락돼도 한 번만 저장하고 기존 값을 보존한다', () => {
  for (const missing of ['both', 'channel', 'slot']) {
    const ws = createWorkspace();
    if (missing !== 'slot') ws.channels.pop();
    if (missing !== 'channel') delete ws.settings.slots.personal;
    ws.settings.slots.youtube.label = '영상';
    ws.contentItems.push({ id: 'item_keep', channelId: 'ch_yt' });
    const { workspace, changed } = removeLegacyDemoData(ws);
    assert.equal(changed, true);
    assert.equal(workspace.channels[3].id, CHANNEL_PERSONAL);
    assert.deepEqual(workspace.settings.slots.personal, createWorkspace().settings.slots.personal);
    assert.equal(workspace.settings.slots.youtube.label, '영상');
    assert.deepEqual(workspace.contentItems, ws.contentItems);
    assert.equal(removeLegacyDemoData(workspace).changed, false);
  }
});

test('슬롯 수정은 대응 채널만 갱신하며 빈 이름과 핸들은 유지한다', () => {
  const ws = createWorkspace();
  const before = structuredClone(ws);
  const next = applySlotUpdate(ws, 'personal', { label: ' 주택 정보 ', handle: '@example', externalId: 'ref' });
  for (const row of [next.settings.slots.personal, next.channels[3]]) {
    assert.equal(row.label, '주택 정보');
    assert.equal(row.handle, '@example');
  }
  assert.equal(next.settings.slots.personal.externalId, 'ref');
  const cleared = applySlotUpdate(next, 'personal', { label: '', handle: ' ', externalId: '' });
  assert.equal(cleared.settings.slots.personal.externalId, null);
  assert.deepEqual(cleared.channels, next.channels);
  assert.deepEqual(next.channels.slice(0, 3), ws.channels.slice(0, 3));
  assert.deepEqual(ws, before);
});

test('채널 필터는 전체, 개인, 빈 결과를 구분한다', () => {
  const items = [{ channelId: 'ch_yt' }, { channelId: 'ch_personal' }];
  for (const key of ['all', null]) assert.deepEqual(filterItemsByChannel(items, key), items);
  assert.deepEqual(filterItemsByChannel(items, CHANNEL_PERSONAL), [items[1]]);
  assert.deepEqual(filterItemsByChannel(items, 'ch_ig_brand'), []);
});
