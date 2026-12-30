import { BEDS, CABIN, FOUNTAIN, GLASS, HEDGES, RAMPS, TERRACE, TREES } from './map.js'
import { PATHS } from './paths.js'
import { cards } from './sim.js?v=5'

const $ = id => document.getElementById(id)
const names = {pea:'豌豆飞梭', cabbage:'卷心菜重炮', vine:'藤蔓捕手'}
const tacticalNames = {weapon:'战术槽', wall:'坚果墙'}
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const percent = value => Math.round(clamp(value,0,1)*1000)/10 + '%'
const format = value => value.toLocaleString('zh-CN')

function label(id, text) {
  const el = $(id)
  if (el.textContent !== text) el.textContent = text
}

function meter(id, value) {
  const el = $(id), width = percent(value)
  if (el.style.width !== width) el.style.width = width
}

const routeLabels = ['南门草坪','花坛小径','喷泉广场','温室前廊','BOSS庭院']

function updateLevelRoute(run) {
  const levelMode=!!(run.levelMode||run.mode==='level'||run.progressMode==='level')
  $('mission').hidden=levelMode
  $('levelRoute').hidden=!levelMode
  if(!levelMode){
    $('levelCheckpoint').hidden=true
    $('levelBoss').hidden=true
    return
  }
  // The simulation keeps `segment` zero-based for gates and exposes
  // `levelSegment` as a one-based display value for saves and telemetry.
  const raw=run.segment ?? run.segmentIndex ?? ((run.levelSegment??1)-1)
  const segment=Math.max(0,Math.min(routeLabels.length-1,Number(raw)||0))
  for(const node of document.querySelectorAll('[data-route-node]')){
    const index=Number(node.dataset.routeNode)
    node.classList.toggle('complete',index<segment)
    node.classList.toggle('current',index===segment)
    node.classList.toggle('locked',index>segment)
  }
  const rawObjective=run.levelObjective ?? run.objectiveLabel ?? run.mission ?? ''
  const objective=typeof rawObjective==='object'
    ? (rawObjective.label ?? rawObjective.text ?? rawObjective.name ?? '')
    : String(rawObjective)
  const remaining=run.levelKillsRemaining ?? run.killsRemaining
  const suffix=Number.isFinite(remaining)?' · 还需击败 '+Math.max(0,Math.ceil(remaining))+' 只':''
  label('levelRouteOrder',objective+suffix)
  const checkpoint=run.checkpointLabel ?? run.checkpoint
  $('levelCheckpoint').hidden=!checkpoint
  if(checkpoint)label('levelCheckpoint',checkpoint)
  const boss=run.levelBoss||run.boss||run.mobs?.find(m=>m.type==='boss')
  const bossHp=Number(boss?.hp),bossMax=Number(boss?.max??boss?.maxHp)
  const bossVisible=!!(run.bossActive||run.levelBossActive||run.bossSpawned||boss?.active)
  $('levelBoss').hidden=!bossVisible
  if(bossVisible){
    label('levelBossName',boss?.name||'巨型园丁僵尸')
    meter('levelBossHealth',Number.isFinite(bossHp)&&bossMax>0?bossHp/bossMax:1)
  }
}

function dot(ctx, x, y, r, color) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x,y,r,0,Math.PI*2)
  ctx.fill()
}

