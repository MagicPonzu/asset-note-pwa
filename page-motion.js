'use strict';
const AssetPageMotion = (() => {
 const easing = 'cubic-bezier(0.18, 0.72, 0.30, 1)';
 const returnEasing = 'cubic-bezier(0.22, 0.55, 0.35, 1)';
 const chartEasing = 'cubic-bezier(0.14, 0.62, 0.28, 1)';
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

 function mount(root, page, destination, onError, {isTabPage, reserveBrowserEdge, chartRoutes}){
  const nav = root.querySelector('nav');
  const banner = root.querySelector('.profile-banner');
  let gesture, stage, reservedEdge, settling=false, suppressClickUntil=0;

  function clear(){
   gesture=null;
   stage?.remove();
   stage=null;
  }

  function create(frontView,stacked=false,surface=page){
   const bounds=page.getBoundingClientRect();
   const chart=surface!==page;
   const chartBounds=chart?surface.getBoundingClientRect():null;
   const top=Math.max(0,chartBounds?.top??root.getBoundingClientRect().top);
   const bottom=Math.min(chartBounds?.bottom??Infinity,nav.getBoundingClientRect().top);
   const width=bounds.width;
   const layer=document.createElement('div');
   layer.className=chart?'page-motion-stage chart-motion-stage':'page-motion-stage';
   layer.inert=true;
   layer.setAttribute('aria-hidden','true');
   Object.assign(layer.style,{
    left:bounds.left+'px', top:top+'px', width:width+'px',
    height:Math.max(0,bottom-top)+'px'
   });
   const track=document.createElement('div');
   track.className='page-motion-track';
   const front=document.createElement('div');
   front.className='page-motion-pane';
   const behind=front.cloneNode();
   function insert(pane,{copy,top:contentTop}){
    copy.style.top=contentTop-top+'px';
    if(chartBounds){
     copy.style.left=chartBounds.left-bounds.left+'px';
     copy.style.width=chartBounds.width+'px';
    }
    if(!chart && banner && !banner.hidden){
     const bannerCopy=banner.cloneNode(true);
     bannerCopy.removeAttribute('id');
     bannerCopy.style.top=contentTop-top-banner.offsetHeight+'px';
     pane.replaceChildren(bannerCopy,copy);
    }else pane.replaceChildren(copy);
   }
   insert(front,frontView);
   track.append(behind,front);
   layer.append(track);
   root.append(layer);
   if(chart)surface.classList.add('chart-motion-source');

   let route, side, offset=0, animations=[];
   function backFrame(distance){
    const remaining=1-distance/width;
    return {transform:translate(-remaining*width/3),filter:'brightness('+(1-0.20*remaining)+')'};
   }
   return {
    draw(distance,direction,next){
     if(route?.key!==next?.key || side!==direction){
      route=next;
      side=direction;
      behind.hidden=!route;
      front.classList.toggle('page-motion-card',stacked);
      if(!stacked)behind.style.left=-side*width+'px';
      if(route?.preview){
       const {copy,top:previewTop}=route.preview();
       insert(behind,snapshot(copy,previewTop));
      }
      else behind.replaceChildren();
     }
     offset=distance;
     if(stacked){
      front.style.transform=translate(distance);
      Object.assign(behind.style,backFrame(distance));
     }else track.style.transform=translate(distance);
    },
    incoming(view){insert(behind,view);},
    get offset(){return offset;},
    async settle(end,duration,curve){
     if(end===offset || reduced.matches)return;
     const timing={duration,easing:curve,fill:'forwards'};
     const moving=stacked?front:track;
     animations=[moving.animate([{transform:translate(offset)},{transform:translate(end)}],timing)];
     if(stacked && route)animations.push(behind.animate([backFrame(offset),backFrame(end)],timing));
     await Promise.allSettled(animations.map(animation=>animation.finished));
    },
    remove(){
     for(const animation of animations)animation.cancel();
     layer.remove();
     if(chart)surface.classList.remove('chart-motion-source');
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
   stage=create(snapshot(page),true);
   stage.draw(width,1,{key:'opening',stacked:true,preview:()=>backdrop});
   void finish(stage,0,210);
  }

  function draw(dx){
   const side=Math.sign(dx);
   const {width,routes,surface}=gesture;
   const route=routes[side];
   if(!route && !stage)return null;
   stage??=create(snapshot(surface),route.stacked,surface);
   stage.draw(route?Math.max(-width,Math.min(width,dx)):0,side,route);
   return route;
  }

  function cancelGesture(){
   const chart=gesture?.surface!==page;
   gesture=null;
   if(stage)void finish(stage,0,chart?115:150,chart?chartEasing:easing);
  }
  if(reserveBrowserEdge){
   // Safari can otherwise start a history transition before horizontal intent is known.
   page.addEventListener('touchstart',event=>{
    if(!phone.matches || !isTabPage() || event.touches.length!==1 ||
       event.target.closest(localControl+', button, summary'))return;
    const touch=event.touches[0];
    const viewport=window.visualViewport;
    if((viewport?.scale??1)!==1 || !event.cancelable)return;
    const x=touch.clientX;
    if(x>24 && x<document.documentElement.clientWidth-24)return;
    reservedEdge={x,y:touch.clientY,scroll:window.scrollY};
    event.preventDefault();
   },{passive:false});
   for(const type of ['touchend','touchcancel']){
    page.addEventListener(type,()=>{reservedEdge=null;},{passive:true});
   }
  }
  document.addEventListener('pointerdown',event=>{
   if(event.isPrimary && !settling)suppressClickUntil=0;
   if(!page.contains(event.target) && event.isPrimary)return;
   if(!event.isPrimary){
    if(gesture)cancelGesture();
    return;
   }
   if(settling || !phone.matches || event.pointerType!=='touch')return;
   const chart=event.target.closest('.allocation-chart');
   if(!chart && event.target.closest(localControl))return;
   const surface=chart||page;
   const routes=chart?chartRoutes(chart):destination();
   if(!routes)return;
   clear();
   gesture={
    id:event.pointerId,x:event.clientX,y:event.clientY,started:event.timeStamp,
    width:page.getBoundingClientRect().width,swipeWidth:surface.getBoundingClientRect().width,
    routes,surface,locked:false
   };
  });
  document.addEventListener('pointermove',event=>{
   if(gesture?.id!==event.pointerId)return;
   const dx=event.clientX-gesture.x,dy=Math.abs(event.clientY-gesture.y);
   if(!gesture.locked){
    const edge=reservedEdge;
    if(edge && Math.abs(edge.x-gesture.x)<1 && Math.abs(edge.y-gesture.y)<1 && (gesture.vertical || (dy>=8 && dy>=Math.abs(dx)))){
     gesture.vertical=true;
     window.scrollTo({top:edge.scroll+edge.y-event.clientY,behavior:'instant'});
     return;
    }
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
   const {x,width,swipeWidth,started,routes,locked,surface}=gesture;
   if(!locked){clear();return;}
   suppressClickUntil=performance.now()+400;
   const dx=event.clientX-x,travel=Math.abs(dx),elapsed=event.timeStamp-started;
   const side=Math.sign(dx);
   const commit=travel>=swipeWidth*2/3 ||
    (elapsed<250 && travel>=Math.max(48,swipeWidth*0.18) && travel>=elapsed*0.55);
   settling=true;
   try{
    const route=reduced.matches?routes[side]:draw(dx);
    gesture=null;
    const active=stage;
    if(commit && route && surface!==page){
     if(active)await active.settle(side*width,115,chartEasing);
     route.go();
     clear();
    }else if(commit && route && await route.go()){
     if(!route.stacked){
      if(active && stage===active){
       active.incoming(snapshot(page));
       const width=page.getBoundingClientRect().width;
       const remaining=Math.max(0,1-Math.abs(active.offset)/width);
       await finish(active,side*width,Math.round(Math.max(65,270*Math.pow(remaining,0.65))));
      }
     }else if(active && stage===active){
      // The real destination has already restored its scroll and focus.
      active.incoming(snapshot(page));
      await finish(active,side*width,150,returnEasing);
     }
    }else if(active && surface!==page){
     await finish(active,0,115,chartEasing);
    }else if(active){
     const fraction=Math.abs(active.offset)/width;
     await finish(active,0,Math.round(Math.max(65,210*Math.pow(fraction,0.65))));
    }
   }catch(error){clear();onError(error);}
   finally{settling=false;}
  });
  document.addEventListener('pointercancel',event=>{
   if(gesture?.id===event.pointerId)cancelGesture();
  });
  window.addEventListener('resize',()=>{
   reservedEdge=null;
   clear();
  });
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
