'use strict';
const root=document.getElementById('asset-app'),content=document.getElementById('content');
const dateInJapan = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo'}).format(new Date());
let today = dateInJapan();
let month=today.slice(0,7),state=null,token='',screen='home',selected='',busy=false,restoreData=null,filter='all',institutionFilter='',accountFilter='',group='type';
let hiddenAmounts=(()=>{try{return localStorage.getItem('asset-note-hide-amounts')==='1';}catch{return false;}})();
let includePension=(()=>{try{return localStorage.getItem('asset-note-include-pension')!=='0';}catch{return true;}})();
let portfolioMonth = '';
let monthlyCache;
let isDemo=false;let resolvedSymbols={};let liveData=null,liveLoading=false,liveError='',liveSequence=0,lastLiveUpdate=0;
const updateDraftKey = 'asset-note-mobile-update-draft'+(AssetLocal.demo?'-demo':'');
let reloadingForUpdate = false;
let allocationClosing=false;let allocationItems=[],allocationSelected=null,allocationPinned=false,allocationAnchor=null,allocationTimer;
const trendExcluded=new Set();let trendMonth='',liveSort='desc';let assetAddDraft={},settingsBack='portfolio';
const openEntries=new Set();let noticeTimer;const drafts={};
const tracksCost = a => AssetDomain.tracksCost(a);
const invest=type=>['米国株・ETF','投資信託','持株会'].includes(type);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>{if(n===null||n===undefined)return '未入力';const formatted=n.toLocaleString('ja-JP')+'円';return ['home','composition','trend'].includes(screen)&&hiddenAmounts?formatted.replace(/\d/g,'-'):formatted;};
const signed=n=>(n>=0?'＋':'−')+money(Math.abs(n));
const rate=n=>n===null?'—':(n>=0?'＋':'−')+Math.abs(n).toFixed(2)+'%';
const options=(values,selected)=>values.map(v=>`<option ${v===selected?'selected':''}>${esc(v)}</option>`).join('');
function preferenceKey(name){return (isDemo?'asset-note-demo-':'asset-note-')+name;}
function notify(s){clearTimeout(noticeTimer);const el=document.getElementById('message');el.textContent=s;if(/保存しました|反映しました|読み込みました|選択肢を.*しました/.test(s))noticeTimer=setTimeout(()=>el.textContent='',2800);}
function parse(raw,decimal=false){const s=String(raw??'').normalize('NFKC').trim();if(!s)return null;const re=decimal?/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,8})?$/:/^(?:\d+|\d{1,3}(?:,\d{3})+)$/;if(!re.test(s))throw Error(decimal?'数量は0以上の数値を入力してください。':'金額は0以上の整数を入力してください。');const n=Number(s.replaceAll(',',''));if(!Number.isFinite(n)||n>1e12)throw Error('1兆以下の値を入力してください。');return n;}
function summary(r){let total=0,cost=0,profit=0,missing=0,unknown=0,points=0,employee=false;for(const e of r.entries){if(e.value===null){missing++;continue;}total+=e.value;if(e.type==='ポイント')points+=e.value;if(tracksCost(e)){employee ||= e.type==='持株会';if(e.cost===null)unknown++;else{cost+=e.cost;profit+=e.value-e.cost;}}}return {total,cost,profit,missing,unknown,points,employee,rate:cost>0?profit/cost*100:null};}
function current(){return state.records[month];}
function entryFor(a, asOf){return {...a,...AssetProjection.project(a,asOf)};}
function edit(){if(!drafts[month]){const r=current();drafts[month]={asOf:r?.asOf||month+'-01',entries:[],dirty:false};syncEligible(drafts[month],r?.entries||[]);}return drafts[month];}
function syncEligible(d,existing){const targetMonth=d.asOf.slice(0,7);d.entries=state.assets.filter(a=>a.startDate<=d.asOf&&(!a.endMonth||targetMonth<a.endMonth)||existing.some(e=>e.id===a.id)&&state.records[targetMonth]?.confirmed).map(a=>{const e=existing.find(v=>v.id===a.id)||entryFor(a,d.asOf);return e.rawValue!==undefined?e:{...e,rawValue:e.value===null?'':String(e.value),rawCost:e.cost===null?'':String(e.cost),rawQuantity:e.quantity===null?'':String(e.quantity)};});}
function capture(){if(screen==='entry'&&content.querySelector('[data-entry]')){const d=edit();for(const i of content.querySelectorAll('[data-symbol-id]')){const e=d.entries.find(e=>e.id===i.dataset.symbolId);if(e)e.rawSymbol=i.value;}for(const input of content.querySelectorAll('[data-field]')){const e=d.entries.find(v=>v.id===input.dataset.id);if(e){if(input.dataset.field==='rawValue'&&e.rawValue!==input.value){e.source='manual';e.reference=null;}e[input.dataset.field]=input.value;}}}}
function prepareAssetUpdate(){
 if(!state || busy)return false;
 const sensitive = [...content.querySelectorAll('input[type="file"], input[type="password"]')];
 if(sensitive.some(input=>input.files?.length || input.value))return false;
 capture();
 const addForm = content.querySelector('[data-add]');
 if(addForm)assetAddDraft = Object.fromEntries(new FormData(addForm));
 const dirty = Object.fromEntries(Object.entries(drafts).filter(([,draft])=>draft.dirty));
 const activeForms = [...content.querySelectorAll('form:not([data-entry]):not([data-add])')];
 const fields = activeForms.flatMap(form=>[...form.elements]).filter(el =>
  el.name && !el.disabled && !['button','submit','file','password'].includes(el.type)
 );
 const editedForm = fields?.some(el => {
  if(el.type==='checkbox'||el.type==='radio')return el.checked!==el.defaultChecked;
  if(el.tagName==='SELECT'){
   const initial = [...el.options].find(option=>option.defaultSelected) || el.options[0];
   return el.value!==initial?.value;
  }
  return el.value!==el.defaultValue;
 });
 if(editedForm)return false;
 try{
  sessionStorage.setItem(updateDraftKey,JSON.stringify({
   revision:state.revision,month,screen,selected,portfolioMonth,balanceDate,drafts:dirty,
   openEntries:[...openEntries],openSettings:[...openSettings],assetAddDraft
  }));
 }catch{
  if(Object.keys(dirty).length || addForm)return false;
 }
 reloadingForUpdate = true;
 return true;
}
function restoreAssetUpdate(){
 try{
  const raw=sessionStorage.getItem(updateDraftKey);
  if(!raw)return;
  sessionStorage.removeItem(updateDraftKey);
  const saved=JSON.parse(raw);
  month=saved.month;
  screen=['backup','quoteSettings'].includes(saved.screen)?'settings':saved.screen;
  for(const id of saved.openSettings||[])openSettings.add(id);
  portfolioMonth=saved.portfolioMonth||'';
  balanceDate=saved.balanceDate||'';
  selected=saved.selected;
  assetAddDraft=saved.assetAddDraft;
  for(const id of saved.openEntries)openEntries.add(id);
  if(saved.revision===state.revision)Object.assign(drafts,saved.drafts);
  else if(Object.keys(saved.drafts).length){
   // Keep conflicting edits available without saving over another tab's changes.
   for(const [key,draft] of Object.entries(saved.drafts)){
    drafts[key]=draft;
   }
   notify('別の画面で記録が変更されています。保存前に月次入力を確認してください。');
  }
 }catch(error){console.warn('Update draft:',error.message);}
}
async function load(){const res=await AssetLocal.request('/api/state',{cache:'no-store'});if(res.status===401){location.replace('/login');return;}if(!res.ok)throw Error('端末のデータを読み込めませんでした。');const result=await res.json();if(result.version!==10)throw Error('画面を再読み込みしてください。');state=result.state;token=result.token;isDemo=result.profile==='demo';try{hiddenAmounts=localStorage.getItem(preferenceKey('hide-amounts'))==='1';includePension=localStorage.getItem(preferenceKey('include-pension'))!=='0';}catch{}document.getElementById('profile-banner').hidden=!isDemo;resolvedSymbols=result.symbols||{};restoreAssetUpdate();render();refreshLive();}
async function action(type,payload){if(busy)return false;busy=true;root.querySelectorAll('button').forEach(b=>b.disabled=true);notify('保存中…');try{const res=await AssetLocal.request('/api/action',{method:'POST',headers:{'Content-Type':'application/json','X-Asset-Token':token},body:JSON.stringify({revision:state.revision,action:{type,payload}})});const result=await res.json();if(!res.ok)throw Error(result.error);state=result.state;liveSequence++;liveLoading=false;refreshLive();notify('この端末に保存しました。');return true;}catch(e){notify(e.message||'保存できませんでした。入力内容は画面に残っています。');return false;}finally{busy=false;root.querySelectorAll('button').forEach(b=>b.disabled=false);}}
async function refreshLive(){if(!state||liveLoading)return;const sequence=++liveSequence;liveLoading=true;liveError='';if(screen==='home')render();try{const r=await AssetLocal.request('/api/live',{cache:'no-store'}),data=await r.json();if(!r.ok)throw Error(data.error||'最新価格を取得できませんでした。');if(sequence!==liveSequence)return;liveData=data;lastLiveUpdate=Date.now();}catch(error){if(sequence===liveSequence)liveError=error.message;}finally{if(sequence===liveSequence){liveLoading=false;if(screen==='home'||screen==='composition'&&!portfolioMonth)render();}}}
function shortDate(raw){const parts=String(raw).split('-');return Number(parts[1])+'/'+Number(parts[2]);}
function timeLabel(raw){if(!raw)return '日時不明';const date=new Date(raw);if(!Number.isFinite(date.getTime()))return '日時不明';return new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(date);}
function liveControls(){return liveError?'<p class="error">'+esc(liveError)+'</p>':'';}
function refreshIcon(){return '<svg viewBox="0 0 24 24" width="27" height="27" fill="currentColor" aria-hidden="true"><path d="M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8S7.58 20 12 20c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>';}
function eyeIcon(slashed){return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>'+(slashed?'<path d="M3 21 21 3" stroke="white" stroke-width="4.5"/><path d="M3 21 21 3"/>':'')+'</svg>';}
function totalAmount(r,total){return '<div class="amount-row"><div class="amount">'+money(total)+'</div>'+('<button class="refresh-button '+(liveLoading?'spinning':'')+'" data-refresh-live aria-label="最新残高を更新" title="最新残高を更新" '+(liveLoading?'disabled':'')+'>'+refreshIcon()+'</button><small class="amount-asof">'+(liveLoading?'更新中…':'集計 '+esc(timeLabel(r.updatedAt)))+'</small>')+'</div>';}
function liveDetails(record){
 return '<section class="panel live-details"><div class="row"><h3>残高の内訳</h3><select data-live-sort aria-label="最新残高の並び順"><option value="desc" '+(liveSort==='desc'?'selected':'')+'>金額が高い順</option><option value="asc" '+(liveSort==='asc'?'selected':'')+'>金額が低い順</option></select></div>'+grouped(record.entries.filter(e=>!e.hidden),e=>e.value,e=>{
  const q=e.quote, number=n=>hiddenAmounts?'—':n.toLocaleString('ja-JP',{maximumFractionDigits:4});
  const recorded=e.balanceDate?'記録日 '+esc(e.balanceDate):'未入力';
  let status=recorded;
  if(!q && e.liveStatus!=='manual' && e.liveMessage) {
   status+=' '+help('残高表示の補足',esc(e.liveMessage));
  }
  if(q) status=(q.stale?'保存済み価格（取得失敗・上限）':q.cached?'保存済み価格':'終値を取得')+' · 取得 '+esc(timeLabel(new Date(q.fetchedAt).toISOString()))+' · '+esc(q.provider)+(e.liveStatus==='quantity-required'?' · '+esc(e.liveMessage):'')+(e.liveStatus==='manual'?' · '+recorded:'');
  const price=q?'<p class="live-price">'+number(q.price)+' USD / 1株 · 価格日 '+esc(q.date)+'<br>1 USD = '+number(q.fx)+'円 · 為替参照日 '+esc(q.fxDate)+'（日次参考値）</p>':'';
  return '<article class="asset-card live-asset"><div class="asset-item"><button type="button" class="asset-identity balance-detail" data-asset="'+e.id+'" aria-label="'+esc(e.name)+'の詳細">'+assetLogo(e)+'<span class="asset-name"><strong>'+esc(e.name)+'</strong><small>'+esc(e.institution)+(['現金・預金','ポイント'].includes(e.type)?'':' · '+esc(e.account))+'</small></span><span class="balance-chevron" aria-hidden="true">›</span></button><span class="asset-amount"><strong>'+money(e.value)+'</strong>'+gain(e)+'</span></div>'+price+'<div class="balance-actions"><div class="live-reference">'+status+'</div><button type="button" class="balance-entry" data-balance="'+e.id+'" aria-label="'+esc(e.name)+'の残高を入力">残高を入力</button></div></article>';
 },liveSort)+'</section>';
}
function nav(next){
 today=dateInJapan();capture();
 if(screen==='add'){
  const form=content.querySelector('[data-add]');
  if(form)assetAddDraft=Object.fromEntries(new FormData(form));
 }
 if(next==='backup'||next==='quoteSettings'){
  openSettings.add(next==='backup'?'backup':'api');
  next='settings';
 }
 if(next==='settings')settingsBack=screen==='add'?'add':'';
 screen=next;render();root.scrollIntoView({block:'start'});
}
function heading(name){return `<div class="row"><h2>${name}</h2><span class="badge">${current()?current().confirmed?'確定済み':'下書き':'未作成'}</span></div>`;}
function securityName(e){const a=state.assets.find(a=>a.id===e.id)||e;if(a.portfolioGroup)return a.portfolioGroup;const symbol=(a.symbol||'').toUpperCase(),name=a.name.normalize('NFKC').replace(/\s/g,'');if(symbol==='4307.T')return '野村総合研究所（NRI）';if(symbol==='89311239')return 'iシェアーズ・インド株式';if(symbol==='03311187')return 'S&P500';if(symbol==='NVDA'||/NVDA|NVIDIA|エヌビディア/i.test(name))return 'NVIDIA';if(symbol==='VOO'||/S[&＆]?P500|S&P500|S&P\uFF15\uFF10\uFF10|VOO/i.test(name))return 'S&P500';if(symbol==='AAPL'||/AAPL|アップル|Apple/i.test(name))return 'Apple';if(symbol==='MSFT'||/MSFT|マイクロソフト|Microsoft/i.test(name))return 'Microsoft';if(symbol==='COST'||/COST|コストコ|Costco/i.test(name))return 'Costco';return symbol||a.name;}
function allocationClass(e){if(bucket(e)===3)return '確定拠出年金';if(invest(e.type))return '株式';return ['現金・預金','ポイント'].includes(e.type)?'現金':'その他';}
function homeRecord(r){return {...r,entries:r.entries.filter(e=>includePension||allocationClass(e)!=='確定拠出年金')};}
function breakdown(r){return allocationCategories.filter(name=>name!=='その他'||r.entries.some(e=>allocationClass(e)===name)).map(name=>{const rows=r.entries.filter(e=>allocationClass(e)===name),total=rows.reduce((n,e)=>n+(e.value??0),0),missing=rows.some(e=>e.value===null),pension=name==='確定拠出年金';return '<div'+(pension&&!includePension?' class="excluded"':'')+'><dt><span>'+name+'</span>'+(pension?'<button class="pension-eye" type="button" data-toggle-pension aria-label="確定拠出年金を'+(includePension?'非表示':'表示')+'" title="'+(includePension?'総額・配分から除外':'総額・配分に含める')+'" aria-pressed="'+!includePension+'">'+eyeIcon(includePension)+'</button>':'')+'</dt><dd>'+(pension&&!includePension?money(total).replace(/\d/g,'-'):money(total))+(missing?'<small>未入力あり</small>':'')+'</dd></div>';}).join('');}
function allocationKey(e){return group==='security'?securityName(e):group==='type'?allocationClass(e):e[group];}
function allocationChart(pairs,total,entries,colors){allocationItems=pairs.map(([name,value])=>({name,value,percent:total?value/total*100:0,entries:entries.filter(e=>e.value!==null&&(group!=='security'||tracksCost(e))&&allocationKey(e)===name)}));let angle=-Math.PI/2;const point=(r,a)=>[100+r*Math.cos(a),100+r*Math.sin(a)].map(n=>n.toFixed(4)).join(' ');const slices=allocationItems.map((item,i)=>{if(item.value<=0||!total)return '';const span=item.value/total*2*Math.PI,end=angle+Math.min(span,2*Math.PI-0.000001),large=span>Math.PI?1:0;const d='M '+point(82,angle)+' A 82 82 0 '+large+' 1 '+point(82,end)+' L '+point(54,end)+' A 54 54 0 '+large+' 0 '+point(54,angle)+' Z';angle+=span;return '<g class="allocation-slice" data-allocation-index="'+i+'" tabindex="0" role="button" aria-label="'+esc(item.name)+' '+item.percent.toFixed(1)+'%の詳細" aria-expanded="false" aria-controls="allocation-popover"><path d="'+d+'" fill="'+colors[i%colors.length]+'"/></g>';}).join('');return '<div class="allocation-section"><div class="donut-layout"><div class="allocation-chart"><svg viewBox="0 0 200 200" role="group" aria-label="資産配分の円グラフ">'+(total?slices:'<circle cx="100" cy="100" r="68" fill="none" stroke="#dbe4ec" stroke-width="28"/>')+'<text class="donut-total" style="font-size:'+Math.min(12,104/(money(total).length*.65))+'px" x="100" y="104" text-anchor="middle">'+esc(money(total))+'</text></svg></div><div class="legend">'+allocationItems.map((item,i)=>'<button type="button" class="allocation-legend" data-allocation-index="'+i+'" aria-expanded="false" aria-controls="allocation-popover"><span><i class="dot" style="background:'+colors[i%colors.length]+'"></i>'+esc(item.name)+'</span><span>'+item.percent.toFixed(1)+'%</span></button>').join('')+'</div></div><div class="allocation-popover" id="allocation-popover" role="region" aria-label="資産配分の詳細" hidden></div></div>';}
function allocationContent(index){const item=allocationItems[index];if(!item)return '';return '<div class="allocation-popover-head"><strong>'+esc(item.name)+'</strong><button type="button" data-allocation-close aria-label="詳細を閉じる">×</button></div><div class="allocation-popover-total"><strong>'+money(item.value)+'</strong><span>'+item.percent.toFixed(1)+'%</span></div><div class="allocation-rows">'+item.entries.slice().sort((a,b)=>b.value-a.value).map(e=>'<div class="allocation-detail-row"><div><strong>'+esc(e.name)+'</strong><small>'+esc(e.institution)+(['現金・預金','ポイント'].includes(e.type)?'':' · '+esc(e.account))+(e.source==='estimated'?' · 概算':'')+'</small></div><span>'+money(e.value)+'</span></div>').join('')+'</div>';}
function showAllocation(index,pin=false,anchor=null){const panel=content.querySelector('#allocation-popover');if(!panel||!allocationItems[index])return;clearTimeout(allocationTimer);allocationSelected=index;allocationPinned=pin;allocationAnchor=anchor||allocationAnchor;panel.innerHTML=allocationContent(index);panel.hidden=false;content.querySelectorAll('[data-allocation-index]').forEach(el=>{const active=Number(el.dataset.allocationIndex)===index;el.setAttribute('aria-expanded',String(active));el.classList.toggle('is-active',active);if(el.tagName.toLowerCase()==='g')el.setAttribute('transform',active?'translate(100 100) scale(1.055) translate(-100 -100)':'');});}
function closeAllocation(restore=false){allocationClosing=true;clearTimeout(allocationTimer);const panel=content.querySelector('#allocation-popover');if(panel){panel.hidden=true;panel.innerHTML='';}content.querySelectorAll('[data-allocation-index]').forEach(el=>{el.classList.remove('is-active');el.setAttribute('aria-expanded','false');if(el.tagName.toLowerCase()==='g')el.removeAttribute('transform');});allocationSelected=null;allocationPinned=false;if(restore&&allocationAnchor?.isConnected)allocationAnchor.focus({preventScroll:true});allocationClosing=false;}
function home(){
 if (!state.assets.length) return `<div class="stack"><h2>資産残高</h2><div class="panel"><p>資産を追加すると、いつでも残高を記録できます。</p><div class="actions"><button class="primary" data-page="add">最初の資産を追加</button><button data-page="backup">バックアップを読み込む</button></div></div></div>`;
 const r = currentBalances();
 const total = summary(homeRecord(r));
 return `<div class="stack">
  <div class="row"><h2>資産残高</h2><button class="primary" data-page="add">資産を追加</button></div>
  ${r ? `<section class="panel"><div class="balance-card-header"><p class="muted">${total.missing?'入力済み分の小計':'資産総額'}</p><button type="button" class="privacy-top" data-hide-amounts aria-pressed="${hiddenAmounts}">${hiddenAmounts?'金額を表示':'金額を非表示'}</button></div>${totalAmount(r,total.total)}<dl class="balance-breakdown">${breakdown(r)}</dl></section>` : '<p class="muted">残高を読み込んでいます…</p>'}
  ${liveDetails(r)}

  ${liveControls()}
 </div>`;
}
function currentBalances(){
 if (liveData?.revision === state.revision && liveData.asOf === today) return liveData;
 const rows = AssetHistory.index(state,today,{includeEstimates:true});
 const entries = state.assets.filter(asset => AssetHistory.active(asset,today)).map(asset => {
  const row = rows.get(asset.id)?.at(-1);
  return {...asset,value:row?.value??null,cost:row?.cost??asset.cost,
   balanceDate:row?.date,enteredAt:row?.enteredAt,stampKind:row?.stampKind,liveStatus:'manual'};
 });
 return {asOf:today,updatedAt:new Date().toISOString(),entries};
}
function monthlyRecords(){
 if (monthlyCache?.state !== state || monthlyCache?.date !== today) {
  monthlyCache = {state,date:today,records:AssetHistory.monthly(state,today)};
 }
 return monthlyCache.records;
}
const allocationCategories = ['現金','株式','確定拠出年金','その他'];
const allocationColors = ['#007fa8','#6c91c3','#bd9bcd','#83b7bc','#bac6d5'];
function observationList(record){
 const rows = record.entries.map(row => `<li><span><strong>${esc(row.name)}</strong><small>${row.observationDate ? esc(row.observationDate)+(row.inferred?' の記録を使用':' の記録') : '記録なし'}</small></span><strong>${money(row.value)}</strong></li>`).join('');
 return `<ul class="observations">${rows}</ul>`;
}
function composition(){
 const records = monthlyRecords();
 const historical = records.find(row => row.month === portfolioMonth);
 const r = historical || currentBalances();
 const entries = r ? homeRecord(r).entries : [];
 const result = summary({entries});
 const groups = Object.create(null);
 for (const row of entries) {
  if (row.value === null || group === 'security' && !tracksCost(row)) continue;
  const key = allocationKey(row);
  groups[key] = (groups[key] || 0) + row.value;
 }
 const pairs = group === 'type' ? allocationCategories.filter(k=>Object.hasOwn(groups,k)).map(k=>[k,groups[k]]) :
  Object.entries(groups).sort((a,b)=>b[1]-a[1]);
 const allocationTotal = pairs.reduce((sum,[,value])=>sum+value,0);
 return `<div class="stack">
  <div class="row"><h2>ポートフォリオ</h2><label>時点<select data-portfolio-month aria-label="ポートフォリオの時点"><option value="">現在</option>${[...records].reverse().map(row=>`<option value="${row.month}" ${portfolioMonth===row.month?'selected':''}>${row.asOf}</option>`).join('')}</select></label></div>
  <section class="panel">
   <div class="row"><h3>${result.missing?'入力済み分の小計':'資産総額'}</h3><strong>${r?money(result.total):'読み込み中…'}</strong></div>
   ${result.missing?`<p class="note">記録がない資産 ${result.missing}件</p>`:''}
   
  </section>
  <section class="panel"><div class="row"><h3>資産配分</h3><select data-group aria-label="配分の分類">
   <option value="type" ${group==='type'?'selected':''}>資産別</option>
   <option value="security" ${group==='security'?'selected':''}>銘柄別（投資資産）</option>
   <option value="institution" ${group==='institution'?'selected':''}>金融機関別</option>
   <option value="account" ${group==='account'?'selected':''}>口座区分別</option>
  </select></div>${allocationChart(pairs,allocationTotal,entries,allocationColors)}</section>
  ${historical?`<section class="panel"><h3>集計に使った記録</h3>${observationList({entries})}</section>`:''}
 </div>`;
}
function trendData(){
 return monthlyRecords().map(record => {
  const values = Object.fromEntries(allocationCategories.map(key=>[key,0]));
  const entries = homeRecord(record).entries;
  for (const row of entries) values[allocationClass(row)] += row.value ?? 0;
  return {...record,entries,values};
 });
}
function trend(){
 return `<div class="stack"><div class="title-with-help"><h2>資産推移</h2>${help('月初の集計方法','各資産の評価日のうち、毎月1日に最も近い記録を使います。同じ日数なら前の記録を使います。')}</div>${chart()||'<div class="panel"><p>資産残高を記録すると、月初の推移が表示されます。</p><button data-page="home">資産残高へ</button></div>'}</div>`;
}
const trendNumberPattern = /-?\d+(?:\.\d+)?/g;
let trendAnimation = 0;
function toggleTrend(key){
 const before = new Map([...content.querySelectorAll('[data-trend-shape]')].map(el=>
  [el.dataset.trendShape,['d','cy','opacity'].map(attr=>el.getAttribute(attr))]));
 cancelAnimationFrame(trendAnimation);
 trendExcluded.has(key)?trendExcluded.delete(key):trendExcluded.add(key);
 const detailsOpen=!!content.querySelector('.trend-detail details[open]');
 render();
 if(detailsOpen)content.querySelector('.trend-detail details').open=true;
 [...content.querySelectorAll('[data-trend-toggle]')].find(button=>button.dataset.trendToggle===key)?.focus({preventScroll:true});
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const attrs=['d','cy','opacity'];
 const changes = [...content.querySelectorAll('[data-trend-shape]')].flatMap(el => {
  const old=before.get(el.dataset.trendShape);
  return old ? attrs.flatMap((attr,i)=>{
   const target=el.getAttribute(attr);
   if(!target||!old[i]||target===old[i])return [];
   const from=old[i].match(trendNumberPattern)?.map(Number);
   const to=target.match(trendNumberPattern)?.map(Number);
   if(!from||!to||from.length!==to.length)return [];
   el.setAttribute(attr,old[i]);
   return [{el,attr,target,from,to}];
  }) : [];
 });
 const start=performance.now();
 function frame(now){
  const time=Math.min(1,(now-start)/280);
  const eased=1-(1-time)**3;
  for(const {el,attr,target,from,to} of changes){
   let i=0;
   el.setAttribute(attr,time===1?target:target.replace(trendNumberPattern,()=>{
    const value=from[i]+(to[i]-from[i])*eased;
    i++;
    return value.toFixed(2);
   }));
  }
  if(time<1&&changes[0]?.el.isConnected)trendAnimation=requestAnimationFrame(frame);
 }
 if(changes.length)trendAnimation=requestAnimationFrame(frame);
}
function chart(){const rows=trendData();if(!rows.length)return '';const categories=allocationCategories.filter(key=>includePension||key!=='確定拠出年金'),active=categories.filter(k=>!trendExcluded.has(k)),colors={'現金':'#83b7bc','株式':'#007fa8','確定拠出年金':'#bd9bcd','その他':'#8393ad'},total=r=>active.reduce((n,k)=>n+r.values[k],0);if(!rows.some(r=>r.month===trendMonth))trendMonth=rows.at(-1).month;const selected=rows.find(r=>r.month===trendMonth),peak=Math.max(1,...rows.map(row=>categories.reduce((sum,key)=>sum+row.values[key],0))),power=10**Math.floor(Math.log10(peak)),max=Math.ceil(peak/power*2)/2*power,W=window.innerWidth<660?360:760,H=280,L=70,R=18,T=15,B=35,monthIndex=m=>Number(m.slice(0,4))*12+Number(m.slice(5)),first=monthIndex(rows[0].month),range=monthIndex(rows.at(-1).month)-first,x=i=>rows.length===1?(L+W-R)/2:L+(monthIndex(rows[i].month)-first)/range*(W-L-R),y=v=>H-B-v/max*(H-T-B),pt=(a,b)=>a.toFixed(2)+','+b.toFixed(2);let cumulative=rows.map(()=>0),areas='';for(const k of categories){const shown=active.includes(k),lower=cumulative.slice();cumulative=cumulative.map((v,i)=>v+(shown?rows[i].values[k]:0));const upper=cumulative.map((v,i)=>pt(x(i),y(v))),bottom=lower.map((v,i)=>pt(x(i),y(v))).reverse();areas+='<path data-trend-shape="area-'+esc(k)+'" opacity="'+Number(shown)+'" d="M '+upper.join(' L ')+' L '+bottom.join(' L ')+' Z" fill="'+colors[k]+'" fill-opacity=".76"/><path data-trend-shape="line-'+esc(k)+'" opacity="'+Number(shown)+'" d="M '+upper.join(' L ')+'" fill="none" stroke="'+colors[k]+'" stroke-width="2"/>';}
const ticks=Array.from({length:5},(_,i)=>{const v=max*i/4,yy=y(v);return '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+yy+'" y2="'+yy+'" stroke="#e1e8ee"/><text x="'+(L-10)+'" y="'+(yy+4)+'" text-anchor="end">'+esc(['home','composition','trend'].includes(screen)&&hiddenAmounts?money(v).replace(/円$/,'円'):v>=10000?(v/10000).toLocaleString('ja-JP')+'万円':money(v))+'</text>';}).join('');const points=rows.map((r,i)=>{const xx=x(i),chosen=r.month===trendMonth;return '<g role="button" tabindex="0" data-trend-month="'+r.month+'" aria-label="'+r.month+' '+esc(money(total(r)))+'の内訳" aria-pressed="'+chosen+'"><rect x="'+(xx-12)+'" y="'+T+'" width="24" height="'+(H-B-T)+'" fill="transparent"/>'+(chosen?'<line x1="'+xx+'" x2="'+xx+'" y1="'+T+'" y2="'+(H-B)+'" stroke="#526e80" stroke-dasharray="4 4"/>':'')+'<circle data-trend-shape="point-'+r.month+'" cx="'+xx+'" cy="'+y(total(r))+'" r="'+(chosen?5:3)+'" fill="#fff" stroke="#326b85" stroke-width="2"/></g>'+((i===0||i===rows.length-1||i%Math.max(1,Math.ceil(rows.length/(W<500?3:6)))===0)?'<text x="'+xx+'" y="'+(H-10)+'" text-anchor="middle">'+r.month.replace('-','/')+'</text>':'');}).join('');
return '<section class="panel monthly-trend"><div class="row"><h3>総資産の月次推移</h3><span class="note">毎月1日・入出金を含む</span></div><div class="trend-legend" aria-label="推移の表示分類">'+categories.map(k=>'<button type="button" data-trend-toggle="'+k+'" aria-pressed="'+!trendExcluded.has(k)+'"><i style="background:'+colors[k]+'"></i>'+k+'</button>').join('')+'</div><svg class="trend-area" viewBox="0 0 '+W+' '+H+'" role="group" aria-label="月次資産の積み上げ推移グラフ">'+ticks+areas+points+'</svg>'+(!active.length?'<p class="note">表示する分類を選んでください。</p>':'')+'<div class="trend-detail"><div class="row"><select data-trend-select aria-label="推移の詳細月">'+rows.map(r=>'<option value="'+r.month+'" '+(r.month===trendMonth?'selected':'')+'>'+r.month.replace('-','年')+'月</option>').join('')+'</select><strong>'+money(total(selected))+'</strong></div><dl>'+active.map(k=>'<div><dt><i style="background:'+colors[k]+'"></i>'+k+'</dt><dd>'+money(selected.values[k])+'</dd></div>').join('')+'</dl>'+(selected.entries.some(row=>active.includes(allocationClass(row))&&row.value===null)?'<p class="note">記録のない資産を除いた小計です。</p>':'')+'<details><summary>集計に使った記録</summary>'+observationList({entries:selected.entries.filter(row=>active.includes(allocationClass(row)))})+'</details></div></section>';}
function history(){const months=Object.keys(state.records).sort();if(!months.length)return '';return `<div class="panel"><h3>月次記録</h3><p class="note">前の確定月との差には入出金を含みます。</p>${months.map((m,i)=>{const r=state.records[m],s=summary(homeRecord(r));const prev=months.slice(0,i).reverse().find(k=>state.records[k].confirmed);return `<div class="history-row"><span>${esc(m)}<br><small class="muted">${r.confirmed?'確定済み':'下書き'} · ${esc(r.asOf)}</small></span><span>${r.confirmed?money(s.total):'未確定'}${prev&&r.confirmed?'<br><small class="muted">前の確定月比 '+signed(s.total-summary(homeRecord(state.records[prev])).total)+'</small>':''}</span><button data-open-month="${m}">開く</button></div>`;}).join('')}</div>`;}
function bucket(a){if(AssetChoices.isPension(a))return 3;if(a.type==='現金・預金')return 0;if(invest(a.type))return 1;if(a.type==='ポイント')return 2;return 4;}
const bucketNames=['現預金','株式・投資信託','ポイント','確定拠出年金','その他'];
function grouped(items,value,draw,direction='desc'){return bucketNames.map((name,i)=>{const rows=items.filter(a=>bucket(a)===i).sort((a,b)=>{const av=value(a),bv=value(b);if(av==null)return bv==null?a.name.localeCompare(b.name,'ja'):1;if(bv==null)return -1;return (direction==='asc'?av-bv:bv-av)||a.name.localeCompare(b.name,'ja');});return rows.length?'<section class="asset-group"><h3 class="section-title">'+name+'<span>'+rows.length+'</span></h3><div class="asset-list">'+rows.map(draw).join('')+'</div></section>':'';}).join('');}
function gain(e,label=''){return e&&tracksCost(e)&&e.value!==null&&e.cost!==null&&Number.isFinite(e.cost)?'<small class="'+(e.value-e.cost>=0?'up':'down')+'">'+esc(label)+signed(e.value-e.cost)+' <span>'+rate(e.cost>0?(e.value-e.cost)/e.cost*100:null)+'</span></small>':'';}
function logoFor(a){const symbol=(a.symbol||resolvedSymbols[a.id]||'').toUpperCase(),text=(a.name+' '+a.institution).normalize('NFKC');if(invest(a.type)){if(symbol==='AAPL'||/Apple|アップル/i.test(a.name))return 'apple.ico';if(symbol==='NVDA'||/NVIDIA|エヌビディア/i.test(a.name))return 'nvidia.ico';if(symbol==='MSFT'||/Microsoft|マイクロソフト/i.test(a.name))return 'microsoft.ico';if(symbol==='COST'||/Costco|コストコ/i.test(a.name))return 'costco.svg';if(symbol==='4307.T'||/NRI|野村総合研究所/i.test(a.name))return 'nri.ico';if(symbol==='VOO'||/バンガード|Vanguard/i.test(a.name))return 'vanguard.ico';if(symbol==='03311187'||/eMAXIS/i.test(a.name))return 'mufg.ico';if(symbol==='89311239'||/iシェアーズ|SENSEX/i.test(a.name))return 'sbi.svg';}if(/PayPay|ペイペイ/i.test(text))return 'paypay.png';if(/JRE|JR東日本/i.test(text))return 'jre.ico';if(/三井住友|SMBC/i.test(text))return 'smbc.ico';if(/SBI/i.test(text))return 'sbi.svg';if(/野村/i.test(text))return 'nomura.ico';return '';}
function assetLogo(a){const file=logoFor(a);return file?'<img class="asset-logo" src="./logos/'+file+'" alt="" loading="lazy" decoding="async">':'<span class="asset-logo logo-fallback" aria-hidden="true">'+esc((a.institution||a.name).slice(0,1))+'</span>';}
function portfolio(){const list=state.assets.filter(a=>!a.hidden&&(filter==='all'||typeLabel(a)===filter)&&(!institutionFilter||a.institution===institutionFilter)&&(!accountFilter||a.account===accountFilter));const history=AssetHistory.index(state,today);const entry=a=>history.get(a.id)?.at(-1);return `<div class="stack"><h2>資産の管理</h2><div class="row"><button data-page="plans">毎月の積立を設定</button></div><details class="filter-panel"><summary>絞り込み</summary><div class="filters"><label>種類<select data-filter><option value="all">すべて</option>${options([...new Set(state.assets.map(typeLabel))],filter)}</select></label><label>金融機関<select data-institution><option value="">すべて</option>${options([...new Set(state.assets.map(a=>a.institution))],institutionFilter)}</select></label><label>口座<select data-account><option value="">すべて</option>${options([...new Set(state.assets.map(a=>a.account))],accountFilter)}</select></label></div></details>${grouped(list,a=>entry(a)?.value,a=>{const latest=entry(a),e=latest?{...a,...latest}:null;return '<div class="asset-card"><button class="asset-item" data-asset="'+a.id+'"><span class="asset-identity">'+assetLogo(a)+'<span class="asset-name"><strong>'+esc(a.name)+'</strong><small>'+esc(a.institution)+(['現金・預金','ポイント'].includes(a.type)?'':' · '+esc(a.account))+'</small></span></span><span class="asset-amount"><strong>'+(e?money(e.value):'未登録')+'</strong>'+gain(e)+(e?.source==='estimated'?'<small>概算</small>':'')+'</span></button>'+'</div>';})||'<p class="muted">対象の資産はありません。</p>'}<div class="portfolio-actions"><button class="primary" data-page="add">資産を追加</button></div></div>`;}
function plans(){return `<div class="stack"><h2>毎月の積立</h2>${state.assets.filter(a=>invest(a.type)&&!a.endMonth).map(a=>'<button class="asset-item" data-plan-asset="'+a.id+'"><span><strong>'+esc(a.name)+'</strong><small>'+esc(a.institution)+' · '+esc(a.account)+'</small></span><span>'+((a.plans||[]).length?'設定済み':'設定する')+'</span></button>').join('')||'<p>先に投資資産を追加してください。</p>'}</div>`;}

function choiceOptions(category,selected){const values=AssetChoices.visible(state,category,selected);return '<option value="">選択してください</option>'+options(values,selected);}
function typeLabel(a){return a.typeLabel||a.type;}
function hiddenAssetSettings(){const list=state.assets.filter(a=>a.hidden);return list.length?'<details class="panel"><summary>非表示の資産（'+list.length+'）</summary>'+list.map(a=>'<div class="choice-row"><span>'+esc(a.name)+'</span><button data-unhide="'+a.id+'">再表示</button></div>').join('')+'</details>':'';}
const openSettings = new Set();
function settingsSection(id,title,body,extra=''){
 return `<details class="settings-section ${extra}" data-settings-section="${id}" ${openSettings.has(id)?'open':''}><summary>${title}</summary><div class="settings-body">${body}</div></details>`;
}
function help(label,body){
 return `<details class="inline-help"><summary aria-label="${esc(label)}" title="${esc(label)}">?</summary><p class="note">${body}</p></details>`;
}
function apiPanel(){
 return `<form class="stack settings-form" data-quote-settings>
  <label>Alpha Vantage APIキー<input name="key" type="password" autocomplete="off" maxlength="128"></label>
  <p data-quote-setting-status role="status"></p><p class="error" data-error role="alert"></p>
  <div class="actions"><button class="primary" type="submit" value="save">キーを保存</button><button type="submit" value="stop" data-quote-stop>自動取得を停止</button></div>
  <p><a href="https://www.alphavantage.co/support/#api-key" target="_blank" rel="noopener noreferrer">無料キーの取得</a> · <a href="https://www.alphavantage.co/terms_of_service/" target="_blank" rel="noopener noreferrer">利用規約</a></p>
  ${help('価格取得の対象・上限','米国株・ETFの終値を取得し、Frankfurterの日次参考為替で円換算します。無料枠は1日25回、アプリでは1分5回まで。取得結果は6時間再利用します。日本株・持株会・投信は手入力です。')}
 </form>`;
}
function backupPanel(){
 return `<div class="stack settings-form">
  <button type="button" data-local-export>バックアップを書き出す</button>
  <form class="stack settings-form" data-restore>
   <label>バックアップファイル<input type="file" accept=".json,application/json" data-backup-file required></label>
   <p class="muted" data-restore-preview></p>
   <p class="note">復元すると、この端末の資産と記録が置き換わります。</p>
   <label><input style="width:auto;min-height:auto" type="checkbox" data-restore-check required> 現在のデータを置き換える</label>
   <p class="error" data-error role="alert"></p>
   <button class="primary" type="submit">バックアップを復元</button>
  </form>
 </div>`;
}
function monthPicker(){
 return `<label>対象月<input data-legacy-month type="month" aria-label="対象月" value="${esc(month)}"></label>`;
}
function choiceRows(key,list){
 return list.map(v=>{
  const operation=v.suggested?'add':v.hidden?'show':'hide';
  return `<div class="choice-row"><label class="choice-toggle">
   <input type="checkbox" data-choice-toggle data-category="${key}" data-choice-operation="${operation}" data-choice-name="${esc(v.name)}" ${v.hidden?'':'checked'}>
   <span>${esc(v.name)}${key==='type'&&v.kind!==v.name?`<small>${esc(v.kind)}</small>`:''}</span>
   </label>${v.suggested?'':`<button type="button" class="choice-delete" data-choice-operation="delete" data-category="${key}" data-choice-name="${esc(v.name)}" aria-label="${esc(v.name)}を選択肢から削除">削除</button>`}
  </div>`;
 }).join('');
}
function choicePanel(key,choices){
 const institutions=key==='institution';
 const groups=AssetChoices.institutionGroups;
 const customGroupOptions=options(Object.keys(groups),'その他');
 const place={institution:'金融機関・サービス名',type:'資産種類名',account:'口座区分名'}[key];
 const addForm=`<form data-choice-add data-category="${key}" class="choice-add">
  <label>${place}<input name="name" required maxlength="80"></label>
  ${key==='type'?'<label>集計上の扱い<select name="kind">'+options(AssetChoices.kinds)+'</select></label>':''}
  ${institutions?'<label>分類<select name="section">'+customGroupOptions+'</select></label>':''}
  <button class="primary">追加</button><p class="error" data-error role="alert"></p>
 </form>`;
 if(!institutions)return addForm+'<div class="choice-list">'+choiceRows(key,choices)+'</div>';
 const names=new Set(choices.map(choice=>choice.name));
 const all=[...choices,...Object.values(groups).flat().filter(name=>!names.has(name)).map(name=>({name,hidden:true,suggested:true}))];
 const grouped=Object.entries(groups).map(([label],index)=>{
  const rows=all.filter(v=>(Object.hasOwn(groups,v.section)?v.section:AssetChoices.institutionGroup(v.name))===label);
  return settingsSection('bank-'+index,`${label} <small>${rows.filter(row=>!row.hidden).length}/${rows.length}</small>`,choiceRows(key,rows),'settings-subsection');
 }).join('');
 return `<p class="note">チェックした候補がプルダウンに表示されます。</p>${grouped}${settingsSection('custom-bank','金融機関・サービスの追加',addForm,'settings-subsection')}`;
}
function settings(){
 const choices=AssetChoices.get(state);
 const choiceHelp=help('選択肢と登録済みの資産','表示を切り替えたり選択肢を削除したりしても、登録済みの資産には元の名称が残ります。');
 return `<div class="stack settings-page"><div class="row"><h2>設定</h2>${settingsBack==='add'?'<button data-page="add">資産の追加へ戻る</button>':''}</div>
  ${settingsSection('api','API管理',isDemo?'<p>デモモードでは架空の残高を表示します。</p>':apiPanel())}
  ${settingsSection('institution','金融機関・サービス',choicePanel('institution',choices.institution)+choiceHelp)}
  ${settingsSection('type','資産種類',choicePanel('type',choices.type)+choiceHelp)}
  ${settingsSection('account','口座区分',choicePanel('account',choices.account)+choiceHelp)}
  ${settingsSection('legacy','従来の月次記録',`<p class="note">以前の一括入力を確認・訂正するときに使います。普段の記録は「資産残高」から入力できます。</p><div class="actions">${monthPicker()}<button data-page="entry">月次記録を開く</button></div>`)}
  ${settingsSection('backup','バックアップ・復元',isDemo?'<p>通常のデータに戻すと、バックアップを使えます。</p>':backupPanel())}
  ${settingsSection('assets','登録資産の管理',`<div class="actions"><button data-page="portfolio">資産の管理</button><button data-page="plans">積立設定</button></div>${hiddenAssetSettings()}`)}
  ${settingsSection('about','アプリの仕組み・データ保存',`<dl class="settings-about">
   <div><dt>端末内の保存</dt><dd>資産と記録は、この端末のブラウザ内（IndexedDB）に保存します。端末間の移行にはバックアップを使います。サイトデータを消去すると、端末の記録も消えます。</dd></div>
   <div><dt>オフライン利用</dt><dd>初回のオンライン起動後は、通信がなくても残高の入力・確認ができます。アプリはオンライン時に自動更新します。</dd></div>
   <div><dt>月初の集計</dt><dd>各資産について、毎月1日に最も近い評価日の値を採用します。同じ日数なら前の記録を使います。</dd></div>
   <div><dt>価格取得と通信</dt><dd>価格取得には銘柄コード・通貨ペアを使用し、APIキーはAlpha Vantageに送信します。残高・元本・保有数量は端末内で扱います。APIキーはバックアップに含まれません。</dd></div>
  </dl>`)}
  <div class="demo-switch"><button type="button" data-demo-switch>${isDemo?'自分のデータに戻す':'デモ用データに切り替え'}</button></div>
 </div>`;
}
function add(){return `<div class="stack"><h2>資産を追加</h2><form class="panel" data-add><div class="form-grid"><label>資産名<input name="name" required maxlength="80" placeholder="例：普通預金、VOO"></label><label>金融機関・サービス<select name="institution" required>${choiceOptions('institution')}</select></label><label>資産種類<select name="typeLabel" aria-label="資産種類" required>${choiceOptions('type')}</select></label><label>口座区分<select name="account" required>${choiceOptions('account')}</select></label><label>元の通貨<select name="currency"><option value="JPY">日本円</option><option value="USD">米ドル</option><option value="OTHER">その他</option></select></label><label>管理開始日<input name="startDate" type="date" required value="${month===today.slice(0,7)?today:month+'-01'}"></label><label>保有数量（任意）<input name="quantity" inputmode="decimal" placeholder="不明なら空欄"></label><label>元本（円・任意）<input name="cost" inputmode="numeric" placeholder="不明なら空欄"></label></div><label>管理開始日時点の評価額（円・任意）<input name="value" inputmode="numeric" placeholder="不明なら空欄"></label><p class="note"><button type="button" class="text-button" data-page="settings" data-settings-open="institution">選択肢の設定</button></p><p class="error" data-error role="alert"></p><div class="actions"><button class="primary" type="submit">資産を保存</button><button type="button" data-page="portfolio">一覧に戻る</button></div></form></div>`;}
function inputAmount(raw){try{return money(parse(raw));}catch{return raw||'未入力';}}
function entryScreen(){const d=edit(),r=current();return `<div class="stack"><div class="row"><button data-page="settings" data-settings-open="legacy">設定へ戻る</button>${monthPicker()}</div>${heading(r?.confirmed?'月次記録の訂正':'月次入力')}<form data-entry novalidate><div class="entry-date"><label>評価日<input type="date" data-date value="${esc(d.asOf)}" min="${month}-01" max="${month}-${new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).getDate()}"></label></div>${grouped(d.entries,e=>{try{return parse(e.rawValue);}catch{return null;}},e=>'<details class="entry-card" data-entry-id="'+e.id+'" '+(openEntries.has(month+':'+e.id)?'open':'')+'><summary><span class="asset-identity">'+assetLogo({...state.assets.find(a=>a.id===e.id),...e})+'<span class="asset-name"><strong>'+esc(e.name)+'</strong><small>'+esc(e.institution)+' · '+esc(e.account)+'</small><small>'+esc(e.enteredAt?(e.enteredAtKind==='saved'?'保存 ':'入力 ')+timeLabel(e.enteredAt):current()?'保存 '+timeLabel(current().updatedAt):'未保存')+'</small></span></span><span class="entry-value" data-value-id="'+e.id+'">'+esc(inputAmount(e.rawValue))+'</span></summary><div class="entry-fields"><p class="entry-instruction">'+esc(shortDate(d.asOf))+'時点での評価額を入力してください</p>'+(e.source==='estimated'?'<p class="badge">概算・値動き未反映</p><button type="button" data-actual="'+e.id+'">実績として確認</button>':'')+(e.reference?'<details class="reference"><summary>価格・為替の参照元</summary><p class="note">'+esc(e.reference)+'</p></details>':'')+'<div class="field-grid"><label>'+(e.type==='ポイント'?'ポイント（1pt＝1円）':'評価額（円）')+'<input data-id="'+e.id+'" data-field="rawValue" inputmode="numeric" value="'+esc(e.rawValue)+'" aria-label="'+esc(e.name)+'の評価額"></label>'+((tracksCost(e)||tracksCost(state.assets.find(a=>a.id===e.id)||e))?'<label>'+(e.type==='持株会'?'自己拠出元本':AssetChoices.isPension(e)?'拠出元本':'取得元本')+'（円）<input data-id="'+e.id+'" data-field="rawCost" inputmode="numeric" value="'+esc(e.rawCost)+'" placeholder="不明なら空欄" aria-label="'+esc(e.name)+'の元本"></label>':'')+(invest(e.type)?'<label>'+(e.type==='投資信託'?'保有口数（口）':'保有数量（株）')+'<input data-id="'+e.id+'" data-field="rawQuantity" inputmode="decimal" value="'+esc(e.rawQuantity)+'" aria-label="'+esc(e.name)+'の数量"></label>':'')+'</div>'+(invest(e.type)?'<button class="plan-link" type="button" data-plan-asset="'+e.id+'">毎月の積立を設定</button>':'')+'</div></details>')||'<p class="muted">対象の資産はありません。</p>'}<p class="error" data-error role="alert"></p><div class="actions">${!r?.confirmed?'<button type="button" data-draft>下書きを保存</button>':''}<button class="primary" type="submit">${r?.confirmed?'訂正を確定':'月次記録を確定'}</button></div></form>${history()}</div>`;}

function recurring(){const a=state.assets.find(a=>a.id===selected),p=(a.plans||[]).slice().sort((a,b)=>a.month.localeCompare(b.month)).at(-1),v=AssetProjection.project(a,today),futureDate=new Date(Date.parse(today+'T00:00:00Z')+70*86400000).toISOString().slice(0,10),nextEvent=AssetProjection.project(a,futureDate).events.find(e=>e.date>today);return `<div class="stack"><button data-page="detail">銘柄詳細に戻る</button><h2>${esc(a.name)}の積立・保有基準</h2><details class="panel"><summary>積立の見込み</summary>${nextEvent?'<p>次回 '+esc(nextEvent.date)+'：本人 '+money(nextEvent.own)+' / 会社 '+money(nextEvent.grant)+' / 合計 '+money(nextEvent.total)+'</p>':'<p class="note">直近の積立予定はありません。</p>'}<p>${money(v.value)} / 元本 ${money(v.cost)}</p><p class="note">基準日：${esc(v.baseDate)}。値動き・為替変動は未反映。購入数量は価格未取得のため算出しません。預金からの自動引落しは行いません。</p><p>基準日後の積立 ${v.events.length}回、本人拠出 ${money(v.events.reduce((n,e)=>n+e.own,0))}、会社分 ${money(v.events.reduce((n,e)=>n+e.grant,0))}</p><details><summary>積立の内訳</summary>${v.events.map(e=>'<p>'+esc(e.date)+' 通常 '+money(e.regularOwn)+' / ボーナス '+money(e.bonusOwn)+' / 本人計 '+money(e.own)+' / 会社 '+money(e.grant)+'</p>').join('')||'<p>対象の積立はありません。</p>'}</details></details><form class="panel" data-plan><h3>毎月の積立を設定</h3><p class="note">適用月から変更。0円で停止します。</p><div class="form-grid"><label>適用月<input name="month" type="month" required value="${month}"></label><label>本人の月額（円）<input name="amount" inputmode="numeric" required value="${p?.amount??''}"></label><label>積立日<input name="day" type="number" min="1" max="31" required value="${p?.day??10}"></label><label>奨励金率（%）<input name="grantRate" inputmode="decimal" required value="${p?.grantRate??(a.type==='持株会'?10:0)}"></label><label>ボーナス月（例：6,12）<input name="bonusMonths" value="${esc(p?.bonusMonths.join(',')||'')}" placeholder="なければ空欄"></label><label>ボーナス分の倍率<input name="multiplier" type="number" min="1" max="12" required value="${p?.multiplier??3}"></label></div><p class="note">ボーナス月は通常分＋ボーナス分です。倍率3なら合計4倍を積み立てます。</p><p data-error class="error" role="alert"></p><button class="primary">積立設定を保存</button><h3>設定履歴</h3>${(a.plans||[]).slice().sort((a,b)=>a.month.localeCompare(b.month)).map(p=>'<p>'+esc(p.month)+'から 月額'+money(p.amount)+' / '+p.day+'日 / 会社'+p.grantRate+'% / ボーナス月 '+(p.bonusMonths.join(',')||'なし')+'（通常1倍＋ボーナス'+p.multiplier+'倍）</p>').join('')||'<p>まだ設定がありません。</p>'}</form><details class="panel"><summary>保有基準・実績を補正</summary><form class="panel" data-base><h3>実績を保有基準として登録</h3><p class="note">基準日までの積立を含んだ実績を入力します。以後の概算に反映されます。</p><div class="form-grid"><label>基準日<input name="date" type="date" required value="${today}" max="${today}"></label><label>基準の円評価額<input name="value" inputmode="numeric" required></label><label>基準の元本（会社分を除く）<input name="cost" inputmode="numeric" placeholder="不明なら空欄"></label><label>基準の数量（任意）<input name="quantity" inputmode="decimal"></label></div><p data-error class="error" role="alert"></p><button class="primary">保有基準を保存</button></form></details></div>`;}
function manage(){const a=state.assets.find(a=>a.id===selected);return `<div class="stack"><button data-page="detail">詳細に戻る</button><h2>資産情報の編集</h2><form class="panel" data-manage><div class="form-grid"><label>資産名<input name="name" required maxlength="80" value="${esc(a.name)}"></label><label>金融機関<select name="institution" required>${choiceOptions('institution',a.institution)}</select></label><label>口座区分<select name="account">${choiceOptions('account',a.account)}</select></label><label>銘柄グループ（任意）<input name="portfolioGroup" maxlength="80" value="${esc(a.portfolioGroup||'')}" placeholder="例：S&P500、NVIDIA"></label><label>銘柄・投資信託コード（任意）<input name="symbol" maxlength="15" value="${esc(a.symbol||resolvedSymbols[a.id]||'')}" placeholder="VOO、NVDAなど"></label><label>管理終了の適用月（任意）<input name="endMonth" type="month" value="${esc(a.endMonth||'')}"></label><label><input type="checkbox" name="hidden" style="width:auto" ${a.hidden?'checked':''}> 保有資産一覧から隠す</label></div><p class="note">非表示でも合計には含まれます。管理終了月以降は月次入力の対象から外れます。過去の記録は残ります。</p><p class="error" data-error role="alert"></p><button class="primary">資産情報を保存</button></form><details class="panel"><summary>資産を削除</summary><p class="note">記録や積立設定がない資産だけ削除できます。</p><button data-delete>この資産を削除</button></details></div>`;}
function detail(){
 const a=state.assets.find(asset=>asset.id===selected);
 if (!a) return portfolio();
 const rows=AssetHistory.index(state,today).get(a.id) || [];
 const latest=rows.at(-1);
 return `<div class="stack"><div><button data-page="home">資産残高に戻る</button></div>
  <h2>${esc(a.name)}</h2><p class="muted">${esc(a.institution)} · ${esc(a.account)} · ${esc(typeLabel(a))}</p>
  <section class="panel"><h3>最後に記録した評価額</h3><div class="amount">${money(latest?.value)}</div>
   <p class="note">${latest ? '評価日 '+esc(latest.date) : '記録なし'}${latest && tracksCost(a) ? ' · 元本 '+money(latest.cost) : ''}</p>
   <div class="actions"><button class="primary" data-balance="${a.id}">残高を入力</button><button data-page="manage">資産情報を編集</button>${invest(a.type)?'<button data-page="recurring">毎月の積立を設定</button>':''}</div>
  </section>
  ${rows.length?`<section class="panel"><h3>残高の記録</h3><ul class="observations">${[...rows].reverse().map(row=>`<li><span><strong>${esc(row.date)}</strong><small>${tracksCost(a)?'元本 '+money(row.cost):''}</small></span><strong>${money(row.value)}</strong><button type="button" data-balance="${a.id}" data-balance-date="${esc(row.date)}">編集</button></li>`).join('')}</ul></section>`:''}
 </div>`;
}
let balanceDate = '';
function balanceInput(){
 const a=state.assets.find(asset=>asset.id===selected);
 if (!a) return portfolio();
 const limit = a.endMonth ? new Date(Date.parse(a.endMonth+'-01T00:00:00Z')-86400000).toISOString().slice(0,10) : today;
 const max = limit < today ? limit : today;
 const date = balanceDate || max;
 const rows = AssetHistory.index(state,today).get(a.id) || [];
 const previous = rows.filter(row=>row.date<=date).at(-1);
 const value = previous?.date===date?previous.value:'';
 const cost = previous ? previous.cost : a.cost;
 const qty = previous ? previous.quantity : a.quantity;
 return `<div class="stack"><div><button data-page="detail">資産詳細へ</button></div>
  <h2>残高を入力</h2><p>${esc(a.name)}</p>
  ${max<a.startDate?'<p>管理開始日以降に残高を入力できます。</p>':`<form class="panel" data-balance-form>
   <div class="form-grid">
    <label>評価日<input name="date" type="date" value="${esc(date)}" min="${esc(a.startDate)}" max="${esc(max)}" required></label>
    <label>${a.type==='ポイント'?'ポイント（1pt＝1円）':'評価額（円）'}<input name="value" inputmode="numeric" value="${esc(value)}" required></label>
    ${tracksCost(a)?`<label>元本（円・任意）<input name="cost" inputmode="numeric" value="${esc(cost)}"></label>`:''}
    ${invest(a.type)?`<label>${a.type==='投資信託'?'保有口数':'保有数量'}（任意）<input name="quantity" inputmode="decimal" value="${esc(qty)}"></label>`:''}
   </div>
   <p class="note">同じ評価日に保存すると、その日の集計には新しい値を使います。</p>
   <p class="error" data-error role="alert"></p><button class="primary" type="submit">残高を保存</button>
  </form>`}
 </div>`;
}
async function refreshApiStatus(){
 const label=content.querySelector('[data-quote-setting-status]');
 if(!label)return;
 try{
  const r=await AssetLocal.request('/api/quote-settings'), data=await r.json();
  if(!r.ok||!label.isConnected)return;
  label.textContent=data.configured?'キー設定済み':'キー未設定';
  label.closest('form').querySelector('[data-quote-stop]').disabled=!data.configured;
 }catch{}
}
function render(){if(!state)return;clearTimeout(allocationTimer);allocationSelected=null;allocationPinned=false;allocationAnchor=null;content.innerHTML=({home,composition,trend,portfolio,add,entry:entryScreen,detail,recurring,manage,plans,settings,balance:balanceInput})[screen]();if(screen==='settings')refreshApiStatus();if(screen==='add'){const form=content.querySelector('[data-add]');for(const [name,value]of Object.entries(assetAddDraft)){const el=form.elements.namedItem(name);if(el&&(el.tagName!=='SELECT'||[...el.options].some(o=>o.value===value)))el.value=value;}}root.querySelectorAll('nav button').forEach(b=>{const selected=b.dataset.page===(screen==='entry'?'settings':['add','detail','recurring','manage','plans','portfolio','balance'].includes(screen)?'home':screen);selected?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current');});}
async function saveMonth(final){capture();const d=edit();try{const entries=d.entries.map(e=>({id:e.id,value:parse(e.rawValue),cost:parse(e.rawCost),quantity:parse(e.rawQuantity,true),source:e.source,reference:e.reference||null}));if(final&&(!entries.length||entries.some(e=>e.value===null)))throw Error('すべての評価額を入力してください。0円の場合は「0」と入力します。');if(!current()){if(!await action('createMonth',{month,asOf:d.asOf}))return;}if(await action('saveMonth',{month,asOf:d.asOf,entries,confirmed:final})){delete drafts[month];if(final){nav('entry');window.scrollTo({top:0,behavior:'instant'});}else render();}}catch(e){content.querySelector('[data-error]').textContent=e.message;}}
root.addEventListener('keydown',e=>{const monthTarget=e.target.closest('g[data-trend-month]');if(monthTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();trendMonth=monthTarget.dataset.trendMonth;render();return;}const target=e.target.closest('g[data-allocation-index]');if(target&&(e.key==='Enter'||e.key===' ')){e.preventDefault();const i=Number(target.dataset.allocationIndex);allocationPinned&&allocationSelected===i?closeAllocation():showAllocation(i,true,target);}});
root.addEventListener('click',e=>{const monthTarget=e.target.closest('g[data-trend-month]');if(monthTarget){trendMonth=monthTarget.dataset.trendMonth;render();return;}if(e.target.closest('[data-allocation-close]')){closeAllocation(true);return;}const target=e.target.closest('[data-allocation-index]');if(target){const i=Number(target.dataset.allocationIndex);allocationPinned&&allocationSelected===i?closeAllocation():showAllocation(i,true,target);}});
document.addEventListener('click',e=>{if(!e.target.closest('.allocation-section,[data-allocation-index]'))closeAllocation();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeAllocation(true);});
root.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||busy)return;
 if(b.hasAttribute('data-demo-switch')){
  if(!prepareAssetUpdate()){notify('編集中の項目を保存または閉じてから切り替えてください。');return;}
  try{
   AssetLocal.setMode(!isDemo);
   root.hidden=true;
   location.reload();
  }catch(error){
   reloadingForUpdate=false;
   root.hidden=false;
   try{sessionStorage.removeItem(updateDraftKey);}catch{}
   notify('表示モードを保存できませんでした。');
  }
  return;
 }
 if(b.hasAttribute('data-local-export')){try{await AssetLocal.download();}catch(error){notify(error.message);}}else if(b.dataset.unhide){const a=state.assets.find(a=>a.id===b.dataset.unhide);if(a&&await action('editAsset',{...a,hidden:false}))render();}else if(b.dataset.choiceOperation){if(await action('updateChoice',{category:b.dataset.category,operation:b.dataset.choiceOperation,name:b.dataset.choiceName})){render();notify(b.dataset.choiceOperation==='delete'?'選択肢を削除しました。':b.dataset.choiceOperation==='hide'?'選択肢を非表示にしました。':'選択肢を表示しました。');}}else if(b.dataset.trendToggle){const key=b.dataset.trendToggle;toggleTrend(key);}else if(b.dataset.trendMonth){trendMonth=b.dataset.trendMonth;render();}else if(b.hasAttribute('data-toggle-pension')){includePension=!includePension;try{localStorage.setItem(preferenceKey('include-pension'),includePension?'1':'0');}catch{}render();}else if(b.hasAttribute('data-refresh-live')){refreshLive();}else if(b.hasAttribute('data-logout')){if(Object.values(drafts).some(d=>d.dirty)&&!confirm('未保存の入力を破棄してログアウトしますか？'))return;const r=await AssetLocal.request('/api/auth/logout',{method:'POST'});if(r.ok){for(const k of Object.keys(drafts))delete drafts[k];try{localStorage.setItem('asset-note-auth-change',String(Date.now()));}catch{}location.replace('/login');}else notify('ログアウトできませんでした。');}else if(b.hasAttribute('data-hide-amounts')){hiddenAmounts=!hiddenAmounts;try{localStorage.setItem(preferenceKey('hide-amounts'),hiddenAmounts?'1':'0');}catch{}render();}else if(b.dataset.planAsset){selected=b.dataset.planAsset;nav('recurring');}else if(b.hasAttribute('data-delete')){if(!confirm('この誤登録の資産を削除しますか？記録がある場合は削除できません。'))return;if(await action('deleteAsset',{id:selected})){selected='';nav('portfolio');}}else if(b.dataset.quote){capture();const d=edit(),row=d.entries.find(e=>e.id===b.dataset.quote),a=state.assets.find(a=>a.id===row.id);try{const symbol=(row.rawSymbol??(a.symbol||resolvedSymbols[a.id]||'')).trim().toUpperCase();if(!symbol||parse(row.rawQuantity,true)===null)throw Error('銘柄コードと評価日時点の保有数量・口数を設定してください。積立で数量が不明なら円評価額を手入力してください。');if(symbol!==a.symbol&&!await action('editAsset',{...a,symbol}))return;b.disabled=true;notify('月次記録の価格取得は未対応です。');const r=await AssetLocal.request('/api/quote?symbol='+encodeURIComponent(symbol)+'&date='+d.asOf);const q=await r.json();if(!r.ok)throw Error(q.error);const n=Math.round(parse(row.rawQuantity,true)/(q.unit||1)*q.price*q.fx);if(!Number.isSafeInteger(n)||n>1e12)throw Error('評価額が範囲外です。');row.rawValue=String(n);row.source='market';row.reference=q.provider+' / '+q.price.toLocaleString('ja-JP',{maximumFractionDigits:4})+' '+q.currency+(q.unit===10000?' / 1万口':' / 1株')+'（'+q.date+'）'+(q.currency==='USD'?' / USDJPY '+q.fx.toLocaleString('ja-JP',{maximumFractionDigits:4})+'（'+q.fxDate+'）':'');d.dirty=true;render();notify('参考価格を反映しました。内容を確認して保存してください。');}catch(error){notify(error.message);}finally{b.disabled=false;}}else if(b.dataset.actual){capture();const d=edit();d.entries.find(e=>e.id===b.dataset.actual).source='manual';d.dirty=true;render();}else if(b.dataset.balance){selected=b.dataset.balance;balanceDate=b.dataset.balanceDate||'';nav('balance');}else if(b.dataset.page){if(b.dataset.settingsOpen)openSettings.add(b.dataset.settingsOpen);nav(b.dataset.page);}else if(b.dataset.asset){selected=b.dataset.asset;nav('detail');}else if(b.dataset.openMonth){capture();month=b.dataset.openMonth;nav('entry');}else if(b.hasAttribute('data-draft'))await saveMonth(false);else if(b.id==='reload'){if(Object.values(drafts).some(d=>d.dirty)&&!confirm('未保存の入力を破棄して最新データを読み込みますか？'))return;for(const key of Object.keys(drafts))delete drafts[key];try{await load();notify('最新データを読み込みました。');}catch(e){notify(e.message);}}});
root.addEventListener('toggle',e=>{if(e.target.matches('[data-settings-section]')){if(e.target.isConnected){const id=e.target.dataset.settingsSection;e.target.open?openSettings.add(id):openSettings.delete(id);}}else if(e.target.matches('[data-entry-id]')){const k=month+':'+e.target.dataset.entryId;e.target.open?openEntries.add(k):openEntries.delete(k);}},true);
root.addEventListener('input',e=>{if(e.target.matches('[data-field]')){capture();edit().dirty=true;const row=edit().entries.find(r=>r.id===e.target.dataset.id),label=content.querySelector('[data-value-id="'+e.target.dataset.id+'"]');if(label&&row)label.textContent=inputAmount(row.rawValue);}});
root.addEventListener('change',async e=>{const el=e.target;
 if(el.matches('[data-choice-toggle]')){
  if(busy){el.checked=!el.checked;return;}
  const {category,choiceOperation:operation,choiceName:name}=el.dataset;
  if(await action('updateChoice',{category,operation,name})){
   render();
   [...content.querySelectorAll('[data-choice-toggle]')].find(input=>input.dataset.category===category&&input.dataset.choiceName===name)?.focus({preventScroll:true});
  }else el.checked=!el.checked;
  return;
 }
 if(el.matches('[data-live-sort]')){const y=window.scrollY;liveSort=el.value;render();content.querySelector('[data-live-sort]').focus({preventScroll:true});window.scrollTo({top:y,behavior:'instant'});}else if(el.matches('[data-trend-select]')){trendMonth=el.value;render();}else if(el.matches('[data-legacy-month]')){
 capture();if(!AssetDomain.monthValid(el.value)){el.value=month;return;}
 month=el.value;if(screen==='entry')render();
 }else if(el.matches('[data-date]')){capture();const d=edit();d.asOf=el.value;syncEligible(d,d.entries);for(const e of d.entries){if(e.source==='market'){e.rawValue='';e.source='manual';e.reference=null;}if(e.source==='estimated'){const v=AssetProjection.project(state.assets.find(a=>a.id===e.id),d.asOf);Object.assign(e,v,{rawValue:v.value===null?'':String(v.value),rawCost:v.cost===null?'':String(v.cost),rawQuantity:v.quantity===null?'':String(v.quantity)});}}d.dirty=true;render();}else if(el.matches('[data-include-pension]')){includePension=el.checked;try{localStorage.setItem(preferenceKey('include-pension'),includePension?'1':'0');}catch{}render();}else if(el.matches('[data-filter]')){filter=el.value;render();}else if(el.matches('[data-institution]')){institutionFilter=el.value;render();}else if(el.matches('[data-account]')){accountFilter=el.value;render();}else if(el.matches('[data-portfolio-month]')){portfolioMonth=el.value;render();content.querySelector('[data-portfolio-month]').focus({preventScroll:true});}else if(el.matches('[data-balance-form] [name=date]')&&el.validity.valid){const previous=(AssetHistory.index(state,today).get(selected)||[]).filter(row=>row.date<=el.value).at(-1);const fields=el.form.elements;for(const [name,value] of [['value',previous?.date===el.value?previous.value:null],['cost',previous?.cost],['quantity',previous?.quantity]]){const input=fields.namedItem(name);if(input&&input.value===input.defaultValue){input.defaultValue=value??'';input.value=input.defaultValue;}}}else if(el.matches('[data-group]')){group=el.value;render();}else if(el.matches('[data-backup-file]')){restoreData=null;try{const file=el.files[0];if(!file||file.size>5e6)throw Error('5MB以下のバックアップを選択してください。');const data=JSON.parse(await file.text());if(data.schema!==1||!Array.isArray(data.assets)||!data.records)throw Error('対応していないバックアップです。');restoreData=data;content.querySelector('[data-restore-preview]').textContent=data.assets.length+'資産・'+Object.keys(data.records).length+'か月の記録';}catch(error){el.form.querySelector('[data-error]').textContent=error.message;}}});
root.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const f=e.target;try{if(f.matches('[data-choice-add]')){const p=Object.fromEntries(new FormData(f));if(await action('updateChoice',{category:f.dataset.category,operation:'add',name:p.name,kind:p.kind,section:p.section})){render();notify('選択肢を追加しました。');}return;}if(f.matches('[data-entry]'))return await saveMonth(true);
 if(f.matches('[data-balance-form]')){
  const p=Object.fromEntries(new FormData(f));
  const value=parse(p.value);
  if(value===null)throw Error('評価額を入力してください。');
  if(await action('saveBalance',{id:selected,date:p.date,value,cost:parse(p.cost),quantity:parse(p.quantity,true)})){
   nav('detail');
  }
  return;
 }if(f.matches('[data-manage]')){const p=Object.fromEntries(new FormData(f));p.id=selected;p.hidden=!!p.hidden;if(await action('editAsset',p)){for(const k of Object.keys(drafts))if(!drafts[k].dirty)delete drafts[k];nav('detail');}return;}if(f.matches('[data-base]')||f.matches('[data-plan]')){const p=Object.fromEntries(new FormData(f));let type,payload;if(f.matches('[data-base]')){type='setBase';payload={id:selected,base:{date:p.date,value:parse(p.value),cost:parse(p.cost),quantity:parse(p.quantity,true)}};if(payload.base.value===null||p.date>today)throw Error('今日以前の基準日と評価額を入力してください。');}else{type='setPlan';payload={id:selected,plan:{month:p.month,amount:parse(p.amount),day:Number(p.day),grantRate:parse(p.grantRate,true),multiplier:Number(p.multiplier),bonusMonths:p.bonusMonths.trim()?p.bonusMonths.normalize('NFKC').split(',').map(v=>Number(v.trim())):[]}};}if(await action(type,payload)){for(const key of Object.keys(drafts))if(!drafts[key].dirty)delete drafts[key];render();notify('設定を保存しました。既存の月次記録と編集中の入力は変更していません。');}return;}if(f.matches('[data-add]')){const p=Object.fromEntries(new FormData(f));const choice=AssetChoices.get(state).type.find(v=>v.name===p.typeLabel&&!v.hidden);if(!choice)throw Error('資産種類を選択してください。');p.type=choice.kind;p.cost=tracksCost(p)?parse(p.cost):null;p.value=parse(p.value);p.quantity=parse(p.quantity,true);
 if(await action('addAsset',p)){
  for (const [key,draft] of Object.entries(drafts)) {
   if (draft.dirty) syncEligible(draft,draft.entries);
   else delete drafts[key];
  }
  if(p.value!==null){nav('home');}
  else nav('home');
  assetAddDraft={};
 }}else if(f.matches('[data-restore]')){if(!restoreData||!f.querySelector('[data-restore-check]').checked)throw Error('バックアップと置換の確認を選択してください。');if(await action('restore',{data:restoreData})){for(const key of Object.keys(drafts))delete drafts[key];restoreData=null;screen='home';render();}}}catch(error){f.querySelector('[data-error]').textContent=error.message;}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&state){today=dateInJapan();if(Date.now()-lastLiveUpdate>60000)refreshLive();}});