// Paint the fixed, north-up terrain once at eight pixels per metre. The live
// map below samples this texture in world coordinates as the player moves.
function terrain() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')
  ctx.setTransform(8,0,0,8,512,512)
  let seed = 132
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const rect = (x,z,w,d,color) => {
    ctx.fillStyle = color
    ctx.fillRect(x,z,w,d)
  }
  rect(-64,-64,128,128,'#144023')
  // A canopy outside the perimeter keeps the garden wall legible near edges.
  for (let i=0; i<1300; i++) {
    const x=rand()*128-64, z=rand()*128-64
    if (Math.max(Math.abs(x),Math.abs(z))<50) continue
    dot(ctx,x,z,2.5,'#152b12')
    dot(ctx,x-.35,z-.46,2.2,i%3?'#386218':'#486e17')
    dot(ctx,x-.65,z-1.3,1.25,i%3?'#5f8e20':'#7e9126')
  }
  rect(-51,-51,102,102,'#e3c891')
  rect(-49,-49,98,98,'#748831')
  for (let i=0; i<2800; i++) {
    dot(ctx,rand()*96-48,rand()*96-48,.2+rand()*1.2,rand()>.5?'#153a0914':'#fbf75b17')
  }
  ctx.lineJoin = ctx.lineCap = 'round'
  for (const path of PATHS) {
    ctx.beginPath()
    ctx.moveTo(...path[0])
    for (let i=1; i<path.length-1; i++) {
      const [x,z] = path[i], [a,b] = path[i+1]
      ctx.quadraticCurveTo(x,z,(x+a)/2,(z+b)/2)
    }
    ctx.lineTo(...path.at(-1))
    for (const [width,color] of [[2.95,'#627326'],[2.45,'#d9bc82'],[1.85,'#ecd098']]) {
      ctx.lineWidth = width
      ctx.strokeStyle = color
      ctx.stroke()
    }
  }
  for (const {x1,x2,z1,z2} of [TERRACE,...RAMPS]) {
    rect(x1-.5,z1-.5,x2-x1+1,z2-z1+1,'#816340')
    rect(x1,z1,x2-x1,z2-z1,'#fff2c0')
    rect(x1+.7,z1+.7,x2-x1-1.4,z2-z1-1.4,'#d7b384')
    for (let z=z1+1; z<z2; z++) rect(x1+.7,z,x2-x1-1.4,.2,'#c09668')
  }
  for (const {x1,x2,z1,z2} of HEDGES) {
    rect(x1-.35,z1-.35,x2-x1+.7,z2-z1+.7,'#153c16')
    rect(x1,z1,x2-x1,z2-z1,'#48801c')
    rect(x1,z1,x2-x1,.36,'#adcc37')
  }
  for (const {x,z,w,d} of [GLASS,CABIN]) {
    const glass = x===GLASS.x
    rect(x-w/2-.7,z-d/2-.7,w+1.4,d+1.4,'#704b2a')
    rect(x-w/2,z-d/2,w,d,glass?'#55bab1':'#d47038')
    rect(x-w/2,z,w,d/2,glass?'#217877':'#944525')
    for (let i=.5; i<w; i+=2.4) rect(x-w/2+i,z-d/2,.32,d,'#ffe398')
    rect(x-w/2,z-.22,w,.44,'#ffecab')
    if (glass) {
      dot(ctx,x,z,5,'#ffecab')
      dot(ctx,x,z,4.5,'#277d80')
      dot(ctx,x-.5,z-.65,3.7,'#64c6bf')
      dot(ctx,x,z,.68,'#ffecab')
    }
  }
  const {x,z,r} = FOUNTAIN
  for (const [size,color] of [[r+1,'#997c58'],[r+.55,'#ffecc3'],[r,'#b49064'],[r-.5,'#159ca9'],[r-1.1,'#50c6c5'],[2.65,'#fff8d0'],[2.1,'#569ea1'],[1,'#fffcea']]) {
    dot(ctx,x,z,size,color)
  }
  for (const {x,z,r} of [...TREES,...BEDS]) {
    const tree = r<1, size = tree ? r*4 : r
    const petals = tree ? ['#c2d53d','#aecb2f','#6a9718'] : ['#ff5f88','#fdebaf','#df9fff']
    dot(ctx,x+.55,z+.65,size,'#20391593')
    dot(ctx,x,z,size,'#254915')
    for (let i=0; i<32; i++) {
      const angle=rand()*Math.PI*2, radius=Math.sqrt(rand())*size*.88
      const dx = Math.cos(angle)*radius, dz = Math.sin(angle)*radius
      dot(ctx,x+dx,z+dz,.79,dz>0?'#487220':'#739d1d')
      dot(ctx,x+dx-.24,z+dz-.32,.47,petals[i%3])
    }
  }
  return canvas
}

