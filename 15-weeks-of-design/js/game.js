import * as THREE from '../vendor/three.module.js';
import { createTraveler, createLandmark, createFlag } from './models.js';
import { WEEKS } from './weeks.js';
import { SoftwareRenderer } from './software-renderer.js';
import { createEnvironment } from './environment.js';
import { createCelebrationAudio } from './celebration-audio.js';
import { createCloudGeometry } from './clouds.js';
import { createAirplane } from './airplane.js';
import { createFlightAudio } from './flight-audio.js';
import { createFridgeGame } from './fridge-game.js';
import { createCountryTerrains } from './terrain.js';

const $ = (id) => document.getElementById(id);
const ui = Object.fromEntries(['intro','start-btn','hud','collection-btn','collection-count','music-btn','fullscreen-btn','controls-bar','travel-btn','arrival','souvenir-image','souvenir-title','souvenir-course','next-btn','camera-flash','travel-status','ending','ending-gallery','restart-btn','ending-close-btn','collection-modal','collection-grid','collection-close','loading-status'].map(id => [id,$(id)]));
const canvas = $('world-canvas');
const planetCanvasLabel = canvas.getAttribute('aria-label');
const viewControls = {zoomIn:$('zoom-in-btn'),zoomOut:$('zoom-out-btn'),reset:$('reset-view-btn')};
const C = {mint:0x83c8b4, mintDeep:0x4f9f91, pink:0xec9eae, rose:0xbd546f, plum:0x592b48, cream:0xfff1d9, gold:0xe5b55b, lilac:0xb3a0cf};
const R = 4.35;
const FLIGHT_SPEED = 1.7;
const FLIGHT_TAKEOFF = .30, FLIGHT_LANDING = .34, PILOT_TRANSITION = .16;
const up = new THREE.Vector3(0,1,0);
const clamp = THREE.MathUtils.clamp;
const collected = new Set();
const keys = new Set();
const countries = [];
const rayTargets = [];
const clock = new THREE.Clock();
let state = 'intro', activeIndex = 0, arrivedIndex = -1, elapsed = 0, overview = false;
let travel = null, hopStart = -10, celebrateAt = -10, flashUntil = -10;
let lastMotion = false, pointerStart = null, orbitYaw = 0, orbitPitch = 0, introOrbit = 0;
let musicOn = true, audioStarted = false, audioContext = null, cameraReady = false;
let cameraDistance = 16.2, autoOpenArrival = false, statusUntil = 0;
let manualCamera = false, closeupZoom = 1, pinchDistance = 0;
const cameraPointers = new Map();
const orbitBaseDirection = new THREE.Vector3();
const orbitBaseUp = new THREE.Vector3();
const orbitBaseRight = new THREE.Vector3();
let navigationSeen = false, completionSoundPlayed = false;
let environment;
let fridgeGame=null, magnetTextures=[];
const playerN = new THREE.Vector3(0,.15,1).normalize();
let playerForward = new THREE.Vector3(0,0,1);
let cameraN = playerN.clone();
const cameraNorth = new THREE.Vector3(0,1,0);
const cameraFocus = new THREE.Vector3();
const cameraUp = new THREE.Vector3(0,1,0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, innerWidth/innerHeight, .05, 150);
let renderer;
try {
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance'});
  renderer = context
    ? new THREE.WebGLRenderer({canvas,context,alpha:true,antialias:true,powerPreference:'high-performance'})
    : new SoftwareRenderer({canvas,alpha:true});
} catch(error) {
  renderer = new SoftwareRenderer({canvas,alpha:true});
}
document.body.dataset.renderer=renderer.isSoftwareRenderer?'canvas':'webgl';
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.setSize(innerWidth,innerHeight,false);
renderer.setClearColor(0xffffff,0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const hemisphere=new THREE.HemisphereLight(0xfff6e7,0x627f83,2.15);
scene.add(hemisphere);
const sun = new THREE.DirectionalLight(0xffeedc,3.1);
sun.position.set(-6,11,10); sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);
sun.shadow.camera.left=-8; sun.shadow.camera.right=8;
sun.shadow.camera.top=8; sun.shadow.camera.bottom=-8;
sun.shadow.camera.near=.5; sun.shadow.camera.far=35;
sun.shadow.normalBias=.025; sun.shadow.bias=-.00015;
scene.add(sun,sun.target);
const fill = new THREE.DirectionalLight(0xfffaf6,1.4);
scene.add(fill,fill.target);
const world = new THREE.Group(); scene.add(world);
const seaMat = new THREE.MeshStandardMaterial({color:C.mint,roughness:.88,metalness:0});
const planet = new THREE.Mesh(new THREE.SphereGeometry(R,renderer.isSoftwareRenderer?48:96,renderer.isSoftwareRenderer?32:64),seaMat);
planet.receiveShadow=true; world.add(planet);
const halo = new THREE.Mesh(new THREE.SphereGeometry(R+.085,renderer.isSoftwareRenderer?32:64,renderer.isSoftwareRenderer?20:32),new THREE.MeshBasicMaterial({color:0xcef3df,side:THREE.BackSide,transparent:true,opacity:.21,depthWrite:false}));
world.add(halo);
const landMat = new THREE.MeshStandardMaterial({color:0xa2cb62,roughness:1,metalness:0,side:THREE.DoubleSide});
const dotGeo = new THREE.SphereGeometry(.027,6,5);
const dotMat = new THREE.MeshBasicMaterial({color:0xffedcc,transparent:true,opacity:.75});
const routeGroup = new THREE.Group(); world.add(routeGroup);

