'use strict';
globalThis.AssetLocal = (() => {
  let database;
  function open() {
    if (database) return database;
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('asset-note-mobile', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('records');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('別のタブで資産ノートを閉じてください。'));
    });
    database.catch(() => { database = undefined; });
    return database;
  }
  async function transaction(mode, operation) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('records', mode);
      const store = tx.objectStore('records');
      let value, failure;
      const read = store.get('portfolio');
      read.onsuccess = () => {
        try {
          value = operation(read.result ?? AssetDomain.empty(), store);
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(failure || tx.error || new Error('端末に保存できませんでした。'));
    });
  }
  const response = (body, status = 200) => new Response(JSON.stringify(body), {status});
  async function request(path, options = {}) {
    try {
      if (path === '/api/action') {
        const input = JSON.parse(options.body);
        const state = await transaction('readwrite', (prior, store) => {
          if (prior.revision !== input.revision) {
            throw Object.assign(new Error('別の画面で変更されました。データを再読み込みしてください。'), {status:409});
          }
          const next = AssetDomain.change(prior, input.action);
          store.put(next, 'portfolio');
          return next;
        });
        return response({state});
      }
      const state = await transaction('readonly', state => AssetDomain.validate(state));
      if (path === '/api/state') {
        return response({state,version:10,profile:'local',symbols:Object.fromEntries(state.assets.map(a => [a.id,AssetLive.symbolFor(a)]))});
      }
      if (path === '/api/live') {
        const view = await AssetLive.liveView(state, async () => { throw Error('local'); });
        for (const row of view.entries) {
          if (row.liveStatus !== 'manual') row.liveMessage = row.source === 'estimated' ? '積立の概算' : '最終入力額';
        }
        return response(view);
      }
      return response({error:'この操作は端末版に対応していません。'}, 404);
    } catch (error) {
      return response({error:error.message || '端末のデータを操作できませんでした。'}, error.status || 500);
    }
  }
  async function download() {
    const state = await transaction('readonly', state => state);
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], {type:'application/json'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'asset-note-backup.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  return {request, download};
})();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Offline setup:',error.message));
}
