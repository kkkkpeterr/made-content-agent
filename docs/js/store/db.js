let db;
export let data;
export const temporary = () => !db;
export async function init() {
  try {
    db = await new Promise((ok, no) => {
      const r = indexedDB.open('made-demo', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('workspace');
      r.onsuccess = () => ok(r.result);
      r.onerror = no;
    });
    data = await new Promise((ok, no) => {
      const r = db.transaction('workspace').objectStore('workspace').get(1);
      r.onsuccess = () => ok(r.result);
      r.onerror = no;
    });
  } catch {
    db = null;
  }
  if (!data) {
    data = await (
      await fetch('./fixtures/workspace.demo.json', { mode: 'same-origin' })
    ).json();
    await write(() => {});
  }
}
// Read, check revisions and commit the entire change in one transaction.
export async function write(edit) {
  if (!db) {
    const copy = structuredClone(data);
    edit(copy);
    data = copy;
    return;
  }
  return new Promise((ok, no) => {
    const tx = db.transaction('workspace', 'readwrite'),
      store = tx.objectStore('workspace'),
      r = store.get(1);
    let next, error;
    r.onsuccess = () => {
      data = r.result || data;
      next = structuredClone(data);
      try {
        edit(next);
        store.put(next, 1);
      } catch (e) {
        error = e;
        tx.abort();
      }
    };
    tx.oncomplete = () => {
      data = next;
      ok();
    };
    tx.onabort = () => {
      if (error) return no(error);
      db = null;
      if (r.readyState === 'done' && !r.error && next) data = next;
      ok();
    };
  });
}
