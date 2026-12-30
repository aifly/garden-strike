import test from 'node:test'
import assert from 'node:assert/strict'
import {createRun, createLevelRun, tick, pick, spawn, deployVine, cycleTactical, deployTactical} from '../garden-strike/estate/sim.js'
import {CABIN, GLASS, PURIFIER, clearLine, seek, walkable} from '../garden-strike/estate/map.js'

const dt = 1/60
function advance(run, seconds, input={}) {
  for (let i=0; i<Math.round(seconds/dt); i++) tick(run,input,dt)
}

test('standing still never walks or fires, even with targets in view', () => {
  for(const plant of ['pea','cabbage']){
    const r=createRun(plant)
    const {x,z,ammo}=r
    advance(r,3)
    assert.deepEqual([r.x,r.z,r.ammo,r.kills],[x,z,ammo,0])
    assert.ok(r.mobs.length>0)
    advance(r,80)
    assert.equal(r.status,'lost')
  }
})

test('pea uses one three-shot burst per tap, sustained fire is eight shots a second', () => {
  const r=createRun('pea')
  assert.equal(r.ammo,30)
  tick(r,{fire:true},dt)
  advance(r,.7)
  assert.equal(r.ammo,27)
  advance(r,1,{fire:true})
  assert.equal(r.ammo,19)
  advance(r,1.45,{reload:true})
  assert.equal(r.ammo,19)
  advance(r,.1)
  assert.equal(r.ammo,30)
})

function empty(plant) {
  const r=createRun(plant)
  r.mobs.length=0
  r.nextSpawn=Infinity
  return r
}

test('free movement normalizes diagonals, sprint spends stamina, dodge evades a hit', () => {
  const r=empty()
  const {x,z}=r
  advance(r,.5,{x:1,z:-1,sprint:true})
  const d=Math.hypot(r.x-x,r.z-z)
  assert.ok(d>4 && d<6)
  assert.ok(r.stamina<100)
  assert.ok(r.x>x && r.z<z)
  advance(r,4)
  assert.equal(r.stamina,100)
  spawn(r,'walker',r.x,r.z-1)
  tick(r,{dodge:true,x:1})
  assert.ok(r.dodge>0 && r.inv>0)
  advance(r,.25,{x:1})
  assert.equal(r.hp,100)
})

test('pea headshots multiply body damage, shields absorb frontal body shots only', () => {
  function measure(type,height,yaw) {
    const r=empty()
    const m=spawn(r,type,r.x,r.z-9)
    if(yaw!==undefined)m.yaw=yaw
    const aimPoint={x:m.x,y:m.y+height,z:m.z}
    for(let f=0;f<15;f++){
      tick(r,{fire:f===0,aimPoint})
      if(m.hp<m.max) return m.max-m.hp
    }
    assert.fail('no impact')
  }
  const body=measure('walker',1)
  assert.ok(Math.abs(measure('walker',1.8)-body*1.8)<1e-8)
  assert.ok(measure('shield',1)<body)
  assert.equal(measure('shield',1,0),body)
  assert.ok(Math.abs(measure('shield',2)-body*1.8)<1e-8)
})

test('charged cabbage arcs and damages a cluster only on landing', () => {
  const r=empty('cabbage')
  advance(r,1.4,{aim:true})
  assert.equal(r.charge,1)
  const a=spawn(r,'shield',r.x,r.z-12)
  const b=spawn(r,'walker',r.x+2,r.z-13)
  tick(r,{aim:true,fire:true,aimPoint:{x:a.x,y:1,z:a.z}})
  advance(r,.18)
  assert.ok(r.shots[0].y>2.5)
  assert.deepEqual([a.hp,b.hp],[a.max,b.max])
  advance(r,1)
  assert.ok(a.hp<a.max && b.hp<b.max)
  assert.equal(r.ammo,7)
})

test('chomper bites only inside its forward cone and can trigger a charged multi-bite', () => {
  const r=empty('chomper')
  const front=spawn(r,'walker',r.x,r.z-3)
  const side=spawn(r,'walker',r.x+4,r.z-1)
  tick(r,{fire:true})
  assert.equal(front.hp,0)
  assert.equal(side.hp,side.max)
  assert.ok(r.events.some(e=>e.type==='fire'&&e.bite))
  const r2=empty('chomper')
  const a=spawn(r2,'walker',r2.x,r2.z-3)
  const b=spawn(r2,'runner',r2.x+.6,r2.z-3.7)
  r2.energy=100
  tick(r2,{skill:true})
  assert.equal(a.hp,0)
  assert.equal(b.hp,0)
  assert.ok(r2.events.some(e=>e.type==='skill'&&e.bite))
})

