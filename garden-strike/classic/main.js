import {createRun, tick, readRecords, record, RECORD_KEY, STAGES, PLANTS, stars, levelFraction, UPGRADES} from './simulation.js'
import {createView} from './render.js'
import {wake, sound, toggle} from './audio.js'

const $=id=>document.getElementById(id)
const modal=$('modal')
const start=$('start'),field=$('field'),lobby=$('lobby')
const heroButtons=[...document.querySelectorAll('[data-plant]')]
const skill=$('skill')
let stage=1,plant='pea',run,view,loading=false,paused=false,ending=0,records={},storageBlocked=false
let last=0,remain=0,noticeUntil=0,anim,muted=false
const keys=new Set()
let target,skillRequested=false,drag,pauseAfterLoad=false
try{records=readRecords(localStorage.getItem(RECORD_KEY))}catch{storageBlocked=true}

function label(id,text){
  const node=$(id)
  if(node.textContent!==text)node.textContent=text
}
const fmt=n=>n.toLocaleString('en-US')
const stageText=n=>'0'+n+'　'+STAGES[n-1].name
const rating=n=>'★'.repeat(n)+'☆'.repeat(3-n)
function selectStage(n){
  stage=(n+STAGES.length-1)%STAGES.length+1
  label('stageName',stageText(stage))
  const best=records[stage]
  label('rating',rating(best?.stars??0))
  label('best',best?'最佳战绩  '+fmt(best.score)+' 分　·　'+rating(best.stars):STAGES[stage-1].intro)
}
function choose(p){
  plant=p
  heroButtons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.plant===p)))
}
selectStage(1)
function clickEffect(){wake();sound('choose')}
heroButtons.forEach(b=>b.onclick=()=>{clickEffect();choose(b.dataset.plant)})
$('prev').onclick=()=>{clickEffect();selectStage(stage-1)}
$('nextStage').onclick=()=>{clickEffect();selectStage(stage+1)}
if(!document.fullscreenEnabled)$('full').hidden=true
$('full').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }catch{label('best','当前浏览器不支持全屏')}
}
function mute(){
  muted=toggle()
  const btn=document.querySelector('.sound')
  btn.querySelector('use').setAttribute('href',muted?'#silent':'#speaker')
  btn.setAttribute('aria-label',muted?'开启音效':'关闭音效')
  if(!muted)sound('choose')
}
document.querySelector('.sound').onclick=mute

