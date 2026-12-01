'use strict';
// This module only receives a public ticker. Portfolio fields never enter a network request.
globalThis.AssetQuotes = (() => {
  const dailyTTL = 6 * 60 * 60 * 1000;
  const realtimeTTL = 60 * 1000;
  const inFlight = new Map();
  const validDate = d => typeof d === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(d) && new Date(d+'T00:00:00Z').toISOString().slice(0,10) === d;
  function unsupported(symbol) {
    if (/^\d{8}$/.test(symbol)) return '投資信託の自動取得は未対応です。公表基準価額または円評価額を手入力してください。';
    if (/\.T$/.test(symbol) || /^\d/.test(symbol)) return '日本株・持株会の自動取得は未対応です。円評価額を手入力してください。';
    if (!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol) || /\.[A-Z]{2,}$/.test(symbol)) return '米国上場・米ドル建てのティッカーを指定してください。';
    return '';
  }
  async function json(url) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 8000);
    try {
      const r = await fetch(url, {method:'GET', mode:'cors', credentials:'omit', referrerPolicy:'no-referrer', redirect:'error', cache:'no-store', signal:controller.signal});
      if (!r.ok) throw Error('価格取得先が応答しませんでした。保存済みの値を使います。');
      const text = await r.text();
      if (text.length > 100000) throw Error('価格データが大きすぎます。');
      return JSON.parse(text);
    } catch { throw Error('通信または価格取得に失敗しました。保存済みの値を使います。'); }
    finally { clearTimeout(timer); }
  }
  function parseQuote(data, symbol, today, realtime = false) {
    const q = data['Global Quote'];
    if (data.Information || data.Note) throw Error(realtime?
      'リアルタイム株価を取得できませんでした。APIキーの利用権または上限を確認してください。':
      '無料APIの上限または利用条件により取得できません。時間を置いて再試行してください。');
    if (!q || q['01. symbol'] !== symbol || !validDate(q['07. latest trading day']) || q['07. latest trading day'] > today || !Number.isFinite(Number(q['05. price'])) || Number(q['05. price']) <= 0) throw Error('銘柄・価格・価格日を確認できませんでした。');
    return {price:Number(q['05. price']), date:q['07. latest trading day'], currency:'USD', unit:1,
      priceKind:realtime?'realtime':'close', provider:'Alpha Vantage / Frankfurter'};
  }
  function parseFx(data, today) {
    if (data.base !== 'USD' || data.quote !== 'JPY' || !validDate(data.date) || data.date > today || !Number.isFinite(data.rate) || data.rate <= 0) throw Error('為替の通貨・参照日を確認できませんでした。');
    return {fx:data.rate, fxDate:data.date};
  }
  function client(storage, clock = () => new Date()) {
    async function quote(symbol) {
      const reason = unsupported(symbol); if (reason) throw Error(reason);
      const now = clock(), time = now.getTime(), today = now.toISOString().slice(0,10);
      const config = await storage.get('quote-settings') || {};
      if (!config.key) throw Error('「設定 → API管理」でAlpha VantageのAPIキーを保存してください。');
      const realtime = config.realtime === true;
      const cacheKey = (realtime?'quote:realtime:':'quote:')+symbol, saved = await storage.get(cacheKey);
      const prior = saved && saved.currency === 'USD' && saved.unit === 1 && validDate(saved.date) && saved.date <= today && validDate(saved.fxDate) && saved.fxDate <= today && Number.isFinite(saved.price) && saved.price > 0 && Number.isFinite(saved.fx) && saved.fx > 0 && Number.isFinite(saved.fetchedAt) && saved.fetchedAt <= time ? saved : null;
      const fresh = prior && time - prior.fetchedAt < (realtime?realtimeTTL:dailyTTL);
      if (fresh) return {...prior, cached:true, stale:false};
      if (inFlight.has(cacheKey)) return inFlight.get(cacheKey);
      const task = (async () => {
        try {
          if (!realtime) await storage.reserve(time);
          const url = 'https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol='+encodeURIComponent(symbol)+'&apikey='+encodeURIComponent(config.key);
          const stock = parseQuote(await json(url+(realtime?'&entitlement=realtime':'')), symbol, today, realtime);
          let fx = await storage.get('quote-fx');
          if (!fx || !Number.isFinite(fx.fx) || fx.fx <= 0 || !validDate(fx.fxDate) || fx.fxDate > today || !Number.isFinite(fx.fetchedAt) || time < fx.fetchedAt || time - fx.fetchedAt >= dailyTTL) {
            fx = {...parseFx(await json('https://api.frankfurter.dev/v2/rate/USD/JPY'), today), fetchedAt:time};
            await storage.set('quote-fx', fx);
          }
          const result = {...stock, fx:fx.fx, fxDate:fx.fxDate, fetchedAt:time};
          await storage.set(cacheKey, result);
          return {...result, cached:false, stale:false};
        } catch (error) {
          if (prior) return {...prior, cached:true, stale:true, message:error.message};
          throw error;
        } finally { inFlight.delete(cacheKey); }
      })();
      inFlight.set(cacheKey, task);
      return task;
    }
    return {quote};
  }
  return {client, unsupported, parseQuote, parseFx};
})();