test('XP choice freezes combat and exactly one local upgrade can be picked', () => {
  const r=empty()
  r.xp=r.nextXp-1
  spawn(r,'walker',r.x,r.z-6)
  advance(r,1,{fire:true,aimPoint:{x:r.x,y:1.7,z:r.z-6}})
  assert.equal(r.status,'choice')
  assert.equal(new Set(r.choices.map(c=>c.name)).size,3)
  const paused=JSON.stringify(r)
  tick(r,{x:1,fire:true})
  assert.equal(JSON.stringify(r),paused)
  assert.equal(pick(r,3),false)
  assert.ok(pick(r,1))
  assert.equal(pick(r,1),false)
  assert.equal(r.status,'playing')
  assert.equal(r.level,2)
  assert.equal(createRun().level,1)
})

test('brute telegraph locks in world space and does not hurt until contact', () => {
  const r=empty()
  const b=spawn(r,'brute',r.x+4,r.z-9)
  for(let i=0;i<90&&!r.hazards.length;i++)tick(r)
  const h=r.hazards[0]
  assert.equal(h.kind,'charge')
  assert.ok(h.tx<h.x && h.tz>h.z && h.delay>.6)
  const end=h.tx
  advance(r,h.delay)
  assert.equal(r.hp,100)
  for(let i=0;i<60&&r.hp===100;i++)tick(r)
  assert.ok(r.hp<100)
  assert.ok(Math.hypot(r.x-b.x,r.z-b.z)<2.5)
  assert.equal(h.tx,end)
})

test('thrower telegraphs a persistent patch you can leave before it lands', () => {
  const r=empty()
  spawn(r,'thrower',r.x,r.z-15)
  for(let i=0;i<120&&!r.hazards.length;i++)tick(r)
  assert.ok(r.shots.some(s=>s.kind==='spore'))
  const h=r.hazards[0]
  assert.equal(h.kind,'spore')
  advance(r,h.delay+.25,{x:1})
  assert.ok(r.hazards.includes(h) && h.delay<=0)
  assert.equal(r.hp,100)
  advance(r,1.5,{x:-1})
  assert.ok(r.hp<100)
})

test('supply, first aid and chest apply once, with no carry-over',()=>{
  const r=empty()
  const use=kind=>{
    const {x,z}=r.items.find(p=>p.kind===kind)
    r.x=x;r.z=z
    tick(r)
    assert.ok(r.prompt.includes('E'))
    tick(r,{interact:true})
  }
  r.hp=30
  use('health')
  assert.equal(r.hp,65)
  tick(r,{interact:true})
  assert.equal(r.hp,65)
  r.ammo=5
  use('supply')
  assert.equal(r.hp,100)
  assert.equal(r.ammo,30)
  assert.equal(r.energy,100)
  use('chest')
  assert.equal(r.status,'choice')
  assert.ok(pick(r,0))
  tick(r,{interact:true})
  assert.equal(r.status,'playing')
  assert.ok(createRun().items.every(p=>!p.used))
})

test('Q attacks on command and cannot recharge itself during its active effect',()=>{
  for(const plant of ['pea','cabbage']){
    const r=empty(plant)
    const m=spawn(r,'brute',r.x,r.z-7)
    r.energy=100
    const aimPoint={x:m.x,y:1,z:m.z}
    tick(r,{skill:true,aimPoint})
    assert.ok(m.hp<m.max && r.skill>0)
    assert.equal(r.ammo,r.capacity)
    advance(r,1,{fire:true,skill:true,aimPoint})
    assert.equal(r.energy,0)
    assert.ok(r.skill<4.1)
  }
})

test('a building wall intercepts bullets even if given a target behind it',()=>{
  const r=empty()
  r.x=29;r.z=18
  const target=spawn(r,'shield',29,24)
  advance(r,.6,{fire:true,aimPoint:{x:29,y:1.9,z:24}})
  assert.equal(target.hp,target.max)
})

test('an early activation survives the tutorial, defense pauses outside the perimeter',()=>{
  const r=empty()
  const p=r.items.find(p=>p.kind==='purifier')
  r.x=p.x;r.z=p.z
  tick(r,{interact:true})
  assert.ok(p.used)
  assert.equal(r.wave,1)
  const seen=new Set()
  for(let n=0;n<7000&&r.wave<3;n++){
    seen.add(r.wave)
    r.nextSpawn=Infinity
    tick(r)
  }
  assert.deepEqual([...seen],[1,2])
  assert.equal(r.wave,3)
  assert.ok(r.objective.radius>0)
  r.x=0;r.z=30;r.nextSpawn=Infinity
  const progress=r.progress
  advance(r,.5)
  assert.equal(r.progress,progress)
  r.x=p.x;r.z=p.z
  advance(r,.5)
  assert.ok(r.progress>progress)
})

