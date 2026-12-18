'use strict';
const root=document.getElementById('asset-app'),content=document.getElementById('content');
const japanDate = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo'});
const japanTime = new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
const yenFormat = new Intl.NumberFormat('ja-JP');
const browser=globalThis.navigator;
const usesIOSPicker=/iPhone|iPad|iPod/.test(browser?.userAgent||'') ||
 (browser?.platform==='MacIntel'&&browser.maxTouchPoints>1);
const dateInJapan = () => japanDate.format(new Date());
let today = dateInJapan();
let state=null,screen='home',screenFrom='',selected='',busy=false,group='type';
let hiddenAmounts=(()=>{try{return localStorage.getItem('asset-note-hide-amounts')==='1';}catch{return false;}})();
let includePension=(()=>{try{return localStorage.getItem('asset-note-include-pension')!=='0';}catch{return true;}})();
let portfolioMonth = '';
let reviewCache;
let forecastSettings=AssetForecast.defaults;
let isDemo=false;let resolvedSymbols={};let liveData=null,liveLoading=false,liveError='',liveSequence=0,lastLiveUpdate=0;
const updateDraftKey = 'asset-note-mobile-update-draft'+(AssetLocal.demo?'-demo':'');

let allocationItems=[],allocationSelected=null,allocationAnchor=null;
const trendExcluded=new Set();let trendMonth='',liveSort='desc';let assetAddDraft={};
const closedBalanceGroups=new Set();
const openInactiveGroups=new Set();
const backupSelections=new WeakMap();
const openQuoteDetails=new Set();
let noticeTimer;
const pageScroll=new Map();
let renderedRoute='';
let scrollFrame=0;
const screens={
 home:{view:home},composition:{view:composition},trend:{view:trend},settings:{view:settings},
 add:{view:add,tab:'home'},detail:{view:detail,asset:true},balance:{view:balanceInput,asset:true},
 manage:{view:manage,asset:true},recurring:{view:recurring,asset:true},icon:{view:iconSettings,asset:true}
};
const oldScreens={entry:'home',portfolio:'home',plans:'settings',backup:'settings',quoteSettings:'settings'};
const oldSections={plans:'plans',backup:'backup',quoteSettings:'api'};
const tracksCost = a => AssetDomain.tracksCost(a);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>{if(n===null||n===undefined)return '未入力';const formatted=yenFormat.format(n)+'円';return hiddenAmounts?formatted.replace(/\d/g,'-'):formatted;};
const signed=n=>(n>=0?'＋':'−')+money(Math.abs(n));
const rate=n=>n===null?'—':(n>=0?'＋':'−')+Math.abs(n).toFixed(2)+'%';
const formatUnit = (text,tag='span') => esc(text).replace(/(万円|円|[%％])$/,part=>
 `<${tag} class="finance-unit">&#160;${part==='%'?'％':part}</${tag}>`);