function drawRadar(ctx, image, run) {
  const radius = 26, scale = ctx.canvas.width / (radius*2)
  const cx = clamp(run.x + Math.sin(run.yaw)*7,-35,35)
  const cz = clamp(run.z - Math.cos(run.yaw)*7,-35,35)
  ctx.setTransform(scale,0,0,scale,(radius-cx)*scale,(radius-cz)*scale)
  ctx.drawImage(image,-64,-64,128,128)
  if(run.levelMode && Array.isArray(run.routeSegments) && run.routeSegments.length){
    const segment=Math.max(0,Math.min(run.routeSegments.length-1,Number(run.segment)||0))
    const points=[{x:run.x,z:run.z},...run.routeSegments.map(g=>({x:Number(g.exit?.x??g.x),z:Number(g.exit?.z??g.z)}))]
    ctx.save()
    ctx.lineWidth=.52
    ctx.setLineDash([1.2,.85])
    ctx.strokeStyle='#9dff7eaa'
    ctx.beginPath()
    for(let i=0;i<points.length-1;i++){
      if(!Number.isFinite(points[i+1].x)||!Number.isFinite(points[i+1].z))continue
      ctx.moveTo(points[i].x,points[i].z)
      ctx.lineTo(points[i+1].x,points[i+1].z)
    }
    ctx.stroke()
    ctx.setLineDash([])
    run.routeSegments.forEach((gate,index)=>{
      const x=Number(gate.exit?.x??gate.x),z=Number(gate.exit?.z??gate.z)
      if(!Number.isFinite(x)||!Number.isFinite(z))return
      const active=index===segment
      dot(ctx,x,z,active?1.3:.85,index<segment?'#8dff6a':active?'#ffe66c':'#71837a')
      ctx.strokeStyle=active?'#fff5a2':'#173d25'
      ctx.lineWidth=.28
      ctx.strokeRect(x-(active?1.7:1.1),z-(active?1.7:1.1),active?3.4:2.2,active?3.4:2.2)
    })
    ctx.restore()
  }
  const target = run.objective
  if (target?.radius) {
    dot(ctx,target.x,target.z,target.radius,'#40ffe733')
    ctx.strokeStyle='#75fff4'
    ctx.lineWidth=.55
    ctx.stroke()
  }
  for (const item of run.items) {
    if (item.used || item.kind==='purifier') continue
    const {x,z} = item
    if (item.kind==='health') {
      dot(ctx,x,z,1.66,'#115835')
      ctx.fillStyle='#ccffad'
      ctx.fillRect(x-1,z-.33,2,.66)
      ctx.fillRect(x-.33,z-1,.66,2)
    } else if (item.kind==='seedling') {
      dot(ctx,x,z,1.55,'#7b5a0b')
      dot(ctx,x,z,1.05,item.hp<item.max*.5?'#ff8b2d':'#ffe54a')
      ctx.strokeStyle='#fff7a5'
      ctx.lineWidth=.35
      ctx.beginPath()
      ctx.moveTo(x,z+.7);ctx.lineTo(x-.8,z-1.05);ctx.moveTo(x,z+.7);ctx.lineTo(x+.8,z-1.05)
      ctx.stroke()
    } else {
      ctx.fillStyle = '#6f2c0d'
      ctx.fillRect(x-1.95,z-1.48,3.9,3.12)
      ctx.fillStyle = '#ffd650'
      ctx.fillRect(x-1.6,z-1.1,3.2,2.25)
      ctx.fillStyle = '#9e4009'
      ctx.fillRect(x-.36,z-1.1,.72,2.25)
    }
  }
  for (const {x,z,type,hp} of run.mobs) {
    if (hp<=0 || (x-cx)**2+(z-cz)**2>28**2) continue
    const size = type==='boss'?2.7:type==='brute'?1.94:1.54
    dot(ctx,x,z,size+.35,'#541705')
    dot(ctx,x,z,size,type==='thrower'?'#ff9600':'#fc2419')
    dot(ctx,x-.26,z-.51,size*.36,'#fff9de')
  }
  if (target) {
    const dx = target.x-cx, dz = target.z-cz
    const k = Math.min(1,(radius-3)/Math.hypot(dx,dz))
    ctx.save()
    ctx.translate(cx+dx*k,cz+dz*k)
    ctx.rotate(Math.PI/4)
    ctx.fillStyle=run.wave===5?'#74320a':'#0d654d'
    ctx.fillRect(-2,-2,4,4)
    ctx.fillStyle='#fff'
    ctx.fillRect(-1.63,-1.63,3.26,3.26)
    ctx.fillStyle=run.wave===5?'#ff742c':'#08e5b7'
    ctx.fillRect(-1.03,-1.03,2.06,2.06)
    ctx.restore()
  }
  ctx.save()
  ctx.translate(run.x,run.z)
  ctx.rotate(run.yaw)
  ctx.beginPath()
  ctx.moveTo(0,-3.7)
  ctx.lineTo(3,2.92)
  ctx.lineTo(0,1.35)
  ctx.lineTo(-3,2.92)
  ctx.closePath()
  ctx.strokeStyle='#201a0e'
  ctx.lineWidth=1.02
  ctx.stroke()
  ctx.fillStyle='#fff'
  ctx.fill()
  ctx.restore()
}