function panel(title,lines,actions,cancel){
  label('headline',title)
  $('summary').replaceChildren(...lines.map((text,i)=>{
    const p=document.createElement(i===0?'strong':'p');p.textContent=text;return p
  }))
  $('actions').replaceChildren(...actions.map(([name,fn],i)=>{
    const b=document.createElement('button')
    b.textContent=name;b.className=i?'plate':'gold'
    b.onclick=()=>{modal.close();fn()}
    return b
  }))
  modal.oncancel=e=>{e.preventDefault();modal.close();cancel()}
  modal.showModal()
}
$('help').onclick=()=>{
  clickEffect()
  panel('飞行手册',['左右移动 · 自动攻击','按 A / D、方向键，或在草地上左右拖动。','飞入其中一扇门，本局获得对应强化。避开红色冲撞区和紫色孢子。','能量蓄满后，按空格或点右下角释放大招。','击败园丁获得一星，剩余耐久至少一半、击败足够多的僵尸各加一星。'],[['知道了',()=>start.focus()]],()=>start.focus())
}
function resetControls(){
  keys.clear();target=undefined;skillRequested=false;drag=null
}
function home(){
  cancelAnimationFrame(anim)
  resetControls()
  run=null;paused=false;ending=0
  lobby.hidden=false;field.hidden=true
  selectStage(stage)
}
function resume(){
  paused=false;last=performance.now()
  anim=requestAnimationFrame(frame)
}
function pause(){
  if(!run||paused||ending||loading)return
  paused=true
  cancelAnimationFrame(anim)
  resetControls()
  const perks=Object.keys(run.buffs).filter(key=>run.buffs[key]).map(key=>UPGRADES[key])
  panel('暂时休整',[stageText(stage),PLANTS[plant].name+'　·　击败 '+run.kills+' / '+STAGES[stage-1].goal+' 只',perks.length?'本局强化　'+perks.join('  ·  '):'左右移动穿过强化门', '空格释放大招　·　Esc 暂停'],[['继续战斗',resume],['重新开始',launch],['返回大厅',home],[muted?'开启音效':'关闭音效',()=>{mute();paused=false;pause()}]],resume)
}
$('pause').onclick=pause
function report(){
  const win=run.status==='won'
  records=record(records,run)
  try{localStorage.setItem(RECORD_KEY,JSON.stringify(records))}catch{storageBlocked=true}
  const score=stars(run)
  const lines=[
    rating(score)+'　'+fmt(run.score)+' 分',
    '耐久 '+run.hp+' / 100　·　击败 '+run.kills+' / '+STAGES[stage-1].goal+' 只',
    '最高连击 '+run.bestCombo+'　·　阳光 +'+run.sun,
    win?(score===3?'完美守卫，三星达成！':'额外星星要求耐久至少 50、击败数达标。'):'躲开地面预警，技能充满时可以短暂免伤。'
  ]
  if(storageBlocked)lines.push('浏览器未允许保存本机纪录。')
  const actions=[['再来一局',launch],['返回大厅',home]]
  if(win&&stage<3)actions.unshift(['下一关',()=>{selectStage(stage+1);launch()}])
  panel(win?'守卫成功':'突击队撤退',lines,actions,home)
}
function setMeter(id,fraction){
  $(id).style.width=Math.min(100,fraction*100)+'%'
}
function status(){
  const r=run,b=r.boss
  label('health',r.hp+' / 100')
  label('suns',fmt(r.sun))
  label('combo',r.combo>1?r.combo+' 连击':'')
  label('shield',r.shield?'藤盾 +'+r.shield:'')
  label('routeLabel',b?'巨型园丁　'+Math.ceil(100*b.hp/b.max)+'%':stageText(stage))
  $('mission').classList.toggle('boss',!!b)
  setMeter('progress',b?b.hp/b.max:r.time/STAGES[stage-1].seconds)
  setMeter('hpBar',r.hp/100)
  label('gun','Lv.'+r.level+'　'+PLANTS[plant].levels[r.level-1])
  setMeter('xp',levelFraction(r))
  label('elements',[r.buffs.ice?'冰霜':'',r.buffs.fire?'烈焰':'',r.buffs.shock?'闪电':''].filter(Boolean).join(' · '))
  skill.classList.toggle('ready',r.energy>=100)
  skill.style.setProperty('--charge',r.energy+'%')
  skill.querySelector('b').textContent=r.energy>=100?'释放':Math.floor(r.energy)+'%'
  $('hurt').style.opacity=String(r.hit*1.8)
  if(r.time>noticeUntil)label('toast','')
  const danger=r.hazards.find(q=>q.delay>0 && Math.abs(q.x-r.x)<q.width*.5)
  const g=r.gate
  let tip=''
  if(danger)tip=danger.x>0?'◀ 向左闪避':'向右闪避 ▶'
  else if(g)tip=(r.x<=0?'◀ 左侧  ':'右侧 ▶  ')+UPGRADES[r.x<=0?g.left:g.right]
  else if(r.time<3.8)tip='左右拖动或按 ← → 移动'
  else if(r.energy>=100&&r.time<45)tip='大招就绪 · 按空格或点右下角'
  label('tip',tip)
  $('tip').classList.toggle('danger',!!danger)
}
function requestSkill(){
  if(!run||paused||ending)return
  if(run.energy>=100)skillRequested=true
  else{noticeUntil=run.time+1;label('toast','能量积蓄中　'+Math.floor(run.energy)+'%')}
}
skill.onclick=requestSkill
function frame(now){
  if(!run||paused||loading)return
  const dt=Math.min(.15,Math.max(0,(now-last)/1000));last=now
  if(ending){
    ending-=dt
    view.render(run,dt)
    if(ending<=0){ending=0;report();return}
  } else {
    remain+=dt
    const axis=Number(keys.has('ArrowRight')||keys.has('KeyD'))-Number(keys.has('ArrowLeft')||keys.has('KeyA'))
    while(remain>=1/60 && run.status==='playing'){
      tick(run,{target,axis,skill:skillRequested},1/60)
      skillRequested=false
      for(const e of run.events){
        view.event(e)
        sound(e.type,e.cab)
        if(e.text){
          label('toast',e.text)
          noticeUntil=run.time+1.75
        }
      }
      remain-=1/60
    }
    status()
    view.render(run,dt)
    if(run.status!=='playing'){
      ending=1
      sound(run.status)
      resetControls()
    }
  }
  anim=requestAnimationFrame(frame)
}
async function launch(){
  if(loading)return
  loading=true
  pauseAfterLoad=false
  cancelAnimationFrame(anim)
  resetControls()
  clickEffect()
  start.disabled=true
  start.querySelector('span').textContent='正在起飞…'
  lobby.inert=true
  try{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    view??=createView($('gameView'),$('effects'))
    await view.ready
    run=createRun(plant,stage)
    ending=remain=noticeUntil=0
    label('toast','')
    label('pilot',PLANTS[plant].name)
    document.querySelector('.portrait').src=skill.querySelector('img').src='./assets/'+plant+'.svg'
    skill.querySelector('small').textContent=PLANTS[plant].skill
    skill.setAttribute('aria-label','释放'+PLANTS[plant].skill)
    lobby.hidden=true
    field.hidden=false
    view.resize()
    status()
    view.render(run,0)
    paused=false
  }catch(error){
    console.error(error)
    view=null
    home()
    panel('未能进入战场',['请检查图形加速','请使用支持 WebGL 的浏览器，确认游戏资源加载完整。'],[['返回大厅',home]],home)
  }finally{
    loading=false;start.disabled=false;lobby.inert=false
    start.querySelector('span').textContent='开始出击'
  }
  if(run){
    if(pauseAfterLoad||document.hidden)pause()
    else resume()
  }
}
start.onclick=launch
document.addEventListener('keydown',e=>{
  if(modal.open||loading||!run||ending)return
  if(['ArrowLeft','ArrowRight','KeyA','KeyD'].includes(e.code)){
    e.preventDefault();keys.add(e.code);target=undefined
  }
  if(['Space','Escape','KeyP'].includes(e.code)){
    e.preventDefault()
    if(!e.repeat)e.code==='Space'?requestSkill():pause()
  }
})
document.addEventListener('keyup',e=>keys.delete(e.code))
field.addEventListener('pointerdown',e=>{
  if(!run||paused||ending||drag||e.target.closest('button'))return
  field.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,x:e.clientX,origin:run.x}
  target=run.x
})
field.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return
  const width=Math.min(field.clientWidth*.79,field.clientHeight*1.25)
  target=drag.origin+(e.clientX-drag.x)*15/width
})
function drop(e){
  if(drag?.id===e.pointerId)drag=null
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])field.addEventListener(type,drop)
function onHide(){
  if(loading)pauseAfterLoad=true
  else if(run&&!modal.open)pause()
}
window.addEventListener('blur',onHide)
document.addEventListener('visibilitychange',()=>{if(document.hidden)onHide()})
