'use strict';
const AssetPageMotion = (() => {
 const easing = 'cubic-bezier(0.14, 0.62, 0.28, 1)';
 const returnEasing = 'cubic-bezier(0.11, 0.62, 0.29, 1)';
 const reduced = matchMedia('(prefers-reduced-motion: reduce)');
 const phone = matchMedia('(max-width: 660px)');
 const localControl = 'input, select, textarea, label, [contenteditable], a, .choice-reorder, .allocation-section, .trend-area, .asset-history-chart, [data-help], nav';
 const translate = x => 'translateX('+x+'px)';

 function snapshot(page, top=page.getBoundingClientRect().top){
  const copy = page.cloneNode(true);
  for(const node of [copy,...copy.querySelectorAll('[id]')])node.removeAttribute('id');
  const selects = page.querySelectorAll('select');
  copy.querySelectorAll('select').forEach((node,i)=>node.selectedIndex=selects[i].selectedIndex);
  for(const node of copy.querySelectorAll('input[type=password], input[type=file]'))node.value='';
  return {copy,top};
 }

 function mount(root, page, destination, onError){
  const nav = root.querySelector('nav');
  const banner = root.querySelector('.profile-banner');
  let gesture, stage, settling=false, suppressClickUntil=0;

  function clear(){
   gesture=null;
   stage?.remove();
   stage=null;
  }

  function create(frontView){
   const bounds=page.getBoundingClientRect();
   const top=Math.max(0,root.getBoundingClientRect().top);
   const width=bounds.width;
   const layer=document.createElement('div');
   layer.className='page-motion-stage';
   layer.inert=true;
   layer.setAttribute('aria-hidden','true');
   Object.assign(layer.style,{
    left:bounds.left+'px', top:top+'px', width:width+'px',
    height:Math.max(0,nav.getBoundingClientRect().top-top)+'px'
   });
   const front=document.createElement('div');
   front.className='page-motion-pane';
   const behind=front.cloneNode();
   function insert(pane,{copy,top:contentTop}){
    copy.style.top=contentTop-top+'px';
    if(banner && !banner.hidden){
     const bannerCopy=banner.cloneNode(true);
     bannerCopy.removeAttribute('id');
     bannerCopy.style.top=contentTop-top-banner.offsetHeight+'px';
     pane.replaceChildren(bannerCopy,copy);
    }else pane.replaceChildren(copy);
   }
   insert(front,frontView);
   layer.append(behind,front);
   root.append(layer);

   let route, side, offset=0, animations=[];
   function backFrame(distance){
    if(!route?.stacked)return {transform:translate(distance-side*width),filter:'none'};
    const remaining=1-distance/width;
    return {transform:translate(-remaining*width/3),filter:'brightness('+(1-0.08*remaining)+')'};
   }
   return {
    draw(distance,direction,next){
     if(route?.key!==next?.key || side!==direction){
      route=next;
      side=direction;
      behind.hidden=!route;
      front.classList.toggle('page-motion-card',!!route?.stacked);
      if(route?.preview){
       const {copy,top:previewTop}=route.preview();
       insert(behind,snapshot(copy,previewTop));
      }
      else behind.replaceChildren();
     }
     offset=distance;
     front.style.transform=translate(distance);
     Object.assign(behind.style,backFrame(distance));
    },
    incoming(view){insert(behind,view);},
    async settle(end,duration,curve){
     if(end===offset || reduced.matches)return;
     const timing={duration,easing:curve,fill:'forwards'};
     animations=[front.animate([{transform:translate(offset)},{transform:translate(end)}],timing)];
     if(route)animations.push(behind.animate([backFrame(offset),backFrame(end)],timing));
     await Promise.allSettled(animations.map(animation=>animation.finished));
    },
    remove(){
     for(const animation of animations)animation.cancel();
     layer.remove();
    }
   };
  }

  async function finish(active,end,duration,curve=easing){
   try{await active?.settle(end,duration,curve);}
   finally{if(stage===active)clear();}
  }

  function open(backdrop){
   if(!phone.matches || reduced.matches || !page.animate)return;
   clear();
   const width=page.getBoundingClientRect().width;
   stage=create(snapshot(page));
   stage.draw(width,1,{key:'opening',stacked:true,preview:()=>backdrop});
   void finish(stage,0,185);
  }

  function draw(dx){
   const side=Math.sign(dx);
   const {width,routes}=gesture;
   const route=routes[side];
   const limit=route?width:24;
   stage??=create(snapshot(page));
   stage.draw(Math.max(-limit,Math.min(limit,route?dx:dx*0.2)),side,route);
   return route;
  }

  function cancelGesture(){
   gesture=null;
   if(stage)void finish(stage,0,115);
  }
  document.addEventListener('pointerdown',event=>{
   if(event.isPrimary && !settling)suppressClickUntil=0;
   if(!page.contains(event.target) && event.isPrimary)return;
   if(!event.isPrimary){
    if(gesture)cancelGesture();
    return;
   }
   if(settling || !phone.matches || event.pointerType!=='touch' || event.target.closest(localControl))return;
   const routes=destination();
   if(!routes)return;
   clear();
   gesture={
    id:event.pointerId,x:event.clientX,y:event.clientY,started:event.timeStamp,
    width:page.getBoundingClientRect().width,routes,locked:false
   };
  });
  document.addEventListener('pointermove',event=>{
   if(gesture?.id!==event.pointerId)return;
   const dx=event.clientX-gesture.x,dy=Math.abs(event.clientY-gesture.y);
   if(!gesture.locked){
    if(dy>=8 && dy>=Math.abs(dx)){clear();return;}
    if(Math.abs(dx)<10 || Math.abs(dx)<dy*1.5)return;
    gesture.locked=true;
   }
   if(!reduced.matches){
    try{draw(dx);}catch(error){clear();onError(error);}
   }
  });
  document.addEventListener('pointerup',async event=>{
   if(gesture?.id!==event.pointerId)return;
   const {x,width,started,routes,locked}=gesture;
   if(!locked){clear();return;}
   suppressClickUntil=performance.now()+400;
   const dx=event.clientX-x,travel=Math.abs(dx),elapsed=event.timeStamp-started;
   const side=Math.sign(dx);
   const commit=travel>=width*2/3 ||
    (elapsed<250 && travel>=Math.max(48,width*0.18) && travel>=elapsed*0.55);
   settling=true;
   try{
    const route=reduced.matches?routes[side]:draw(dx);
    gesture=null;
    const active=stage;
    if(commit && route && await route.go()){
     if(!route.stacked){
      // A committed tab swipe hands off directly to the destination.
      clear();
     }else if(active && stage===active){
      // The real destination has already restored its scroll and focus.
      active.incoming(snapshot(page));
      await finish(active,side*width,125,returnEasing);
     }
    }else await finish(active,0,115);
   }catch(error){clear();onError(error);}
   finally{settling=false;}
  });
  document.addEventListener('pointercancel',event=>{
   if(gesture?.id===event.pointerId)cancelGesture();
  });
  window.addEventListener('resize',clear);
  reduced.addEventListener('change',clear);
  root.addEventListener('click',event=>{
   if(!event.detail || (!settling && performance.now()>=suppressClickUntil))return;
   event.preventDefault();
   event.stopImmediatePropagation();
  },true);
  return {open,clear,snapshot,get active(){return !!stage || !!gesture?.locked || settling;}};
 }
 return {mount};
})();