test('the mower enters on open ground, away from the player and clear of roofs',()=>{
  for(const [x,z] of [[0,-20],[-40,0],[0,39],[-27,27],[29,27],[24,-24]]){
    const r=empty()
    Object.assign(r,{x,z,wave:4,progress:1})
    tick(r)
    const boss=r.mobs.find(m=>m.type==='boss')
    assert.ok(boss&&Math.hypot(x-boss.x,z-boss.z)>12)
    assert.ok(walkable(boss.x,boss.z,boss.radius))
    for(const b of [CABIN,GLASS]){
      assert.ok(Math.abs(boss.x-b.x)>b.w/2+boss.radius||Math.abs(boss.z-b.z)>b.d/2+boss.radius)
    }
  }
})

// Drive each weapon through real movement, line tests and weapon cooldowns.
// The bot patrols the lawn and fires with a periodically offset aim, so the
// test also exercises recovery from missed shots and the need to reload.
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
function patrol(r){
  if(r.wave===1)return {}
  if(r.wave===2&&!r.items.find(p=>p.kind==='purifier').used)return seek(r,PURIFIER)
  const t=r.time
  const goal=r.wave>3
    ? {x:15*Math.cos(.27*t),z:15*Math.sin(.27*t)}
    : {x:-18+5*Math.cos(.35*t),z:-12+4*Math.sin(.35*t)}
  if(distance(r,goal)<=2)return {}
  return {x:goal.x-r.x,z:goal.z-r.z}
}

function play(r,n){
  if(r.status==='choice'){
    const order=['siphon','power','chain','haste','focus','burn','mag','fast','energy','bark','ice','roots']
    const best=r.choices.reduce((a,b)=>order.indexOf(a.id)<order.indexOf(b.id)?a:b)
    pick(r,r.choices.indexOf(best))
  }
  const from={x:r.x,y:r.y+1.44,z:r.z}
  const visible=r.mobs.filter(m=>clearLine(from,{x:m.x,y:m.y+.7*m.height,z:m.z}))
  const m=visible.sort((a,b)=>distance(a,r)-distance(b,r))[0]
  const aimPoint=m&&{x:m.x+(Math.sin(n*.34)>.2?2:0),y:m.y+(.45+Math.sin(n*.14)*.19)*m.height,z:m.z}
  const danger=r.hazards.some(h=>h.kind==='charge'
    ? h.delay<.03&&h.delay>-.25&&!h.spent
    : h.delay<.3&&distance(r,h)<2.6)
  const dodge=danger&&!r.dodge&&Math.sin(r.time)>.2
  tick(r,{...(dodge?{x:1,z:0}:patrol(r)),dodge,aimPoint,skill:r.energy>=100&&!!m,
    fire:!!m,aim:r.plant==='cabbage'&&Math.sin(r.time*.31)>-.25,
    reload:!m&&r.ammo<r.capacity*.33,interact:true},1/30)
}

test('all three trial plants can complete all five waves and the three mower phases in 5–7 minutes',()=>{
  for(const plant of ['pea','cabbage','vine']){
    const r=createRun(plant)
    const waves=new Set(),phases=new Set()
    let reinforced=false
    for(let n=0;n<30*420&&['playing','choice'].includes(r.status);n++){
      play(r,n)
      waves.add(r.wave)
      const boss=r.mobs.find(m=>m.type==='boss')
      if(boss){
        phases.add(boss.phase)
        if(boss.phase>=2&&r.mobs.length>1)reinforced=true
      }
    }
    assert.equal(r.status,'won',plant+' ended at '+r.time+' in wave '+r.wave)
    assert.deepEqual([...waves],[1,2,3,4,5])
    assert.deepEqual([...phases],[1,2,3])
    assert.ok(reinforced)
    assert.ok(r.time>=300&&r.time<=420)
    const ended=JSON.stringify(r)
    tick(r,{fire:true,x:1})
    assert.equal(JSON.stringify(r),ended)
  }
})

