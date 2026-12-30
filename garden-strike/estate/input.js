import {moveVector} from './camera.js'
const codes=new Set(['KeyW','KeyA','KeyS','KeyD','KeyF','KeyQ','KeyE','KeyR','KeyC','KeyV','KeyP','ShiftLeft','ShiftRight','Space','Escape','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'])
const limit=n=>Math.max(-1.04,Math.min(.93,n))

// Continuous input (movement, aim, held fire) is distinct from commands that must
// run exactly once, even if several simulation steps are processed in one frame.
export function controls(canvas,actions){
  const down=new Set(),once=new Set()
  let yaw=0,pitch=-.065,primary=false,aim=false,hasLock=false,pending=false
  const locked=()=>document.pointerLockElement===canvas
  function lock(){
    if(locked()||pending||!canvas.requestPointerLock)return
    pending=true
    try{
      const p=canvas.requestPointerLock()
      p?.catch(()=>{pending=false})
    }catch{pending=false}
  }
  function reset(){
    primary=aim=false
    down.clear();once.clear()
  }
  function leave(preserveKeys=false){
    if(preserveKeys){
      primary=aim=false
      once.clear()
    }else reset()
    hasLock=false
    if(locked())document.exitPointerLock()
  }
  window.addEventListener('blur',reset)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()})
  document.addEventListener('pointerlockerror',()=>{pending=false})
  document.addEventListener('pointerlockchange',()=>{
    pending=false
    if(locked()){
      if(!actions.acceptLock()){leave();return}
      hasLock=true
    }else if(hasLock){
      hasLock=false
      actions.pause()
    }
  })
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.addEventListener('mousedown',e=>{
    if(!actions.playing())return
    e.preventDefault()
    lock()
    if(e.button===0){primary=true;once.add('KeyF')}
    if(e.button===2)aim=true
  })
  window.addEventListener('mouseup',e=>{
    if(e.button===0)primary=false
    if(e.button===2)aim=false
  })
  window.addEventListener('mousemove',e=>{
    if(!actions.playing() || !(locked()||e.buttons))return
    const sensitivity=aim?.00145:.00245
    yaw+=e.movementX*sensitivity
    pitch=limit(pitch-e.movementY*sensitivity)
  })
  document.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return
    if(!e.repeat && e.code==='KeyM' && (actions.playing()||actions.mapOpen())){
      e.preventDefault();once.clear();actions.toggleMap();return
    }
    if(actions.mapOpen() && (e.code==='KeyP'||e.code==='Escape')){
      e.preventDefault();actions.pause();return
    }
    if(actions.choosing() && /^Digit[123]$/.test(e.code)&&!e.repeat){
      e.preventDefault();actions.choose(Number(e.code.slice(-1))-1);return
    }
    if(actions.paused() && e.code==='KeyP' && !e.repeat){
      e.preventDefault();actions.resume();return
    }
    if(!actions.playing()||!codes.has(e.code))return
    e.preventDefault()
    if(e.repeat)return
    if(e.code==='Escape'||e.code==='KeyP'){actions.pause();return}
    down.add(e.code);once.add(e.code)
  })
  document.addEventListener('keyup',e=>down.delete(e.code))
  const is=k=>Number(down.has(k))
  function read(dt){
    yaw+=(is('ArrowRight')-is('ArrowLeft'))*dt*1.96
    pitch=limit(pitch+(is('ArrowUp')-is('ArrowDown'))*dt*1.15)
    const right=is('KeyD')-is('KeyA')
    return {
      ...moveVector(right,is('KeyW')-is('KeyS'),yaw),right,yaw,pitch,
      sprint:down.has('ShiftLeft')||down.has('ShiftRight'),aim,
      fire:primary||down.has('KeyF')||once.has('KeyF'),reload:once.has('KeyR'),
      interact:once.has('KeyE'),secondary:once.has('KeyC'),tacticalCycle:once.has('KeyV'),
      tacticalPlace:once.has('KeyF'),dodge:once.has('Space'),skill:once.has('KeyQ')
    }
  }
  return {locked,lock,leave,read,consume:()=>once.clear(),start(){
    reset();yaw=0;pitch=-.065
    lock()
  }}
}