function warnings(run) {
  const sin = Math.sin(run.yaw), cos = Math.cos(run.yaw)
  let left=false, right=false, rear=false
  for (const mob of run.mobs) {
    const dx=mob.x-run.x, dz=mob.z-run.z
    if (mob.hp<=0 || dx*dx+dz*dz>100) continue
    const side = cos*dx + sin*dz, ahead = sin*dx - cos*dz
    if (ahead < -Math.abs(side)) rear=true
    else if (ahead < Math.abs(side)) {
      if (side<0) left=true
      else right=true
    }
  }
  $('left').toggleAttribute('hidden',!left)
  $('right').toggleAttribute('hidden',!right)
  $('rear').toggleAttribute('hidden',!rear)
}

function node(tag, text) {
  const el = document.createElement(tag)
  el.textContent = text
  return el
}

const controls = [
  ['WASD','移动'],['鼠标 / 方向键','转动视角'],
  ['左键 / F','射击'],['右键','瞄准 / 蓄力'],
  ['Shift','冲刺'],['Space','闪避'],
  ['R','换弹'],['Q','释放大招'],
  ['V','切换坚果墙'],
  ['C','设网聚敌（藤蔓捕手）'],
  ['E','互动'],['Esc / P','暂停'],['M','庄园全图'],['1 / 2 / 3','选择强化']
]

