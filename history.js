'use strict';

globalThis.AssetHistory = (() => {
  const dayMs = 86400000;
  const day = date => Date.parse(date + 'T00:00:00Z') / dayMs;
  const active = (asset, date) =>
    asset.startDate <= date && (!asset.endMonth || date.slice(0, 7) < asset.endMonth);

  // Both the old monthly snapshots and the dated per-asset balances stay in the backup format.
  function index(state, through, {includeEstimates = false} = {}) {
    const byAsset = new Map();
    function add(id, row) {
      if (row.date > through || row.value == null) return;
      if (!byAsset.has(id)) byAsset.set(id, new Map());
      const dates = byAsset.get(id);
      const prior = dates.get(row.date);
      if (!prior || (Date.parse(row.enteredAt) || 0) >= (Date.parse(prior.enteredAt) || 0)) {
        dates.set(row.date, {...row, day: day(row.date)});
      }
    }
    for (const record of Object.values(state.records)) {
      for (const row of record.entries) {
        if (!includeEstimates && row.source === 'estimated') continue;
        add(row.id, {
          date:record.asOf,value:row.value,cost:row.cost,quantity:row.quantity,
          source:row.source,enteredAt:row.enteredAt || record.updatedAt,
          stampKind:row.enteredAt && row.enteredAtKind !== 'saved' ? 'entered' : 'saved',
          classification:row
        });
      }
    }
    for (const asset of state.assets) {
      for (const base of asset.bases || []) {
        if (!active(asset, base.date)) continue;
        add(asset.id, {...base,source:'manual',stampKind:base.enteredAt ? 'entered' : 'none'});
      }
    }
    return new Map([...byAsset].map(([id, dates]) => [id, [...dates.values()].sort((a,b) => a.day-b.day)]));
  }

  function nearest(rows, target) {
    let low = 0, high = rows.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (rows[mid].day < target) low = mid + 1;
      else high = mid;
    }
    const before = rows[low-1], after = rows[low];
    if (!before) return after;
    if (!after) return before;
    return target-before.day <= after.day-target ? before : after;
  }

  function snapshot(assets, byAsset, asOf, sourceDateFor) {
    const target = day(asOf);
    const entries = [];
    for (const asset of assets) {
      const rows = byAsset.get(asset.id) || [];
      const sourceDate = sourceDateFor?.(asset);
      const chosen = sourceDate && active(asset,sourceDate) && rows.find(row => row.date === sourceDate);
      if (!chosen && !active(asset,asOf)) continue;
      const row = chosen || nearest(rows,target);
      entries.push({
        ...asset,
        ...(row?.classification && {
          type:row.classification.type,typeLabel:row.classification.typeLabel,
          institution:row.classification.institution,account:row.classification.account
        }),
        value:row?.value ?? null,cost:row?.cost ?? null,
        observationDate:row?.date ?? null, inferred:!!row && row.date !== asOf,
        assignedDate:!!chosen
      });
    }
    return {asOf,entries};
  }

  function monthly(state, through, history = index(state, through), sourceDates = {}) {
    const first = [...history.values()].reduce((min, rows) =>
      rows[0].date < min ? rows[0].date : min, through);
    let [year, month] = first.slice(0,7).split('-').map(Number);
    const result = [];
    for (;;) {
      const key = year+'-'+String(month).padStart(2,'0');
      const asOf = key+'-01';
      if (asOf > through) break;
      const record = snapshot(state.assets, history, asOf, sourceDates[key]);
      if (record.entries.some(row => row.value !== null)) result.push({month:key,...record});
      if (++month === 13) { month = 1; year++; }
    }
    return result;
  }

  return {active,index,snapshot,monthly};
})();