function tangentBasis(n) {
  let east = new THREE.Vector3().crossVectors(up,n);
  if(east.lengthSq()<.01) east = new THREE.Vector3(1,0,0).projectOnPlane(n);
  east.normalize();
  return {east,north:new THREE.Vector3().crossVectors(n,east).normalize()};
}
function surfaceQuaternion(n) {
  const {east,north}=tangentBasis(n);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(east,n,north.negate()));
}
function slerpUnit(a,b,t) {
  const dot=clamp(a.dot(b),-1,1), ang=Math.acos(dot);
  if(ang<.0001) return a.clone().lerp(b,t).normalize();
  const sin=Math.sin(ang);
  if(Math.abs(sin)<.0001) return a.clone().applyAxisAngle(tangentBasis(a).east,Math.PI*t).normalize();
  return a.clone().multiplyScalar(Math.sin((1-t)*ang)/sin).addScaledVector(b,Math.sin(t*ang)/sin).normalize();
}
function ease(t) { return t*t*(3-2*t); }
function setState(next) {
  state=next; document.body.dataset.state=next;
  const moving=next==='travel'||next==='celebrate';
  ui['collection-btn'].disabled=moving;
  ui['travel-btn'].disabled=moving;
}
function showStatus(text,duration=2.6) {
  ui['travel-status'].textContent=text; ui['travel-status'].hidden=false; statusUntil=elapsed+duration;
}
function makeDestinations() {
  const raw=[];
  for(let i=0;i<15;i++) {
    const y=1-(i+.5)*2/15, r=Math.sqrt(1-y*y), a=i*Math.PI*(3-Math.sqrt(5));
    raw.push(new THREE.Vector3(Math.cos(a)*r,y,Math.sin(a)*r));
  }
  const route=[]; let prev=new THREE.Vector3(.08,.25,1).normalize();
  while(raw.length) {
    let best=0, score=-Infinity;
    raw.forEach((n,i)=>{if(n.dot(prev)>score){score=n.dot(prev);best=i;}});
    prev=raw.splice(best,1)[0]; route.push(prev);
  }
  return route;
}
const destinations=makeDestinations();
const landingNormals=destinations.map(n=>{
  const offset=new THREE.Vector3(.62,0,.60).applyQuaternion(surfaceQuaternion(n));
  return n.clone().multiplyScalar(R).add(offset).normalize();
});
const countryTerrains=createCountryTerrains(destinations,R,{software:renderer.isSoftwareRenderer});
function badgeTexture(num,active=false) {
  const c=document.createElement('canvas'); c.width=c.height=128;
  const ctx=c.getContext('2d');
  ctx.fillStyle=active?'#b95370':'#fff3d8';
  ctx.beginPath();ctx.arc(64,64,49,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle=active?'#ffedc8':'#dba261';ctx.lineWidth=4;ctx.stroke();
  ctx.fillStyle=active?'#fff6e5':'#193b68';ctx.font='700 52px "Fredoka", Arial, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(num).padStart(2,'0'),64,66);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace; return t;
}
function buildCountry(index,texture) {
  const n=destinations[index], group=new THREE.Group();
  group.position.copy(n).multiplyScalar(R);
  group.quaternion.copy(surfaceQuaternion(n));
  const terrain=countryTerrains[index];
  const land=new THREE.Mesh(terrain.land,landMat);
  land.receiveShadow=true; land.userData.index=index; group.add(land);rayTargets.push(land);
  const landmark=createLandmark(index+1,texture);landmark.position.y=.14;
  landmark.scale.setScalar(index===7?1.03:1.17);
  landmark.rotation.y=.12*Math.sin(index*2.4);
  group.add(landmark);
  const flag=createFlag(index+1);flag.position.set(-.82,.015,-.08);flag.scale.setScalar(.8);group.add(flag);
  if(flag.userData.setRaised)flag.userData.setRaised(false);else flag.visible=false;
  const badge=new THREE.Sprite(new THREE.SpriteMaterial({map:badgeTexture(index+1),depthTest:true}));
  badge.position.set(-.78,.12,.75);badge.scale.set(.40,.40,1);group.add(badge);
  const ringGeometry=new THREE.BufferGeometry().copy(new THREE.RingGeometry(1.40,1.45,64));
  const ringPositions=ringGeometry.attributes.position;
  for(let i=0;i<ringPositions.count;i++) {
    const x=ringPositions.getX(i),z=-ringPositions.getY(i);
    ringPositions.setXYZ(i,x,Math.sqrt((R+.145)**2-x*x-z*z)-R,z);
  }
  ringGeometry.computeVertexNormals();
  const ring=new THREE.Mesh(ringGeometry,new THREE.MeshBasicMaterial({color:C.rose,transparent:true,opacity:.7,side:THREE.DoubleSide,depthWrite:false}));
  group.add(ring);
  world.add(group);
  return {group,land,landmark,flag,badge,ring,normal:n,baseScale:landmark.scale.x,raisedAt:-10};
}
function buildRoutes() {
  for(let i=0;i<destinations.length-1;i++) {
    const a=destinations[i],b=destinations[i+1],angle=a.angleTo(b);
    const count=Math.ceil(angle/.065);
    for(let j=1;j<count;j++) {
      const n=slerpUnit(a,b,j/count);
      const dot=new THREE.Mesh(dotGeo,dotMat);
      dot.position.copy(n).multiplyScalar(R+.035);routeGroup.add(dot);
    }
  }
}
const clouds=new THREE.Group();scene.add(clouds);
const cloudMat=new THREE.MeshStandardMaterial({color:0xfffaf1,roughness:1,metalness:0});
const cloudGeometries=[0,1,2].map(i=>createCloudGeometry(i));
for(let i=0;i<7;i++) {
  const g=new THREE.Mesh(cloudGeometries[i%3],cloudMat);
  g.name='Sculpted cloud '+(i+1);
  const a=i/7*Math.PI*2;
  g.position.set(Math.cos(a)*6.4,Math.sin(a*1.7)*2.8,Math.sin(a)*6.4);
  g.scale.setScalar(.72+i%3*.12);clouds.add(g);
}
const traveler=createTraveler();world.add(traveler);
const airplane=createAirplane();world.add(airplane);airplane.visible=false;
const flightSeat=airplane.userData.seat;
document.body.dataset.vehicle='on-foot';
const shadow=new THREE.Mesh(new THREE.CircleGeometry(.27,32),new THREE.MeshBasicMaterial({color:0x536e63,transparent:true,opacity:.19,depthWrite:false}));
shadow.rotation.x=-Math.PI/2;
const shadowRoot=new THREE.Group();shadowRoot.add(shadow);world.add(shadowRoot);
const confetti=new THREE.Group();scene.add(confetti);
for(let i=0;i<55;i++) {
  const m=new THREE.Mesh(new THREE.PlaneGeometry(.06,.11),new THREE.MeshBasicMaterial({color:[C.pink,C.gold,C.cream,C.lilac,C.mint][i%5],side:THREE.DoubleSide}));
  m.userData.seed=i*1.731;confetti.add(m);
}
confetti.visible=false;

const music=new Audio(new URL('../assets/journey-music.mp3', import.meta.url).href);
music.loop=true;music.preload='auto';music.volume=.24;
music.id='journey-soundtrack';music.hidden=true;document.body.append(music);
const celebrations=createCelebrationAudio({getContext:()=>audioContext,isEnabled:()=>musicOn});
const flightAudio=createFlightAudio({getContext:()=>audioContext,isEnabled:()=>musicOn});
function ensureAudio() {
  if(!audioStarted) {
    audioStarted=true;
    try{audioContext=new (window.AudioContext||window.webkitAudioContext)();}catch{}
  }
  if(audioContext?.state==='suspended')audioContext.resume().catch(()=>{});
  if(musicOn)music.play().catch(()=>{showStatus('Tap Music to start the soundtrack.');});
}
function tone(start,freq,to,duration,type='sine',volume=.08) {
  if(!musicOn||!audioContext)return;
  const t=audioContext.currentTime+start,osc=audioContext.createOscillator(),g=audioContext.createGain();
  osc.type=type;osc.frequency.setValueAtTime(freq,t);osc.frequency.exponentialRampToValueAtTime(Math.max(20,to),t+duration);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(volume,t+.012);g.gain.exponentialRampToValueAtTime(.001,t+duration);
  osc.connect(g);g.connect(audioContext.destination);osc.start(t);osc.stop(t+duration+.03);
}
function jumpSound(){tone(0,330,990,.22,'sine',.06);tone(.04,600,1200,.18,'triangle',.035);}
function shutterSound(){tone(0,1500,100,.045,'square',.025);tone(.07,1200,80,.035,'square',.02);}
function cheerSound() { celebrations.yahoo(); }
function updateMusicButton() {
  ui['music-btn'].setAttribute('aria-pressed',String(musicOn));
  ui['music-btn'].setAttribute('aria-label',musicOn?'Mute music and sound':'Play music and sound');
  ui['music-btn'].dataset.muted=String(!musicOn);
  const label=ui['music-btn'].querySelector('.button-label');
  if(label)label.textContent=musicOn?'Music on':'Music off';
  fridgeGame?.syncSound(musicOn);
}
function toggleMusic() {
  musicOn=!musicOn;
  if(musicOn)ensureAudio();else{music.pause();celebrations.stop();flightAudio.stop();}
  updateMusicButton();
}
function updateHud() {
  ui['collection-count'].textContent=collected.size+' / 15';
  ui['collection-btn'].setAttribute('aria-label',collected.size+' of 15 souvenirs collected. Open collection.');
  document.body.dataset.collected=String(collected.size);
  countries.forEach((c,i)=>{
    c.ring.visible=i===activeIndex&&activeIndex<15;
    if(collected.has(i)&&c.flag.userData.setRaised)c.flag.userData.setRaised(true);
  });
}
function arrivalPrompt(last) {
  const p=ui.arrival.querySelector('.next-question');
  if(p)p.textContent=last?'All fifteen souvenirs are yours.':'Ready to travel to the next city?';
}
function openArrival(index) {
  const w=WEEKS[index];arrivedIndex=index;
  ui['souvenir-image'].src=w.image;ui['souvenir-image'].alt=w.object+' — Week '+w.week+' souvenir';
  ui['souvenir-title'].textContent='Week '+w.week;ui['souvenir-course'].textContent=w.course;
  const finished=collected.size===15;
  ui['next-btn'].textContent=finished?'Complete the journey':'Let’s go';
  arrivalPrompt(finished);
  ui.arrival.hidden=false;ui.arrival.classList.remove('is-visible');requestAnimationFrame(()=>ui.arrival.classList.add('is-visible'));
  dismissNavigation();
  setState('arrival');
  ui['next-btn'].focus({preventScroll:true});
}
function boardAirplane(flight) {
  if(traveler.parent===flightSeat)return;
  flightSeat.attach(traveler);
  flight.pilotStart={position:traveler.position.clone(),quaternion:traveler.quaternion.clone(),scale:traveler.scale.clone()};
  airplane.visible=true;
  document.body.dataset.vehicle='airplane';
}
function leaveAirplane() {
  if(traveler.parent!==world) {
    world.attach(traveler);
  }
  traveler.scale.setScalar(1);
  traveler.position.copy(playerN).multiplyScalar(R+.14);
  airplane.visible=false;flightAudio.stop();
  document.body.dataset.vehicle='on-foot';
  document.body.dataset.flightPhase='grounded';
}
function flightEase(value) {
  const t=clamp(value,0,1);
  return t*t*t*(t*(t*6-15)+10);
}
function flightSlope(t) {
  return t<=0||t>=1?0:30*t*t*(1-t)*(1-t);
}
function flightProfile(p,height) {
  const ascent=p/FLIGHT_TAKEOFF,descent=(1-p)/FLIGHT_LANDING;
  const takeoff=flightEase(ascent),landing=flightEase(descent);
  return {
    height:height*takeoff*landing,
    slope:height*(flightSlope(ascent)/FLIGHT_TAKEOFF*landing-takeoff*flightSlope(descent)/FLIGHT_LANDING)
  };
}
function updatePilotSeat(flight,p,groundOrientation) {
  const boarding=flightEase((elapsed-flight.at)/PILOT_TRANSITION);
  const landing=flightEase((p*flight.duration-(flight.duration-PILOT_TRANSITION))/PILOT_TRANSITION);
  const start=flight.pilotStart;
  if(!start)return;
  traveler.position.copy(start.position).multiplyScalar(1-boarding);
  traveler.quaternion.slerpQuaternions(start.quaternion,new THREE.Quaternion(),boarding);
  traveler.scale.copy(start.scale).lerp(new THREE.Vector3(1,1,1),boarding);
  if(landing>0) {
    const ground=flightSeat.worldToLocal(playerN.clone().multiplyScalar(R+.14));
    const localUpright=airplane.quaternion.clone().invert().multiply(groundOrientation);
    traveler.position.lerp(ground,landing);
    traveler.quaternion.slerp(localUpright,landing);
    traveler.scale.lerp(new THREE.Vector3().setScalar(1/airplane.userData.seatScale),landing);
  }
}
function arrive(index) {
  playerN.copy(landingNormals[index]);leaveAirplane();travel=null;
  resetCameraView();
  environment?.setWeek(index+1);
  const wasNew=!collected.has(index);
  collected.add(index);
  const c=countries[index];if(c.flag.userData.setRaised)c.flag.userData.setRaised(true);else c.flag.visible=true;
  if(wasNew)c.raisedAt=elapsed;
  activeIndex=WEEKS.findIndex((_,i)=>!collected.has(i));if(activeIndex<0)activeIndex=15;
  arrivedIndex=index;celebrateAt=elapsed;
  autoOpenArrival=true;
  ui['travel-status'].hidden=true;
  setState('celebrate');updateHud();
  ui['collection-btn'].classList.remove('pop');
  requestAnimationFrame(()=>ui['collection-btn'].classList.add('pop'));
  if(wasNew)cheerSound();
  else tone(0,659,784,.24,'triangle',.05);
}
function beginTravel(index,short=false) {
  if(index<0||index>=15||state==='travel')return;
  const departingCloseup=state==='arrival'||state==='celebrate';
  dismissNavigation();ensureAudio();ui.arrival.hidden=true;
  environment?.setWeek(index+1);
  ui['collection-modal'].hidden=true;ui.ending.hidden=true;confetti.visible=false;
  resetCameraView();
  if(index===0&&collected.size===0){arrive(0);return;}
  const angle=playerN.angleTo(landingNormals[index]);
  travel={start:playerN.clone(),end:landingNormals[index].clone(),index,angle,at:elapsed+(departingCloseup?.85:.30)/FLIGHT_SPEED,duration:(short?2.2:3.0+angle*.85)/FLIGHT_SPEED,height:short?.75:1.05+Math.min(angle*.38,.8),soundPlayed:false,pitch:0,bank:0};
  canvas.dataset.flightDuration=travel.duration.toFixed(3);canvas.dataset.flightSpeed=String(FLIGHT_SPEED);
  document.body.dataset.flightPhase='boarding';
  setState('travel');canvas.focus({preventScroll:true});
  ui['travel-status'].hidden=false;ui['travel-status'].textContent='Flying to Week '+String(index+1).padStart(2,'0')+'…';statusUntil=Infinity;
}
function travelToActive() {
  if(state==='intro')return;
  if(activeIndex===15){showEnding();return;}
  beginTravel(activeIndex);
}
function nextWeek() {
  if(collected.size===15)showEnding();else beginTravel(activeIndex);
}
function stay() {
  ui.arrival.hidden=true;dismissNavigation();setState('explore');
  canvas.focus({preventScroll:true});
}
function dismissNavigation() {
  navigationSeen=true;ui['controls-bar'].hidden=true;
  document.body.dataset.navigation='dismissed';
}
function resetPlayer() {
  const n=destinations[0],{east,north}=tangentBasis(n);
  playerN.copy(n).addScaledVector(east,-.24).normalize();
  playerForward.copy(east);cameraN.copy(n);cameraNorth.copy(north);
  traveler.position.copy(playerN).multiplyScalar(R+.15);
}
function startGame() {
  if(state!=='intro'||ui['start-btn'].disabled)return;
  ensureAudio();ui.intro.hidden=true;ui.hud.hidden=false;ui['controls-bar'].hidden=navigationSeen;
  document.body.dataset.navigation=navigationSeen?'dismissed':'visible';
  environment?.setWeek(1,true);
  setState('explore');overview=false;keys.clear();
  canvas.focus({preventScroll:true});updateHud();
}
function showEnding() {
  ui.arrival.hidden=true;dismissNavigation();
  ui.ending.hidden=false;ui['ending-gallery'].replaceChildren();
  WEEKS.forEach(w=>{
    const card=document.createElement('div');card.className='ending-souvenir';
    const img=document.createElement('img');img.src=w.image;img.alt=w.object;
    const label=document.createElement('span');label.textContent=String(w.week).padStart(2,'0');
    card.append(img,label);ui['ending-gallery'].append(card);
  });
  confetti.visible=true;celebrateAt=elapsed;overview=true;setState('ending');
  if(!completionSoundPlayed){celebrations.complete();completionSoundPlayed=true;}
  $('fridge-btn').focus({preventScroll:true});
}
function backFromFridge() {
  celebrations.stop();keys.clear();ui.ending.hidden=true;ui.arrival.hidden=true;
  ui['collection-modal'].hidden=true;confetti.visible=false;
  canvas.setAttribute('aria-label',planetCanvasLabel);
  setState('explore');overview=true;resetCameraView();canvas.focus({preventScroll:true});
}
function openFridge() {
  if(collected.size!==15||state==='travel'||state==='celebrate')return;
  ensureAudio();celebrations.stop();flightAudio.stop();keys.clear();clearCameraPointers();
  ui.ending.hidden=true;ui.arrival.hidden=true;ui['collection-modal'].hidden=true;
  ui['travel-status'].hidden=true;ui['camera-flash'].classList.remove('active');confetti.visible=false;
  if(!fridgeGame)fridgeGame=createFridgeGame({
    textures:magnetTextures,software:renderer.isSoftwareRenderer,
    ensureAudio,onBack:backFromFridge,onSound:toggleMusic,
    onFullscreen:()=>ui['fullscreen-btn'].click(),
    onCorrect:()=>{tone(0,660,880,.12,'sine',.04);tone(.08,990,1320,.20,'triangle',.035);cheerSound();},
    onWrong:()=>{celebrations.stop();tone(0,260,150,.18,'triangle',.045);tone(.15,170,100,.25,'sine',.04);},
    onComplete:()=>celebrations.complete()
  });
  canvas.setAttribute('aria-label','A sky-blue refrigerator in a pink kitchen. Place your fifteen souvenirs in week order using the magnet buttons.');
  setState('fridge');fridgeGame.syncSound(musicOn);fridgeGame.show();
}
function restart() {
  fridgeGame?.reset();
  canvas.setAttribute('aria-label',planetCanvasLabel);
  celebrations.stop();leaveAirplane();resetCameraView();completionSoundPlayed=false;
  collected.clear();activeIndex=0;arrivedIndex=-1;travel=null;autoOpenArrival=false;
  countries.forEach(c=>{if(c.flag.userData.setRaised)c.flag.userData.setRaised(false);else c.flag.visible=false;});
  ui.ending.hidden=true;ui.arrival.hidden=true;ui['collection-modal'].hidden=true;confetti.visible=false;
  environment?.setWeek(1,true);
  dismissNavigation();resetPlayer();setState('explore');overview=false;updateHud();
  beginTravel(0);
}
function openCollection() {
  if(state==='travel'||state==='celebrate'||state==='fridge')return;
  ui['collection-grid'].replaceChildren();
  WEEKS.forEach((w,i)=>{
    const card=document.createElement('button');card.type='button';card.className='collection-card'+(collected.has(i)?' collected':' locked');
    card.disabled=!collected.has(i);card.setAttribute('aria-label',collected.has(i)?'Revisit Week '+w.week+': '+w.object:'Week '+w.week+', not yet collected');
    if(collected.has(i)){const img=document.createElement('img');img.src=w.image;img.alt=w.object;card.append(img);}
    else{const place=document.createElement('div');place.className='uncollected-stamp';place.textContent=String(w.week).padStart(2,'0');card.append(place);}
    const caption=document.createElement('span');caption.textContent='Week '+w.week;card.append(caption);
    const name=document.createElement('small');name.textContent=collected.has(i)?w.object:'Still to discover';card.append(name);
    card.addEventListener('click',()=>beginTravel(i));ui['collection-grid'].append(card);
  });
  $('collection-fridge-btn').hidden=collected.size!==15;
  ui['collection-modal'].hidden=false;ui['collection-close'].focus({preventScroll:true});
}
function bindControls() {
  ui.intro.addEventListener('click',startGame);
  ui['start-btn'].addEventListener('click',startGame);
  ui['travel-btn'].addEventListener('click',travelToActive);
  ui['next-btn'].addEventListener('click',nextWeek);
  ui['restart-btn'].addEventListener('click',restart);
  $('fridge-btn').addEventListener('click',openFridge);
  $('collection-fridge-btn').addEventListener('click',openFridge);
  ui['ending-close-btn'].addEventListener('click',()=>{ui.ending.hidden=true;confetti.visible=false;setState('explore');overview=true;});
  ui['collection-btn'].addEventListener('click',openCollection);
  ui['collection-close'].addEventListener('click',()=>{ui['collection-modal'].hidden=true;ui['collection-btn'].focus({preventScroll:true});});
  ui['music-btn'].addEventListener('click',toggleMusic);
  ui['fullscreen-btn'].addEventListener('click',()=>{
    if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
    else document.documentElement.requestFullscreen?.().catch(()=>showStatus('Fullscreen is unavailable in this view.'));
  });
  document.addEventListener('keydown',e=>{
    if(state==='fridge')return;
    if(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement)return;
    if(e.target.closest?.('[data-camera-action]')&&(e.key==='Enter'||e.code==='Space'))return;
    if(state==='intro'&&(e.key==='Enter'||e.code==='Space')){e.preventDefault();startGame();return;}
    if(state==='intro')return;
    const movement=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d','W','A','S','D'];
    if(movement.includes(e.key)){e.preventDefault();dismissNavigation();if(state==='arrival')stay();keys.add(e.key.toLowerCase());}
    if(e.code==='Space'){e.preventDefault();dismissNavigation();if(state==='explore'&&elapsed-hopStart>.7){hopStart=elapsed;jumpSound();}}
    if(e.key==='Enter'&&!e.repeat&&ui['collection-modal'].hidden&&(state==='explore'||state==='arrival')){e.preventDefault();dismissNavigation();if(state==='explore')travelToActive();else nextWeek();}
    if(e.key==='Escape'){ui['collection-modal'].hidden=true;if(state==='arrival')stay();if(state==='ending'){ui.ending.hidden=true;confetti.visible=false;setState('explore');}}
  });
  document.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur',()=>{keys.clear();flightAudio.stop();});
  document.querySelectorAll('[data-key]').forEach(button=>{
    const key=button.dataset.key;
    const release=e=>{e.preventDefault();keys.delete(key.toLowerCase());};
    button.addEventListener('pointerdown',e=>{e.preventDefault();dismissNavigation();button.setPointerCapture(e.pointerId);if(state==='arrival')stay();if(key==='Space'){if(state==='explore'){hopStart=elapsed;jumpSound();}}else keys.add(key.toLowerCase());});
    button.addEventListener('pointerup',release);button.addEventListener('pointercancel',release);
  });
  canvas.tabIndex=0;
  viewControls.zoomIn?.addEventListener('click',()=>adjustCameraZoom(1/1.18));
  viewControls.zoomOut?.addEventListener('click',()=>adjustCameraZoom(1.18));
  viewControls.reset?.addEventListener('click',()=>{if(cameraInputAvailable()){resetCameraView();dismissNavigation();}});
  canvas.addEventListener('pointerdown',e=>{
    if(!cameraInputAvailable()||(e.pointerType==='mouse'&&e.button!==0))return;
    canvas.focus({preventScroll:true});
    cameraPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    canvas.setPointerCapture(e.pointerId);
    if(cameraPointers.size===1)pointerStart={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};
    else{
      const [a,b]=[...cameraPointers.values()];pinchDistance=Math.hypot(a.x-b.x,a.y-b.y);
      if(pointerStart)pointerStart.moved=true;
    }
  });
  canvas.addEventListener('pointermove',e=>{
    if(!cameraInputAvailable()||!cameraPointers.has(e.pointerId)||!pointerStart)return;
    cameraPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(cameraPointers.size>1){
      const [a,b]=[...cameraPointers.values()],distance=Math.hypot(a.x-b.x,a.y-b.y);
      if(pinchDistance>8&&distance>8)adjustCameraZoom(clamp(pinchDistance/distance,.8,1.25));
      pinchDistance=distance;pointerStart.moved=true;return;
    }
    const dx=e.clientX-pointerStart.x,dy=e.clientY-pointerStart.y;
    if(Math.hypot(e.clientX-pointerStart.startX,e.clientY-pointerStart.startY)>4)pointerStart.moved=true;
    if(pointerStart.moved){enterManualCamera();orbitYaw-=dx*.005;orbitPitch=clamp(orbitPitch+dy*.004,-1.23,1.23);dismissNavigation();}
    pointerStart.x=e.clientX;pointerStart.y=e.clientY;
  });
  canvas.addEventListener('pointerup',e=>{
    if(!cameraPointers.has(e.pointerId))return;
    const moved=pointerStart?.moved||cameraPointers.size>1;cameraPointers.delete(e.pointerId);
    if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
    if(cameraPointers.size){const p=[...cameraPointers.values()][0];pointerStart={...p,startX:p.x,startY:p.y,moved:true};pinchDistance=0;return;}
    pointerStart=null;pinchDistance=0;
    if(!moved&&cameraInputAvailable()&&state==='explore') {
      const p=new THREE.Vector2(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),ray=new THREE.Raycaster();
      ray.setFromCamera(p,camera);
      const hit=ray.intersectObjects(rayTargets,false)[0];
      if(hit){const i=hit.object.userData.index;if(i===activeIndex||collected.has(i))beginTravel(i);else showStatus('Next stop: Week '+(activeIndex+1)+'.');}
    }
  });
  canvas.addEventListener('pointercancel',clearCameraPointers);
  window.addEventListener('blur',clearCameraPointers);
  canvas.addEventListener('wheel',e=>{
    if(!cameraInputAvailable()||document.activeElement?.matches('input,textarea,select,[contenteditable="true"]'))return;
    const unit=e.deltaMode===1?16:e.deltaMode===2?innerHeight:1;
    const dx=e.deltaX*unit,dy=e.deltaY*unit,delta=Math.abs(dx)>Math.abs(dy)?dx:dy;
    if(!delta)return;
    e.preventDefault();dismissNavigation();
    if(e.ctrlKey||e.shiftKey){adjustCameraZoom(Math.exp(clamp(delta,-180,180)*(e.ctrlKey?.008:.003)));return;}
    enterManualCamera();orbitYaw-=clamp(delta,-260,260)*.0028;
  }, {passive:false});
  window.addEventListener('resize',()=>{
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.setSize(innerWidth,innerHeight,false);
    fridgeGame?.resize(innerWidth,innerHeight);
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){keys.clear();music.pause();celebrations.stop();flightAudio.stop();}
    else if(audioStarted&&musicOn)music.play().catch(()=>{});
  });
}
function updatePlayer(dt) {
  let height=0,walking=false;
  if(state==='travel'&&travel) {
    const flight=travel,p=clamp((elapsed-flight.at)/flight.duration,0,1),t=flightEase(p);
    playerN.copy(slerpUnit(flight.start,flight.end,t));
    const flightAxis=new THREE.Vector3().crossVectors(flight.start,flight.end);
    if(flightAxis.lengthSq()>.000001)playerForward.crossVectors(flightAxis.normalize(),playerN).normalize();
    if(p>=1&&!flight.soundPlayed)arrive(flight.index);
    else if(elapsed>=flight.at) {
      const profile=flightProfile(p,flight.height);height=profile.height;
      const forward=playerForward.clone().projectOnPlane(playerN).normalize();
      if(forward.lengthSq()<.01)forward.copy(tangentBasis(playerN).north);
      const right=new THREE.Vector3().crossVectors(playerN,forward).normalize();
      const cleanForward=new THREE.Vector3().crossVectors(right,playerN).normalize();
      const baseQ=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,playerN,cleanForward));
      const arcSlope=Math.max(.12,(R+height)*flight.angle*flightSlope(p));
      const pitchTarget=p<=0||p>=1?0:-.24*Math.tanh(Math.atan2(profile.slope,arcSlope)/.24);
      const bankTarget=Math.sin(Math.PI*p)**2*Math.sin(Math.PI*2*p)*.13;
      const tiltBlend=1-Math.exp(-dt*20);
      flight.pitch=THREE.MathUtils.lerp(flight.pitch,pitchTarget,tiltBlend);
      flight.bank=THREE.MathUtils.lerp(flight.bank,bankTarget,tiltBlend);
      airplane.position.copy(playerN).multiplyScalar(R+.14+height);
      const poseQ=baseQ.clone()
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),flight.pitch))
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),flight.bank));
      if(!flight.soundPlayed)airplane.quaternion.copy(poseQ);
      else airplane.quaternion.slerp(poseQ,tiltBlend);
      if(!flight.soundPlayed){boardAirplane(flight);flightAudio.play(Math.max(.65,flight.duration*(1-p)));flight.soundPlayed=true;}
      updatePilotSeat(flight,p,baseQ);
      airplane.userData.animate?.(elapsed,true);
      traveler.userData.animate?.(elapsed,false,false,true);
      if(p>=1){arrive(flight.index);height=0;}
      else {
        const exiting=flightEase((p*flight.duration-(flight.duration-PILOT_TRANSITION))/PILOT_TRANSITION);
        shadowRoot.position.copy(playerN).multiplyScalar(R+.10);
        shadowRoot.quaternion.setFromUnitVectors(up,playerN);
        shadow.scale.setScalar(THREE.MathUtils.lerp(1.65+height*.18,1,exiting));
        shadow.material.opacity=THREE.MathUtils.lerp(.12/(1+height*1.2),.18,exiting);
        document.body.dataset.flightPhase=p<FLIGHT_TAKEOFF?'takeoff':p>1-FLIGHT_LANDING?'landing':'cruise';
        canvas.dataset.flightProgress=p.toFixed(2);
        lastMotion=false;
        return;
      }
    }
  } else if(state==='explore'&&ui['collection-modal'].hidden) {
    const horizontal=(keys.has('arrowright')||keys.has('d')?1:0)-(keys.has('arrowleft')||keys.has('a')?1:0);
    const vertical=(keys.has('arrowup')||keys.has('w')?1:0)-(keys.has('arrowdown')||keys.has('s')?1:0);
    if(horizontal||vertical) {
      const right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion).projectOnPlane(playerN).normalize();
      const north=new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion).projectOnPlane(playerN).normalize();
      const direction=right.multiplyScalar(horizontal).addScaledVector(north,vertical).normalize();
      playerN.addScaledVector(direction,dt*.40).normalize();playerForward.copy(direction);walking=true;
      if(activeIndex<15&&playerN.angleTo(destinations[activeIndex])<.15)beginTravel(activeIndex,true);
    }
    const p=(elapsed-hopStart)/.68;
    if(p>=0&&p<=1)height=Math.sin(p*Math.PI)*.53;
  }
  if(state==='celebrate'||state==='arrival') {
    playerForward.copy(camera.position).sub(playerN.clone().multiplyScalar(R)).projectOnPlane(playerN).normalize();
    if(state==='celebrate') {
      const t=elapsed-celebrateAt;height=Math.max(0,Math.sin(t*Math.PI*3))*.16*Math.max(0,1-t);
      if(t>.9&&flashUntil<celebrateAt){flashUntil=elapsed+.20;shutterSound();}
      if(t>1.3&&autoOpenArrival){autoOpenArrival=false;openArrival(arrivedIndex);}
    }
  }
  if(playerForward.lengthSq()<.01)playerForward.copy(tangentBasis(playerN).north);
  const forward=playerForward.clone().projectOnPlane(playerN).normalize();
  const right=new THREE.Vector3().crossVectors(playerN,forward).normalize();
  const cleanForward=new THREE.Vector3().crossVectors(right,playerN).normalize();
  const targetQ=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,playerN,cleanForward));
  traveler.quaternion.slerp(targetQ,1-Math.exp(-dt*12));
  traveler.position.copy(playerN).multiplyScalar(R+.14+height);
  const cheering=state==='celebrate'||state==='ending';
  const happy=cheering||state==='arrival';
  if(traveler.userData.animate)traveler.userData.animate(elapsed,walking,cheering,happy);
  shadowRoot.position.copy(playerN).multiplyScalar(R+.10);
  shadowRoot.quaternion.setFromUnitVectors(up,playerN);
  shadow.scale.setScalar(1+height*.23);shadow.material.opacity=.18/(1+height*1.5);
  lastMotion=walking;
}
function cameraInputAvailable() {
  return (state==='explore'||state==='arrival')&&ui['collection-modal'].hidden&&ui.ending.hidden;
}
function planetFitDistance() {
  const halfFov=THREE.MathUtils.degToRad(camera.fov/2);
  return Math.max(R/Math.sin(halfFov)*1.06,R/(Math.tan(halfFov)*camera.aspect*.84));
}
function orbitDistanceLimits() {
  return {min:R+2.8,max:Math.max(36,Math.min(70,planetFitDistance()*1.6))};
}
function clearCameraPointers() {
  for(const id of cameraPointers.keys())if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
  cameraPointers.clear();pointerStart=null;pinchDistance=0;
}
// Travel/arrival/reset hooks restore automatic framing without changing the
// journey state, souvenir card, traveler, or flight vehicle.
function resetCameraView() {
  manualCamera=false;overview=false;orbitYaw=0;orbitPitch=0;closeupZoom=1;cameraDistance=16.2;
  clearCameraPointers();
}
function enterManualCamera(keepDistance=false) {
  if(manualCamera)return;
  manualCamera=true;overview=true;orbitYaw=0;orbitPitch=0;
  orbitBaseDirection.copy(camera.position).normalize();
  orbitBaseUp.copy(camera.up).projectOnPlane(orbitBaseDirection);
  if(orbitBaseUp.lengthSq()<.01)orbitBaseUp.copy(tangentBasis(orbitBaseDirection).north);
  orbitBaseUp.normalize();orbitBaseRight.crossVectors(orbitBaseUp,orbitBaseDirection).normalize();
  const limits=orbitDistanceLimits();
  cameraDistance=clamp(keepDistance?camera.position.length():Math.max(camera.position.length(),planetFitDistance()),limits.min,limits.max);
}
function adjustCameraZoom(factor) {
  if(!cameraInputAvailable()||!Number.isFinite(factor)||factor<=0)return;
  dismissNavigation();
  if(state==='arrival'&&!manualCamera){closeupZoom=clamp(closeupZoom*factor,.68,2.4);return;}
  enterManualCamera(true);
  const limits=orbitDistanceLimits();cameraDistance=clamp(cameraDistance*factor,limits.min,limits.max);
}
function updateCamera(dt) {
  const step=clamp(Number.isFinite(dt)?dt:0,0,.25),flying=state==='travel';
  const damp=rate=>1-Math.exp(-step*rate);
  const directionTurn=(from,to,amount,preferredAxis)=>{
    const dot=clamp(from.dot(to),-1,1),rotation=new THREE.Quaternion();
    if(dot>1-1e-10||amount<=0)return rotation;
    const axis=new THREE.Vector3().crossVectors(from,to);
    if(axis.lengthSq()<1e-10){
      // Antipodal views have no unique shortest arc. The current up direction
      // chooses one consistently instead of letting tiny cross products flip it.
      axis.copy(preferredAxis).projectOnPlane(from);
      if(axis.lengthSq()<1e-10)axis.set(Math.abs(from.x)<.7?1:0,Math.abs(from.x)<.7?0:1,0).projectOnPlane(from);
    }
    return rotation.setFromAxisAngle(axis.normalize(),Math.acos(dot)*amount);
  };
  const blendUp=(current,target,axis,amount)=>{
    current.projectOnPlane(axis);
    if(current.lengthSq()<1e-10)current.copy(target).projectOnPlane(axis);
    if(current.lengthSq()<1e-10)current.set(Math.abs(axis.x)<.7?1:0,Math.abs(axis.x)<.7?0:1,0).projectOnPlane(axis);
    current.normalize();
    const aim=target.clone().projectOnPlane(axis);
    if(aim.lengthSq()<1e-10)return;
    aim.normalize();
    const sine=axis.dot(new THREE.Vector3().crossVectors(current,aim)),cosine=clamp(current.dot(aim),-1,1);
    const angle=Math.abs(sine)<1e-8&&cosine<0?Math.PI:Math.atan2(sine,cosine);
    current.applyAxisAngle(axis,angle*amount).normalize();
  };
  let desiredN=playerN.clone(),desiredNorth=tangentBasis(playerN).north;
  const manual=manualCamera&&(state==='explore'||state==='arrival');
  const closeup=(state==='celebrate'||state==='arrival')&&!manual;
  if(state==='ending'){
    desiredN.applyAxisAngle(up,(elapsed-celebrateAt)*.045);
    desiredNorth=tangentBasis(desiredN).north;
  }
  // Flight tracking rates scale with the 1.7x faster journey. Parallel transport
  // keeps the local camera frame continuous while crossing a pole or hemisphere.
  const followTurn=directionTurn(cameraN,desiredN,damp(flying?5.95:4),cameraNorth);
  cameraN.applyQuaternion(followTurn).normalize();
  cameraNorth.applyQuaternion(followTurn);
  blendUp(cameraNorth,desiredNorth,cameraN,damp(flying?5.1:3));
  const focus=new THREE.Vector3(),desiredUp=new THREE.Vector3();
  let desiredPos,closeupReferenceDistance=1;
  if(manual){
    const horizontal=orbitBaseDirection.clone().multiplyScalar(Math.cos(orbitYaw)).addScaledVector(orbitBaseRight,Math.sin(orbitYaw));
    const direction=horizontal.clone().multiplyScalar(Math.cos(orbitPitch)).addScaledVector(orbitBaseUp,Math.sin(orbitPitch)).normalize();
    desiredPos=direction.multiplyScalar(cameraDistance);
    desiredUp.copy(orbitBaseUp).multiplyScalar(Math.cos(orbitPitch)).addScaledVector(horizontal,-Math.sin(orbitPitch)).normalize();
  } else if(closeup) {
    // Zoom scales the existing arrival shot; rotating explicitly switches to
    // a planet-centered view, while the souvenir card stays open.
    const {east,north}=tangentBasis(playerN),portrait=innerWidth<801;
    const portraitHeight=Math.max(.80,(traveler.userData.height||1.13)*.66);
    focus.copy(playerN).multiplyScalar(R+portraitHeight).addScaledVector(east,portrait?.75:.95);
    const offset=playerN.clone().multiplyScalar(portrait?2.25:1.85).addScaledVector(north,portrait?-6.5:-5.1).addScaledVector(east,portrait?0:-1.8);
    closeupReferenceDistance=offset.length();
    desiredPos=focus.clone().addScaledVector(offset,closeupZoom);desiredUp.copy(playerN);
  } else {
    const dir=cameraN.clone().multiplyScalar(.86).addScaledVector(cameraNorth,-.48).normalize();
    const baseDistance=state==='travel'?20:overview?17.8:16.2;
    desiredPos=dir.multiplyScalar(Math.max(baseDistance,planetFitDistance()));desiredUp.copy(cameraNorth);
  }
  const blend=damp(flying?8.16:manual?6:closeup?4.4:4.8);
  const safeRadius=R+1.65;
  const targetRadius=Math.max(safeRadius,desiredPos.length());
  const targetDirection=desiredPos.clone().normalize();
  if(!cameraReady) {
    camera.position.copy(targetDirection).multiplyScalar(targetRadius);cameraFocus.copy(focus);cameraUp.copy(desiredUp);cameraReady=true;
    blendUp(cameraUp,desiredUp,camera.position.clone().sub(cameraFocus).normalize(),1);
  } else {
    const previousView=camera.position.clone().sub(cameraFocus).normalize();
    const radius=Math.max(safeRadius,camera.position.length());
    const direction=camera.position.lengthSq()>1e-10?camera.position.clone().normalize():targetDirection.clone();
    direction.applyQuaternion(directionTurn(direction,targetDirection,blend,cameraUp)).normalize();
    // Interpolate radius separately: every point stays outside the planet even
    // when manual orbit and the departure view are on opposite sides.
    camera.position.copy(direction).multiplyScalar(THREE.MathUtils.lerp(radius,targetRadius,blend));
    cameraFocus.lerp(focus,blend);
    const view=camera.position.clone().sub(cameraFocus).normalize();
    cameraUp.applyQuaternion(directionTurn(previousView,view,1,cameraUp));
    blendUp(cameraUp,desiredUp,view,damp(flying?7:manual?6:closeup?4.4:4.8));
  }
  camera.up.copy(cameraUp);camera.lookAt(cameraFocus);

  const mode=manual?'manual-orbit':closeup?'front-closeup':state==='travel'?'travel-wide':'planet';
  const distance=camera.position.distanceTo(cameraFocus),actualDirection=camera.position.clone().normalize();
  const actualYaw=manual?Math.atan2(actualDirection.dot(orbitBaseRight),actualDirection.dot(orbitBaseDirection)):0;
  const actualPitch=manual?Math.asin(clamp(actualDirection.dot(orbitBaseUp),-1,1)):0;
  const magnification=closeup?closeupReferenceDistance/Math.max(.01,distance):Math.max(16.2,planetFitDistance())/Math.max(.01,camera.position.length());
  canvas.dataset.cameraMode=mode;document.body.dataset.cameraMode=mode;
  canvas.dataset.orbit=actualYaw.toFixed(3)+','+actualPitch.toFixed(3);
  canvas.dataset.zoom=magnification.toFixed(3);canvas.dataset.cameraDistance=distance.toFixed(3);
  canvas.dataset.shot=closeup?'front-closeup':state==='travel'?'travel-wide':'planet';
  const enabled=cameraInputAvailable(),limits=orbitDistanceLimits();
  if(viewControls.zoomIn)viewControls.zoomIn.disabled=!enabled||(closeup?closeupZoom<=.6801:manual&&cameraDistance<=limits.min+.01);
  if(viewControls.zoomOut)viewControls.zoomOut.disabled=!enabled||(closeup?closeupZoom>=2.3999:manual&&cameraDistance>=limits.max-.01);
  if(viewControls.reset)viewControls.reset.disabled=!enabled;
}
const lightTarget=new THREE.Vector3(),viewLight=new THREE.Vector3(),lightRight=new THREE.Vector3(),lightUp=new THREE.Vector3();
const cloudFacing=new THREE.Quaternion(),cloudTilt=new THREE.Quaternion(),cloudAngles=new THREE.Euler();
function updateLighting() {
  // Keep the key on the viewer's side, including after circling the planet.
  // A broad, neutral fill prevents the hat and fringe from hiding the eyes.
  lightTarget.set(0,traveler.userData.faceHeight||.90,0);
  traveler.localToWorld(lightTarget);
  viewLight.copy(camera.position).sub(lightTarget).normalize();
  lightRight.set(1,0,0).applyQuaternion(camera.quaternion);
  lightUp.set(0,1,0).applyQuaternion(camera.quaternion);
  sun.target.position.copy(lightTarget);
  sun.position.copy(lightTarget).addScaledVector(viewLight,10).addScaledVector(lightUp,4.5).addScaledVector(lightRight,-4);
  fill.target.position.copy(lightTarget);
  fill.position.copy(lightTarget).addScaledVector(viewLight,8).addScaledVector(lightRight,5).addScaledVector(lightUp,1.0);
  hemisphere.position.copy(playerN);
}
function frame() {
  const wallDelta=clock.getDelta(),dt=Math.min(wallDelta,.10);elapsed+=wallDelta;
  if(state==='fridge'&&fridgeGame){
    fridgeGame.update(dt,elapsed);renderer.render(fridgeGame.scene,fridgeGame.camera);
    requestAnimationFrame(frame);return;
  }
  updatePlayer(dt);updateCamera(Math.min(wallDelta,.25));
  environment?.update(Math.min(wallDelta,1),elapsed);
  updateLighting();
  countries.forEach((c,i)=>{
    if(c.ring.visible){c.ring.material.opacity=.38+Math.sin(elapsed*3.3)*.19;c.ring.scale.setScalar(1+Math.sin(elapsed*2.8)*.025);}
    if(c.flag.userData.animate)c.flag.userData.animate(elapsed);
    c.flag.scale.y=.8*ease(clamp((elapsed-c.raisedAt)/.55,0,1));
    if(c.landmark.userData.animate)c.landmark.userData.animate(elapsed);
  });
  clouds.rotation.y=Math.sin(elapsed*.035)*.13;
  cloudFacing.copy(clouds.quaternion).invert().multiply(camera.quaternion);
  clouds.children.forEach((cloud,i)=>{
    cloudAngles.set(.08*Math.sin(i*1.3),.18*Math.sin(elapsed*.06+i*1.6),.035*Math.sin(i*1.7));
    cloud.quaternion.copy(cloudFacing).multiply(cloudTilt.setFromEuler(cloudAngles));
  });
  ui['camera-flash'].classList.toggle('active',elapsed<flashUntil);
  if(elapsed>=statusUntil&&state!=='travel')ui['travel-status'].hidden=true;
  if(state==='ending')confetti.children.forEach((m,i)=>{
    const s=m.userData.seed,a=elapsed*.18+s;
    m.position.set(Math.sin(a)*6,Math.cos(a*.7+s)*4,Math.cos(a)*6);
    m.rotation.set(elapsed+s,elapsed*.6+s,elapsed*.3+s);
  });
  renderer.render(scene,camera);requestAnimationFrame(frame);
}
async function init() {
  ui['start-btn'].disabled=true;
  if(ui['loading-status']){ui['loading-status'].hidden=false;ui['loading-status'].textContent='Packing fifteen little souvenirs…';}
  if(document.fonts)await Promise.allSettled([document.fonts.load('700 52px "Fredoka"'),document.fonts.load('400 52px "Lilita One"')]);
  const loader=new THREE.TextureLoader();
  const textures=await Promise.all(WEEKS.map(w=>new Promise(resolve=>loader.load(w.image,t=>{t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());resolve(t);},undefined,()=>resolve(null)))));
  magnetTextures=textures;
  textures.forEach((texture,i)=>countries.push(buildCountry(i,texture)));
  buildRoutes();
  environment=createEnvironment({scene,renderer,seaMat,cloudMat,halo,sun,fill,hemisphere,routeMaterial:dotMat});
  environment.setWeek(1,true);
  resetPlayer();updateHud();bindControls();updateMusicButton();
  if(ui['loading-status'])ui['loading-status'].hidden=true;
  ui['start-btn'].disabled=false;
  document.body.dataset.ready='true';
  frame();
}
init().catch(error=>{
  console.error(error);
  if(ui['loading-status']){ui['loading-status'].hidden=false;ui['loading-status'].textContent='The world could not finish loading. Please refresh to try again.';}
});