window.addEventListener('storage',e=>{if(e.key==='asset-note-auth-change'){liveSequence++;state=null;liveData=null;for(const k of Object.keys(drafts))delete drafts[k];content.textContent='ログイン情報を切り替えています…';location.replace('/');}});
window.addEventListener('beforeunload',e=>{if(!reloadingForUpdate&&Object.values(drafts).some(d=>d.dirty)){e.preventDefault();e.returnValue='';}});
load().catch(e=>{notify(e.message);content.innerHTML='<p>データを読み込めませんでした。「最新データを読込」で再試行できます。</p>';});

root.addEventListener('submit',async event=>{
 const form=event.target.closest('[data-quote-settings]'); if(!form)return;
 event.preventDefault(); const button=event.submitter || form.querySelector('button'); button.disabled=true;
 try{
  const key=button.value==='stop'?'':form.elements.key.value.trim();
  if(button.value!=='stop'&&!key)throw Error('APIキーを入力してください。');
  const r=await AssetLocal.request('/api/quote-settings',{method:'POST',body:JSON.stringify({key})}),data=await r.json();
  if(!r.ok)throw Error(data.error); form.reset();
  form.querySelector('[data-error]').textContent='';
  form.querySelector('[data-quote-setting-status]').textContent=data.configured?'無料キーをこの端末に保存しました。':'自動取得を停止しました。';
  liveSequence++; liveLoading=false; refreshLive();
 }catch(error){form.querySelector('[data-error]').textContent=error.message;}finally{button.disabled=false;refreshApiStatus();}
});
