(function(root,factory){if(typeof module==='object')module.exports=factory();else root.AssetProjection=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
function project(asset,date){
 const bases=[{date:asset.startDate,cost:asset.cost,quantity:asset.quantity,value:null},...(asset.bases||[])].filter(b=>b.date<=date).sort((a,b)=>a.date.localeCompare(b.date));
 const base=bases.at(-1);if(!base)return {value:null,cost:null,quantity:null,source:'manual',events:[]};
 const plans=[...(asset.plans||[])].sort((a,b)=>a.month.localeCompare(b.month));const events=[];
 let cursor=base.date.slice(0,7);
 while(cursor<=date.slice(0,7)){
  const p=plans.filter(p=>p.month<=cursor).at(-1);
  if(p&&(p.amount>0||p.employerAmount>0)){const [y,m]=cursor.split('-').map(Number),day=Math.min(p.day,new Date(Date.UTC(y,m,0)).getUTCDate()),at=cursor+'-'+String(day).padStart(2,'0');
   if(at>base.date&&at<=date){const regularOwn=p.amount,bonusOwn=p.bonusMonths.includes(m)?p.amount*p.multiplier:0,own=regularOwn+bonusOwn,employerAmount=p.employerAmount||0,grant=Math.round(own*p.grantRate/100)+employerAmount;events.push({date:at,regularOwn,bonusOwn,own,grant,employerAmount,total:own+grant});}}
  let [y,m]=cursor.split('-').map(Number);if(m===12){y++;m=1;}else m++;cursor=y+'-'+String(m).padStart(2,'0');
 }
 const costAdded=events.reduce((n,e)=>n+e.own+e.employerAmount,0),total=events.reduce((n,e)=>n+e.total,0);
 return {value:base.value===null?null:base.value+total,cost:base.cost===null?null:base.cost+costAdded,quantity:events.length?null:base.quantity,source:base.value!==null&&events.length?'estimated':'manual',events,baseDate:base.date};
}
return {project};
});