export function createHUD(actions) {
  const modal = $('modal'), start = $('start')
  const heroes = [...document.querySelectorAll('[data-plant]')]
  const radar = $('map').getContext('2d'), image = terrain()
  const summary = $('summary'), buttons = $('actions')
  let plant = 'pea', muted = false, shownPlant
  let noticeUntil = 0, hitUntil = 0, mapAt = 0, targetHitSeen = 0

  function dialog(page, title, cancel) {
    modal.dataset.page = page
    label('headline', title)
    summary.replaceChildren()
    buttons.replaceChildren()
    modal.oncancel = e => {
      e.preventDefault()
      if (cancel) {
        modal.close()
        cancel()
      }
    }
  }

  function addButton(text, action, type='panel') {
    const button = node('button',text)
    button.className = type
    button.onclick = () => {
      modal.close()
      action()
    }
    buttons.append(button)
    return button
  }

  function mute() {
    muted = actions.mute()
    const button = document.querySelector('.sound')
    button.querySelector('use').setAttribute('href',muted?'#silent':'#speaker')
    button.title = muted?'开启音效':'关闭音效'
    button.setAttribute('aria-label',button.title)
  }

  function help() {
    dialog('help','庄园作战手册',()=>start.focus())
    const guide = node('div','')
    guide.className = 'guide'
    for (const [key,text] of controls) {
      const row = node('div','')
      row.append(node('kbd',key),node('span',text))
      guide.append(row)
    }
    summary.append(
      node('p','守住五波进攻。跟随青色标记启动净化器，最后击败巨型园丁。'),
      guide,
      node('p','击败敌人积累经验。升级时按 1、2、3 选取一项强化。'),
      node('p',plant==='pea'?'万豆齐发可重创近敌，并强化接下来 5 秒的射击。':plant==='vine'?'按 C 设网聚敌，双锚点会形成藤蔓网面。':'卷心菜按住右键蓄力。陨石重击可轰炸瞄准区域。')
    )
    addButton('知道了',()=>start.focus(),'gold')
    modal.showModal()
  }

  for (const hero of heroes) {
    hero.onclick = () => {
      plant = hero.dataset.plant
      for (const other of heroes) other.setAttribute('aria-pressed',other===hero)
    }
  }
  start.onclick = () => actions.start(plant)
  $('help').onclick = help
  document.querySelector('.sound').onclick = mute
  const full = document.querySelector('.full')
  full.hidden = !document.fullscreenEnabled
  full.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      error('当前浏览器无法切换全屏。')
    }
  }

  function lobby() {
    modal.close()
    $('lobby').hidden = false
    $('field').hidden = true
    for (const button of document.querySelectorAll('#lobby button')) button.disabled=false
    start.querySelector('span').textContent = '开始第一关'
  }

  function loading() {
    modal.close()
    $('field').hidden = false
    for (const button of document.querySelectorAll('#lobby button')) button.disabled=true
    start.querySelector('span').textContent = '正在进入庄园…'
    noticeUntil = hitUntil = 0
    targetHitSeen = 0
  }

  function battle() {
    modal.close()
    $('lobby').hidden = true
    $('field').hidden = false
    mapAt = 0
  }

  function toast(text) {
    label('toast',text)
    noticeUntil = performance.now()+1750
  }

  function hit(headshot) {
    hitUntil = performance.now()+120
    $('hit').classList.toggle('head',!!headshot)
  }

  function update(run, locked) {
    const now = performance.now()
    updateLevelRoute(run)
    if (shownPlant!==run.plant) {
      shownPlant = run.plant
      label('pilot',names[run.plant])
      $('portrait').src = '../assets/'+run.plant+'.svg'
      for (const icon of document.querySelectorAll('.cabbageIcon')) icon.hidden = run.plant!=='cabbage'
      $('salvoIcon').hidden = run.plant==='cabbage'
      $('peaAmmo').hidden = !['pea','vine'].includes(run.plant)
    }
    label('hp',Math.ceil(run.hp)+' / 100')
    label('shield',run.shield?'藤盾 +'+run.shield:'')
    label('level','Lv.'+run.level)
    meter('health',run.hp/100)
    meter('stamina',run.stamina/100)
    meter('xp',run.xp/run.nextXp)
    $('health').closest('.vitals').classList.toggle('low',run.hp<=35)
    $('hurt').style.opacity = run.hp<30 ? '.19' : '0'
    label('wave','第 '+run.wave+' 波')
    const seedProgress = run.seedlingProgress ?? run.seedProgress ?? run.seedling?.count ?? run.seedling?.saved
    const mission = run.mission === '保护阳光种子' && Number.isFinite(seedProgress)
      ? '保护阳光种子 · '+seedProgress+'/3' : run.mission
    label('order',mission)
    const targetHit = run.seedlingHit ?? run.seedling?.hit ?? 0
    if (targetHit > targetHitSeen) {
      targetHitSeen = targetHit
      toast('阳光种子受到攻击')
    }
    $('mission').classList.toggle('boss',run.wave===5)
    meter('progress',run.wave===5?1-run.progress:run.progress)

    const energy = Math.floor(run.energy)
    label('energy',energy+'%')
    $('skill').style.setProperty('--charge',energy+'%')
    $('skill').classList.toggle('ready',energy>=100)
    $('dodge').classList.toggle('cooling',run.dodge>0)
    $('vineAction').hidden = run.plant!=='vine'
    $('vineAction').classList.toggle('ready',run.plant==='vine' && !!run.vineReady)
    const tacticalMode = run.tacticalMode || 'weapon'
    const tactical = $('tacticalAction')
    tactical.classList.toggle('ready',tacticalMode!=='weapon')
    tactical.classList.toggle('mine',tacticalMode==='mine')
    tactical.classList.toggle('wall',tacticalMode==='wall')
    label('tacticalLabel',tacticalNames[tacticalMode]||tacticalNames.weapon)
    const mineCharges = run.mineCharges ?? run.potatoMines?.filter(m=>!m.used&&!m.triggered).length ?? run.tacticalMines?.filter(m=>!m.used).length
    const wallActive = run.nutWalls?.some(w=>!w.destroyed&&w.hp>0)
    const wallCooldown = run.nutWallCooldown ?? 0
    const tacticalCount = tacticalMode==='mine'
      ? Number.isFinite(mineCharges)?'×'+mineCharges:''
      : tacticalMode==='wall'
        ? wallActive?'已部署':wallCooldown>0?wallCooldown.toFixed(1)+'s':'可用'
        : ''
    label('tacticalCount',tacticalCount)
    label('cooldown',run.dodge>0?run.dodge.toFixed(1):'')
    $('ammo').classList.toggle('low',run.ammo<=run.capacity*.2)
    label('rounds',String(run.ammo))
    label('capacity',' / '+run.capacity)
    label('reloading',run.reload>0?'换弹中':'R　换弹')
    $('reload').querySelector('i').style.width = run.reload>0?percent(1-run.reload/run.reloadTime):'0%'
    $('cross').style.transform = 'scale('+(1+run.kick*.12)+')'
    $('charge').style.strokeDashoffset = String(1-run.charge)
    $('hit').style.opacity = String(clamp((hitUntil-now)/48,0,1))
    label('prompt',run.prompt)
    const tacticalPrompt = tacticalMode==='mine'?'左键埋下土豆地雷':tacticalMode==='wall'?'左键部署坚果墙':'点击画面控制视角'
    label('focus',!locked && run.status==='playing'?tacticalPrompt:'')
    if (now>noticeUntil) label('toast','')
    if (now>=mapAt) {
      drawRadar(radar,image,run)
      warnings(run)
      mapAt = now+42
    }
  }

  function pause(run) {
    dialog('pause','战斗暂停',actions.resume)
    const buffs = cards.filter(c=>run.buffs[c.id]).map(c=>c.name)
    summary.append(
      node('strong','第 '+run.wave+' 波 · '+run.mission),
      node('p',names[run.plant]+'　Lv.'+run.level+'　击败 '+run.kills+' 名'),
      node('p',buffs.length?buffs.join(' · '):'积累经验，升级后选择强化。'),
      node('p','Shift 冲刺　Space 闪避　E 互动')
    )
    addButton('继续战斗',actions.resume,'gold')
    addButton('重新开始',actions.restart)
    addButton('返回大厅',actions.home)
    addButton(muted?'开启音效':'关闭音效',()=>{ mute(); pause(run) })
    modal.showModal()
  }

  function choice(run) {
    dialog('choice','选择强化')
    summary.append(node('p','升至 Lv.'+(run.level+1)+'　·　点击卡片或按对应数字键'))
    run.choices.forEach(({name,desc},index)=>{
      const card = addButton('',()=>actions.choose(index),'panel perk')
      card.append(node('kbd',String(index+1)),node('b',name),node('span',desc))
    })
    modal.showModal()
  }

  function end(run,bestScore) {
    const win = run.status==='won'
    dialog('end',win?'庄园守卫成功':'突击队撤退',actions.home)
    summary.append(
      node('strong',format(run.score)+' 分'),
      node('p','第 '+run.wave+' 波　·　击败 '+run.kills+' 名　·　Lv.'+run.level),
      node('p','最佳战绩　'+format(bestScore)+' 分')
    )
    addButton('再来一局',actions.restart,'gold')
    addButton('返回大厅',actions.home)
    modal.showModal()
  }

  function error(text) {
    lobby()
    dialog('error','提示',()=>start.focus())
    summary.append(node('p',text))
    addButton('返回大厅',()=>start.focus(),'gold')
    modal.showModal()
  }

  return { lobby, loading, battle, update, toast, hit, pause, choice, end, error }
}