const moneyView = n=>formatUnit(money(n));
const signedView = n=>formatUnit(signed(n));
const rateView = n=>formatUnit(rate(n));
const options=(values,selected)=>values.map(v=>`<option ${v===selected?'selected':''}>${esc(v)}</option>`).join('');
function preferenceKey(name){return (isDemo?'asset-note-demo-':'asset-note-')+name;}
function notify(s=''){clearTimeout(noticeTimer);const el=document.getElementById('message');el.textContent=s;if(/保存しました|反映しました|読み込みました|削除しました|選択肢を.*しました/.test(s))noticeTimer=setTimeout(()=>el.textContent='',2800);}
function parse(raw,decimal=false){const s=String(raw??'').normalize('NFKC').trim();if(!s)return null;const re=decimal?/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,8})?$/:/^(?:\d+|\d{1,3}(?:,\d{3})+)$/;if(!re.test(s))throw Error(decimal?'数量は0以上の数値を入力してください。':'金額は0以上の整数を入力してください。');const n=Number(s.replaceAll(',',''));if(!Number.isFinite(n)||n>1e12)throw Error('1兆以下の値を入力してください。');return n;}
function summarize(entries){
 let total=0,missing=0;
 for(const row of entries){
  if(row.value===null)missing++;
  else total+=row.value;
 }
 return {total,missing};
}
function hasEditedForm(){
 const activeForms = [...content.querySelectorAll('form:not([data-add])')];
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
 return editedForm;
}
function confirmLeavingEdits(){
 const sensitive=[...content.querySelectorAll('input[type=file], input[type=password]')]
  .some(input=>input.files?.length || input.value);
 return (!sensitive&&!hasEditedForm()) || confirm('未保存の変更を破棄して移動しますか？');
}
function prepareAssetUpdate(){
 if(!state || busy || motion.active || content.querySelector('.choice-reorder .is-dragging, .choice-reorder .is-keyboard-moving'))return false;
 const sensitive = [...content.querySelectorAll('input[type="file"], input[type="password"]')];
 if(sensitive.some(input=>input.files?.length || input.value))return false;
 const addForm = content.querySelector('[data-add]');
 if(addForm)assetAddDraft = Object.fromEntries(new FormData(addForm));
 if(hasEditedForm())return false;
 try{
  sessionStorage.setItem(updateDraftKey,JSON.stringify({
   screen,screenFrom,selected,portfolioMonth,balanceDate,assetAddDraft,scroll:[...pageScroll],scrollY:window.scrollY,
   closedBalanceGroups:[...closedBalanceGroups],openInactiveGroups:[...openInactiveGroups],openSettings:[...openSettings]
  }));
 }catch{
  if(addForm)return false;
 }
 return true;
}
function restoreAssetUpdate(){
 try{
  const raw=sessionStorage.getItem(updateDraftKey);
  if(!raw)return;
  sessionStorage.removeItem(updateDraftKey);
  const saved=JSON.parse(raw);
  for(const id of saved.openSettings||[])openSettings.add(id==='assets'?'plans':id);
  screen=resolveScreen(saved.screen,saved.selected);
  screenFrom=saved.screenFrom?screenName(saved.screenFrom):'';
  portfolioMonth=saved.portfolioMonth||'';
  balanceDate=screen==='balance'?saved.balanceDate||'':'';
  selected=screens[screen].asset?saved.selected:'';
  assetAddDraft=saved.assetAddDraft||{};
  for(const label of saved.closedBalanceGroups||[])closedBalanceGroups.add(label);
  for(const label of saved.openInactiveGroups||[])openInactiveGroups.add(label);
  for(const [key,position] of saved.scroll||[])pageScroll.set(key,position);
  if(screen===saved.screen&&Number.isFinite(saved.scrollY))pageScroll.set(routeKey(screen,selected),saved.scrollY);
 }catch(error){console.warn('Update draft:',error.message);}
}
async function load(){
 const response=await AssetLocal.request('/api/state');
 if(!response.ok)throw Error('端末のデータを読み込めませんでした。');
 const result=await response.json();
 if(result.version!==10)throw Error('画面を再読み込みしてください。');
 state=result.state;
 if(result.forecast)forecastSettings={...AssetForecast.defaults,...result.forecast};
 isDemo=result.profile==='demo';
 try{
  hiddenAmounts=localStorage.getItem(preferenceKey('hide-amounts'))==='1';
  includePension=localStorage.getItem(preferenceKey('include-pension'))!=='0';
 }catch{}
 document.getElementById('profile-banner').hidden=!isDemo;
 resolvedSymbols=result.symbols||{};
 restoreAssetUpdate();
 history.scrollRestoration='manual';
 render();
 writeRoute('replaceState');
 restoreScroll();
 refreshLive();
}
async function action(type,payload,errorTarget){
 if(busy)return false;
 busy=true;
 const disabled=[...root.querySelectorAll('button:enabled')];
 disabled.forEach(button=>{button.disabled=true;});
 notify('保存中…');
 let saved=false;
 try{
  const response=await AssetLocal.request('/api/action',{method:'POST',
   body:JSON.stringify({revision:state.revision,action:{type,payload}})});
  const result=await response.json();
  if(!response.ok)throw Error(result.error);
  state=result.state;
  saved=true;
  notify('この端末に保存しました。');
 }catch(error){
  const message=error.message||'保存できませんでした。';
  if(errorTarget){notify();errorTarget.textContent=message;}
  else notify(message);
 }
 finally{
  busy=false;
  disabled.forEach(button=>{if(button.isConnected)button.disabled=false;});
 }
 if(saved){
  if(!['updateChoice','reorderChoices'].includes(type)||liveLoading||liveData?.asOf!==today){
   liveSequence++;liveLoading=false;refreshLive();
  }else if(liveData){
   // Display preferences do not change the calculated balances.
   liveData={...liveData,revision:state.revision};
  }
 }
 return saved;
}
function setRefreshIndicator(){
 const button=content.querySelector('[data-refresh-live]');
 if(!button)return;
 button.disabled=liveLoading;
 button.classList.toggle('spinning',liveLoading);
 const label=content.querySelector('.amount-asof');
 if(label&&liveLoading)label.textContent='更新中…';
}
async function refreshLive(){
 if(!state||liveLoading)return;
 today=dateInJapan();
 const sequence=++liveSequence;
 liveLoading=true;liveError='';
 setRefreshIndicator();
 try{
  const response=await AssetLocal.request('/api/live');
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'最新価格を取得できませんでした。');
  if(sequence!==liveSequence)return;
  liveData=data;
  lastLiveUpdate=Date.now();
 }catch(error){if(sequence===liveSequence)liveError=error.message;}
 finally{
  if(sequence===liveSequence){
   liveLoading=false;
   if(screen==='home'||screen==='detail'||(screen==='composition'&&!portfolioMonth))renderLive();
  }
 }
}
function renderLive(){
 if(motion.active){
  requestAnimationFrame(()=>{
   if(screen==='home'||screen==='detail'||(screen==='composition'&&!portfolioMonth))renderLive();
  });
  return;
 }
 const focus=focusLocation(document.activeElement);
 const top=window.scrollY;
 const selectedName=screen==='composition'?allocationItems[allocationSelected]?.name:null;
 render();
 if(selectedName){
  const index=allocationItems.findIndex(item=>item.name===selectedName);
  if(index>=0)showAllocation(index,content.querySelector('[data-allocation-index="'+index+'"]'));
 }
 if(focus)findFocus(...focus)?.focus({preventScroll:true});
 if(window.scrollY!==top)window.scrollTo(0,top);
}
function timeLabel(raw){
 const date=new Date(raw||NaN);
 return Number.isFinite(date.getTime())?japanTime.format(date):'日時不明';
}
function liveControls(){return liveError?'<p class="error">'+esc(liveError)+'</p>':'';}
function refreshIcon(){return '<svg viewBox="0 0 24 24" width="27" height="27" fill="currentColor" aria-hidden="true"><path d="M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8S7.58 20 12 20c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg>';}
function eyeIcon(slashed){return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>'+(slashed?'<path d="M3 21 21 3" stroke="white" stroke-width="4.5"/><path d="M3 21 21 3"/>':'')+'</svg>';}
function refreshButton(label){
 return `<button type="button" class="refresh-button ${liveLoading?'spinning':''}" data-refresh-live aria-label="${label}" title="${label}" ${liveLoading?'disabled':''}>${refreshIcon()}</button>`;
}
function totalAmount(r,total){
 return `<div class="amount-row"><div class="amount">${moneyView(total)}</div>${refreshButton('最新残高を更新')}<small class="amount-asof">${liveLoading?'更新中…':'集計 '+esc(timeLabel(r.updatedAt))}</small></div>`;
}
function balanceRow(row){
 return `<button type="button" class="balance-row" data-asset="${row.id}" aria-label="${esc(row.name)}の詳細">
  <span class="asset-identity">${assetLogo(row)}<span class="asset-name"><strong>${esc(row.name)}</strong><small>${esc(row.institution)}</small></span></span>
  <span class="asset-amount"><strong>${moneyView(row.value)}</strong>${gain(row)}${row.source==='estimated'?'<small class="note">積立概算</small>':''}</span><span class="balance-chevron" aria-hidden="true">›</span>
 </button>`;
}
function inactiveBalanceGroups(){
 const groups=[
  ['pending','管理開始前の資産',state.assets.filter(asset=>asset.startDate>today)],
  ['ended','管理終了した資産',state.assets.filter(asset=>asset.startDate<=today&&!AssetHistory.active(asset,today))]
 ];
 return groups.map(([key,label,assets])=>{
  if(!assets.length)return '';
  const history=historyIndex();
  const rows=assets.map(asset=>{
   const last=history.get(asset.id)?.at(-1);
   return balanceRow({...asset,...last,value:last?.value??null});
  });
  return `<details class="balance-group" data-inactive-group="${key}" ${openInactiveGroups.has(key)?'open':''}>
   <summary><span>${label} <small>${assets.length}件</small></span></summary>
   <div class="balance-group-rows">${rows.join('')}</div>
  </details>`;
 }).join('');
}
function liveDetails(record){
 const groups = bucketNames.map((label,index)=>{
  const entries=record.entries.filter(row=>bucket(row)===index).sort((a,b)=>{
   const byRate=liveSort.startsWith('rate-');
   const n=byRate?returnRate(a):a.value;
   const m=byRate?returnRate(b):b.value;
   if(n==null||m==null)return n==null&&m==null?a.name.localeCompare(b.name,'ja'):n==null?1:-1;
   return liveSort.endsWith('asc')?n-m:m-n;
  });
  if(!entries.length)return '';
  const total=entries.reduce((n,row)=>n+(row.value??0),0);
  return `<details class="balance-group" data-balance-group="${esc(label)}" ${closedBalanceGroups.has(label)?'':'open'}>
   <summary><span>${label} <small>${entries.length}件</small></span><strong>${moneyView(total)}</strong></summary>
   <div class="balance-group-rows">${entries.map(balanceRow).join('')}</div></details>`;
 }).join('');
 const sort=groups?`<select data-live-sort aria-label="残高の並び順"><option value="desc" ${liveSort==='desc'?'selected':''}>金額が高い順</option><option value="asc" ${liveSort==='asc'?'selected':''}>金額が低い順</option><option value="rate-desc" ${liveSort==='rate-desc'?'selected':''}>増加率が高い順</option><option value="rate-asc" ${liveSort==='rate-asc'?'selected':''}>増加率が低い順</option></select>`:'';
 return `<section class="panel live-details"><div class="row"><h3>残高の内訳</h3>${sort}</div>${groups}${inactiveBalanceGroups()}</section>`;
}
function screenName(page){
 if(Object.hasOwn(screens,page))return page;
 return Object.hasOwn(oldScreens,page)?oldScreens[page]:'home';
}
function resolveScreen(requested,assetId){
 if(Object.hasOwn(oldSections,requested))openSettings.add(oldSections[requested]);
 const page=screenName(requested);
 if(!screens[page].asset)return page;
 const asset=state.assets.find(row=>row.id===assetId);
 return asset&&(page!=='recurring'||AssetDomain.canPlan(asset))?page:'home';
}
function routeKey(page,asset=''){
 return screens[page].asset?page+':'+asset:page;
}
function rememberScroll(){
 if(renderedRoute)pageScroll.set(renderedRoute,window.scrollY);
}
function restoreScroll(){
 const key=renderedRoute, top=pageScroll.get(key)||0;
 window.scrollTo(0,top);
 cancelAnimationFrame(scrollFrame);
 scrollFrame=requestAnimationFrame(()=>{
  if(renderedRoute===key&&window.scrollY!==top)window.scrollTo(0,top);
 });
}
const tabPages=[...root.querySelectorAll('nav [data-page]')].map(button=>button.dataset.page);
const returnViews=new Map();
let pendingSwipeBack;
let routeSerial=0;
const routeSession=Date.now().toString(36);

function findFocus(selector, index){
 return content.querySelectorAll(selector)[index];
}
function focusLocation(element){
 if(!content.contains(element))return null;
 const attributes=['data-asset','data-page','data-plan-asset','data-balance','data-balance-date','aria-label','name','type'];
 const selector=element.localName+attributes.filter(name=>element.hasAttribute(name))
  .map(name=>'['+name+'="'+CSS.escape(element.getAttribute(name))+'"]').join('');
 return [selector,[...content.querySelectorAll(selector)].indexOf(element)];
}
function rememberReturnView(entry,trigger){
 const view={
  snapshot:motion.snapshot(content),
  scroll:window.scrollY,
  folds:[...content.querySelectorAll('details')].map(panel=>panel.open),
  revision:state.revision,
  focus:focusLocation(trigger||document.activeElement)
 };
 returnViews.set(entry,view);
 if(returnViews.size>8)returnViews.delete(returnViews.keys().next().value);
 return view.snapshot;
}
function restoreReturnView(view){
 if(!view)return;
 if(view.revision===state.revision){
  content.querySelectorAll('details').forEach((panel,i)=>{
   if(typeof view.folds[i]==='boolean')panel.open=view.folds[i];
  });
 }
 pageScroll.set(renderedRoute,view.scroll);
 if(view.focus)findFocus(...view.focus)?.focus({preventScroll:true});
}
function previewPage(page){
 const preview=document.createElement('main');
 const savedItems=allocationItems, savedMonth=trendMonth;
 try{preview.innerHTML=screens[page].view();}
 finally{allocationItems=savedItems;trendMonth=savedMonth;}
 const top=content.getBoundingClientRect().top + window.scrollY - (pageScroll.get(routeKey(page,selected))||0);
 return motion.snapshot(preview,top);
}
function swipeRoutes(){
 if(!state || busy || content.querySelector('.is-dragging, .is-keyboard-moving'))return null;
 const back=content.querySelector('[data-back][data-page]');
 if(back && !tabPages.includes(screen)){
  const page=back.dataset.page;
  const origin=returnViews.get(history.state?.assetNote?.parent);
  return {1:{
   key:page,stacked:true,preview:()=>origin?.snapshot||previewPage(page),
   go:()=>{
    if(busy || !confirmLeavingEdits())return false;
    if(!hasBackEntry(page)){
     nav(page,{back:true,fromSwipe:true});
     return true;
    }
    return new Promise(resolve=>{
     const timer=setTimeout(()=>completeSwipeBack(false),800);
     pendingSwipeBack={resolve,timer};
     nav(page,{back:true,fromSwipe:true});
    });
   }
  }};
 }
 const index=tabPages.indexOf(screen);
 if(index===-1)return null;
 const routes={};
 for(const side of [-1,1]){
  const page=tabPages[index-side];
  if(page)routes[side]={
   key:page,preview:()=>previewPage(page),
   go:()=>{
    if(busy || !confirmLeavingEdits())return false;
    nav(page,{fromSwipe:true});
    return true;
   }
  };
 }
 return routes;
}
const motion=AssetPageMotion.mount(root,content,swipeRoutes,error=>notify(error.message),{
 isTabPage:()=>tabPages.includes(screen),
 reserveBrowserEdge:usesIOSPicker,
 chartRoutes:portfolioSwipeRoutes
});
function completeSwipeBack(ok){
 if(!pendingSwipeBack)return;
 const {resolve,timer}=pendingSwipeBack;
 pendingSwipeBack=null;
 clearTimeout(timer);
 resolve(ok);
}
function hasBackEntry(page){
 const current=history.state?.assetNote;
 return !!current?.parent && screenName(current.from)===page;
}
function writeRoute(method,{entry=routeSession+'-'+ ++routeSerial,parent=''}={}){
 history[method]({assetNote:{profile:isDemo?'demo':'local',page:screen,asset:selected,date:balanceDate,from:screenFrom,entry,parent}},'');
}
function nav(next,{historyRoute,back=false,replace=false,fromSwipe=false,trigger}={}){
 if(!state)return;
 if(!fromSwipe)motion.clear();
 today=dateInJapan();
 rememberScroll();
 if(screen==='add'){
  const form=content.querySelector('[data-add]');
  if(form)assetAddDraft=Object.fromEntries(new FormData(form));
 }
 const current=history.state?.assetNote;
 const asset=historyRoute?historyRoute.asset||'':selected;
 const page=resolveScreen(next,asset);
 if(back&&hasBackEntry(page)){
  history.back();
  return;
 }
 const sameRoute=current&&routeKey(screenName(current.page),current.asset)===routeKey(page,asset);
 const forward=!historyRoute&&!sameRoute&&!back&&!replace;
 const stacked=forward&&!tabPages.includes(page);
 const backdrop=stacked?rememberReturnView(current?.entry,trigger):null;
 const restored=historyRoute?returnViews.get(historyRoute.entry):null;
 const from=historyRoute?historyRoute.from:sameRoute?current.from:screen;
 screen=page;
 screenFrom=from?screenName(from):'';
 selected=screens[page].asset?asset:'';
 balanceDate=page==='balance'?(historyRoute?historyRoute.date||'':balanceDate):'';
 if(!historyRoute||historyRoute.page!==screen){
  writeRoute(forward?'pushState':'replaceState',sameRoute||historyRoute?(historyRoute||current):{parent:forward?current?.entry:''});
 }
 render();
 restoreReturnView(restored);
 restoreScroll();
 if(backdrop)motion.open(backdrop);
 if((screen==='home'||screen==='detail')&&Date.now()-lastLiveUpdate>60000)refreshLive();
}
window.addEventListener('popstate',event=>{
 if(!state)return;
 const route=event.state?.assetNote;
 if(!route||route.profile!==(isDemo?'demo':'local')){
  completeSwipeBack(false);
  return;
 }
 const pending=!!pendingSwipeBack;
 nav(route.page,{historyRoute:route,fromSwipe:pending});
 completeSwipeBack(pending);
});
function securityName(e){const a=state.assets.find(a=>a.id===e.id)||e;if(a.portfolioGroup)return a.portfolioGroup;const symbol=(a.symbol||'').toUpperCase(),name=a.name.normalize('NFKC').replace(/\s/g,'');if(symbol==='4307.T')return '野村総合研究所（NRI）';if(symbol==='89311239')return 'iシェアーズ・インド株式';if(symbol==='03311187')return 'S&P500';if(symbol==='NVDA'||/NVDA|NVIDIA|エヌビディア/i.test(name))return 'NVIDIA';if(symbol==='VOO'||/S[&＆]?P500|S&P500|S&P\uFF15\uFF10\uFF10|VOO/i.test(name))return 'S&P500';if(symbol==='AAPL'||/AAPL|アップル|Apple/i.test(name))return 'Apple';if(symbol==='MSFT'||/MSFT|マイクロソフト|Microsoft/i.test(name))return 'Microsoft';if(symbol==='COST'||/COST|コストコ|Costco/i.test(name))return 'Costco';return symbol||a.name;}
function allocationClass(e){if(bucket(e)===3)return '確定拠出年金';if(AssetDomain.hasUnits(e))return '株式';return ['現金・預金','ポイント'].includes(e.type)?'現金':'その他';}
function homeRecord(r){return {...r,entries:r.entries.filter(e=>includePension||allocationClass(e)!=='確定拠出年金')};}
function breakdown(r){return allocationCategories.filter(name=>name!=='その他'||r.entries.some(e=>allocationClass(e)===name)).map(name=>{const rows=r.entries.filter(e=>allocationClass(e)===name),total=rows.reduce((n,e)=>n+(e.value??0),0),missing=rows.some(e=>e.value===null),pension=name==='確定拠出年金';return '<div'+(pension&&!includePension?' class="excluded"':'')+'><dt><span>'+name+'</span>'+(pension?'<button class="pension-eye" type="button" data-toggle-pension aria-label="確定拠出年金を'+(includePension?'非表示':'表示')+'" title="'+(includePension?'総額・配分から除外':'総額・配分に含める')+'" aria-pressed="'+!includePension+'">'+eyeIcon(includePension)+'</button>':'')+'</dt><dd>'+(pension&&!includePension?formatUnit(money(total).replace(/\d/g,'-')):moneyView(total))+(missing?'<small>未入力あり</small>':'')+'</dd></div>';}).join('');}
function allocationKey(e){return group==='security'?securityName(e):group==='type'?allocationClass(e):e[group];}
function allocationChart(pairs,total,colors){allocationItems=pairs.map(([name, rows])=>{const value=rows.reduce((sum,row)=>sum+row.value,0);return {name,value,percent:total?value/total*100:0,entries:rows};});let angle=-Math.PI/2;const point=(r,a)=>[100+r*Math.cos(a),100+r*Math.sin(a)].map(n=>n.toFixed(4)).join(' ');const slices=allocationItems.map((item,i)=>{if(item.value<=0||!total)return '';const span=item.value/total*2*Math.PI,end=angle+Math.min(span,2*Math.PI-0.000001),large=span>Math.PI?1:0;const d='M '+point(82,angle)+' A 82 82 0 '+large+' 1 '+point(82,end)+' L '+point(54,end)+' A 54 54 0 '+large+' 0 '+point(54,angle)+' Z';angle+=span;return '<g class="allocation-slice" data-allocation-index="'+i+'" tabindex="0" role="button" aria-label="'+esc(item.name)+' '+item.percent.toFixed(1)+'%の詳細" aria-expanded="false" aria-controls="allocation-popover"><path d="'+d+'" fill="'+colors[i%colors.length]+'"/></g>';}).join('');return '<div class="allocation-section"><div class="donut-layout"><div class="allocation-chart"><svg viewBox="0 0 200 200" role="group" aria-label="資産配分の円グラフ">'+(total?slices:'<circle cx="100" cy="100" r="68" fill="none" stroke="#dbe4ec" stroke-width="28"/>')+'<text class="donut-total" style="font-size:'+Math.min(12,104/(money(total).length*.65))+'px" x="100" y="104" text-anchor="middle">'+formatUnit(money(total),'tspan')+'</text></svg></div><div class="legend">'+allocationItems.map((item,i)=>'<button type="button" class="allocation-legend" data-allocation-index="'+i+'" aria-expanded="false" aria-controls="allocation-popover"><span><i class="dot" style="background:'+colors[i%colors.length]+'"></i>'+esc(item.name)+'</span><span>'+formatUnit(item.percent.toFixed(1)+'%')+'</span></button>').join('')+'</div></div><div class="allocation-popover" id="allocation-popover" role="region" aria-label="資産配分の詳細" hidden></div></div>';}
function allocationContent(index){
 const item=allocationItems[index];
 if(!item)return '';
 const known=item.entries.filter(row=>tracksCost(row)&&Number.isFinite(row.cost));
 const cost=known.reduce((total,row)=>total+row.cost,0);
 const delta=known.reduce((total,row)=>total+row.value-row.cost,0);
 const performance=known.length?`<p class="allocation-gain ${delta>=0?'up':'down'}">${known.length<item.entries.length?'算出可能分の':''}増減 ${signedView(delta)} · ${rateView(cost>0?delta/cost*100:null)}</p>`:'';
 const entries=[...item.entries].sort((a,b)=>b.value-a.value).map(row=>`<div class="allocation-detail-row">
  <div><strong>${esc(row.name)}</strong><small>${esc(row.institution)}${row.account?' · '+esc(row.account):''}</small></div>
  <div class="allocation-detail-value"><strong>${moneyView(row.value)}</strong>${gain(row)}</div>
 </div>`).join('');
 return `<div class="allocation-popover-head"><strong>${esc(item.name)}</strong><button type="button" data-allocation-close aria-label="詳細を閉じる"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div><div class="allocation-popover-total"><strong>${moneyView(item.value)}</strong><span>${formatUnit(item.percent.toFixed(1)+'%')}</span></div>${performance}<div class="allocation-rows">${entries}</div>`;
}
function showAllocation(index,anchor){
 const panel=content.querySelector('#allocation-popover');
 if(!panel||!allocationItems[index])return;
 const top=window.scrollY;
 closeAllocation();
 allocationSelected=index;allocationAnchor=anchor;
 panel.innerHTML=allocationContent(index);
 panel.hidden=false;
 content.querySelectorAll('[data-allocation-index="'+index+'"]').forEach(node=>{
  node.setAttribute('aria-expanded','true');
  node.classList.add('is-active');
  if(node.tagName.toLowerCase()==='g')node.setAttribute('transform','translate(100 100) scale(1.055) translate(-100 -100)');
 });
 if(window.scrollY!==top)window.scrollTo(0,top);
}
function closeAllocation(restore=false){
 if(allocationSelected===null)return;
 const panel=content.querySelector('#allocation-popover');
 if(panel){panel.hidden=true;panel.replaceChildren();}
 content.querySelectorAll('[data-allocation-index="'+allocationSelected+'"]').forEach(node=>{
  node.classList.remove('is-active');
  node.setAttribute('aria-expanded','false');
  node.removeAttribute('transform');
 });
 if(restore&&allocationAnchor?.isConnected)allocationAnchor.focus({preventScroll:true});
 allocationSelected=null;allocationAnchor=null;
}
function forecastSummary(entries){
 if(!forecastSettings.enabled)return '';
 const recorded=historyIndex(),all=historyIndex(true);
 const result=AssetForecast.calculate(entries,forecastSettings,today,row=>AssetForecast.startingValue(row,recorded,all));
 const label=forecastSettings.age+(result.reached?'歳到達済みの現在額':'歳時点の予測');
 const caption=result.partial?(forecastSettings.includeContributions?'（試算できる分）':'（入力済み分）'):'';
 return `<p class="forecast-summary"><span>${label}<small>${caption}</small></span><strong>${result.value===null?(entries.length?'残高未入力':'対象資産なし'):moneyView(result.value)}</strong></p>`;
}
function home(){
 if (!state.assets.length) return `<div class="stack"><h2>資産残高</h2><div class="panel"><p>最初の資産を登録するか、バックアップから復元できます。</p><div class="actions"><button class="primary" data-page="add">最初の資産を追加</button><button data-page="settings" data-settings-open="backup">バックアップを読み込む</button></div></div></div>`;
 const r = currentBalances();
 const included = homeRecord(r).entries;
 const total = summarize(included);
 return `<div class="stack">
  <div class="row"><h2>資産残高</h2><button class="primary" data-page="add">資産を追加</button></div>
  ${r ? `<section class="panel"><div class="balance-card-header"><p class="muted">${total.missing?'入力済み分の小計':'資産総額'}</p><button type="button" class="privacy-top" data-hide-amounts aria-pressed="${hiddenAmounts}">${hiddenAmounts?'金額を表示':'金額を非表示'}</button></div>${totalAmount(r,total.total)}${forecastSummary(included)}<dl class="balance-breakdown">${breakdown(r)}</dl></section>` : '<p class="muted">残高を読み込んでいます…</p>'}
  ${liveDetails(r)}

  ${liveControls()}
 </div>`;
}
function viewCache(){
 if(reviewCache?.state!==state||reviewCache.date!==today){
  reviewCache={state,date:today};
 }
 return reviewCache;
}
function historyIndex(includeEstimates=false){
 const cache=viewCache();
 const key=includeEstimates?'allHistory':'recordedHistory';
 return cache[key]??=AssetHistory.index(state,today,{includeEstimates});
}
function currentBalances(){
 if(liveData?.revision===state.revision&&liveData.asOf===today)return liveData;
 const cache=viewCache();
 if(cache.fallback)return cache.fallback;
 const rows=historyIndex(true);
 const entries=state.assets.filter(asset=>AssetHistory.active(asset,today)).map(asset=>{
  const row=rows.get(asset.id)?.at(-1);
  return {...asset,value:row?.value??null,cost:row?row.cost:asset.cost,
   balanceDate:row?.date,enteredAt:row?.enteredAt,stampKind:row?.stampKind,liveStatus:'manual'};
 });
 return cache.fallback={asOf:today,updatedAt:new Date().toISOString(),entries};
}
function monthlyRecords(){
 const cache=viewCache();
 const sourceDates=isDemo?undefined:{
  '2026-11':asset=>AssetChoices.isPension(asset)?'2026-11-30':'2026-11-22'
 };
 return cache.monthly??=AssetHistory.monthly(state,today,historyIndex(),sourceDates);
}
const allocationCategories = ['現金','株式','確定拠出年金','その他'];
const allocationColors = ['#007fa8','#6c91c3','#bd9bcd','#83b7bc','#bac6d5'];
function observationList(record){
 const rows = record.entries.map(row => {
  const date=row.observationDate;
  const caption=date?date+(row.assignedDate?' の記録を月初に適用':row.inferred?' の記録を使用':' の記録'):'記録なし';
  return `<li><span><strong>${esc(row.name)}</strong><small>${esc(caption)}</small></span><strong>${moneyView(row.value)}</strong></li>`;
 }).join('');
 return `<ul class="observations">${rows}</ul>`;
}
function portfolioSwipeRoutes(chart){
 if(screen!=='composition'||busy)return null;
 const picker=content.querySelector('[data-portfolio-month]');
 const routes={};
 for(const side of [-1,1]){
  const option=picker.options[picker.selectedIndex+side];
  if(!option)continue;
  const month=option.value;
  routes[side]={
   key:month,
   preview:()=>{
    const items=allocationItems;
    const preview=document.createElement('template');
    try{preview.innerHTML=composition(month);}
    finally{allocationItems=items;}
    return motion.snapshot(preview.content.querySelector('.allocation-chart'),chart.getBoundingClientRect().top);
   },
   go:()=>{
    if(chart.isConnected&&!busy)setPortfolioMonth(month);
   }
  };
 }
 return routes;
}
function composition(month=portfolioMonth){
 const records = monthlyRecords();
 const historical = records.find(row => row.month === month);
 const r = historical || currentBalances();
 const entries = r ? homeRecord(r).entries : [];
 const result = summarize(entries);
 const groups = new Map();
 for(const row of entries){
  if(row.value===null||(group==='security'&&!tracksCost(row)))continue;
  const name=allocationKey(row);
  if(!groups.has(name))groups.set(name,{total:0,rows:[]});
  const item=groups.get(name);
  item.total+=row.value;
  item.rows.push(row);
 }
 const sorted=[...groups].sort(([a,x],[b,y])=>y.total-x.total||a.localeCompare(b,'ja'));
 const pairs=sorted.map(([name,item])=>[name,item.rows]);
 const allocationTotal=sorted.reduce((sum,[,item])=>sum+item.total,0);
 return `<div class="stack">
  <div class="row"><h2>ポートフォリオ</h2><label>時点<select data-portfolio-month aria-label="ポートフォリオの時点"><option value="">現在</option>${[...records].reverse().map(row=>`<option value="${row.month}" ${month===row.month?'selected':''}>${row.asOf}</option>`).join('')}</select></label></div>
  <section class="panel">
   <div class="row"><h3>${result.missing?'入力済み分の小計':'資産総額'}</h3><strong>${r?moneyView(result.total):'読み込み中…'}</strong></div>
   ${result.missing?`<p class="note">記録がない資産 ${result.missing}件</p>`:''}
   
  </section>
  <section class="panel"><div class="row"><h3>資産配分</h3><select data-group aria-label="配分の分類">
   <option value="type" ${group==='type'?'selected':''}>資産別</option>
   <option value="security" ${group==='security'?'selected':''}>銘柄別（投資資産）</option>
   <option value="institution" ${group==='institution'?'selected':''}>金融機関別</option>
   <option value="account" ${group==='account'?'selected':''}>口座区分別</option>
  </select></div>${allocationChart(pairs,allocationTotal,allocationColors)}</section>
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
 return `<div class="stack"><div class="title-with-help"><h2>資産推移</h2>${help('月初の集計方法','各資産の記録日のうち、毎月1日に最も近い記録を使います。同じ日数なら前の記録を使います。')}</div>${chart()||'<div class="panel"><p>資産残高を記録すると、月初の推移が表示されます。</p><button data-page="home">資産残高へ</button></div>'}</div>`;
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
const ticks=Array.from({length:5},(_,i)=>{const v=max*i/4,yy=y(v);return '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+yy+'" y2="'+yy+'" stroke="#e1e8ee"/><text x="'+(L-10)+'" y="'+(yy+4)+'" text-anchor="end">'+formatUnit(hiddenAmounts?money(v):v>=10000?(v/10000).toLocaleString('ja-JP')+'万円':money(v),'tspan')+'</text>';}).join('');const points=rows.map((r,i)=>{const xx=x(i),chosen=r.month===trendMonth;return '<g role="button" tabindex="0" data-trend-month="'+r.month+'" aria-label="'+r.month+' '+esc(money(total(r)) )+'の内訳" aria-pressed="'+chosen+'"><rect x="'+(xx-12)+'" y="'+T+'" width="24" height="'+(H-B-T)+'" fill="transparent"/>'+(chosen?'<line x1="'+xx+'" x2="'+xx+'" y1="'+T+'" y2="'+(H-B)+'" stroke="#526e80" stroke-dasharray="4 4"/>':'')+'<circle data-trend-shape="point-'+r.month+'" cx="'+xx+'" cy="'+y(total(r))+'" r="'+(chosen?5:3)+'" fill="#fff" stroke="#326b85" stroke-width="2"/></g>'+((i===0||i===rows.length-1||i%Math.max(1,Math.ceil(rows.length/(W<500?3:6)))===0)?'<text x="'+xx+'" y="'+(H-10)+'" text-anchor="middle">'+r.month.replace('-','/')+'</text>':'');}).join('');
return '<section class="panel monthly-trend"><div class="row"><h3>総資産の月次推移</h3><span class="note">毎月1日・入出金を含む</span></div><div class="trend-legend" aria-label="推移の表示分類">'+categories.map(k=>'<button type="button" data-trend-toggle="'+k+'" aria-pressed="'+!trendExcluded.has(k)+'"><i style="background:'+colors[k]+'"></i>'+k+'</button>').join('')+'</div><svg class="trend-area" viewBox="0 0 '+W+' '+H+'" role="group" aria-label="月次資産の積み上げ推移グラフ">'+ticks+areas+points+'</svg>'+(!active.length?'<p class="note">表示する分類を選んでください。</p>':'')+'<div class="trend-detail"><div class="row"><select data-trend-select aria-label="推移の詳細月">'+rows.map(r=>'<option value="'+r.month+'" '+(r.month===trendMonth?'selected':'')+'>'+r.month.replace('-','年')+'月</option>').join('')+'</select><strong>'+moneyView(total(selected))+'</strong></div><dl>'+active.map(k=>'<div><dt><i style="background:'+colors[k]+'"></i>'+k+'</dt><dd>'+moneyView(selected.values[k])+'</dd></div>').join('')+'</dl>'+(selected.entries.some(row=>active.includes(allocationClass(row))&&row.value===null)?'<p class="note">記録のない資産を除いた小計です。</p>':'')+'<details><summary>集計に使った記録</summary>'+observationList({entries:selected.entries.filter(row=>active.includes(allocationClass(row)))})+'</details></div></section>';}
function bucket(a){if(AssetChoices.isPension(a))return 3;if(a.type==='現金・預金')return 0;if(AssetDomain.hasUnits(a))return 1;if(a.type==='ポイント')return 2;return 4;}
const bucketNames=['現預金','株式・投資信託','ポイント','確定拠出年金','その他'];
function returnRate(row){return row&&tracksCost(row)&&Number.isFinite(row.value)&&Number.isFinite(row.cost)&&row.cost>0?(row.value-row.cost)/row.cost*100:null;}
function gain(e,label=''){return e&&tracksCost(e)&&e.value!==null&&e.cost!==null&&Number.isFinite(e.cost)?'<small class="'+(e.value-e.cost>=0?'up':'down')+'">'+esc(label)+signedView(e.value-e.cost)+' <span>'+rateView(e.cost>0?(e.value-e.cost)/e.cost*100:null)+'</span></small>':'';}
function assetLogo(asset,icon=AssetLogos.resolve(asset,resolvedSymbols[asset.id])){
 const image=AssetLogos.image(icon);
 if(image?.file)return `<img class="asset-logo" src="./logos/${image.file}" alt="" loading="lazy" decoding="async">`;
 if(image)return `<span aria-hidden="true" class="asset-logo bank-logo-sprite" style="background-size:${image.size};background-position:${image.position}"></span>`;
 return `<span class="asset-logo logo-fallback" aria-hidden="true">${esc((asset.name||asset.institution).slice(0,1))}</span>`;
}
function iconSettings(){
 const asset=state.assets.find(row=>row.id===selected);
 const active=asset.logoOverride||'';
 function option(id,label,preview=id){
  return `<button type="button" class="asset-icon-option" data-asset-icon="${esc(id)}" aria-pressed="${active===id}">
   ${assetLogo(asset,preview)}<span>${esc(label)}</span>${active===id?'<small>選択中</small>':''}
  </button>`;
 }
 return `<div class="stack"><div><button data-page="detail" data-back>資産詳細に戻る</button></div>
  <h2>アイコンを選ぶ</h2><p class="muted">${esc(asset.name)}</p>
  ${option('','自動',AssetLogos.resolve(asset,resolvedSymbols[asset.id],true))}
  ${AssetLogos.groups.map(([label,items])=>`<details class="panel"><summary>${esc(label)}</summary><div class="asset-icon-options">
   ${items.map(([id,name])=>option(id,name)).join('')}
  </div></details>`).join('')}
 </div>`;
}
function planSettings(){
 const candidates=state.assets.filter(asset=>AssetDomain.canPlan(asset)&&!asset.endMonth);
 if(!candidates.length)return '<p class="muted">積立を設定できる資産がありません。</p>';
 return `<div class="plan-settings-list">${candidates.map(asset=>{
  const configured=!!asset.plans?.length;
  return `<button type="button" class="asset-item plan-settings-row" data-plan-asset="${asset.id}">
   <span class="asset-name"><strong>${esc(asset.name)}</strong><small>${esc(asset.institution)} · ${esc(asset.account)}</small></span>
   <span class="plan-settings-state">
    <span class="plan-status${configured?' is-configured':''}">${configured?'<span aria-hidden="true">✓</span> 設定済み':'未設定'}</span>
    <span class="balance-chevron" aria-hidden="true">›</span>
   </span>
  </button>`;
 }).join('')}</div>`;
}

function choiceOptions(category,selected){const values=AssetChoices.visible(state,category,selected);return '<option value="">選択してください</option>'+options(values,selected);}
function typeLabel(a){return a.typeLabel||a.type;}
const openSettings = new Set();
function settingsSection(id,title,body,extra=''){
 return `<details class="settings-section ${extra}" data-settings-section="${id}" ${openSettings.has(id)?'open':''}><summary>${title}</summary><div class="settings-body">${body}</div></details>`;
}
function help(label,body){
 return `<span class="inline-help"><button type="button" data-help aria-expanded="false" aria-controls="asset-help-bubble" aria-label="${esc(label)}">?</button><template>${body}</template></span>`;
}
function apiPanel(){
 return `<form class="stack settings-form" data-quote-settings>
  <label>Alpha Vantage APIキー<input name="key" type="password" autocomplete="off" maxlength="128"></label>
  <label class="choice-toggle"><input type="checkbox" name="realtime">リアルタイム株価を使う（利用権付きキー）</label>
  <p data-quote-setting-status role="status"></p><p class="error" data-error role="alert"></p>
  <div class="actions"><button class="primary" type="submit" value="save">価格取得の設定を保存</button><button type="submit" value="stop" data-quote-stop>自動取得を停止</button></div>
  <p><a href="https://www.alphavantage.co/support/#api-key" target="_blank" rel="noopener noreferrer">無料キーの取得</a> · <a href="https://www.alphavantage.co/terms_of_service/" target="_blank" rel="noopener noreferrer">利用規約</a></p>
  ${help('価格取得の対象・上限','米国株・ETFの株価を日次参考為替で円換算します。無料キーは最新の終値を使い、取得結果を6時間再利用します。リアルタイムモードにはAlpha Vantageの利用権が必要で、取得結果を1分間再利用します。日本株・持株会・投信は手入力です。')}
 </form>`;
}
function forecastPanel(){
 const {labels,earliestBirthday,rateLimit,maxAge,classFor}=AssetForecast;
 const {enabled,includeContributions,birthday,age,rates,overrides}=forecastSettings;
 const assets=state.assets.filter(asset=>!asset.endMonth||asset.endMonth>today.slice(0,7));
 const classes=Object.entries(labels);
 const classifications=assets.map(asset=>{
  const selected=classFor(asset,overrides);
  return `<label class="forecast-class">
   <span>${esc(asset.name)}<small>${esc(asset.institution)} · ${esc(asset.account)}</small></span>
   <select name="class:${asset.id}" data-forecast-asset="${asset.id}">
    ${classes.map(([key,label])=>`<option value="${key}" ${selected===key?'selected':''}>${label}</option>`).join('')}
   </select>
  </label>`;
 }).join('');
 return `<form class="stack settings-form" data-forecast-settings>
  <div class="forecast-setting-top">
   <label class="choice-toggle"><input type="checkbox" name="enabled" ${enabled?'checked':''}>資産総額に表示</label>
   ${help('資産予測の計算方法','現在の実績残高を指定した年齢まで、年率一定の複利で運用した場合の円建て試算です。積立を含めると、今後の積立額を拠出日から運用します。税金・手数料、今後の為替や物価の変動は含めません。残高画面の確定拠出年金の表示設定を反映します。')}
  </div>
  <label class="choice-toggle"><input type="checkbox" name="includeContributions" ${includeContributions?'checked':''}>登録済みの積立を続ける</label>
  <div class="forecast-dates">
   <label>誕生日<input type="date" name="birthday" min="${earliestBirthday}" max="${today}" value="${birthday}" ${enabled?'required':''}></label>
   <label>予測する年齢<span class="forecast-input"><input type="number" name="age" min="1" max="${maxAge}" inputmode="numeric" value="${age}" required><span>歳</span></span></label>
  </div>
  <fieldset class="forecast-rates"><legend>想定年率</legend><div>
   ${classes.map(([key,label])=>`<label>${label}<span class="forecast-input"><input type="number" name="${key}" inputmode="decimal" min="-${rateLimit}" max="${rateLimit}" step="0.01" value="${rates[key]}" required><span>%</span></span></label>`).join('')}
  </div></fieldset>
  ${classifications?settingsSection('forecast-classes','資産ごとの運用区分',classifications,'settings-subsection'):''}
  <p class="error" data-error role="alert"></p>
  <button type="submit" class="primary">予測の設定を保存</button>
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
function choiceRows(key,list){
 return list.map(v=>{
  const operation=v.suggested?'add':v.hidden?'show':'hide';
  return `<div class="choice-row"><label class="choice-toggle">
   <input type="checkbox" data-choice-toggle data-category="${key}" data-choice-operation="${operation}" data-choice-name="${esc(v.name)}" data-choice-kind="${esc(v.kind||'')}" ${v.hidden?'':'checked'}>
   <span>${esc(v.name)}${key==='type'&&v.kind!==v.name?`<small>${esc(v.kind)}</small>`:''}</span>
   </label>${v.suggested||AssetChoices.builtIn(key,v.name)?'':`<button type="button" class="choice-delete" data-choice-operation="delete" data-category="${key}" data-choice-name="${esc(v.name)}" aria-label="${esc(v.name)}を選択肢から削除">削除</button>`}
  </div>`;
 }).join('');
}
function visibleChoiceOrder(key){
 const items=AssetChoices.visible(state,key);
 const grip='<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="9" cy="5" r="1.5"/><circle cx="15" cy="5" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="19" r="1.5"/><circle cx="15" cy="19" r="1.5"/></svg>';
 const list=items.length?`<ol class="choice-reorder" data-order-category="${key}">${items.map(name=>
  `<li data-choice-order-name="${esc(name)}"><span>${esc(name)}</span><button type="button" data-order-grip aria-pressed="false" aria-label="${esc(name)}の表示順を変更">${grip}</button></li>`
 ).join('')}</ol>`:'<p class="note">表示中の選択肢はありません。</p>';
 return settingsSection('order-'+key,'表示順',
  list+help('並べ替えの操作','スマホでは点の持ち手を長押しして移動します。パソコンでは持ち手をドラッグします。キーボードではスペースで選び、上下キーで移動し、もう一度スペースで確定します。'),
  'settings-subsection');
}
async function saveVisibleChoiceOrder(category,names){
 if(!await action('reorderChoices',{category,names}))return false;
 render();
 notify('順番を保存しました。');
 return true;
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
 if(!institutions){
  const names=new Set(choices.map(choice=>choice.name));
  const candidates=(AssetChoices.suggestions[key]||[]).filter(choice=>!names.has(choice.name))
   .map(choice=>({...choice,hidden:true,suggested:true}));
  return visibleChoiceOrder(key)+addForm+'<div class="choice-list">'+choiceRows(key,[...choices,...candidates])+'</div>';
 }
 const names=new Set(choices.map(choice=>choice.name));
 const all=[...choices,...Object.values(groups).flat().filter(name=>!names.has(name)).map(name=>({name,hidden:true,suggested:true}))];
 const grouped=Object.entries(groups).map(([label],index)=>{
  const rows=all.filter(v=>(Object.hasOwn(groups,v.section)?v.section:AssetChoices.institutionGroup(v.name))===label);
  return settingsSection('bank-'+index,`${label} <small>${rows.filter(row=>!row.hidden).length}/${rows.length}</small>`,choiceRows(key,rows),'settings-subsection');
 }).join('');
 return `${visibleChoiceOrder(key)}<p class="note">チェックした候補がプルダウンに表示されます。</p>${grouped}${settingsSection('custom-bank','金融機関・サービスの追加',addForm,'settings-subsection')}`;
}
function settings(){
 const choices=AssetChoices.get(state);
 const choiceHelp=help('選択肢と登録済みの資産','表示を切り替えたり選択肢を削除したりしても、登録済みの資産には元の名称が残ります。');
 return `<div class="stack settings-page"><div class="row"><h2>設定</h2>${screenFrom==='add'?'<button data-page="add" data-back>資産の追加へ戻る</button>':''}</div>
  ${settingsSection('forecast','将来の資産予測',forecastPanel())}
  ${settingsSection('api','API管理',isDemo?'<p>デモモードでは架空の残高を表示します。</p>':apiPanel())}
  ${settingsSection('institution','金融機関・サービスの選択肢を編集',choicePanel('institution',choices.institution)+choiceHelp)}
  ${settingsSection('type','資産種類の選択肢を編集',choicePanel('type',choices.type)+choiceHelp)}
  ${settingsSection('account','口座区分の選択肢を編集',choicePanel('account',choices.account)+choiceHelp)}
  ${settingsSection('backup','バックアップ・復元',isDemo?'<p>通常のデータに戻すと、バックアップを使えます。</p>':backupPanel())}
  ${settingsSection('plans','積立設定',planSettings())}
  ${settingsSection('about','アプリの仕組み・データ保存',`<div class="settings-guide">
   <section><h3>端末内の保存</h3><p>資産と記録は、この端末のブラウザ内（IndexedDB）に保存します。端末間の移行にはバックアップを使います。サイトデータを消去すると、端末の記録も消えます。</p></section>
   <section><h3>オフライン利用</h3><p>初回のオンライン起動後は、通信がなくても残高の入力・確認ができます。アプリはオンライン時に自動更新します。</p></section>
   <section><h3>月初の集計</h3><p>各資産について、毎月1日に最も近い記録日の値を採用します。同じ日数なら前の記録を使います。</p></section>
   <section><h3>価格取得と通信</h3><p>価格取得には銘柄コード・通貨ペアを使用し、APIキーはAlpha Vantageに送信します。残高・元本・保有数量は端末内で扱います。APIキーはバックアップに含まれません。</p></section>
  </div>`)}
  <div class="demo-switch"><button type="button" data-demo-switch>${isDemo?'自分のデータに戻す':'デモ用データに切り替え'}</button></div>
 </div>`;
}
function add(){return `<div class="stack"><h2>資産を追加</h2><form class="panel" data-add><div class="form-grid"><label>資産名<input name="name" required maxlength="80" placeholder="例：普通預金、VOO"></label><label>金融機関・サービス<select name="institution" required>${choiceOptions('institution')}</select></label><label>資産種類<select name="typeLabel" aria-label="資産種類" required>${choiceOptions('type')}</select></label><label>口座区分<select name="account" required>${choiceOptions('account')}</select></label><label>元の通貨<select name="currency"><option value="JPY">日本円</option><option value="USD">米ドル</option><option value="OTHER">その他</option></select></label><label>管理開始日<input name="startDate" type="date" required value="${today}"></label><label data-invest-only hidden>銘柄・投信コード（任意）<input name="symbol" maxlength="15" disabled placeholder="例：AAPL、7203"></label><label data-invest-only hidden>保有数量（任意）<input name="quantity" disabled inputmode="decimal" placeholder="不明なら空欄"></label><label data-cost-only hidden>元本（円・任意）<input name="cost" disabled inputmode="numeric" placeholder="不明なら空欄"></label></div><label>管理開始日時点の評価額（円・任意）<input name="value" inputmode="numeric" placeholder="不明なら空欄"></label><p class="note"><button type="button" class="text-button" data-page="settings" data-settings-open="institution">選択肢の設定</button></p><p class="error" data-error role="alert"></p><div class="actions"><button class="primary" type="submit">資産を保存</button><button type="button" data-page="home" data-back>資産残高に戻る</button></div></form></div>`;}
function recurring(){
 const a=state.assets.find(asset=>asset.id===selected);
 const pension=AssetChoices.isPension(a);
 const settings=[...(a.plans||[])].sort((a,b)=>a.month.localeCompare(b.month));
 const p=settings.at(-1);
 const history=historyIndex(true);
 const latest=history.get(a.id)?.at(-1);
 const base=latest ? {...a,bases:[latest]} : a;
 const projection=AssetProjection.project(base,today);
 const futureDate=new Date(Date.parse(today+'T00:00:00Z')+70*86400000).toISOString().slice(0,10);
 const next=AssetProjection.project(base,futureDate).events.find(event=>event.date>today);
 const returnToSettings=screenFrom==='settings';
 return `<div class="stack"><div><button data-page="${returnToSettings?'settings':'detail'}" data-back>${returnToSettings?'設定に戻る':'資産詳細に戻る'}</button></div>
  <h2>${esc(a.name)}の積立設定</h2>
  <form class="panel stack" data-plan>
   <div class="form-grid">
    <label>適用月<input name="month" type="month" required value="${today.slice(0,7)}"></label>
    <label>${pension?'本人拠出の月額':'本人の月額'}（円）<input name="amount" inputmode="numeric" required value="${p?.amount??(pension?0:'')}"></label>
    ${pension?`<label>会社拠出の月額（円）<input name="employerAmount" inputmode="numeric" required value="${p?.employerAmount??0}"></label>`:''}
    <label>${pension?'拠出日':'積立日'}<input name="day" type="number" min="1" max="31" required value="${p?.day??10}"></label>
    ${pension?'':`<label>奨励金率（%）<input name="grantRate" inputmode="decimal" required value="${p?.grantRate??(a.type==='持株会'?10:0)}"></label>
    <label>ボーナス月（例：6,12）<input name="bonusMonths" value="${esc(p?.bonusMonths.join(',')||'')}" placeholder="なければ空欄"></label>
    <label>ボーナス分の倍率<input name="multiplier" type="number" min="1" max="12" required value="${p?.multiplier??3}"></label>`}
   </div>
   <p class="note">${pension?'会社拠出だけの場合は、本人拠出を0にしてください。':'月額を0にすると積立を停止します。'}</p>
   <p data-error class="error" role="alert"></p><div><button class="primary">積立設定を保存</button></div>
  </form>
  <details class="panel"><summary>積立の見込み</summary>
   <p class="note">最後の残高記録を基準にした概算です。値動きは含みません。</p>
   <p>${moneyView(projection.value)} · 元本 ${moneyView(projection.cost)}</p>
   ${next?`<p>次回 ${esc(next.date)} · 本人 ${moneyView(next.own)} · 会社 ${moneyView(next.grant)} · 合計 ${moneyView(next.total)}</p>`:'<p>直近の積立予定はありません。</p>'}
  </details>
  ${settings.length?`<details class="panel"><summary>設定履歴</summary><ul class="observations">${[...settings].reverse().map(row=>`<li><span>${esc(row.month)}から · 毎月${row.day}日</span><span>本人 ${moneyView(row.amount)}${pension?' · 会社 '+moneyView(row.employerAmount||0):' · 奨励金率 '+formatUnit(row.grantRate+'%')+' · ボーナス月 '+(row.bonusMonths.join(', ')||'なし')+'（通常分＋'+row.multiplier+'倍）'}</span></li>`).join('')}</ul></details>`:''}
  <div><button data-balance="${a.id}">実績の残高を入力</button></div>
 </div>`;
}
function manage(){const a=state.assets.find(a=>a.id===selected);return `<div class="stack"><button data-page="detail" data-back>詳細に戻る</button><h2>資産情報の編集</h2><form class="panel" data-manage><div class="form-grid"><label>資産名<input name="name" required maxlength="80" value="${esc(a.name)}"></label><label>金融機関<select name="institution" required>${choiceOptions('institution',a.institution)}</select></label><label>資産種類<select name="typeLabel" aria-label="資産種類" required>${choiceOptions('type',typeLabel(a))}</select></label><label>口座区分<select name="account" required>${choiceOptions('account',a.account)}</select></label><label data-invest-only>銘柄グループ（任意）<input name="portfolioGroup" maxlength="80" value="${esc(a.portfolioGroup||'')}" placeholder="例：S&P500、NVIDIA"></label><label data-invest-only>銘柄・投資信託コード（任意）<input name="symbol" maxlength="15" value="${esc(a.symbol||resolvedSymbols[a.id]||'')}" placeholder="VOO、NVDAなど"></label></div><p class="error" data-error role="alert"></p><button class="primary save-asset-info" type="submit">資産情報を保存</button></form><details class="panel delete-panel"><summary>資産を削除</summary><p class="note">この資産の残高履歴と積立設定も削除されます。</p><button type="button" data-delete>この資産を削除</button><p class="error" data-delete-error role="alert"></p></details></div>`;}
function assetMonthlyValues(id){
 return monthlyRecords().flatMap(record=>{
  const row=record.entries.find(entry=>entry.id===id);
  if(row?.value==null)return [];
  return [{date:record.asOf,day:Date.parse(record.asOf+'T00:00:00Z')/86400000,value:row.value}];
 });
}
function assetHistoryChart(rows){
 if(!rows.length)return '';
 const title='<h3>評価額の推移</h3>';
 if(hiddenAmounts)return `<section class="panel">${title}<p class="muted">金額を非表示中</p></section>`;

 const left=64,right=342,top=12,bottom=126;
 const first=rows[0],last=rows.at(-1),span=last.day-first.day;
 const peak=Math.max(1,...rows.map(row=>row.value));
 const rawStep=peak/3,order=Math.max(1,10**Math.floor(Math.log10(rawStep)));
 const step=Math.ceil([1,2,2.5,5,10].find(factor=>factor*order>=rawStep)*order);
 const y=value=>bottom-(bottom-top)*value/(step*3);
 const x=day=>span?left+(right-left)*(day-first.day)/span:(left+right)/2;
 const amountLabel=value=>value>=1e8?yenFormat.format(value/1e8)+'億円':
  value>=1e4?yenFormat.format(value/1e4)+'万円':money(value);
 const dateLabel=row=>row.date.replaceAll('-','/');

 const grid=[0,1,2,3].map(i=>`<line x1="${left}" x2="${right}" y1="${y(i*step)}" y2="${y(i*step)}"/>
  <text x="${left-8}" y="${y(i*step)+4}" text-anchor="end">${formatUnit(amountLabel(i*step),'tspan')}</text>`).join('');
 const line=rows.length>1?`<polyline points="${rows.map(row=>x(row.day).toFixed(2)+','+y(row.value).toFixed(2)).join(' ')}"/>`:'';
 const dots=(rows.length<=16?rows:[last]).map(row=>`<circle cx="${x(row.day)}" cy="${y(row.value)}" r="${row===last?3.5:2.5}">
  <title>${esc(dateLabel(row)+' '+money(row.value))}</title>
 </circle>`).join('');
 const dates=span?`<text x="${left}" y="147">${dateLabel(first)}</text><text x="${right}" y="147" text-anchor="end">${dateLabel(last)}</text>`:
  `<text x="${x(first.day)}" y="147" text-anchor="middle">${dateLabel(first)}</text>`;
 return `<section class="panel"><div class="row">${title}<span class="muted">毎月1日</span></div><svg class="asset-history-chart" data-asset-history-chart viewBox="0 0 360 154"
  role="img" aria-label="月初の評価額の推移">${grid}${line}${dots}${dates}</svg></section>`;
}

function displayedQuote(row){
 const quote=row?.source==='market'?row.quote:null;
 if(!quote)return '';
 if(quote.stale)return '保存済み株価 · '+quote.date;
 return quote.priceKind==='realtime'?'リアルタイム株価 · 取得 '+timeLabel(quote.fetchedAt):'終値 · '+quote.date;
}
function detail(){
 const a=state.assets.find(asset=>asset.id===selected);
 const rows=historyIndex().get(a.id) || [];
 const latest=rows.at(-1);
 const live=liveData?.revision===state.revision&&liveData.asOf===today?liveData.entries.find(row=>row.id===a.id):null;
 const quote=live?.quote;
 const market=live?.source==='market';
 const recordedDate=latest?'記録日 '+latest.date:'記録なし';
 const valuationNote=market?displayedQuote(live):recordedDate;
 const canRefresh=!isDemo&&a.type==='米国株・ETF'&&AssetHistory.active(a,today);
 const quoteFormat=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:4});
 const number=n=>hiddenAmounts?'—':quoteFormat.format(n);
 const quotePanel=quote?`<details class="panel asset-quote" data-quote-details ${openQuoteDetails.has(a.id)?'open':''}><summary>株価・為替</summary><dl class="settings-about">
  <div><dt>${quote.priceKind==='realtime'?'1株の取得価格':'1株の終値'}</dt><dd>${number(quote.price)} ${esc(quote.currency)} · ${esc(quote.date)}</dd></div>
  <div><dt>参考為替</dt><dd>1 USD = ${formatUnit(number(quote.fx)+'円')} · ${esc(quote.fxDate)}</dd></div>
  <div><dt>取得元</dt><dd>${esc(quote.provider)} · ${esc(timeLabel(new Date(quote.fetchedAt).toISOString()))}${quote.cached?'（保存済み）':''}</dd></div>
 </dl>${live.liveMessage?'<p class="note">'+esc(live.liveMessage)+'</p>':quote.stale?'<p class="note">価格を更新できなかったため、保存済みの値を表示しています。</p>':''}</details>`:
 live?.liveMessage?`<details class="panel asset-quote" data-quote-details ${openQuoteDetails.has(a.id)?'open':''}><summary>株価・為替</summary><p class="note">${esc(live.liveMessage)}</p></details>`:'';
 return `<div class="stack"><div><button data-page="home" data-back>資産残高に戻る</button></div>
  <div class="asset-detail-title"><button type="button" class="asset-icon-trigger" data-page="icon" aria-label="資産アイコンを変更" title="資産アイコンを変更">${assetLogo(a)}<svg class="asset-icon-edit" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M3.5 10.4 10.8 3l2.2 2.2-7.4 7.3-2.6.5z"/></svg></button><div><h2>${esc(a.name)}</h2><p class="muted">${esc(a.institution)} · ${esc(a.account)} · ${esc(typeLabel(a))}</p></div></div>
  <section class="panel"><h3>${market?'現在の評価額':'最後に記録した評価額'}</h3>
   ${canRefresh?'<div class="amount-row">':''}<div class="amount">${moneyView(market?live.value:latest?.value)}</div>${canRefresh?refreshButton('株価を更新')+'</div>':''}
   <p class="note">${esc(valuationNote)}${latest && tracksCost(a) ? ' · 元本 '+moneyView(latest.cost) : ''}</p>
   <div class="actions"><button class="primary" data-balance="${a.id}">残高を入力</button><button data-page="manage">資産情報を編集</button>${AssetDomain.canPlan(a)?'<button data-page="recurring">毎月の積立を設定</button>':''}</div>
  </section>
  ${assetHistoryChart(assetMonthlyValues(a.id))}
  ${rows.length?`<section class="panel"><h3>残高の記録</h3><ul class="observations">${[...rows].reverse().map(row=>`<li><span><strong>${esc(row.date)}</strong><small>${tracksCost(a)?'元本 '+moneyView(row.cost):''}</small></span><strong>${moneyView(row.value)}</strong><button type="button" data-balance="${a.id}" data-balance-date="${esc(row.date)}" aria-label="${esc(row.date)}の残高を編集">編集</button></li>`).join('')}</ul></section>`:''}
  ${quotePanel}
 </div>`;
}
let balanceDate = '';
function balanceInput(){
 const a=state.assets.find(asset=>asset.id===selected);
 const limit = a.endMonth ? new Date(Date.parse(a.endMonth+'-01T00:00:00Z')-86400000).toISOString().slice(0,10) : today;
 const max = limit < today ? limit : today;
 const date = balanceDate || max;
 const rows = historyIndex().get(a.id) || [];
 const previous = rows.filter(row=>row.date<=date).at(-1);
 const value = previous?.date===date?previous.value:'';
 const cost = previous ? previous.cost : a.cost;
 const qty = previous ? previous.quantity : a.quantity;
 return `<div class="stack"><div><button data-page="detail" data-back>資産詳細へ</button></div>
  <h2>残高を入力</h2><p>${esc(a.name)}</p>
  ${max<a.startDate?'<p>管理開始日以降に残高を入力できます。</p>':`<form class="panel" data-balance-form>
   <div class="form-grid">
    <label>記録日<input name="date" type="date" value="${esc(date)}" min="${esc(a.startDate)}" max="${esc(max)}" required></label>
    <label>${a.type==='ポイント'?'ポイント（1pt＝1円）':'評価額（円）'}<input name="value" inputmode="numeric" value="${esc(value)}" required></label>
    ${tracksCost(a)?`<label>元本（円・任意）<input name="cost" inputmode="numeric" value="${esc(cost)}"></label>`:''}
    ${AssetDomain.hasUnits(a)?`<label>${a.type==='投資信託'?'保有口数':'保有数量'}（任意）<input name="quantity" inputmode="decimal" value="${esc(qty)}"></label>`:''}
   </div>
   <p class="error" data-error role="alert"></p>
   <button class="primary balance-save" type="submit">残高を保存</button>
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
  const form=label.closest('form'), realtime=form.elements.realtime;
  const edited=realtime.checked!==realtime.defaultChecked;
  const checked=realtime.checked;
  realtime.defaultChecked=data.realtime===true;
  realtime.checked=edited?checked:realtime.defaultChecked;
  form.querySelector('[data-quote-stop]').disabled=!data.configured;
 }catch{}
}
function render(){
 if(!state)return;
 closeHelp();
 allocationSelected=null;allocationAnchor=null;
 renderedRoute=routeKey(screen,selected);
 const page=screens[screen];
 content.innerHTML=page.view();
 if(screen==='settings')refreshApiStatus();
 if(screen==='add'){
  const form=content.querySelector('[data-add]');
  for(const [name,value] of Object.entries(assetAddDraft)){
   const field=form.elements.namedItem(name);
   if(field&&(field.tagName!=='SELECT'||[...field.options].some(option=>option.value===value)))field.value=value;
  }
 }
 const assetForm=content.querySelector('[data-add],[data-manage]');
 if(assetForm)updateAssetFields(assetForm);
 const activeTab=screen==='recurring'&&screenFrom==='settings'?'settings':page.asset?'home':page.tab||screen;
 for(const button of root.querySelectorAll('nav button')){
  if(button.dataset.page===activeTab)button.setAttribute('aria-current','page');
  else button.removeAttribute('aria-current');
 }
}
root.addEventListener('keydown',e=>{const monthTarget=e.target.closest('g[data-trend-month]');if(monthTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();trendMonth=monthTarget.dataset.trendMonth;render();return;}const target=e.target.closest('g[data-allocation-index]');if(target&&(e.key==='Enter'||e.key===' ')){e.preventDefault();const i=Number(target.dataset.allocationIndex);allocationSelected===i?closeAllocation():showAllocation(i,target);}});
const helpBubble=document.createElement('div');
helpBubble.id='asset-help-bubble';
helpBubble.className='help-bubble';
helpBubble.setAttribute('role','note');
helpBubble.hidden=true;
root.append(helpBubble);
let helpAnchor=null,helpFrame=0;
function closeHelp(restoreFocus=false){
 if(!helpAnchor)return;
 helpAnchor.setAttribute('aria-expanded','false');
 helpAnchor.removeAttribute('aria-describedby');
 if(restoreFocus&&helpAnchor.isConnected)helpAnchor.focus({preventScroll:true});
 helpAnchor=null;
 helpBubble.hidden=true;
}
function positionHelp(){
 if(!helpAnchor?.isConnected){closeHelp();return;}
 const r=helpAnchor.getBoundingClientRect(),width=document.documentElement.clientWidth;
 const w=helpBubble.offsetWidth,h=helpBubble.offsetHeight,gap=9;
 const clamp=(value,min,max)=>Math.max(min,Math.min(value,max));
 if(r.bottom<0||r.top>innerHeight){closeHelp();return;}
 let left,top,side;
 if(r.right+w+gap+8<=width){
  left=r.right+gap;top=clamp(r.top+(r.height-h)/2,8,innerHeight-h-8);side='right';
 }else if(r.left-w-gap>=8){
  left=r.left-w-gap;top=clamp(r.top+(r.height-h)/2,8,innerHeight-h-8);side='left';
 }else{
  left=clamp(r.left+(r.width-w)/2,8,width-w-8);
  side=r.bottom+h+gap<innerHeight-8?'below':'above';
  top=side==='below'?r.bottom+gap:Math.max(8,r.top-h-gap);
 }
 helpBubble.dataset.side=side;
 helpBubble.style.left=left+'px';helpBubble.style.top=top+'px';
 const tip=side==='left'||side==='right'?r.top+r.height/2-top:r.left+r.width/2-left;
 helpBubble.style.setProperty('--help-tip',clamp(tip,10,(side==='left'||side==='right'?h:w)-10)+'px');
}
function scheduleHelp(){
 if(!helpAnchor||helpFrame)return;
 helpFrame=requestAnimationFrame(()=>{helpFrame=0;positionHelp();});
}
root.addEventListener('click',event=>{
 const trigger=event.target.closest('[data-help]');
 if(!trigger)return;
 if(helpAnchor===trigger){closeHelp();return;}
 closeHelp();
 helpAnchor=trigger;
 helpBubble.replaceChildren(trigger.nextElementSibling.content.cloneNode(true));
 helpBubble.hidden=false;
 trigger.setAttribute('aria-expanded','true');trigger.setAttribute('aria-describedby',helpBubble.id);
 positionHelp();
});
document.addEventListener('click',event=>{
 if(helpAnchor&&!event.target.closest('[data-help],#asset-help-bubble'))closeHelp();
});
window.addEventListener('resize',scheduleHelp);
window.addEventListener('scroll',scheduleHelp,{capture:true,passive:true});
root.addEventListener('click',e=>{const monthTarget=e.target.closest('g[data-trend-month]');if(monthTarget){trendMonth=monthTarget.dataset.trendMonth;render();return;}if(e.target.closest('[data-allocation-close]')){closeAllocation(true);return;}const target=e.target.closest('[data-allocation-index]');if(target){const i=Number(target.dataset.allocationIndex);allocationSelected===i?closeAllocation():showAllocation(i,target);}});
document.addEventListener('click',e=>{if(!e.target.closest('.allocation-section,[data-allocation-index]'))closeAllocation();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(helpAnchor)closeHelp(true);else closeAllocation(true);}});
root.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||busy)return;
 if(b.hasAttribute('data-back')&&!confirmLeavingEdits())return;
 if(b.hasAttribute('data-demo-switch')){
  if(!prepareAssetUpdate()){notify('編集中の項目を保存または閉じてから切り替えてください。');return;}
  try{
   AssetLocal.setMode(!isDemo);
   root.hidden=true;
   location.reload();
  }catch(error){
   root.hidden=false;
   try{sessionStorage.removeItem(updateDraftKey);}catch{}
   notify('表示モードを保存できませんでした。');
  }
  return;
 }
 if(b.hasAttribute('data-asset-icon')){
  if(await action('setAssetIcon',{id:selected,icon:b.dataset.assetIcon}))nav('detail',{back:true});
  return;
 }
 if(b.hasAttribute('data-delete')){
  const error=b.closest('details').querySelector('[data-delete-error]');
  error.textContent='';
  const asset=state.assets.find(row=>row.id===selected);
  if(!asset||!confirm('「'+asset.name+'」を残高履歴と積立設定ごと削除しますか？'))return;
  if(await action('deleteAsset',{id:asset.id},error)){
   delete forecastSettings.overrides[asset.id];
   nav('home',{replace:true});
   notify('資産を削除しました。');
  }
  return;
 }
 if(b.hasAttribute('data-local-export')){try{await AssetLocal.download();}catch(error){notify(error.message);}}else if(b.dataset.choiceOperation){if(await action('updateChoice',{category:b.dataset.category,operation:b.dataset.choiceOperation,name:b.dataset.choiceName})){render();notify(b.dataset.choiceOperation==='delete'?'選択肢を削除しました。':b.dataset.choiceOperation==='hide'?'選択肢を非表示にしました。':'選択肢を表示しました。');}}else if(b.dataset.trendToggle){const key=b.dataset.trendToggle;toggleTrend(key);}else if(b.hasAttribute('data-toggle-pension')){includePension=!includePension;try{localStorage.setItem(preferenceKey('include-pension'),includePension?'1':'0');}catch{}render();}else if(b.hasAttribute('data-refresh-live')){refreshLive();}else if(b.hasAttribute('data-hide-amounts')){hiddenAmounts=!hiddenAmounts;try{localStorage.setItem(preferenceKey('hide-amounts'),hiddenAmounts?'1':'0');}catch{}render();}else if(b.dataset.planAsset){selected=b.dataset.planAsset;nav('recurring',{trigger:b});}else if(b.dataset.balance){selected=b.dataset.balance;balanceDate=b.dataset.balanceDate||'';nav('balance',{trigger:b});}else if(b.dataset.page){if(b.dataset.settingsOpen)openSettings.add(b.dataset.settingsOpen);nav(b.dataset.page,{back:b.hasAttribute('data-back'),trigger:b});}else if(b.dataset.asset){selected=b.dataset.asset;nav('detail',{trigger:b});}});
