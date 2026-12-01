'use strict';

(() => {
 const app=document.getElementById('asset-app');
 let drag=null;
 let keyboard=null;
 const rows=list=>[...list.children];
 const grasp='[data-order-grip]';

 function restore(list,original){
  if(list.isConnected) list.append(...original);
 }
 async function save(list,original,grip,fromKeyboard=false){
  const names=rows(list).map(row=>row.dataset.choiceOrderName);
  if(names.every((name,i)=>name===original[i]?.dataset.choiceOrderName))return;
  const {orderCategory:category}=list.dataset;
  if(await saveVisibleChoiceOrder(category,names)){
   const next=[...app.querySelectorAll('[data-order-category="'+category+'"] '+grasp)]
    .find(input=>input.parentElement.dataset.choiceOrderName===grip.parentElement.dataset.choiceOrderName);
   if(fromKeyboard){
    next?.focus({preventScroll:true});
   }
  }else restore(list,original);
 }

 function lift(){
  if(!drag||drag.active||!drag.row.isConnected)return;
  const {row,grip,y}=drag;
  const rect=row.getBoundingClientRect();
  drag.active=true;
  drag.grab=y-rect.top;
  drag.ghost=row.cloneNode(true);
  drag.ghost.classList.add('choice-drag-ghost');
  drag.ghost.setAttribute('aria-hidden','true');
  drag.ghost.inert=true;
  drag.ghost.style.left=rect.left+'px';
  drag.ghost.style.width=rect.width+'px';
  document.body.append(drag.ghost);
  row.classList.add('is-dragging');
  grip.setAttribute('aria-pressed','true');
  position(drag);
  drag.frame=requestAnimationFrame(autoscroll);
 }
 function position(current){
  const {list,row,y,ghost,grab}=current;
  ghost.style.top=(y-grab)+'px';
  const siblings=rows(list).filter(el=>el!==row);
  const target=siblings.find(el=>{
   const bounds=el.getBoundingClientRect();
   return y<bounds.top+bounds.height/2;
  });
  if(target?row.nextElementSibling!==target:row!==list.lastElementChild){
   list.insertBefore(row,target||null);
  }
 }
 function autoscroll(){
  if(!drag?.active)return;
  const bottom=innerHeight-68;
  const speed=drag.y<64?-Math.min(14,(64-drag.y)/4):
   drag.y>bottom-52?Math.min(14,(drag.y-bottom+52)/4):0;
  if(speed){
   window.scrollBy(0,speed);
   position(drag);
  }
  drag.frame=requestAnimationFrame(autoscroll);
 }
 function end(commit){
  if(!drag)return;
  const previous=drag;
  drag=null;
  clearTimeout(previous.timer);
  cancelAnimationFrame(previous.frame);
  if(app.hasPointerCapture(previous.id))app.releasePointerCapture(previous.id);
  if(!previous.active)return;
  previous.ghost.remove();
  previous.row.classList.remove('is-dragging');
  previous.grip.setAttribute('aria-pressed','false');
  if(commit&&previous.list.isConnected)save(previous.list,previous.original,previous.grip);
  else restore(previous.list,previous.original);
 }

 app.addEventListener('pointerdown',event=>{
  const grip=event.target.closest(grasp);
  if(!grip||grip.disabled||drag||keyboard||!event.isPrimary||event.button!==0)return;
  const row=grip.parentElement,list=row.parentElement;
  drag={grip,row,list,original:rows(list),id:event.pointerId,y:event.clientY,x:event.clientX,
   originY:event.clientY,active:false,kind:event.pointerType};
  app.setPointerCapture(event.pointerId);
  if(event.pointerType==='touch')drag.timer=setTimeout(lift,330);
 });
 app.addEventListener('pointermove',event=>{
  if(drag?.id!==event.pointerId)return;
  drag.y=event.clientY;
  if(!drag.active&&Math.hypot(event.clientX-drag.x,event.clientY-drag.originY)>7){
   if(drag.kind==='touch'){end(false);return;}
   lift();
  }
  if(drag?.active){event.preventDefault();position(drag);}
 });
 app.addEventListener('pointerup',event=>{if(drag?.id===event.pointerId)end(true);});
 app.addEventListener('pointercancel',event=>{if(drag?.id===event.pointerId)end(false);});
 app.addEventListener('lostpointercapture',event=>{if(drag?.id===event.pointerId)end(false);});
 app.addEventListener('contextmenu',event=>{if(event.target.closest(grasp))event.preventDefault();});

 app.addEventListener('keydown',event=>{
  const grip=event.target.closest(grasp);
  if(!grip||drag||![' ','Enter','ArrowUp','ArrowDown','Escape'].includes(event.key))return;
  const row=grip.parentElement,list=row.parentElement;
  if(keyboard&&keyboard.grip!==grip)return;
  if(event.key===' '||event.key==='Enter'){
   event.preventDefault();
   if(!keyboard){
    keyboard={grip,row,list,original:rows(list)};
    grip.setAttribute('aria-pressed','true');
    row.classList.add('is-keyboard-moving');
   }else{
    const {original}=keyboard;
    keyboard=null;
    grip.setAttribute('aria-pressed','false');
    row.classList.remove('is-keyboard-moving');
    save(list,original,grip,true);
   }
   return;
  }
  if(!keyboard)return;
  event.preventDefault();
  if(event.key==='Escape'){
   restore(list,keyboard.original);
   keyboard=null;
   grip.setAttribute('aria-pressed','false');
   row.classList.remove('is-keyboard-moving');
  } else if(event.key==='ArrowUp'&&row.previousElementSibling){
   list.insertBefore(row,row.previousElementSibling);
  } else if(event.key==='ArrowDown'&&row.nextElementSibling){
   list.insertBefore(row,row.nextElementSibling.nextElementSibling);
  }
  grip.focus({preventScroll:true});
 });
 app.addEventListener('focusout',event=>{
  if(!keyboard||keyboard.grip!==event.target)return;
  const pending=keyboard;
  requestAnimationFrame(()=>{
   if(keyboard!==pending||document.activeElement===pending.grip)return;
   keyboard=null;
   restore(pending.list,pending.original);
   pending.grip.setAttribute('aria-pressed','false');
   pending.row.classList.remove('is-keyboard-moving');
  });
 });
})();
