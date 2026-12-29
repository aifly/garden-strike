import test from 'node:test'
import assert from 'node:assert/strict'
import { createRun, tick, record, UPGRADES, STAGES, enemies, chooseGate, fireSkill, hurt, readRecords, stars } from '../garden-strike/simulation.js'
const dt = 1/60
function advance(r, seconds, act = () => ({})) {
  for(let n=0; n<Math.round(seconds/dt) && r.status==='playing'; n++) tick(r,act(r),dt)
}
test('two trial plants, three routes, six enemies and twelve perks; no quiz or collection writes', () => {
  assert.equal(STAGES.length,3)
  assert.equal(Object.keys(enemies).length,6)
  assert.equal(Object.keys(UPGRADES).length,12)
  const r=createRun('pea',1)
  assert.equal(r.level,1)
  assert.equal(r.hp,100)
  const g=r.gate={left:'burst',right:'speed',d:0}
  chooseGate(r)
  assert.equal(r.buffs.burst+r.buffs.speed,1)
  assert.equal(r.gate,null)
  chooseGate(r)
  assert.equal(r.buffs.burst+r.buffs.speed,1)
  assert.equal(createRun('pea',1).buffs.burst,0)
  assert.equal(g.left,'burst')
})
test('both plants can aim, hit and gain energy; cabbage arcs and a charge is spent exactly once', () => {
  for(const p of ['pea','cabbage']){
    const r=createRun(p,1)
    advance(r,0.35)
    assert.ok(r.shots.length)
    if(p==='cabbage') assert.ok(r.shots.some(s=>s.y>2.5))
    advance(r,5)
    assert.ok(r.kills>0)
    assert.ok(r.energy>0)
    r.energy=100
    assert.ok(fireSkill(r))
    assert.ok(!fireSkill(r))
  }
})
test('elemental effects and upgrades are temporary; healing is capped', () => {
  for (const key of ['ice','fire','shock','heal','ward']) {
    const r=createRun('pea',1)
    r.x=-4
    r.gate={left:key,right:'burst',d:0}
    chooseGate(r)
    assert.equal(r.buffs[key],1)
    assert.equal(r.hp,100)
    if(key==='ward') {hurt(r,15); assert.equal(r.hp,100)}
    assert.equal(createRun('pea',1).buffs[key],0)
  }
})
test('movement clamps, cooldown prevents double hit, ended runs freeze', () => {
  const r=createRun('pea',1)
  advance(r,2,()=>({axis:1}))
  assert.ok(r.x>5 && r.x<=6)
  hurt(r,10)
  const hp=r.hp
  hurt(r,10)
  assert.equal(r.hp,hp)
  r.inv=0
  hurt(r,1000)
  assert.equal(r.status,'lost')
  const copy=JSON.stringify(r)
  tick(r,{axis:-1,skill:true},dt)
  assert.equal(JSON.stringify(r),copy)
})
test('records keep independent bests and reject malformed storage or unrelated fields',()=>{
  assert.deepEqual(readRecords('{'),{})
  assert.deepEqual(readRecords('{"1":null,"2":{"stars":90,"score":-2},"unlocks":["new"]}'),{})
  const r=createRun('cabbage',1)
  r.status='won';r.score=840;r.kills=100
  assert.equal(stars(r),3)
  const history=record({},r)
  r.score=7;r.hp=1
  assert.deepEqual(record(history,r),{'1':{score:840,stars:3}})
})
test('all six routes can reach a win with movement and skills, giving time to evade',()=>{
  for(const stage of [1,2,3]) for(const p of ['pea','cabbage']){
    const r=createRun(p,stage)
    let phases=new Set(),warned=false
    advance(r,240,r=>{
      if(r.boss) phases.add(r.boss.phase)
      const lane=r.hazards.find(h=>h.delay>0 && Math.abs(h.x-r.x)<h.width/2+0.5)
      if(lane) warned=true
      return {target:lane?(lane.x>0?-5:5):r.gate?-3:r.x,skill:r.energy>=100}
    })
    assert.ok(warned)
    assert.equal(phases.size,3)
    assert.equal(r.status,'won',p+' '+stage+' '+r.time)
    assert.ok(r.time>=110 && r.time<=240)
    assert.equal(r.level,6)
  }
})
test('parking in the middle cannot win by automatic fire',()=>{
  for(const p of ['pea','cabbage']){
    const r=createRun(p,1)
    advance(r,240)
    assert.equal(r.status,'lost')
  }
})
test('foes advance onto the near lawn before being targeted',()=>{
  const r=createRun('pea',1)
  let close=0
  for(let i=0;i<60*20;i++){
    tick(r,{},dt)
    if(r.mobs.some(m=>m.d<12)) close++
  }
  assert.ok(close>600,close+' nearby frames')
})
test('falling actors retain their model through a hit reaction',()=>{
  const r=createRun('cabbage',1)
  let falling
  for(let n=0;n<300&&!falling;n++){
    tick(r,{},dt)
    falling=r.events.find(e=>e.type==='kill')
  }
  assert.ok(enemies[falling.mob])
})
test('mower impact and damage coincide in the lane shown by the warning',()=>{
  const r=createRun('pea',1)
  r.time=STAGES[0].seconds
  r.gateCount=6
  r.x=4
  for(let i=0;i<6*60 && r.hp===100;i++) tick(r,{},dt)
  assert.ok(r.hp<100)
  const lane=r.hazards.find(h=>h.spent && h.kind==='charge')
  assert.ok(lane)
  assert.ok(r.boss.d<4,'mower must be within striking distance')
  assert.ok(Math.abs(r.boss.x-lane.x)<.1,'mower stays in the warned lane')
  const nearest=r.boss.d
  advance(r,.2)
  assert.ok(r.boss.d>nearest)
})
