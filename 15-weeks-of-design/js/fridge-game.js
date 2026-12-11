import { WEEKS } from './weeks.js';
import { createFridgeScene } from './fridge-scene.js';

const $ = id => document.getElementById(id);
const GOOD_WORDS = ['Lovely!', 'Nice one!', 'Perfect!', 'You got it!', 'A little memory, home.'];

// A separate chapter reuses the planet renderer, music, images, and traveler.
// Progress belongs to this chapter; it never changes the collected planet set.
export function createFridgeGame({textures, software=false, onBack, onCorrect, onWrong, onComplete, onSound, onFullscreen, ensureAudio}={}) {
  const world = createFridgeScene({textures, software});
  const root=$('fridge-game'), rack=$('fridge-rack'), tray=$('fridge-tray');
  const feedback=$('fridge-feedback'), finish=$('fridge-finish');
  let active=false, placed=new Set(), available=new Set(), selected=null, busy=false, drag=null, soundOn=true;
  const slotLayer=$('fridge-slots'), slotButtons=[];
  for(let i=0;i<WEEKS.length;i++){
    const b=document.createElement('button');b.type='button';b.className='fridge-slot-target';
    b.setAttribute('aria-label','Week '+(i+1)+' placement slot');
    b.addEventListener('click',()=>{if(!active||busy)return;if(selected!==null)attempt(selected,i,cards.find(c=>Number(c.dataset.magnetIndex)===selected),true);else say('Choose a souvenir first.');});
    slotLayer.append(b);slotButtons.push(b);
  }
  let timers=new Set(), cards=[], suppressClick=false, feedbackRevision=0;
  const later=(fn,ms)=>{const id=setTimeout(()=>{timers.delete(id);fn();},ms);timers.add(id);return id;};
  const clearTimers=()=>{for(const id of timers)clearTimeout(id);timers.clear();};

  function shuffledIndices() {
    const order=WEEKS.map((_,i)=>i);
    for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
    // Do not present the first three weeks in their answer order by chance.
    if(order[0]===0&&order[1]===1)[order[0],order[order.length-1]]=[order[order.length-1],order[0]];
    return order;
  }
  function buildRack() {
    rack.replaceChildren();cards=[];
    for(const i of shuffledIndices()) {
      const w=WEEKS[i],button=document.createElement('button');
      button.type='button';button.className='fridge-magnet';button.dataset.magnetIndex=String(i);
      button.setAttribute('aria-label',w.object+', '+w.course);button.title=w.object;
      const img=document.createElement('img');img.src=w.image;img.alt=w.object;img.draggable=false;
      const tick=document.createElement('span');tick.className='magnet-check';tick.textContent='✓';tick.setAttribute('aria-hidden','true');
      button.append(img,tick);rack.append(button);cards.push(button);
      button.addEventListener('pointerdown',e=>pointerDown(e,button,i));
      button.addEventListener('pointermove',pointerMove);
      button.addEventListener('pointerup',pointerUp);
      button.addEventListener('pointercancel',cancelDrag);
      button.addEventListener('lostpointercapture',()=>{if(drag?.button===button)cancelDrag();});
      button.addEventListener('click',e=>{if(e.detail===0&&!suppressClick)selectMagnet(i,true);});
    }
    refresh();
  }
  function remainingCount() {return [...available].filter(i=>!placed.has(i)).length;}
  function idleText() {
    if(placed.size===15)return 'All fifteen souvenirs are home.';
    if(!available.size)return 'Collect souvenirs on the planet to get started.';
    if(!remainingCount())return 'All collected souvenirs are home! Return to the planet for more.';
    return 'Choose any souvenir and find its week.';
  }
  function positionSlots() {
    slotButtons.forEach((b,i)=>{
      const r=world.getSlotScreenRect(i);
      if(!r)return;
      Object.assign(b.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
    });
  }
  function slotAt(x,y) {
    const hits=[];
    for(let i=0;i<WEEKS.length;i++){
      const r=world.getSlotScreenRect(i);
      if(r&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)hits.push([i,Math.hypot(x-r.cx,y-r.cy)]);
    }
    hits.sort((a,b)=>a[1]-b[1]);
    return hits.length?hits[0][0]:null;
  }
  function refresh() {
    root.dataset.placed=String(placed.size);root.dataset.complete=String(placed.size===15);
    $('fridge-count').textContent=placed.size+' / 15';
    $('fridge-next-week').textContent=placed.size===15?'All fifteen!':remainingCount()?'Pick any magnet':'Collect more';
    $('fridge-next-course').textContent=placed.size===15?'Your semester is home.':remainingCount()+' ready to place';
    for(const b of cards) {
      const i=Number(b.dataset.magnetIndex),done=placed.has(i);
      b.hidden=!available.has(i);b.disabled=done||!available.has(i);
      b.classList.toggle('is-placed',done);b.classList.toggle('is-selected',selected===i&&!done);
      b.setAttribute('aria-pressed',String(selected===i&&!done));
      b.setAttribute('aria-label',done?'Placed: Week '+(i+1):WEEKS[i].object+', '+WEEKS[i].course);
    }
    slotButtons.forEach((b,i)=>{b.hidden=placed.has(i);b.disabled=placed.has(i);});
  }
  function say(text,mood='idle') {feedbackRevision++;feedback.textContent=text;feedback.dataset.mood=mood;root.dataset.reaction=mood;}
  function settle() {
    if(!active)return;
    busy=false;root.dataset.busy='false';
    const revision=feedbackRevision;
    if(placed.size<15)later(()=>{if(active&&!busy&&feedbackRevision===revision)say(idleText());},1500);
  }
  function selectMagnet(index,keyboard=false) {
    if(!active||busy||!available.has(index)||placed.has(index))return;
    ensureAudio?.();
    selected=selected===index?null:index;
    refresh();
    say(selected===null?idleText():'Choose the numbered spot for '+WEEKS[index].object+'.');
    if(keyboard&&selected!==null)slotButtons.find(b=>!b.disabled)?.focus({preventScroll:true});
  }
  function attempt(index,target,button,keyboard=false) {
    if(!active||busy||!available.has(index)||placed.has(index))return;
    ensureAudio?.();
    if(target!==index) {
      selected=index;refresh();
      world.setReaction('sad');onWrong?.();
      say('Not quite! Try another numbered spot.','sad');
      if(button){button.classList.remove('is-wrong');void button.offsetWidth;button.classList.add('is-wrong');
      later(()=>button.classList.remove('is-wrong'),700);}
      return;
    }
    busy=true;root.dataset.busy='true';selected=null;placed.add(index);
    world.setProgress(placed,index);world.setReaction(placed.size===15?'complete':'happy');
    if(placed.size<15)onCorrect?.();
    say(GOOD_WORDS[index%GOOD_WORDS.length]+' Week '+(index+1)+' is home.','happy');
    refresh();
    later(()=>{
      if(!active)return;
      settle();
      if(placed.size===15)complete();
      else if(keyboard)(cards.find(b=>!b.disabled)||$('fridge-back')).focus({preventScroll:true});
    },650);
  }
  function complete() {
    if(!active)return;
    onComplete?.();world.setReaction('complete');
    root.classList.add('is-complete');tray.hidden=true;finish.hidden=false;
    makeConfetti();$('fridge-finish-back').focus({preventScroll:true});
  }
  function makeConfetti() {
    const layer=$('fridge-confetti');layer.replaceChildren();
    const colors=['#ffda44','#ff83bb','#7de2b4','#5fd2ff','#fffefa'];
    for(let i=0;i<48;i++) {
      const p=document.createElement('i');
      p.style.setProperty('--x',Math.random()*100+'%');p.style.setProperty('--delay',Math.random()*.8+'s');
      p.style.setProperty('--duration',2.6+Math.random()*1.8+'s');p.style.setProperty('--drift',(Math.random()-.5)*240+'px');
      p.style.setProperty('--spin',Math.random()*900+'deg');p.style.background=colors[i%colors.length];
      layer.append(p);
    }
    later(()=>layer.replaceChildren(),5600);
  }
  function pointerDown(e,button,index) {
    if(!active||busy||button.disabled||(e.pointerType==='mouse'&&e.button!==0))return;
    if(drag)cancelDrag();
    button.focus({preventScroll:true});button.setPointerCapture(e.pointerId);
    drag={button,index,pointerId:e.pointerId,x:e.clientX,y:e.clientY,moving:false,ghost:null};
  }
  function pointerMove(e) {
    if(!drag||e.pointerId!==drag.pointerId)return;
    if(!drag.moving&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>8) {
      drag.moving=true;drag.button.classList.add('is-dragging');
      const ghost=document.createElement('img');ghost.src=WEEKS[drag.index].image;
      ghost.alt='';ghost.className='fridge-drag-ghost';ghost.draggable=false;document.body.append(ghost);drag.ghost=ghost;
    }
    if(drag.moving){e.preventDefault();positionGhost(e.clientX,e.clientY);root.classList.toggle('drop-ready',slotAt(e.clientX,e.clientY)!==null);}
  }
  function positionGhost(x,y) {if(drag?.ghost){drag.ghost.style.left=x+'px';drag.ghost.style.top=y+'px';}}
  function removeDrag(d) {
    d?.ghost?.remove();d?.button.classList.remove('is-dragging');root.classList.remove('drop-ready');
    if(d?.button.hasPointerCapture(d.pointerId))d.button.releasePointerCapture(d.pointerId);
  }
  function pointerUp(e) {
    if(!drag||e.pointerId!==drag.pointerId)return;
    const d=drag;drag=null;removeDrag(d);suppressClick=true;later(()=>suppressClick=false,50);
    if(!d.moving){selectMagnet(d.index);return;}
    const target=slotAt(e.clientX,e.clientY);
    if(target!==null)attempt(d.index,target,d.button);
    else {selected=d.index;refresh();say('Drop your souvenir onto a numbered spot.');}
  }
  function cancelDrag() {const d=drag;drag=null;removeDrag(d);}
  function leave() {if(!active)return;hide();onBack?.();}
  function show(collected=[]) {
    available=new Set(collected);selected=null;
    active=true;root.hidden=false;root.classList.toggle('is-complete',placed.size===15);
    tray.hidden=placed.size===15;finish.hidden=placed.size!==15;
    clearTimers();busy=false;suppressClick=false;root.dataset.busy='false';world.setProgress(placed);world.setReaction(placed.size===15?'complete':'idle');
    world.resize(innerWidth,innerHeight);positionSlots();refresh();
    say(idleText());
    if(placed.size===15)$('fridge-finish-back').focus({preventScroll:true});
    else (cards.find(b=>!b.disabled)||$('fridge-back')).focus({preventScroll:true});
  }
  function hide() {active=false;cancelDrag();clearTimers();root.hidden=true;$('fridge-confetti').replaceChildren();busy=false;suppressClick=false;}
  function reset() {hide();placed.clear();available.clear();selected=null;world.reset();root.classList.remove('is-complete');finish.hidden=true;tray.hidden=false;buildRack();}
  function syncSound(enabled) {
    soundOn=enabled;const b=$('fridge-music');b.setAttribute('aria-pressed',String(soundOn));
    b.setAttribute('aria-label',soundOn?'Mute music and sound':'Play music and sound');b.dataset.muted=String(!soundOn);
  }
  $('fridge-back').addEventListener('click',leave);$('fridge-finish-back').addEventListener('click',leave);
  $('fridge-music').addEventListener('click',()=>onSound?.());$('fridge-fullscreen').addEventListener('click',()=>onFullscreen?.());
  root.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();leave();}});
  window.addEventListener('blur',cancelDrag);
  buildRack();
  return {scene:world.scene,camera:world.camera,show,hide,reset,syncSound,
    update(dt,t){if(active)world.update(dt,t);},resize(w,h){world.resize(w,h);positionSlots();},
    get active(){return active;},get placed(){return placed.size;}};
}