root.addEventListener('toggle',event=>{
 const panel=event.target;
 if(!panel.isConnected)return;
 if(panel.matches('.delete-panel')){
  if(!panel.open)panel.querySelector('[data-delete-error]').textContent='';
  return;
 }
 const {balanceGroup,inactiveGroup,settingsSection}=panel.dataset;
 if(balanceGroup){
  if(panel.open)closedBalanceGroups.delete(balanceGroup);
  else closedBalanceGroups.add(balanceGroup);
  return;
 }
 const [items,key]=inactiveGroup?[openInactiveGroups,inactiveGroup]:
  settingsSection?[openSettings,settingsSection]:
  panel.matches('[data-quote-details]')?[openQuoteDetails,selected]:[];
 if(!items)return;
 if(panel.open)items.add(key);
 else items.delete(key);
},true);
function updateAssetFields(form){
 const fields=form.elements;
 const existing=form.matches('[data-manage]')?state.assets.find(a=>a.id===selected):null;
 const typeLabel=fields.typeLabel.value;
 const type=AssetChoices.get(state).type.find(choice=>choice.name===typeLabel)?.kind ||
  (existing&&typeLabel===existing.typeLabel?existing.type:'');
 const classification={type,typeLabel,account:fields.account.value,name:fields.name.value};
 const market=AssetDomain.hasUnits(classification);
 for(const [selector,show] of [['[data-invest-only]',market],['[data-cost-only]',market||tracksCost(classification)]]){
  for(const label of form.querySelectorAll(selector)){
   label.hidden=!show;
   label.querySelector('input').disabled=!show;
  }
 }
}
root.addEventListener('input',e=>{
 const form=e.target.closest('[data-add],[data-manage]');
 if(form&&e.target.name==='name')updateAssetFields(form);
});
function renderAfterSelect(selector){
 const top=window.scrollY;
 render();
 if(selector&&!usesIOSPicker)content.querySelector(selector)?.focus({preventScroll:true});
 if(window.scrollY!==top)window.scrollTo({top,behavior:'instant'});
}
function setPortfolioMonth(month,focusPicker=false){
 portfolioMonth=month;
 renderAfterSelect(focusPicker?'[data-portfolio-month]':null);
}
root.addEventListener('change',async e=>{const el=e.target;
 // End the native picker before dependent fields change or the view is replaced.
 if(usesIOSPicker&&el.matches('select:not([multiple])'))el.blur();
 if(el.matches('[data-forecast-settings] [name=enabled]'))el.form.elements.birthday.required=el.checked;
 const form=el.closest('[data-add],[data-manage]');
 if(form&&['typeLabel','account'].includes(el.name))updateAssetFields(form);
 if(el.matches('[data-choice-toggle]')){
  if(busy){el.checked=!el.checked;return;}
  const {category,choiceOperation:operation,choiceName:name,choiceKind:kind}=el.dataset;
  if(await action('updateChoice',{category,operation,name,kind})){
   render();
   [...content.querySelectorAll('[data-choice-toggle]')].find(input=>input.dataset.category===category&&input.dataset.choiceName===name)?.focus({preventScroll:true});
  }else el.checked=!el.checked;
  return;
 }
 if(el.matches('[data-live-sort]')){
  liveSort=el.value;
  renderAfterSelect('[data-live-sort]');
 }else if(el.matches('[data-trend-select]')){
  trendMonth=el.value;
  renderAfterSelect('[data-trend-select]');
 }else if(el.matches('[data-portfolio-month]')){
  setPortfolioMonth(el.value,true);
 }else if(el.matches('[data-group]')){
  group=el.value;
  renderAfterSelect('[data-group]');
 }else if(el.matches('[data-balance-form] [name=date]')&&el.validity.valid){
  const previous=(historyIndex().get(selected)||[]).filter(row=>row.date<=el.value).at(-1);
  const fields=el.form.elements;
  for(const [name,value] of [['value',previous?.date===el.value?previous.value:null],['cost',previous?.cost],['quantity',previous?.quantity]]){
   const input=fields.namedItem(name);
   if(input&&input.value===input.defaultValue){
    input.defaultValue=value??'';
    input.value=input.defaultValue;
   }
  }
 }else if(el.matches('[data-backup-file]')){
  const form=el.form,file=el.files[0],preview=form.querySelector('[data-restore-preview]'),error=form.querySelector('[data-error]');
  backupSelections.delete(form);preview.textContent='';error.textContent='';
  if(!file)return;
  try{
   if(file.size>5e6)throw Error('5MB以下のバックアップを選択してください。');
   const data=AssetDomain.validate(JSON.parse(await file.text()));
   if(!form.isConnected||el.files[0]!==file)return;
   backupSelections.set(form,{file,data});
   preview.textContent=data.assets.length+'資産・'+Object.keys(data.records).length+'か月の旧月次記録';
  }catch(err){if(form.isConnected&&el.files[0]===file)error.textContent=err.message;}
 }
});
root.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const f=e.target;try{if(f.matches('[data-choice-add]')){const p=Object.fromEntries(new FormData(f));if(await action('updateChoice',{category:f.dataset.category,operation:'add',name:p.name,kind:p.kind,section:p.section})){render();notify('選択肢を追加しました。');}return;}
 if(f.matches('[data-forecast-settings]')){
  const data=new FormData(f);
  const overrides={...forecastSettings.overrides};
  for(const field of f.querySelectorAll('[data-forecast-asset]')){
   if(!field.selectedOptions[0].defaultSelected)overrides[field.dataset.forecastAsset]=field.value;
  }
  const settings={
   enabled:data.has('enabled'),includeContributions:data.has('includeContributions'),birthday:data.get('birthday'),age:Number(data.get('age')),
   rates:Object.fromEntries(Object.keys(AssetForecast.labels).map(key=>[key,Number(data.get(key))])),
   overrides
  };
  const button=f.querySelector('button[type=submit]');
  busy=true;
  button.disabled=true;
  try{
   const response=await AssetLocal.request('/api/forecast-settings',{method:'POST',body:JSON.stringify(settings)});
   const saved=await response.json();
   if(!response.ok)throw Error(saved.error);
   forecastSettings=saved.settings;
   for(const field of f.elements){
    if(field.type==='checkbox')field.defaultChecked=data.has(field.name);
    else if(field.tagName==='SELECT'){
     for(const option of field.options)option.defaultSelected=option.value===data.get(field.name);
    }else if(field.tagName==='INPUT')field.defaultValue=data.get(field.name);
   }
   f.querySelector('[data-error]').textContent='';
   notify('予測の設定を保存しました。');
  }finally{
   busy=false;
   button.disabled=false;
  }
  return;
 }
 if(f.matches('[data-balance-form]')){
  const p=Object.fromEntries(new FormData(f));
  const value=parse(p.value);
  if(value===null)throw Error('評価額を入力してください。');
  if(await action('saveBalance',{id:selected,date:p.date,value,cost:parse(p.cost),quantity:parse(p.quantity,true)})){
   nav('detail',{back:true});
  }
  return;
 }if(f.matches('[data-manage]')){const p=Object.fromEntries(new FormData(f));p.id=selected;if(await action('editAsset',p)){nav('detail',{back:true});}return;}if(f.matches('[data-plan]')){
  const p=Object.fromEntries(new FormData(f));
  const pension=AssetChoices.isPension(state.assets.find(asset=>asset.id===selected));
  const plan={month:p.month,amount:parse(p.amount),day:Number(p.day),grantRate:pension?0:parse(p.grantRate,true),
   multiplier:pension?1:Number(p.multiplier),bonusMonths:!pension&&p.bonusMonths?.trim()?p.bonusMonths.normalize('NFKC').split(',').map(Number):[],
   ...(pension?{employerAmount:parse(p.employerAmount)}:{})};
  if(await action('setPlan',{id:selected,plan})){render();notify('設定を保存しました。');}
  return;
 }if(f.matches('[data-add]')){const p=Object.fromEntries(new FormData(f));const choice=AssetChoices.get(state).type.find(v=>v.name===p.typeLabel&&!v.hidden);if(!choice)throw Error('資産種類を選択してください。');p.type=choice.kind;p.cost=tracksCost(p)?parse(p.cost):null;p.value=parse(p.value);p.quantity=parse(p.quantity,true);
 if(await action('addAsset',p)){
  closedBalanceGroups.delete(bucketNames[bucket(p)]);
  nav('home',{replace:true});
  assetAddDraft={};
 }}else if(f.matches('[data-restore]')){const backup=backupSelections.get(f);if(!backup||backup.file!==f.querySelector('[data-backup-file]').files[0]||!f.querySelector('[data-restore-check]').checked)throw Error('確認済みのバックアップを選択してください。');if(await action('restore',{data:backup.data})){backupSelections.delete(f);nav('home');}}}catch(error){f.querySelector('[data-error]').textContent=error.message;}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&state){today=dateInJapan();if(Date.now()-lastLiveUpdate>60000)refreshLive();}});