test('a near miss receives light aim assist while a clearly off-axis shot misses',()=>{
  for(const [x,hit] of [[.75,true],[3,false]]){
    const r=empty()
    const target=spawn(r,'walker',r.x+x,r.z-10)
    tick(r,{fire:true,aimPoint:{x:r.x,y:r.y+1,z:r.z-10}})
    advance(r,.12)
    assert.equal(target.hp<target.max,hit)
  }
})

test('temporary health drops expire while permanent supplies remain',()=>{
  const r=empty()
  r.kills=7
  spawn(r,'walker',r.x,r.z-6)
  advance(r,.6,{fire:true,aimPoint:{x:r.x,y:1,z:r.z-6}})
  assert.equal(r.items.filter(p=>p.kind==='health').length,2)
  advance(r,40)
  assert.equal(r.items.filter(p=>p.kind==='health').length,1)
  assert.ok(r.items.some(p=>p.kind==='supply'&&!p.used))
})

test('mower keeps its full footprint clear during pursuit and charges at difficult objectives',()=>{
  for(const [x,z,y] of [[-27,27,0],[-24,-22,0],[29,27,0],[26,-29,5]]){
    const r=empty()
    Object.assign(r,{x,z,y,wave:4,progress:1,inv:60})
    tick(r)
    r.nextSpawn=Infinity
    const m=r.mobs.find(m=>m.type==='boss')
    let nearest=Infinity,spores=false
    for(let i=0;i<1800;i++){
      tick(r)
      assert.ok(walkable(m.x,m.z,m.radius),JSON.stringify({x,z,at:[m.x,m.z],rush:!!m.rush}))
      nearest=Math.min(nearest,distance(m,r))
      if(r.hazards.some(h=>h.kind==='spore'&&h.delay<=0))spores=true
    }
    if(x===-27){
      assert.ok(nearest<17,'mower should approach the maze')
      assert.ok(spores,'a spore should clear the hedges')
    }else assert.ok(nearest<4,'mower should approach '+[x,z]+' reached '+nearest)
  }
})

test('mower cannot cut the corner of the terrace or charge past its retaining wall',()=>{
  const r=empty()
  r.x=25;r.z=-18
  const m=spawn(r,'boss',25,-4)
  let charged=false
  for(let i=0;i<180;i++){
    tick(r)
    charged ||= !!m.rush
    assert.ok(m.z>=-21+m.radius)
  }
  assert.ok(charged)
})

test('cabbage reticle forecasts the shot destination and charged blast size without firing',async()=>{
  const {cabbageTarget}=await import('../garden-strike/estate/sim.js')
  const r=createRun('cabbage')
  const control={aim:true,aimPoint:{x:-15,y:1,z:6}}
  advance(r,1.1,control)
  const before=r.ammo
  const expected=cabbageTarget(r,control)
  assert.equal(r.ammo,before)
  assert.equal(expected.radius,5.55)
  tick(r,{...control,fire:true})
  assert.deepEqual(r.shots[0].to,expected.to)
  assert.equal(r.shots[0].radius,expected.radius)
})

test('wave three raises three sun-seed defense targets with durable state',()=>{
  const r=empty()
  r.wave=2
  r.progress=1
  r.waveTime=46
  r.items.find(item=>item.kind==='purifier').used=true
  tick(r)
  assert.equal(r.wave,3)
  assert.equal(r.mission,'保护阳光种子')
  assert.equal(r.sunSeeds.length,3)
  assert.ok(r.sunSeeds.every(seed=>seed.active&&seed.hp===90))
  assert.equal(r.sunSeed,r.sunSeeds[0])
  assert.deepEqual(r.objective,{x:-10,z:-18,label:'阳光种子阵',radius:20})
})

test('a nearby zombie chooses a sun seed and damages it when the player is away',()=>{
  const r=empty()
  r.wave=3
  for(const seed of r.sunSeeds)seed.active=true
  const seed=r.sunSeeds[0]
  r.x=seed.x+18
  r.z=seed.z+18
  const m=spawn(r,'walker',seed.x,seed.z-1.1)
  const hp=seed.hp
  advance(r,2)
  assert.equal(m.target,'seed')
  assert.ok(seed.hp<=hp-8)
  assert.ok(r.seedlingHit>0)
})

test('loses the defense when all three sun seeds are destroyed',()=>{
  const r=empty()
  r.wave=3
  for(const seed of r.sunSeeds){
    seed.active=true
    seed.hp=1
    spawn(r,'walker',seed.x,seed.z-1.1)
  }
  r.x=20;r.z=35
  advance(r,2)
  assert.equal(r.status,'lost')
  assert.ok(r.sunSeeds.every(seed=>seed.destroyed))
})

