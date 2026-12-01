'use strict';
globalThis.AssetLocal = (() => {
  const modeKey = 'asset-note-mobile-demo-mode';
  const demo = (() => {
    try { return localStorage.getItem(modeKey) === '1'; }
    catch { return false; }
  })();
  let database, seed;
  function setMode(useDemo) {
    localStorage.setItem(modeKey,useDemo?'1':'0');
  }
  function open() {
    if (database) return database;
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open(demo?'asset-note-mobile-demo':'asset-note-mobile', 1);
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
          const state = read.result ? AssetChoices.normalizeLabels(AssetDomain.validate(read.result)) :
            demo ? (seed ??= AssetDemo.create()) : AssetDomain.empty();
          value = operation(state,store);
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(failure || tx.error || new Error('端末に保存できませんでした。'));
    });
  }
  async function auxiliary(mode, operation) {
    const db = await open();
    return new Promise((resolve,reject) => {
      const tx = db.transaction('records',mode), store = tx.objectStore('records');
      let value, failure;
      const done = v => { value = v; };
      const fail = e => { failure = e; tx.abort(); };
      try { operation(store,done,fail); } catch(e) { fail(e); }
      tx.oncomplete = () => resolve(value);
      tx.onabort = tx.onerror = () => reject(failure || tx.error || Error('端末の設定を読み書きできませんでした。'));
    });
  }
  const settingsStore = {
    get: key => auxiliary('readonly',(store,done) => { store.get(key).onsuccess = e => done(e.target.result); }),
    set: (key,value) => auxiliary('readwrite',(store) => store.put(value,key)),
    reserve: time => auxiliary('readwrite',(store,done,fail) => {
      store.get('quote-budget').onsuccess = e => {
        const day = new Date(time).toISOString().slice(0,10), prior = e.target.result || {};
        const count = prior.day === day ? prior.count : 0;
        const recent = (prior.recent || []).filter(t => time - t < 60000);
        if (count >= 25 || recent.length >= 5) return fail(Error('無料枠を保護するため待機中です（25回/日・5回/分）。保存済みの値または手入力を使ってください。'));
        store.put({day,count:count+1,recent:[...recent,time]},'quote-budget'); done(true);
      };
    })
  };
  const quotes = AssetQuotes.client(settingsStore);
  const response = (body, status = 200) => new Response(JSON.stringify(body), {status});
  async function request(path, options = {}) {
    try {
      if (path === '/api/forecast-settings' && options.method === 'POST') {
        let settings;
        try { settings = AssetForecast.validate(JSON.parse(options.body)); }
        catch (error) { return response({error:error.message},400); }
        await settingsStore.set('forecast-settings',settings);
        return response({settings});
      }
      if (path === '/api/quote-settings') {
        if (demo) return options.method==='POST' ? response({error:'デモモードではAPIキーを使いません。'},400) : response({configured:false});
        let config = await settingsStore.get('quote-settings');
        if (options.method === 'POST') {
          const input = JSON.parse(options.body);
          const key = (input.key ?? config?.key ?? '').trim();
          if (!/^[A-Za-z0-9]{0,128}$/.test(key) || key.toLowerCase() === 'demo') throw Error('本人用のAlpha Vantage APIキーを入力してください。');
          if (!key && input.key === undefined) throw Error('APIキーを入力してください。');
          config = {key,realtime:!!key && input.realtime === true};
          await settingsStore.set('quote-settings',config);
        }
        return response({configured:!!config?.key,realtime:config?.realtime===true});
      }
      if (path === '/api/action') {
        const input = JSON.parse(options.body);
        if (demo && input.action?.type==='restore') return response({error:'バックアップの復元は通常データで行ってください。'},400);
        const state = await transaction('readwrite', (prior, store) => {
          if (prior.revision !== input.revision) {
            throw Object.assign(new Error('別の画面で変更されました。データを再読み込みしてください。'), {status:409});
          }
          const next = AssetDomain.change(prior, input.action);
          store.put(next, 'portfolio');
          if (input.action.type === 'deleteAsset') {
            const read = store.get('forecast-settings');
            read.onsuccess = () => {
              const settings = read.result;
              const id = input.action.payload.id;
              if (!settings?.overrides || !Object.hasOwn(settings.overrides,id)) return;
              delete settings.overrides[id];
              store.put(settings,'forecast-settings');
            };
          }
          return next;
        });
        return response({state});
      }
      if (path !== '/api/state' && path !== '/api/live') return response({error:'この操作は端末版に対応していません。'},404);
      const state = await transaction('readonly', state => state);
      if (path === '/api/state') {
        const forecast = await settingsStore.get('forecast-settings');
        return response({state,version:10,profile:demo?'demo':'local',forecast,symbols:Object.fromEntries(state.assets.map(a => [a.id,AssetLive.symbolFor(a)]))});
      }
      return response(await AssetLive.liveView(state,demo?null:quotes.quote));
    } catch (error) {
      return response({error:error.message || '端末のデータを操作できませんでした。'}, error.status || 500);
    }
  }
  async function download() {
    if (demo) throw Error('バックアップの書き出しは通常データで行ってください。');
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
  return {request, download, setMode, demo};
})();

