(function(root,factory){if(typeof module==='object')module.exports=factory();else root.AssetChoices=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const kinds=['現金・預金','米国株・ETF','投資信託','持株会','ポイント','その他'];
const cashInstitution='現金(手元)',cashAccount='現金（手元）';
const accounts=['預金','預り金','残金','特定・一般','NISA','DC（企業型確定拠出年金）','iDeCo','持株会','ポイント',cashAccount,'その他'];
const institutions=['SBI証券','野村證券','三井住友銀行','PayPay','JR東日本',cashInstitution];
const institutionGroups = {
 '銀行':['三菱UFJ銀行','三井住友銀行','みずほ銀行','りそな銀行','ゆうちょ銀行','楽天銀行','住信SBIネット銀行','PayPay銀行','ソニー銀行','イオン銀行','セブン銀行','auじぶん銀行'],
 '証券会社':['SBI証券','楽天証券','マネックス証券','松井証券','野村證券','大和証券','SMBC日興証券','三菱UFJ eスマート証券','三菱UFJモルガン・スタンレー証券'],
 '決済・ポイント':['PayPay','JR東日本','楽天ペイ','d払い','au PAY','メルペイ','Vポイント','Ponta','WAON'],
 '年金・保険':['日本生命','第一生命','明治安田生命','住友生命','日本インベスター・ソリューション・アンド・テクノロジー（JIS&T）','日本レコード・キーピング・ネットワーク（NRK）'],
 'その他':[cashInstitution]
};
function institutionGroup(name){
 return Object.keys(institutionGroups).find(group=>institutionGroups[group].includes(name)) || 'その他';
}
const suggestions = {
 type:[
  ['国内株式','その他'],['外国株式（米国以外）','その他'],
  ['国内ETF','その他'],['REIT','その他'],['債券','その他'],
  ['定期預金','現金・預金'],['外貨預金','現金・預金'],
  ['電子マネー','現金・預金'],['暗号資産','その他'],['貯蓄型保険','その他']
 ].map(([name,kind])=>({name,kind})),
 account:['普通預金','定期預金','外貨預金','特定口座','一般口座',
  'ジュニアNISA','企業型DC','決済残高'
 ].map(name=>({name}))
};
function isPension(asset){
 const label = [asset.account,asset.name,asset.typeLabel].filter(Boolean).join(' ').normalize('NFKC');
 return /ideco|確定拠出|(?:^|\s)DC(?:$|\s|[（(])|企業型DC/i.test(label);
}
const pensionType = {name:'確定拠出年金',kind:'その他',hidden:false};
const baseOptions = {
 institution:{name:cashInstitution,hidden:false},
 account:{name:cashAccount,hidden:false},
 type:pensionType
};
const builtIn=(category,name)=>baseOptions[category]?.name===name;
function normalizeAccount(name){
 if(typeof name!=='string')return name;
 const key=name.normalize('NFKC').replace(/[\s()・]/g,'').toUpperCase();
 const alias=/^(?:旧|新)?(?:つみたて|積立|一般)?NISA(?:成長投資枠|成長枠|成長|つみたて投資枠|つみたて枠|つみたて|積立投資枠|積立枠|積立|一般)?$/;
 return alias.test(key)?'NISA':name;
}
function normalizeInstitution(name){
 return ['手元の現金',cashInstitution].includes(name.normalize('NFKC'))?cashInstitution:name;
}
function normalizeLabels(state){
 const normalize={account:normalizeAccount,institution:normalizeInstitution};
 for(const [category,label] of Object.entries(normalize)){
  for(const asset of state.assets)asset[category]=label(asset[category]);
  for(const record of Object.values(state.records)){
   for(const row of record.entries)row[category]=label(row[category]);
  }
  if(!state.choices)continue;
  const choices=new Map();
  for(const choice of state.choices[category]){
   const name=label(choice.name);
   const prior=choices.get(name);
   if(prior)prior.hidden=prior.hidden&&choice.hidden;
   else choices.set(name,{...choice,name});
  }
  state.choices[category]=[...choices.values()];
 }
 return state;
}
function get(state){
 if(state.choices){
  return Object.fromEntries(Object.entries(baseOptions).map(([category,item])=>{
   const rows=state.choices[category];
   return [category,rows.length>=300||rows.some(row=>row.name===item.name)?rows:[...rows,{...item}]];
  }));
 }
 const assets=state.assets||[],unique=list=>[...new Set(list)];return {institution:unique([...assets.map(a=>a.institution),...institutions]).map(name=>({name,hidden:false})),type:unique([...kinds,...assets.map(a=>a.typeLabel||a.type),pensionType.name]).map(name=>name===pensionType.name?{...pensionType}:{name,kind:assets.find(a=>a.typeLabel===name)?.type||name,hidden:false}),account:unique([...accounts,...assets.map(a=>a.account)]).map(name=>({name,hidden:false}))};}
function visible(state,category,selected){const list=get(state)[category].filter(v=>!v.hidden).map(v=>v.name);if(selected&&!list.includes(selected))list.push(selected);return list;}
return {get,visible,kinds,accounts,isPension,institutionGroups,institutionGroup,suggestions,normalizeAccount,normalizeLabels,cashInstitution,builtIn};
});
