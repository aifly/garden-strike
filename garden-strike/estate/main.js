import {createRun, tick, pick} from './sim.js?v=3'
import {createHUD} from './hud.js?v=3'
import {createView} from './view.js?v=3'
import {controls} from './input.js?v=3'
import {wake, sound, toggle} from '../audio.js'

const canvas=document.getElementById('scene')
const bestKey='garden-strike.estate.trial-best.v1'
let mode='lobby',hiddenDuringLoad=false,run,view,last,frameId,remaining=0
const hud=createHUD({start,choose,pause,resume,restart,home,mute:toggle})
const input=controls(canvas,{
  playing:()=>mode==='playing',choosing:()=>mode==='choice',paused:()=>mode==='paused',
  acceptLock:()=>mode==='playing'||mode==='loading'||mode==='map',
  mapOpen:()=>mode==='map',toggleMap,pause,resume,choose
})
function toggleMap(){
  const open=mode==='playing'
  document.getElementById('hud').hidden=open
  if(open){
    cancelAnimationFrame(frameId)
    mode='map'
    view.map(run)
  }else play()
}

function setMode(next){
  mode=next
  if(next!=='playing'){
    cancelAnimationFrame(frameId)
    input.leave(next==='choice')
  }
}
function home(){
  setMode('lobby')
  run=null
  hud.lobby()
}
function pause(){
  if(mode==='loading'){hiddenDuringLoad=true;return}
  if(mode==='map'){
    document.getElementById('hud').hidden=false
    mode='playing'
    view.draw(run,input.read(0),0)
  }
  if(mode!=='playing')return
  setMode('paused')
  hud.pause(run)
}
function play(){
  hud.battle()
  mode='playing'
  const c=input.read(0)
  view.resize()
  view.prepare(run,c,0)
  view.draw(run,c,0)
  hud.update(run,input.locked())
  last=performance.now()
  remaining=0
  frameId=requestAnimationFrame(frame)
}
function resume(){
  if(mode!=='paused')return
  input.lock()
  play()
}
function restart(){start(run.plant)}
function choose(index){
  if(mode!=='choice')return
  const selected=run.choices[index]
  if(!pick(run,index))return
  input.lock()
  sound('upgrade')
  play()
  hud.toast('已获得 · '+selected.name)
}
function end(){
  setMode('end')
  sound(run.status)
  let best=run.score
  try{
    const oldScore=Number(localStorage.getItem(bestKey))
    if(Number.isSafeInteger(oldScore)&&oldScore>best)best=oldScore
    localStorage.setItem(bestKey,String(best))
  }catch{/* The run is still playable without storage. */}
  hud.end(run,best)
}
function events(){
  for(const e of run.events){
    if(e.type==='hit')hud.hit(e.headshot)
    if(e.type==='hurt'){
      document.getElementById('hurt').animate([{opacity:.78},{opacity:0}],{duration:320})
    }
    if(e.type==='tactical-mode')hud.toast(e.mode==='mine'?'已选择 · 土豆地雷':e.mode==='wall'?'已选择 · 坚果墙':'已恢复主武器')
    if(e.text)hud.toast(e.text)
    sound(e.type,e.cab)
    view.event(e)
  }
}
function frame(now){
  if(mode!=='playing')return
  const dt=Math.min(.15,Math.max(0,(now-last)/1000))
  last=now
  remaining+=dt
  const c=input.read(dt)
  c.aimPoint=view.prepare(run,c,dt)
  while(remaining>=1/60 && run.status==='playing'){
    tick(run,c)
    events()
    remaining-=1/60
    input.consume()
    c.reload=c.skill=c.interact=c.secondary=c.tacticalCycle=c.tacticalPlace=c.dodge=false
    c.fire=input.read(0).fire
  }
  view.draw(run,c,dt)
  hud.update(run,input.locked())
  if(run.status==='choice'){
    setMode('choice')
    hud.choice(run)
  }else if(run.status!=='playing')end()
  else frameId=requestAnimationFrame(frame)
}

async function start(plant){
  if(mode==='loading'||mode==='playing')return
  hiddenDuringLoad=false
  mode='loading'
  hud.loading()
  wake();sound('choose')
  input.start()
  try{
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    view??=createView(canvas,document.getElementById('effects'))
    await view.ready
    run=createRun(plant)
    run.pitch=-.065
    play()
    if(hiddenDuringLoad||document.hidden)pause()
  }catch(err){
    console.error(err)
    setMode('lobby');view=null
    hud.error('无法载入庄园，请确认浏览器支持 WebGL 并重新加载页面。')
  }
}
window.addEventListener('resize',()=>{
  if(!run||!view||mode==='loading')return
  view.resize()
  if(mode==='map'){view.map(run);return}
  view.draw(run,input.read(0),0)
})
window.addEventListener('blur',pause)
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
hud.lobby()