load().catch(e=>{notify(e.message);content.innerHTML='<p>データを読み込めませんでした。ページを開き直してください。</p>';});

root.addEventListener('submit',async event=>{
 const form=event.target.closest('[data-quote-settings]'); if(!form)return;
 event.preventDefault(); if(busy)return;
 const button=event.submitter||form.querySelector('button');
 const disabled=[...form.querySelectorAll('button:enabled')];
 busy=true;disabled.forEach(control=>{control.disabled=true;});
 try{
  const key=button.value==='stop'?'':form.elements.key.value.trim();
  const settings=button.value==='stop'?{key:''}:{...(key&&{key}),realtime:form.elements.realtime.checked};
  const r=await AssetLocal.request('/api/quote-settings',{method:'POST',body:JSON.stringify(settings)}),data=await r.json();
  if(!r.ok)throw Error(data.error);
  form.elements.realtime.defaultChecked=data.realtime===true;
  form.reset();
  form.querySelector('[data-error]').textContent='';
  form.querySelector('[data-quote-setting-status]').textContent=data.configured?'価格取得の設定を保存しました。':'自動取得を停止しました。';
  liveSequence++; liveLoading=false;liveData=null;refreshLive();
 }catch(error){form.querySelector('[data-error]').textContent=error.message;}finally{busy=false;disabled.forEach(control=>{control.disabled=false;});refreshApiStatus();}
});