test('vine catcher places two anchors and controls nearby zombies for 4.6 seconds',()=>{
  const plain=empty()
  plain.x=0;plain.z=39
  const normal=spawn(plain,'runner',0,30)
  advance(plain,.4)
  const normalTravel=normal.z-30

  const r=empty('vine')
  r.x=0;r.z=39
  const trapped=spawn(r,'runner',0,30)
  assert.ok(deployVine(r,{x:trapped.x,z:trapped.z}))
  assert.equal(r.vineAnchors.length,1)
  assert.equal(r.vineAnchor,r.vineAnchors[0])
  assert.equal(r.vineCharges,1)
  assert.ok(deployVine(r,{x:trapped.x+2,z:trapped.z}))
  assert.equal(r.vineAnchors.length,2)
  assert.equal(r.vineCharges,0)
  assert.equal(deployVine(r,{x:trapped.x+4,z:trapped.z}),false)
  advance(r,.4)
  assert.ok(trapped.vine>0)
  assert.ok(trapped.z-30<normalTravel*.7)
  assert.ok(r.vineNet)
  advance(r,6.2)
  assert.equal(r.vineAnchors.length,0)
  assert.equal(trapped.vine,0)
  assert.ok(normal.z<39)
})

test('first-build tactical slot cycles weapon and nut wall without firing the main weapon',()=>{
  const r=empty()
  const ammo=r.ammo
  assert.equal(r.tacticalMode,'weapon')
  assert.equal(cycleTactical(r),'wall')
  tick(r,{fire:true,tacticalPlace:true,aimPoint:{x:r.x,y:r.y+1,z:r.z-5}})
  assert.equal(r.ammo,ammo)
  assert.equal(cycleTactical(r),'weapon')
})

test('potato mine stays unavailable in the first build',()=>{
  const r=empty()
  const at={x:0,z:34}
  assert.equal(deployTactical(r,'mine',at),false)
  assert.equal(r.potatoMines.length,0)
  assert.equal(r.mineCharges,2)
})

test('level one advances through cleared gates and spawns the greenhouse boss',()=>{
  const r=createLevelRun('pea')
  assert.equal(r.levelMode,'level1')
  assert.equal(r.levelSegment,1)
  for(let segment=0;segment<4;segment++){
    r.kills+=r.routeRequired
    for(const m of r.mobs)m.hp=0
    tick(r)
    r.x=r.routeExit.x;r.z=r.routeExit.z
    tick(r)
    assert.equal(r.levelSegment,segment+2)
    assert.equal(r.checkpoint,segment+1)
  }
  r.kills+=r.routeRequired
  for(const m of r.mobs)m.hp=0
  tick(r)
  r.x=r.routeExit.x;r.z=r.routeExit.z
  tick(r)
  assert.ok(r.bossSpawned)
  assert.ok(r.mobs.some(m=>m.type==='boss'))
  assert.equal(r.mission,'击败巨型园丁')
})

test('level one keeps the greenhouse boss behind the final flower gate',()=>{
  const r=createLevelRun('pea')
  for(let segment=0;segment<5;segment++){
    r.kills+=r.routeRequired
    for(const m of r.mobs)m.hp=0
    tick(r);tick(r)
    if(segment<4){
      r.x=r.routeExit.x;r.z=r.routeExit.z
      tick(r)
    }
  }
  assert.equal(r.segment,4)
  assert.equal(r.routeOpen,true)
  assert.equal(r.bossSpawned,false)
  r.x=r.routeExit.x;r.z=r.routeExit.z
  tick(r)
  assert.equal(r.bossSpawned,true)
  assert.equal(r.levelBoss?.type,'boss')
  const gateZ=r.routeExit.z
  tick(r,{z:-1})
  assert.ok(r.z<gateZ)
})

test('nearby zombies target and damage the nut wall before the player',()=>{
  const r=empty()
  const at={x:0,z:35}
  assert.equal(deployTactical(r,'wall',at),true)
  const m=spawn(r,'walker',0,37)
  const hp=r.nutWalls[0].hp
  advance(r,1.5)
  assert.equal(m.target,'nut-wall')
  assert.ok(r.nutWalls[0].hp<hp)
  assert.equal(r.hp,100)
})

test('tactical placement rejects a point inside the player footprint',()=>{
  const r=empty()
  assert.equal(deployTactical(r,'mine',{x:r.x,z:r.z}),false)
  assert.equal(deployTactical(r,'wall',{x:r.x,z:r.z+2}),false)
  assert.equal(r.mineCharges,2)
  assert.equal(r.nutWalls.length,0)
})
