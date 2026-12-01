globalThis.AssetDomain = (()=>{ const module={exports:{}}; const {project}=AssetProjection, Choices=AssetChoices, randomUUID=()=>crypto.randomUUID();
'use strict';



const types=['米国株・ETF','投資信託','持株会','現金・預金','ポイント','その他'];
const investment=t=>['米国株・ETF','投資信託','持株会'].includes(t);
const hasUnits = a => investment(a.type) || /国内株|日本株|外国株|上場株|ETF|REIT/i.test(a.typeLabel || '');
const tracksCost = a => hasUnits(a) || Choices.isPension(a);
const canPlan = a => investment(a.type) || Choices.isPension(a);
function fail(message,status=400){throw Object.assign(new Error(message),{status});}
function monthValid(s){return typeof s==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(s);}
function dateValid(s){return typeof s==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;}
function money(v){if(v!==null&&(!Number.isSafeInteger(v)||v<0||v>1e12))fail('金額は0以上1兆円以下の整数にしてください。');return v;}
function quantity(v){if(v!==null&&(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1e12))fail('保有数量が不正です。');return v;}
function text(v,label,max=80){if(typeof v!=='string'||!v.trim()||v.length>max)fail(label+'を入力してください（'+max+'文字以内）。');return v.trim();}
function checkBase(b){if(!b||!dateValid(b.date))fail('基準日が不正です。');money(b.value);money(b.cost);quantity(b.quantity);}
function checkPlan(p){if(!p||p.employerAmount!==undefined&&(!Number.isInteger(p.employerAmount)||p.employerAmount<0||p.employerAmount>1e9)||!monthValid(p.month)||!Number.isInteger(p.day)||p.day<1||p.day>31||!Number.isInteger(p.amount)||p.amount<0||p.amount>1e9||!Number.isFinite(p.grantRate)||p.grantRate<0||p.grantRate>100||!Number.isInteger(p.multiplier)||p.multiplier<1||p.multiplier>12||!Array.isArray(p.bonusMonths)||new Set(p.bonusMonths).size!==p.bonusMonths.length||p.bonusMonths.some(m=>!Number.isInteger(m)||m<1||m>12))fail('積立設定を確認してください。');}
function empty(){return {schema:1,revision:0,assets:[],records:{},audit:[]};}
function validate(state){
 if(!state||state.schema!==1||!Number.isSafeInteger(state.revision)||state.revision<0||!Array.isArray(state.assets)||state.assets.length>1000||!state.records||typeof state.records!=='object'||Array.isArray(state.records)||!Array.isArray(state.audit))fail('対応していないデータ形式です。');
 if(state.choices!==undefined){if(!state.choices||typeof state.choices!=='object'||Array.isArray(state.choices))fail('選択肢の設定が不正です。');for(const category of ['institution','type','account']){const list=state.choices[category];if(!Array.isArray(list)||list.length>300)fail('選択肢は分類ごとに300件までです。');const seen=new Set();for(const v of list){if(!v||typeof v!=='object')fail('選択肢の設定が不正です。');const name=text(v.name,'選択肢');if(name!==v.name||seen.has(name)||typeof v.hidden!=='boolean'||category==='type'&&!types.includes(v.kind))fail('選択肢の設定が不正です。');seen.add(name);}}}
 const ids=new Set();for(const a of state.assets){if(typeof a.id!=='string'||!/^[-\w]{1,80}$/.test(a.id)||ids.has(a.id))fail('資産IDが不正です。');ids.add(a.id);text(a.name,'資産名');text(a.institution,'金融機関');text(a.account,'口座区分');if(a.typeLabel!==undefined)text(a.typeLabel,'資産種類');if(!types.includes(a.type)||!['JPY','USD','OTHER'].includes(a.currency)||!dateValid(a.startDate))fail('資産の分類・登録日が不正です。');money(a.cost);quantity(a.quantity);if(a.portfolioGroup!==undefined&&(typeof a.portfolioGroup!=='string'||a.portfolioGroup.length>80))fail('銘柄グループは80文字以内にしてください。');if(a.logoOverride!==undefined&&(typeof a.logoOverride!=='string'||!/^[a-z0-9-]{1,40}$/.test(a.logoOverride)))fail('資産アイコンが不正です。');if(a.hidden!==undefined&&typeof a.hidden!=='boolean')fail('表示設定が不正です。');if(a.endMonth!==undefined&&a.endMonth!==''&&(!monthValid(a.endMonth)||a.endMonth<a.startDate.slice(0,7)))fail('管理終了月が不正です。');if(a.symbol!==undefined&&!/^(?:[A-Z0-9][A-Z0-9.-]{0,14})?$/.test(a.symbol))fail('ティッカーが不正です。');for(const [key,field,check] of [['bases','date',checkBase],['plans','month',checkPlan]]){if(a[key]!==undefined){if(!Array.isArray(a[key])||a[key].length>1200)fail('設定件数が不正です。');const seen=new Set();for(const item of a[key]){check(item);if(seen.has(item[field]))fail('適用日が重複しています。');seen.add(item[field]);if((key==='bases'?item.date:item.month+'-01')< (key==='bases'?a.startDate:a.startDate.slice(0,7)+'-01'))fail('管理開始前の設定です。');}}}}
 if(Object.keys(state.records).length>1200)fail('記録数が多すぎます。');
 for(const [month,r]of Object.entries(state.records)){if(!monthValid(month)||!dateValid(r.asOf)||!r.asOf.startsWith(month)||typeof r.confirmed!=='boolean'||!Array.isArray(r.entries)||r.entries.length>1000||typeof r.updatedAt!=='string')fail('月次記録が不正です。');const seen=new Set();for(const e of r.entries){if(!ids.has(e.id)||seen.has(e.id))fail('月次記録の資産IDが不正です。');seen.add(e.id);money(e.value);money(e.cost);quantity(e.quantity);if(e.enteredAt!==undefined&&(typeof e.enteredAt!=='string'||!Number.isFinite(Date.parse(e.enteredAt))))fail('入力日時が不正です。');if(e.reference!==undefined&&e.reference!==null&&(typeof e.reference!=='string'||e.reference.length>500))fail('価格参照情報が不正です。');if(!['manual','estimated','market'].includes(e.source)||typeof e.name!=='string'||!types.includes(e.type))fail('評価情報が不正です。');text(e.institution,'金融機関');text(e.account,'口座');if(e.typeLabel!==undefined)text(e.typeLabel,'資産種類');if(r.confirmed&&e.value===null)fail('未入力の確定記録は読み込めません。');}if(r.confirmed&&!r.entries.length)fail('空の確定記録は読み込めません。');}
 return state;
}
function entry(a){return {id:a.id,name:a.name,type:a.type,...(a.typeLabel?{typeLabel:a.typeLabel}:{}),institution:a.institution,account:a.account,currency:a.currency,value:null,cost:a.cost,quantity:a.quantity,source:'manual'};}
function pickProjection(a,date){const {value,cost,quantity,source}=project(a,date);return {value,cost,quantity,source};}
function summary(record){let total=0,cost=0,profit=0,unknown=0,missing=0,points=0,employee=false;for(const e of record.entries){if(e.value===null){missing++;continue;}total+=e.value;if(e.type==='ポイント')points+=e.value;if(tracksCost(e)){employee ||= e.type==='持株会';if(e.cost===null)unknown++;else{cost+=e.cost;profit+=e.value-e.cost;}}}return {total,cost,profit,unknown,missing,points,employee,rate:cost>0?profit/cost*100:null};}
function change(current,action,now=new Date().toISOString()){
 validate(current);const next=Choices.normalizeAccounts(structuredClone(current));const p=action.payload||{};let detail='';
 if(action.type==='addAsset'){
  if(!types.includes(p.type)||!dateValid(p.startDate)||!['JPY','USD','OTHER'].includes(p.currency))fail('種類・通貨・管理開始日を確認してください。');
  const asset={id:randomUUID(),name:text(p.name,'資産名'),institution:text(p.institution,'金融機関'),account:Choices.normalizeAccount(text(p.account,'口座区分')),type:p.type,currency:p.currency,startDate:p.startDate,cost:tracksCost(p)?money(p.cost??null):null,quantity:quantity(p.quantity??null)};
  if(p.typeLabel){const label=text(p.typeLabel,'資産種類'),choice=Choices.get(next).type.find(v=>v.name===label&&!v.hidden);if(!choice||choice.kind!==asset.type)fail('資産種類の選択肢を選び直してください。');asset.typeLabel=label;}
  if(p.symbol)asset.symbol=String(p.symbol).trim().toUpperCase();
  const value = money(p.value ?? null);
  if (value !== null) {
   asset.bases = [{date:asset.startDate,value,cost:asset.cost,quantity:asset.quantity,enteredAt:now}];
  }
  next.assets.push(asset);
  for (const r of Object.values(next.records)) {
   if (!r.confirmed && r.asOf >= asset.startDate) {
    r.entries.push({...entry(asset),...pickProjection(asset,r.asOf)});
   }
  }
  detail=asset.id;
 }else if(action.type==='createMonth'){
  if(!monthValid(p.month)||!dateValid(p.asOf)||!p.asOf.startsWith(p.month))fail('対象月と評価日を確認してください。');
  if(next.records[p.month])fail('この月の記録はすでにあります。',409);
  next.records[p.month]={asOf:p.asOf,confirmed:false,updatedAt:now,entries:next.assets.filter(a=>a.startDate<=p.asOf&&(!a.endMonth||p.month<a.endMonth)).map(a=>({...entry(a),...pickProjection(a,p.asOf)}))};detail=p.month;
 }else if(action.type==='saveMonth'){
  const prior=next.records[p.month];if(!prior)fail('対象月の記録がありません。');
  if(!dateValid(p.asOf)||!p.asOf.startsWith(p.month)||!Array.isArray(p.entries)||typeof p.confirmed!=='boolean')fail('日付・入力内容を確認してください。');
  if(prior.confirmed&&!p.confirmed)fail('確定記録は訂正を確定するまで変更しません。');
  const eligible=next.assets.filter(a=>a.startDate<=p.asOf&&(!a.endMonth||p.month<a.endMonth)||prior.confirmed&&prior.entries.some(e=>e.id===a.id)), supplied=new Map(p.entries.map(e=>[e.id,e]));
  if(supplied.size!==p.entries.length||supplied.size!==eligible.length||eligible.some(a=>!supplied.has(a.id)))fail('評価日時点の資産と入力欄が一致しません。画面を再読み込みしてください。',409);
  const entries = eligible.map(a => {
   const data = supplied.get(a.id);
   const old = prior.entries.find(e => e.id === a.id);
   const value = money(data.value);
   const cost = (tracksCost(a) || (old && tracksCost(old))) ? money(data.cost) : null;
   const qty = quantity(data.quantity);
   const source = ['estimated','market'].includes(data.source) ? data.source : 'manual';
   const unchanged = old && prior.asOf === p.asOf && old.value === value &&
    old.cost === cost && old.quantity === qty && old.source === source;
   return {...(old || entry(a)),value,cost,quantity:qty,source,reference:data.reference||null,
    enteredAtKind:unchanged ? old.enteredAtKind || (old.enteredAt ? 'entered' : 'saved') : 'entered',
    enteredAt:unchanged ? old.enteredAt || prior.updatedAt : now};
  });
  if(p.confirmed&&(!entries.length||entries.some(e=>e.value===null)))fail('未入力の残高があります。全項目を入力してから確定してください。');
  next.records[p.month]={asOf:p.asOf,confirmed:p.confirmed,entries,updatedAt:now};detail=p.month;
 }else if(action.type==='saveBalance'){
  const asset = next.assets.find(a => a.id === p.id);
  if (!asset) fail('資産がありません。');
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo'}).format(new Date(now));
  if (!dateValid(p.date) || p.date > today || p.date < asset.startDate ||
      (asset.endMonth && p.date.slice(0,7) >= asset.endMonth)) {
   fail('管理期間内で、今日以前の評価日を指定してください。');
  }
  const value = money(p.value);
  if (value === null) fail('評価額を入力してください。');
  const base = {date:p.date,value,cost:tracksCost(asset) ? money(p.cost ?? null) : null,
   quantity:hasUnits(asset) ? quantity(p.quantity ?? null) : null,enteredAt:now};
  asset.bases = [...(asset.bases || []).filter(row => row.date !== p.date),base];
  detail = asset.id+':'+p.date;
 }else if(action.type==='setBase'||action.type==='setPlan'){
  const a=next.assets.find(a=>a.id===p.id);if(!a||!canPlan(a))fail('積立に対応する資産を選択してください。');
  if(action.type==='setBase'){checkBase(p.base);if(p.base.date<a.startDate)fail('管理開始日以降を指定してください。');a.bases=[...(a.bases||[]).filter(b=>b.date!==p.base.date),{date:p.base.date,value:p.base.value,cost:p.base.cost,quantity:p.base.quantity,enteredAt:now}];}
  else{checkPlan(p.plan);if(p.plan.employerAmount>0&&!Choices.isPension(a))fail('会社拠出は確定拠出年金の資産に設定してください。');if(p.plan.month<a.startDate.slice(0,7))fail('管理開始月以降を指定してください。');a.plans=[...(a.plans||[]).filter(v=>v.month!==p.plan.month),{...p.plan}];}detail=a.id;
  }else if(action.type==='setAssetIcon'){
  const asset=next.assets.find(row=>row.id===p.id);
  if(!asset||typeof p.icon!=='string'||!AssetLogos.canChoose(p.icon))fail('アイコンを選び直してください。');
  if(p.icon)asset.logoOverride=p.icon;
  else delete asset.logoOverride;
  detail=asset.id;
 }else if(action.type==='editAsset'){
 const a=next.assets.find(a=>a.id===p.id);if(!a)fail('資産がありません。');a.name=text(p.name,'資産名');a.institution=text(p.institution,'金融機関');a.account=Choices.normalizeAccount(text(p.account,'口座区分'));if(p.typeLabel!==undefined&&p.typeLabel!==(a.typeLabel||a.type)){
  const choice=Choices.get(next).type.find(v=>v.name===p.typeLabel&&!v.hidden);
  if(!choice)fail('資産種類を選び直してください。');
  a.type=choice.kind;a.typeLabel=choice.name;
 }
 if(p.symbol!==undefined)a.symbol=String(p.symbol).toUpperCase();
 if(p.portfolioGroup!==undefined)a.portfolioGroup=String(p.portfolioGroup).trim();
 delete a.hidden;if(p.endMonth!==undefined)a.endMonth=p.endMonth||'';detail=a.id;
 }else if(action.type==='deleteAsset'){
  const index=next.assets.findIndex(asset=>asset.id===p.id);
  if(index<0)fail('資産がありません。');
  next.assets.splice(index,1);
  for(const [month,record] of Object.entries(next.records)){
   const entries=record.entries.filter(row=>row.id!==p.id);
   if(entries.length===record.entries.length)continue;
   if(entries.length)record.entries=entries;
   else delete next.records[month];
  }
  detail=p.id;
 }else if(action.type==='reorderChoices'){
  const {category,names}=p;
  if(!['institution','type','account'].includes(category)||!Array.isArray(names))fail('選択肢の順番を確認してください。');
  next.choices=structuredClone(Choices.get(next));
  const rows=next.choices[category];
  const visible=new Map(rows.filter(row=>!row.hidden).map(row=>[row.name,row]));
  if(names.length!==visible.size||new Set(names).size!==names.length||names.some(name=>!visible.has(name))){
   fail('選択肢が変更されました。画面を開き直してください。',409);
  }
  let index=0;
  next.choices[category]=rows.map(row=>row.hidden?row:visible.get(names[index++]));
  detail=category;
 }else if(action.type==='updateChoice'){
  const {category,operation}=p;if(!['institution','type','account'].includes(category)||!['add','hide','show','delete'].includes(operation))fail('選択肢の操作が不正です。');const rawName=text(p.name,'選択肢'),name=category==='account'?Choices.normalizeAccount(rawName):rawName;next.choices=structuredClone(Choices.get(next));const list=next.choices[category],i=list.findIndex(v=>v.name===name);if(operation==='add'){if(i!==-1)fail('同じ名前の選択肢があります。');if(category==='type'&&!types.includes(p.kind))fail('集計上の扱いを選択してください。');const item={name,hidden:false,...(category==='type'?{kind:p.kind}:{})};
   if(category==='institution'&&Object.hasOwn(Choices.institutionGroups,p.section))item.section=p.section;
   list.push(item);}else{if(i===-1)fail('選択肢がありません。');if(operation==='delete'&&!Choices.builtIn(category,name))list.splice(i,1);else list[i].hidden=operation!=='show';}detail=category+':'+name;
 }else if(action.type==='restore') {
  validate(p.data);next.assets=structuredClone(p.data.assets);next.records=structuredClone(p.data.records);if(p.data.choices)next.choices=structuredClone(p.data.choices);else delete next.choices;Choices.normalizeAccounts(next);detail='backup';
 }else fail('未対応の操作です。');
 next.revision=current.revision+1;next.audit.push({revision:next.revision,at:now,type:action.type,target:detail});next.audit=next.audit.slice(-5000);return validate(next);
}
module.exports={empty,validate,change,summary,monthValid,dateValid,types,investment,tracksCost,hasUnits,canPlan};

return module.exports;})();
globalThis.AssetLive = (()=>{ const module={exports:{}}; const {project}=AssetProjection;
'use strict';

const invest=t=>['米国株・ETF','投資信託','持株会'].includes(t);
function symbolFor(a){if(a.symbol){const symbol=a.symbol.toUpperCase();return /^(?:\d{4}|\d{3}[A-Z])$/.test(symbol)?symbol+'.T':symbol;}const n=a.name.normalize('NFKC').replace(/\s/g,'');if(a.type==='持株会'&&/NRI|野村総合研究所/i.test(n))return '4307.T';if(a.type==='投資信託'){if(/iシェアーズ.*インド|SENSEX.*インド|インド.*SENSEX/i.test(n))return '89311239';if(/eMAXIS.*S&P500|^S&P500$/i.test(n))return '03311187';return '';}if(a.type!=='米国株・ETF')return '';for(const [re,s]of [[/NVIDIA|NVDA|エヌビディア/i,'NVDA'],[/VOO|^S&P500$/i,'VOO'],[/Apple|AAPL|アップル/i,'AAPL'],[/Microsoft|MSFT|マイクロソフト/i,'MSFT'],[/Costco|COST|コストコ/i,'COST']])if(re.test(n))return s;return /^[A-Z][A-Z0-9.-]{0,14}$/.test(n)?n:'';}
function dateAt(now,zone){return new Intl.DateTimeFormat('sv-SE',{timeZone:zone}).format(now);}
function closeDate(symbol,now){const jp=/\.T$/.test(symbol),zone=jp?'Asia/Tokyo':'America/New_York',date=dateAt(now,zone);if(/^\d{8}$/.test(symbol))return dateAt(now,'Asia/Tokyo');const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',hourCycle:'h23'}).format(now));return hour>=(jp?16:17)?date:new Date(Date.parse(date+'T00:00:00Z')-86400000).toISOString().slice(0,10);}
function baseline(state,a,today,history=AssetHistory.index(state,today,{includeEstimates:true})){
 const row = history.get(a.id)?.at(-1);
 return row || {date:a.startDate,value:null,cost:a.cost,quantity:a.quantity,enteredAt:null,stampKind:'none'};
}
async function liveView(state,getQuote,now=new Date()){
 const today=dateAt(now,'Asia/Tokyo');
 const history=AssetHistory.index(state,today,{includeEstimates:true});
 const memo=new Map();
 function get(symbol){
  if(!memo.has(symbol))memo.set(symbol,Promise.resolve().then(()=>getQuote(symbol,closeDate(symbol,now))));
  return memo.get(symbol);
 }
 const assets=state.assets.filter(asset=>AssetHistory.active(asset,today));
 const entries=new Array(assets.length);
 let index=0;
 async function worker(){
  while(index<assets.length){
   const i=index++, asset=assets[i], base=baseline(state,asset,today,history);
   const planned=AssetDomain.canPlan(asset)&&asset.plans?.length;
   const projected=planned?project({...asset,bases:[base]},today):base;
   const events=projected.events||[];
   const row={...asset,value:projected.value,cost:AssetDomain.tracksCost(asset)?projected.cost:null,
    quantity:projected.quantity,source:events.length&&projected.value!==null?'estimated':'manual',
    balanceDate:base.value===null?null:base.date,enteredAt:base.enteredAt,stampKind:base.stampKind,
    liveStatus:'manual',reference:null};
   entries[i]=row;
   if(!invest(asset.type)||!getQuote)continue;
   const symbol=symbolFor(asset);
   row.symbol=symbol;
   if(!symbol){
    row.liveStatus='no-symbol';
    row.liveMessage='銘柄コードを設定してください。';
    continue;
   }
   try{
    const quote=await get(symbol);
    row.quote=quote;
    if(quote.cached&&base.enteredAt&&Date.parse(base.enteredAt)>quote.fetchedAt){
     row.liveMessage='保存済みの株価より新しい手入力額を表示しています。';
     continue;
    }
    const qty=row.quantity;
    if(qty==null){
     row.liveStatus='quantity-required';
     row.liveMessage=events.length?'積立後の保有数量を入力してください。':'保有数量を入力すると円評価額を更新できます。';
     continue;
    }
    const value=Math.round(qty/quote.unit*quote.price*quote.fx);
    if(!Number.isSafeInteger(value)||value<0||value>1e12)throw Error('評価額が範囲外です。');
    row.value=value;
    row.source='market';
    row.liveStatus='updated';
   }catch(error){
    row.liveStatus='failed';
    row.liveMessage=error?.message||'価格を取得できませんでした。';
   }
  }
 }
 await Promise.all(Array.from({length:Math.min(3,assets.length)},worker));
 return {asOf:today,updatedAt:now.toISOString(),revision:state.revision,confirmed:false,entries};
}
module.exports={symbolFor,closeDate,baseline,liveView};

return module.exports;})();
