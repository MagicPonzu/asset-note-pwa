'use strict';
{
 const motions = new WeakMap();
 const reduced = matchMedia('(prefers-reduced-motion: reduce)');
 document.getElementById('asset-app').addEventListener('click', event => {
  if(event.defaultPrevented || event.target.closest('a, button, input, select, textarea, label'))return;
  const summary = event.target.closest('summary');
  const panel = summary?.parentElement;
  if(panel?.tagName !== 'DETAILS' || panel.firstElementChild !== summary)return;

  const previous = motions.get(panel);
  const open = !(previous?.open ?? panel.open);
  if(!previous && (reduced.matches || !panel.animate))return;
  event.preventDefault();
  const start = panel.getBoundingClientRect().height;
  previous?.animation.cancel();
  motions.delete(panel);
  if(reduced.matches){
   panel.classList.remove('fold-moving');
   panel.open = open;
   return;
  }

  panel.classList.add('fold-moving');
  panel.open = open;
  const end = panel.getBoundingClientRect().height;
  // Keep the contents visible until the closing animation has finished.
  panel.open = true;
  const animation = panel.animate([{height:start+'px'}, {height:end+'px'}], {
   duration:Math.min(145, 68 + Math.abs(end-start)*0.22),
   easing:'cubic-bezier(0.14, 0.62, 0.28, 1)',
   fill:'both'
  });
  motions.set(panel, {open, animation});
  animation.onfinish = () => {
   if(motions.get(panel)?.animation !== animation)return;
   motions.delete(panel);
   panel.open = open;
   panel.classList.remove('fold-moving');
   animation.cancel();
  };
 });
}
