'use strict';

globalThis.AssetForecast = (() => {
  const labels = Object.freeze({cash:'現金',stock:'株式',bond:'債券'});
  const rates = Object.freeze({cash:0,stock:7,bond:3});
  const defaults = Object.freeze({enabled:false,includeContributions:false,birthday:'',age:65,rates,overrides:Object.freeze({})});
  const earliestBirthday = '1900-01-01';
  const rateLimit = 100;
  const maxAge = 120;
  const bondSymbols = new Set(['BND','BNDX','AGG','SHY','IEF','TLT','LQD','HYG','BIV','BLV']);
  const isoDate = date => date.toISOString().slice(0,10);
  const fromDate = date => new Date(date+'T00:00:00Z');
  const currentDate = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo'}).format(new Date());

  function anniversary(date, year) {
    const month = date.getUTCMonth();
    const lastDay = new Date(Date.UTC(year,month+1,0)).getUTCDate();
    return new Date(Date.UTC(year,month,Math.min(date.getUTCDate(),lastDay)));
  }

  function validate(input, today = currentDate()) {
    const enabled = input?.enabled === true;
    const birthday = input?.birthday || '';
    const age = input?.age ?? defaults.age;
    if (!Number.isInteger(age) || age < 1 || age > maxAge) throw Error('予測する年齢は1〜120歳で入力してください。');
    if (enabled && !birthday) throw Error('誕生日を入力してください。');
    if (birthday) {
      const day = fromDate(birthday);
      if (typeof birthday !== 'string' || !Number.isFinite(day.getTime()) ||
          isoDate(day) !== birthday || birthday < earliestBirthday || birthday > today) {
        throw Error('誕生日に実在する日付を入力してください。');
      }
    }
    const parsedRates = Object.fromEntries(Object.keys(rates).map(key => {
      const rate = input?.rates?.[key];
      if (!Number.isFinite(rate) || Math.abs(rate) > rateLimit) {
        throw Error('年率は −100〜100％で入力してください。');
      }
      return [key,rate];
    }));
    const overrides = Object.entries(input?.overrides || {}).filter(([id,key]) =>
      /^[-\w]{1,80}$/.test(id) && Object.hasOwn(labels,key));
    return {enabled,includeContributions:input?.includeContributions===true,birthday,age,rates:parsedRates,overrides:Object.fromEntries(overrides)};
  }

  function targetBirthday(birthday, age) {
    const birth = fromDate(birthday);
    return anniversary(birth,birth.getUTCFullYear()+age);
  }

  function yearsUntilAge(birthday, today, age) {
    return yearsUntil(targetBirthday(birthday,age),today);
  }

  function yearsUntil(target, today) {
    const start = fromDate(today);
    if (start >= target) return 0;
    let years = target.getUTCFullYear()-start.getUTCFullYear();
    let end = anniversary(start,start.getUTCFullYear()+years);
    if (end > target) {
      years--;
      end = anniversary(start,start.getUTCFullYear()+years);
    }
    const next = anniversary(start,start.getUTCFullYear()+years+1);
    return years+(target-end)/(next-end);
  }

  function classFromLabel(text) {
    const label = text.normalize('NFKC');
    if (/現金|預金|ポイント|元本確保|バランス|資産分散|ターゲット.?デート|balanced|target.?date/i.test(label)) return 'cash';
    if (/債券|国債|社債|公債|\bbonds?\b|fixed income|treasur(?:y|ies)/i.test(label)) return 'bond';
    if (/株式|国内株|日本株|外国株|米国株|上場株|オール.?カントリー|オルカン|S\s*&\s*P\s*500|NASDAQ|MSCI|TOPIX|日経\s*225|\bequit(?:y|ies)\b|\bstocks?\b/i.test(label)) return 'stock';
    return '';
  }

  function classify(asset) {
    if (asset.type === '現金・預金' || asset.type === 'ポイント') return 'cash';
    if (asset.type === '持株会') return 'stock';
    const category = asset.typeLabel && asset.typeLabel !== '米国株・ETF' && classFromLabel(asset.typeLabel);
    if (category) return category;
    if (bondSymbols.has(asset.symbol)) return 'bond';
    const instrument = classFromLabel([asset.name,asset.portfolioGroup].filter(Boolean).join(' '));
    if (instrument) return instrument;
    if (asset.type === '米国株・ETF') return 'stock';
    return 'cash';
  }

  function classFor(asset, overrides) {
    return Object.hasOwn(overrides,asset.id) ? overrides[asset.id] : classify(asset);
  }

  function startingValue(row, recordedHistory, allHistory) {
    // A quote based on a legacy estimated quantity must also fall back to a recorded balance.
    if (row.source === 'market' && allHistory.get(row.id)?.at(-1)?.source !== 'estimated') return row.value;
    return recordedHistory.get(row.id)?.at(-1)?.value ?? null;
  }

  function calculate(entries, settings, today, valueFor) {
    if (!settings.enabled || !settings.birthday) return null;
    const target = targetBirthday(settings.birthday,settings.age);
    const years = yearsUntil(target,today);
    const through = isoDate(target);
    const compound = (key,years) => (1+settings.rates[key]/100)**years;
    const remainingYears = new Map();
    let total = 0;
    let count = 0;
    let hasContributions = false;
    for (const row of entries) {
      const value = valueFor(row);
      const key = classFor(row,settings.overrides);
      if (Number.isFinite(value)) {
        total += value*compound(key,years);
        count++;
      }
      if (!settings.includeContributions || !years || !row.plans?.length) continue;
      const lastDay = row.endMonth ? isoDate(new Date(fromDate(row.endMonth+'-01').getTime()-86400000)) : through;
      const events = AssetProjection.contributions(row.plans,today,lastDay < through ? lastDay : through);
      for (const event of events) {
        if (!remainingYears.has(event.date)) remainingYears.set(event.date,yearsUntil(target,event.date));
        total += event.total*compound(key,remainingYears.get(event.date));
        hasContributions = true;
      }
    }
    const known = count > 0 || hasContributions;
    return {value:known ? Math.round(total) : null,partial:known && count < entries.length,reached:years === 0};
  }

  return {defaults,labels,earliestBirthday,rateLimit,maxAge,validate,yearsUntilAge,classify,classFor,startingValue,calculate};
})();
