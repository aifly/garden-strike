// Fixed-step, renderer-independent combat. Actors stand at terrain height.
// Shots and aim points use absolute world heights.
import {SPAWN, PURIFIER, MAZE_CHEST, SUPPLY, MOWER_RADIUS, walkable, slide, seek, seekMower, heightAt, blocked, clearLine} from './map.js'

const dist=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z)
const point=(a,h=0)=>({x:a.x,y:a.y+h,z:a.z})
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
const emit=(r,type,data={})=>r.events.push({type,...data})
const random=r=>(r.seed=(Math.imul(r.seed,1664525)+1013904223)>>>0)/4294967296
// Three nearby targets form the wave-three defense cluster. They sit around
// the purifier so the existing perimeter objective remains readable while the
// zombies gain a second, concrete thing to threaten.
const SUN_SEED_POINTS=[{x:-6,z:-17},{x:0,z:-18},{x:5,z:-16}]
const SUN_SEED_HP=90
const VINE_RADIUS=4.6
const VINE_DURATION=4.6
const VINE_COOLDOWN=0
// Potato mine is kept in the experimental simulation code, but is not part
// of the first playable build while its presentation is being redesigned.
const TACTICAL_MODES=['weapon','wall']
const MINE_RANGE=10
const MINE_ARM_TIME=1
const MINE_RADIUS=3.2
const MINE_DAMAGE=180
const MINE_MAX_CHARGES=2
const MINE_RECHARGE=12
const NUT_WALL_HP=450
const NUT_WALL_DURATION=25
const NUT_WALL_COOLDOWN=16
const kinds={
  walker:{hp:66,radius:.56,height:2.35,speed:2.65,damage:9,xp:1},
  runner:{hp:44,radius:.5,height:2.16,speed:6.9,damage:11,xp:1},
  shield:{hp:110,radius:.65,height:2.6,speed:2.45,damage:14,xp:2},
  thrower:{hp:88,radius:.54,height:2.3,speed:3.1,damage:10,xp:2},
  brute:{hp:330,radius:.89,height:3.25,speed:3,damage:20,xp:4},
  boss:{hp:14000,radius:MOWER_RADIUS,height:6,speed:4,damage:26,xp:0}
}
export const cards=[
  ['power','阳光增伤','所有武器伤害提升 25%'],
  ['haste','急速萌发','射速提升 25%'],
  ['mag','饱满豆荚','弹匣扩容 50%，立即装满'],
  ['fast','迅捷换弹','换弹时间缩短 40%'],
  ['ice','霜冻花粉','命中使敌人减速 45%，持续 2 秒'],
  ['burn','灼热花粉','命中点燃敌人，持续造成伤害'],
  ['chain','连锁闪电','命中时电击附近另一名敌人'],
  ['siphon','阳光汲取','每击败一名敌人，恢复 2 点耐久'],
  ['bark','藤蔓护盾','立即获得 60 点额外护盾'],
  ['roots','轻盈叶翼','冲刺耗力减半，闪避冷却缩短'],
  ['energy','聚光花蕊','技能充能加快 50%，立即充满'],
  ['focus','精准打击','豌豆爆头或卷心菜蓄力伤害提升 40%']
].map(([id,name,desc])=>({id,name,desc}))
// Stop when there are fewer than three unpicked upgrades left.
const maxLevel=cards.length-1

// First linear campaign route. The free-roam estate keeps using createRun,
// while this definition gates the same garden into five forward segments.
export const LEVEL_ONE_SEGMENTS=[
  {label:'南门草坪',mission:'清理南门草坪',start:{x:0,z:39},exit:{x:0,z:25},required:6,spawns:[['walker',0,33],['walker',-2,32],['walker',2,31],['runner',-3,29],['walker',3,28],['runner',0,27]]},
  {label:'花坛小径',mission:'清理花坛小径',start:{x:0,z:25},exit:{x:0,z:10},required:8,spawns:[['walker',-3,21],['walker',3,21],['runner',-4,19],['runner',4,18],['shield',-2,16],['walker',2,15],['runner',-3,13],['shield',3,12]]},
  {label:'喷泉广场',mission:'清理喷泉广场',start:{x:0,z:10},exit:{x:1,z:-17},required:8,spawns:[['walker',-4,4],['shield',-4,3],['thrower',-5,-1],['walker',-5,-2],['runner',-4,-6],['brute',3,-7],['shield',-2,-10],['walker',4,-12]]},
  {label:'温室前廊',mission:'突破温室前廊',start:{x:1,z:-17},exit:{x:0,z:-30},required:7,spawns:[['shield',-3,-21],['shield',3,-22],['runner',-4,-24],['runner',4,-25],['thrower',-3,-27],['walker',3,-28],['brute',0,-29]]},
  {label:'BOSS庭院',mission:'击败巨型园丁',start:{x:0,z:-30},exit:{x:0,z:-40},required:4,spawns:[['walker',-4,-34],['walker',4,-34],['shield',-3,-37],['runner',3,-37]],boss:{x:0,z:-46}}
]

export function createRun(plant='pea'){
  const capacity=plant==='pea'?30:plant==='vine'?18:plant==='chomper'?1:8
  const sunSeeds=SUN_SEED_POINTS.map((p,i)=>({x:p.x,z:p.z,label:'阳光种子 '+(i+1),kind:'seedling',max: SUN_SEED_HP,hp:SUN_SEED_HP,active:false,used:true,destroyed:false,hit:0}))
  const r={
    plant,status:'playing',time:0,seed:19482,id:0,
    ...SPAWN,y:heightAt(SPAWN.x,SPAWN.z),yaw:0,pitch:0,
    hp:100,stamina:100,energy:20,shield:0,inv:0,dodge:0,dash:0,rest:0,
    capacity,ammo:capacity,reloadTime:1.5,reload:0,kick:0,charge:0,
    cooldown:0,burst:0,firing:false,skill:0,chomperCooldown:0,
    level:1,xp:0,nextXp:5,kills:0,score:0,buffs:{},choices:[],
    wave:1,waveTime:0,progress:0,mission:'清剿草坪',objective:null,prompt:'',
    nextSpawn:5,pack:0,mobs:[],shots:[],hazards:[],events:[],
    sunSeeds,sunSeed:sunSeeds[0],seedTarget:sunSeeds[0],seedling:null,seedlingProgress:3,seedlingHit:0,
    vineAnchors:[],vineAnchor:null,vineNet:null,vineCharges:2,vineCooldown:0,vineReady:true,
    tacticalMode:'weapon',mineCharges:MINE_MAX_CHARGES,mineMaxCharges:MINE_MAX_CHARGES,
    mineRecharge:0,nutWallCooldown:0,potatoMines:[],nutWalls:[],
    items:[{...PURIFIER,kind:'purifier',used:false},{...MAZE_CHEST,kind:'chest',used:false},
      {...SUPPLY,kind:'supply',used:false},{x:-8,z:11,kind:'health',used:false}]
  }
  for(const [x,z] of [[2,25],[-4.2,25],[4.8,21],[-8.8,17],[2.8,13]])spawn(r,'walker',x,z)
  return r
}

export function createLevelRun(plant='pea'){
  const r=createRun(plant)
  r.levelMode='level1'
  r.levelId=1
  r.segment=0
  r.segmentCount=LEVEL_ONE_SEGMENTS.length
  r.levelSegment=1
  r.levelSegments=LEVEL_ONE_SEGMENTS.map((item,index)=>({label:item.label,state:index===0?'current':'locked'}))
  r.segmentLabel=LEVEL_ONE_SEGMENTS[0].label
  r.routeSegments=LEVEL_ONE_SEGMENTS.map(({label,exit})=>({label,exit}))
  r.routeExit={...LEVEL_ONE_SEGMENTS[0].exit}
  r.routeOpen=false
  r.routeKills=0
  r.routeRequired=LEVEL_ONE_SEGMENTS[0].required
  r.checkpoint=0
  r.checkpointLabel='南门草坪'
  r.checkpointState={x:r.x,z:r.z,hp:r.hp,ammo:r.ammo,energy:r.energy}
  r.levelTime=0
  r.bossSpawned=false
  r.mission=LEVEL_ONE_SEGMENTS[0].mission
  r.objective={...r.routeExit,label:'下一道花门'}
  r.levelObjective=r.objective
  r.levelKillsRemaining=r.routeRequired
  r.mobs.length=0
  spawnLevelSegment(r,0)
  return r
}

function spawnLevelSegment(r,index){
  const segment=LEVEL_ONE_SEGMENTS[index]
  r.segment=index
  r.levelSegment=index+1
  r.segmentLabel=segment.label
  r.mission=segment.mission
  r.routeExit={...segment.exit}
  r.routeOpen=false
  r.routeKills=0
  r.routeRequired=segment.required
  r.objective={...r.routeExit,label:index===LEVEL_ONE_SEGMENTS.length-1?'Boss庭院':'下一道花门'}
  r.levelObjective=r.objective
  r.levelKillsRemaining=segment.required
  if(Array.isArray(r.levelSegments))r.levelSegments.forEach((item,i)=>item.state=i<index?'complete':i===index?'current':'locked')
  r.segmentStartKills=r.kills
  r.nextSpawn=Infinity
  for(const [type,x,z] of segment.spawns)spawn(r,type,x,z)
  emit(r,'level-segment',{segment:index,label:segment.label,required:segment.required})
}

function constrainLevelPosition(r){
  const segment=LEVEL_ONE_SEGMENTS[r.segment]
  if(!segment)return
  // Once the final gate has summoned the boss, the player can enter the
  // courtyard and fight on the far side of the gate.
  if(r.segment===LEVEL_ONE_SEGMENTS.length-1 && r.bossSpawned){
    r.x=clamp(r.x,-18,18)
    return
  }
  // The first level follows the northbound garden path. Keep the player
  // behind the current flower gate until the segment is cleared.
  r.z=Math.max(r.z,segment.exit.z)
  r.x=clamp(r.x,-18,18)
}

function levelDirector(r,dt){
  r.levelTime=(r.levelTime||0)+dt
  const segment=LEVEL_ONE_SEGMENTS[r.segment]
  if(!segment)return
  r.routeKills=Math.max(0,r.kills-(r.segmentStartKills||0))
  r.progress=Math.min(1,r.routeKills/segment.required)
  r.levelKillsRemaining=Math.max(0,segment.required-r.routeKills)
  r.mission=segment.mission+(r.routeOpen?' · 前往花门':' · 还需击败 '+Math.max(0,segment.required-r.routeKills)+' 只')
  if(!r.routeOpen && r.routeKills>=segment.required && !r.mobs.length){
    r.routeOpen=true
    r.objective={...segment.exit,label:r.segment===LEVEL_ONE_SEGMENTS.length-1?'Boss入口':'下一道花门'}
    r.levelObjective=r.objective
    emit(r,'level-gate',{segment:r.segment,x:segment.exit.x,z:segment.exit.z})
  }
  if(!r.routeOpen)return
  if(dist(r,segment.exit)>4)return
  if(r.segment===LEVEL_ONE_SEGMENTS.length-1&&!r.bossSpawned){
    r.bossSpawned=true
    const boss=spawn(r,'boss',segment.boss.x,segment.boss.z)
    r.levelBoss=boss
    r.levelBossActive=true
    boss.sporeAt=r.time+3
    r.routeOpen=true
    r.objective={x:boss.x,z:boss.z,label:'巨型园丁'}
    r.levelObjective=r.objective
    r.mission='击败巨型园丁'
    emit(r,'boss',{text:'巨型园丁现身，守住温室入口'})
    return
  }
  if(r.segment<LEVEL_ONE_SEGMENTS.length-1){
    r.checkpoint=r.segment+1
    r.checkpointLabel=LEVEL_ONE_SEGMENTS[r.checkpoint].label
    r.checkpointState={x:segment.exit.x,z:segment.exit.z,hp:Math.min(100,r.hp+25),ammo:r.capacity,energy:Math.max(40,r.energy)}
    r.hp=r.checkpointState.hp;r.ammo=r.checkpointState.ammo;r.energy=r.checkpointState.energy
    spawnLevelSegment(r,r.segment+1)
    emit(r,'checkpoint',{segment:r.checkpoint,label:LEVEL_ONE_SEGMENTS[r.checkpoint].label})
    return
  }
}

export function spawn(r,type,x,z){
  const spec=kinds[type]
  const m={...spec,x,z,y:heightAt(x,z),yaw:Math.atan2(r.x-x,z-r.z),type,id:++r.id,
    max:spec.hp,hit:0,attack:0,cast:.55,phase:1,stun:0,ice:0,burn:0,burnTick:0,vine:0,target:'player'}
  r.mobs.push(m)
  return m
}

// C-like command layers can call this helper directly or send {vine:true}
// through tick. Two charges may be placed in one run and each field lasts 4.6s.
export function deployVine(r,at={x:r.x,z:r.z}){
  if(r.status!=='playing'||r.plant!=='vine'||r.vineCharges<=0||r.vineCooldown>0)return false
  const x=Number(at?.x),z=Number(at?.z)
  if(!Number.isFinite(x)||!Number.isFinite(z)||dist(r,{x,z})>14||!walkable(x,z,.7))return false
  const anchor={id:++r.id,x,z,radius:VINE_RADIUS,remaining:VINE_DURATION,duration:VINE_DURATION}
  r.vineAnchors.push(anchor)
  r.vineAnchor=anchor
  r.vineCharges--
  r.vineCooldown=VINE_COOLDOWN
  if(r.vineAnchors.length===2){
    r.vineNet={a:r.vineAnchors[0],b:r.vineAnchors[1],remaining:VINE_DURATION,duration:VINE_DURATION}
    r.vineReady=false
    emit(r,'vine',{x,z,radius:anchor.radius,duration:anchor.duration,closed:true})
  }else{
    r.vineReady=true
    emit(r,'vine',{x,z,radius:anchor.radius,duration:anchor.duration,closed:false})
  }
  return true
}

// V cycles the current tactical slot. Weapon keeps the existing fire controls,
// while mine and wall reserve the primary click for a ground placement command.
export function cycleTactical(r){
  const index=TACTICAL_MODES.indexOf(r.tacticalMode)
  r.tacticalMode=TACTICAL_MODES[(index<0?0:index+1)%TACTICAL_MODES.length]
  emit(r,'tactical-mode',{mode:r.tacticalMode})
  return r.tacticalMode
}

function validTacticalPoint(r,at,range,minRange=2.2){
  const x=Number(at?.x),z=Number(at?.z)
  const distance=Number.isFinite(x)&&Number.isFinite(z)?dist(r,{x,z}):Infinity
  if(!Number.isFinite(x)||!Number.isFinite(z)||distance<minRange||distance>range||!walkable(x,z,.7))return null
  return {x,z,y:heightAt(x,z)}
}

function spawnNutWall(r,at,source='manual'){
  const wall={id:++r.id,kind:'nut-wall',x:at.x,y:at.y,z:at.z,
    hp:NUT_WALL_HP,max:NUT_WALL_HP,remaining:NUT_WALL_DURATION,
    duration:NUT_WALL_DURATION,hit:0,source,angle:r.yaw,destroyed:false}
  r.nutWalls.push(wall)
  emit(r,'nut-wall',{x:wall.x,y:wall.y+1.2,z:wall.z,hp:wall.hp,max:wall.max,source})
  return wall
}

export function deployTactical(r,kind=r.tacticalMode,at={x:r.x,z:r.z}){
  if(r.status!=='playing'||!TACTICAL_MODES.includes(kind)||kind==='weapon')return false
  const point=validTacticalPoint(r,at,MINE_RANGE,kind==='wall'?3.4:2.2)
  if(!point)return false
  if(kind==='mine'){
    if(r.mineCharges<=0)return false
    const mine={id:++r.id,kind:'potato-mine',x:point.x,y:point.y,z:point.z,
      radius:MINE_RADIUS,arm:MINE_ARM_TIME,remaining:MINE_ARM_TIME,
      active:false,triggered:false,hit:0,damage:MINE_DAMAGE}
    r.potatoMines.push(mine)
    r.mineCharges--
    if(r.mineCharges<MINE_MAX_CHARGES&&r.mineRecharge<=0)r.mineRecharge=MINE_RECHARGE
    emit(r,'mine-place',{x:mine.x,y:mine.y+.24,z:mine.z,arm:mine.arm,radius:mine.radius,charges:r.mineCharges})
    return true
  }
  if(r.nutWallCooldown>0||r.nutWalls.some(w=>w.hp>0&&!w.destroyed))return false
  spawnNutWall(r,point,'manual')
  r.nutWallCooldown=NUT_WALL_COOLDOWN
  return true
}

function damageNutWall(r,wall,amount,source){
  if(!wall||wall.hp<=0||r.status!=='playing')return
  wall.hp=Math.max(0,wall.hp-amount)
  wall.hit=.22
  emit(r,'nut-wall-hit',{x:wall.x,y:wall.y+1.2,z:wall.z,amount,source:source?.type,hp:wall.hp,max:wall.max})
  if(wall.hp>0)return
  wall.destroyed=true
  wall.remaining=0
  emit(r,'nut-wall-break',{x:wall.x,y:wall.y+1.2,z:wall.z})
}

function updateTactical(r,dt){
  r.nutWallCooldown=Math.max(0,r.nutWallCooldown-dt)
  if(r.mineCharges<MINE_MAX_CHARGES){
    r.mineRecharge=Math.max(0,r.mineRecharge-dt)
    if(r.mineRecharge<=0){
      r.mineCharges++
      if(r.mineCharges<MINE_MAX_CHARGES)r.mineRecharge=MINE_RECHARGE
      emit(r,'mine-recharge',{charges:r.mineCharges,max:MINE_MAX_CHARGES})
    }
  }else r.mineRecharge=0
  for(const mine of r.potatoMines){
    if(mine.triggered)continue
    if(!mine.active){
      mine.arm=Math.max(0,mine.arm-dt)
      mine.remaining=mine.arm
      if(mine.arm<=0){
        mine.active=true
        emit(r,'mine-armed',{x:mine.x,y:mine.y+.24,z:mine.z,radius:mine.radius})
      }
      continue
    }
    const target=r.mobs.find(m=>m.hp&&dist(m,mine)<=mine.radius+m.radius)
    if(!target)continue
    mine.triggered=true
    mine.active=false
    mine.remaining=0
    emit(r,'mine-trigger',{x:mine.x,y:mine.y+.24,z:mine.z,radius:mine.radius})
    explode(r,mine,mine.radius,mine.damage)
  }
  for(const wall of r.nutWalls){
    if(wall.hp<=0||wall.destroyed)continue
    wall.remaining=Math.max(0,wall.remaining-dt)
    wall.hit=Math.max(0,wall.hit-dt)
    if(wall.remaining<=0){
      wall.destroyed=true
      wall.hp=0
      emit(r,'nut-wall-expire',{x:wall.x,y:wall.y+1.2,z:wall.z})
    }
  }
  r.potatoMines=r.potatoMines.filter(m=>!m.triggered)
  r.nutWalls=r.nutWalls.filter(w=>!w.destroyed)
}

function restoreWeaponAfterMineDepletion(r){
  if(r.tacticalMode!=='mine'||r.mineCharges>0)return
  r.tacticalMode='weapon'
  emit(r,'tactical-mode',{mode:'weapon'})
}

function distanceToVine(m,anchors){
  if(anchors.length<1)return Infinity
  const a=anchors[0]
  if(anchors.length<2)return dist(m,a)
  const b=anchors[1]
  const dx=b.x-a.x,dz=b.z-a.z
  const len2=dx*dx+dz*dz
  const t=len2?clamp(((m.x-a.x)*dx+(m.z-a.z)*dz)/len2,0,1):0
  return Math.hypot(m.x-(a.x+dx*t),m.z-(a.z+dz*t))
}

function updateVine(r,dt){
  r.vineCooldown=Math.max(0,r.vineCooldown-dt)
  if(!r.vineAnchors.length)return
  for(const a of r.vineAnchors)a.remaining=Math.max(0,a.remaining-dt)
  if(r.vineNet)r.vineNet.remaining=Math.max(0,r.vineNet.remaining-dt)
  const remaining=r.vineNet?.remaining ?? r.vineAnchors[0].remaining
  if(remaining<=0){
    r.vineAnchors.length=0
    r.vineAnchor=null
    r.vineNet=null
    r.vineCharges=2
    r.vineReady=true
    emit(r,'vine-reset')
    return
  }
  for(const m of r.mobs){
    if(!m.hp||distanceToVine(m,r.vineAnchors)>VINE_RADIUS)continue
    m.vine=Math.max(m.vine,.42)
    m.stun=Math.max(m.stun,.08)
  }
}

function liveSeeds(r){return r.sunSeeds.filter(seed=>seed.active&&!seed.destroyed)}

function activateSeeds(r){
  for(const seed of r.sunSeeds){
    seed.active=true
    seed.used=false
    seed.destroyed=false
    seed.hp=seed.max
    seed.hit=0
    if(!r.items.includes(seed))r.items.push(seed)
  }
  r.seedlingProgress=r.sunSeeds.length
  r.seedling=r.sunSeeds[0]
  r.sunSeed=r.seedling
  r.seedTarget=r.seedling
}

function syncSeedling(r){
  const alive=liveSeeds(r)
  r.seedlingProgress=alive.length
  r.seedling=alive[0]||r.sunSeeds[0]
  r.sunSeed=r.seedling
  r.seedTarget=r.seedling
  for(const seed of r.sunSeeds)seed.hit=Math.max(0,seed.hit-.08)
  return alive
}

function damageSeed(r,seed,amount,source){
  if(!seed||!seed.active||seed.destroyed||r.status!=='playing')return
  seed.hp=Math.max(0,seed.hp-amount)
  seed.hit=.22
  r.seedlingHit++
  emit(r,'seed-hit',{x:seed.x,y:heightAt(seed.x,seed.z)+1,z:seed.z,amount,source:source?.type})
  if(seed.hp>0)return
  seed.active=false
  seed.used=true
  seed.destroyed=true
  emit(r,'seed-lost',{x:seed.x,y:heightAt(seed.x,seed.z)+1,z:seed.z})
  syncSeedling(r)
  if(!liveSeeds(r)){
    r.status='lost'
    emit(r,'objective-lost',{text:'阳光种子全部失守'})
  }
}

function chooseSeed(r,m,playerDistance){
  if(r.wave!==3)return null
  const seed=liveSeeds(r).sort((a,b)=>dist(m,a)-dist(m,b))[0]
  if(!seed)return null
  const distance=dist(m,seed)
  return distance<playerDistance-4||distance<2.6?seed:null
}

function chooseNutWall(r,m,playerDistance){
  const wall=r.nutWalls.filter(w=>w.hp>0&&!w.destroyed)
    .sort((a,b)=>dist(m,a)-dist(m,b))[0]
  if(!wall)return null
  const distance=dist(m,wall)
  return distance<playerDistance-2||distance<3.1?wall:null
}

function offer(r){
  const pool=cards.filter(c=>!r.buffs[c.id])
  r.choices=[]
  for(let i=0;i<3;i++)r.choices.push(pool.splice(Math.floor(random(r)*pool.length),1)[0])
  r.status='choice'
  r.burst=0
  emit(r,'choose')
}

export function pick(r,index){
  if(r.status!=='choice'||!Number.isInteger(index)||!r.choices[index])return false
  const {id,name}=r.choices[index]
  r.buffs[id]=true
  if(id==='mag'){r.capacity*=1.5;r.ammo=r.capacity;r.reload=0}
  if(id==='fast'){r.reloadTime*=.6;r.reload*=.6}
  if(id==='bark')r.shield+=60
  if(id==='energy')r.energy=100
  r.xp-=r.nextXp
  r.level++
  r.nextXp+=5
  r.choices=[]
  r.status='playing'
  emit(r,'upgrade',{text:name})
  return true
}

function charge(r,n){
  if(r.skill>0)return
  r.energy=Math.min(100,r.energy+n*(r.buffs.energy?1.5:1))
}

function hurt(r,source,n){
  if(r.inv>0||r.status!=='playing')return
  const absorb=Math.min(r.shield,n)
  r.shield-=absorb
  r.hp=Math.max(0,r.hp-n+absorb)
  r.inv=.9
  emit(r,'hurt',{x:source.x,y:source.y??heightAt(source.x,source.z),z:source.z,amount:n-absorb})
  if(!r.hp)r.status='lost'
}

function damage(r,m,n,y,headshot=false){
  if(m.hp<=0||r.status!=='playing')return
  m.hp=Math.max(0,m.hp-n)
  m.hit=.12
  emit(r,'hit',{x:m.x,y,z:m.z,damage:Math.round(n),headshot})
  if(m.hp>0)return
  emit(r,'kill',{...point(m),mob:m.type,yaw:m.yaw,id:m.id})
  r.kills++
  if(m.type==='boss'){
    r.levelBossActive=false
    r.levelBoss=m
    r.status='won'
    r.progress=1
    r.score+=5000
    return
  }
  r.xp+=m.xp
  r.score+=m.xp*100
  charge(r,3*m.xp)
  if(r.buffs.siphon)r.hp=Math.min(100,r.hp+2)
  if(r.kills%8===0)r.items.push({x:m.x,z:m.z,kind:'health',used:false,expires:r.time+35})
}

function strike(r,m,n,y,headshot=false){
  if(r.buffs.ice)m.ice=2
  if(r.buffs.burn)m.burn=1.65
  damage(r,m,n,y,headshot)
  charge(r,Math.min(n,120)*.032)
  if(r.buffs.chain){
    const next=r.mobs.find(o=>o!==m&&o.hp>0&&dist(m,o)<5&&clearLine(point(m,1),point(o,1)))
    if(next)damage(r,next,n*.45,next.y+1)
  }
}

function explode(r,p,radius,n){
  emit(r,'blast',{...point(p),radius})
  for(const m of r.mobs){
    if(!m.hp||dist(p,m)>radius+m.radius)continue
    if(Math.abs(m.y-p.y)>radius+m.height||!clearLine(point(p,.36),point(m,1)))continue
    strike(r,m,n,m.y+1)
  }
}

function movePlayer(r,i,dt){
  r.yaw=i.yaw??r.yaw
  r.pitch=i.pitch??r.pitch
  const x=i.x||0,z=i.z||0,length=Math.hypot(x,z)
  if(i.dodge&&!r.dodge){
    r.dodge=r.buffs.roots?1.35:2
    r.inv=Math.max(.34,r.inv)
    r.dash=.24
    r.dx=length?x/length:Math.sin(r.yaw)
    r.dz=length?z/length:-Math.cos(r.yaw)
  }
  r.sprinting=!!(length&&i.sprint&&!i.aim&&!r.dash&&r.stamina>0&&!r.exhausted)
  if(r.sprinting){
    r.stamina=Math.max(0,r.stamina-dt*(r.buffs.roots?11:22))
    r.exhausted=!r.stamina
    r.rest=.65
  }else if(!r.rest){
    r.stamina=Math.min(100,r.stamina+30*dt)
    if(r.stamina>20)r.exhausted=false
  }
  if(r.dash>0){
    const step=Math.min(r.dash,dt)*22
    slide(r,r.dx*step,r.dz*step)
    r.dash=Math.max(0,r.dash-dt)
  }else if(length){
    const step=dt*(r.sprinting?10:i.aim?4.1:6.25)/Math.max(1,length)
    slide(r,x*step,z*step)
  }
}

// The crosshair is camera-relative. Converge from the muzzle to the
// selected point, with a small correction near the silhouette, then let
// the projectile travel independently. Cover can intercept it at any time.
function target(r,i,origin){
  const reach=70*Math.cos(r.pitch)
  const aim=i.aimPoint??{x:r.x+Math.sin(r.yaw)*reach,y:origin.y+70*Math.sin(r.pitch),z:r.z-Math.cos(r.yaw)*reach}
  const d=dist(origin,aim)||.001
  const dx=(aim.x-origin.x)/d,dz=(aim.z-origin.z)/d
  let best=d+1,result=aim
  for(const m of r.mobs){
    if(!m.hp)continue
    const x=m.x-origin.x,z=m.z-origin.z
    const t=x*dx+z*dz
    if(t<0||t>best||t>50)continue
    const margin=Math.min(.62,.14+t*(i.aim?.018:.013))
    const y=origin.y+t*(aim.y-origin.y)/d
    if(Math.abs(x*dz-z*dx)>m.radius+margin||y<m.y-margin||y>m.y+m.height+margin)continue
    const hit={x:m.x,y:clamp(y,m.y+.28,m.y+m.height-.22),z:m.z}
    if(clearLine(origin,hit)){result=hit;best=t}
  }
  return result
}

function arc(r,kind,from,to,duration,peak,extra={}){
  r.shots.push({kind,...from,from,to,duration,peak,age:0,...extra})
}

// Use the firing solution for both the aiming preview and the released shell.
export function cabbageTarget(r,input,aim=target(r,input,point(r,1.44))){
  const d=dist(r,aim),t=Math.min(1,(34+r.charge*14)/(d||1))
  const x=r.x+(aim.x-r.x)*t,z=r.z+(aim.z-r.z)*t
  return {from:point(r,1.44),to:{x,y:heightAt(x,z)+.2,z},
    duration:.23+d*t/42,peak:1.65+.12*d*t,radius:3.55+r.charge*2}
}

function reload(r){
  if(r.reload||r.ammo===r.capacity)return
  r.reload=r.reloadTime
  r.burst=0
  emit(r,'reload')
}

function weapon(r,i,dt){
  if(r.plant==='chomper')return chomperWeapon(r,i,dt)
  const pea=r.plant==='pea'||r.plant==='vine'
  if(r.reload){
    r.reload=Math.max(0,r.reload-dt)
    if(r.reload<1e-8){r.reload=0;r.ammo=r.capacity}
  }
  if(i.reload)reload(r)
  if(!pea)r.charge=i.aim?Math.min(1,r.charge+dt):0
  const idle=!r.firing&&!r.burst
  if(i.fire&&!r.firing&&!r.reload)r.burst=pea?3:1
  r.firing=!!i.fire
  r.cooldown=Math.max(idle?0:-dt,r.cooldown-dt)
  const cast=i.skill&&r.energy>=100
  const trigger=(r.firing||r.burst)&&r.cooldown<=1e-8
  if(!cast&&(!trigger||r.reload))return
  const from=point(r,1.44)
  const to=target(r,i,from)
  const distance=dist(from,to)
  if(cast){
    r.skill=5
    r.energy=0
    r.inv=Math.max(r.inv,.85)
    r.reload=0
    r.ammo=r.capacity
    emit(r,'skill',{text:pea?(r.plant==='vine'?'藤蔓爆发':'万豆齐发'):'陨石重击'})
    if(pea)explode(r,from,10,160)
    else{
      const t=Math.min(1,36/(distance||1))
      const x=r.x+(to.x-r.x)*t,z=r.z+(to.z-r.z)*t
      explode(r,{x,y:heightAt(x,z)+.15,z},9,440)
    }
  }
  if(!trigger)return
  r.kick=1
  r.burst=Math.max(0,r.burst-1)
  r.ammo--
  const delay=(pea?.125:.8)/(r.buffs.haste?1.25:1)/(r.skill?1.55:1)
  r.cooldown+=delay
  const power=(r.buffs.power?1.25:1)*(r.skill?1.4:1)
  if(pea){
    const speed=82/(Math.hypot(distance,to.y-from.y)||1)
    r.shots.push({kind:'pea',...from,vx:(to.x-from.x)*speed,vy:(to.y-from.y)*speed,
      vz:(to.z-from.z)*speed,age:0,damage:22*power})
  }else{
    const forecast=cabbageTarget(r,i,to)
    arc(r,'cabbage',from,forecast.to,forecast.duration,forecast.peak,
      {radius:forecast.radius,damage:(130+r.charge*145)*power*(1+(r.buffs.focus?.4*r.charge:0))})
    r.charge=0
  }
  emit(r,'fire',{...from,tx:to.x,ty:to.y,tz:to.z,cab:!pea})
  if(!r.ammo)reload(r)
}

// The chomper is a close-range plant. Its primary attack is a 55 degree bite
// cone with a short recovery window, so aiming and movement remain meaningful
// instead of turning it into another ranged weapon.
function chomperTargets(r,range=4.6,halfAngle=Math.PI*55/360){
  const fx=Math.sin(r.yaw),fz=-Math.cos(r.yaw)
  const origin=point(r,1.1)
  return r.mobs.filter(m=>{
    if(!m.hp||dist(r,m)>range+m.radius)return false
    const dx=m.x-r.x,dz=m.z-r.z,d=Math.hypot(dx,dz)||1
    if((dx*fx+dz*fz)/d<Math.cos(halfAngle))return false
    return clearLine(origin,point(m,Math.min(1.25,m.height*.62)))
  }).sort((a,b)=>dist(r,a)-dist(r,b))
}

function chomperWeapon(r,i,dt){
  r.chomperCooldown=Math.max(0,r.chomperCooldown-dt)
  r.firing=!!i.fire
  r.cooldown=r.chomperCooldown
  const cast=i.skill&&r.energy>=100
  if(cast){
    r.skill=5
    r.energy=0
    r.inv=Math.max(r.inv,.85)
    r.kick=1
    const targets=chomperTargets(r,5.2,Math.PI*62/360)
    for(const m of targets.slice(0,4))strike(r,m,190*(r.buffs.power?1.25:1),m.y+1)
    const lead=targets[0]||{x:r.x+Math.sin(r.yaw)*4.4,y:r.y+1.1,z:r.z-Math.cos(r.yaw)*4.4}
    emit(r,'skill',{text:'大嘴花狂咬',x:lead.x,y:lead.y,z:lead.z,bite:true})
  }
  if(!i.fire||r.chomperCooldown>1e-8)return
  const target=chomperTargets(r)[0]
  r.kick=1
  r.chomperCooldown=.95/(r.buffs.haste?1.25:1)/(r.skill?1.55:1)
  r.cooldown=r.chomperCooldown
  if(target){
    const damageAmount=78*(r.buffs.power?1.25:1)*(r.skill?1.4:1)
    strike(r,target,damageAmount,target.y+Math.min(1.35,target.height*.62))
    emit(r,'fire',{x:r.x,y:r.y+1.1,z:r.z,tx:target.x,ty:target.y+1,tz:target.z,cab:false,bite:true})
  }else{
    emit(r,'fire',{x:r.x,y:r.y+1.1,z:r.z,tx:r.x+Math.sin(r.yaw)*4.4,ty:r.y+1,tz:r.z-Math.cos(r.yaw)*4.4,cab:false,bite:true})
  }
}

function peaFlight(r,s,dt){
  // Subdivide fast rounds to keep thin walls and small silhouettes solid.
  const steps=Math.ceil(dt*82/.24)
  s.age+=dt
  for(let k=0;k<steps;k++){
    s.x+=s.vx*dt/steps
    s.y+=s.vy*dt/steps
    s.z+=s.vz*dt/steps
    if(blocked(s.x,s.y,s.z))return false
    for(const m of r.mobs){
      const h=(s.y-m.y)/m.height
      if(!m.hp||h<0||h>1||(s.x-m.x)**2+(s.z-m.z)**2>m.radius*m.radius)continue
      const head=h>.595
      const frontal=m.type==='shield'&&s.vz*Math.cos(m.yaw)-s.vx*Math.sin(m.yaw)>34
      const multiplier=head?1.8*(r.buffs.focus?1.4:1):frontal?.28:1
      strike(r,m,s.damage*multiplier,s.y,head)
      return false
    }
  }
  return s.age<1.5
}

function fly(r,s,dt){
  if(s.kind==='pea')return peaFlight(r,s,dt)
  s.age+=dt
  const t=Math.min(1,s.age/s.duration)
  const prev=point(s)
  for(const k of ['x','y','z'])s[k]=s.from[k]+t*(s.to[k]-s.from[k])
  s.y+=4*t*(1-t)*s.peak
  if(!clearLine(prev,s)){
    if(s.kind==='cabbage')explode(r,prev,s.radius,s.damage)
    else s.hazard.cancelled=true
    return false
  }
  if(t<1)return true
  if(s.kind==='cabbage')explode(r,s,s.radius,s.damage)
  return false
}

function throwSpore(r,m){
  const delay=1.32
  const h={kind:'spore',x:r.x,z:r.z,tx:r.x,tz:r.z,width:5.2,total:delay,delay,damage:10}
  r.hazards.push(h)
  arc(r,'spore',point(m,m.height*.78),point(r,.2),delay,m.type==='boss'?5.8:3.7,{hazard:h})
  emit(r,'warning')
}

function planCharge(r,m,d){
  const boss=m.type==='boss'
  const dx=(r.x-m.x)/d,dz=(r.z-m.z)/d
  // Trace the same terrain and radius used during the actual rush.
  let length=0,y=m.y
  for(let t=.2;t<d+4;t+=.2){
    const x=m.x+dx*t,z=m.z+dz*t,h=heightAt(x,z)
    if(!walkable(x,z,boss?m.radius:.65)||Math.abs(h-y)>.24)break
    length=t
    y=h
  }
  if(length<d-.65)return false
  const delay=boss?1.55-.14*m.phase:1.1
  m.yaw=Math.atan2(dx,-dz)
  m.rush={kind:'charge',x:m.x,z:m.z,tx:m.x+dx*length,tz:m.z+dz*length,
    width:boss?5.3:2.8,delay,total:delay,dx,dz,length,travel:0,spent:false}
  r.hazards.push(m.rush)
  emit(r,'warning')
  return true
}

function rush(r,m,dt){
  const h=m.rush
  if(h.delay>0)return
  h.travel=Math.min(h.length,h.travel+dt*(m.type==='boss'?23:17))
  const x=h.x+h.dx*h.travel,z=h.z+h.dz*h.travel
  if(m.type==='boss'&&!walkable(x,z,m.radius))h.travel=h.length
  else{
    m.x=x
    m.z=z
    m.y=heightAt(x,z)
  }
  if(!h.spent&&dist(m,r)<h.width*.5&&Math.abs(r.y-m.y)<1.7){
    h.spent=true
    hurt(r,m,m.damage)
  }
  if(h.travel>=h.length){
    h.cancelled=true
    m.rush=null
    m.stun=m.type==='boss'?1.6:1.1
    m.cast=m.type==='boss'?5.4-.75*m.phase:5
  }
}

function updateHazard(r,h,dt){
  if(h.cancelled)return false
  h.delay-=dt
  if(h.kind==='spore'&&h.delay<=0){
    if(h.delay<=-3)return false
    if(dist(r,h)<h.width/2&&Math.abs(heightAt(h.x,h.z)-r.y)<1.5)hurt(r,h,h.damage)
  }
  return true
}

function updateMob(r,m,dt){
  for(const k of ['hit','ice','burn','burnTick','stun','attack','cast','vine'])m[k]=Math.max(0,m[k]-dt)
  if(m.burn&&!m.burnTick){
    m.burnTick=.4
    damage(r,m,9,m.y+1)
  }
  if(!m.hp){
    if(m.rush)m.rush.cancelled=true
    return
  }
  if(m.rush)return rush(r,m,dt)
  if(m.stun)return
  const d=dist(m,r)
  const boss=m.type==='boss'
  const seed=chooseSeed(r,m,d)
  const wall=chooseNutWall(r,m,d)
  const wallDistance=wall?dist(m,wall):Infinity
  const seedDistance=seed?dist(m,seed):Infinity
  const wallTarget=!!wall&&(!seed||wallDistance<=seedDistance+1.2)
  const target=wallTarget?wall:seed||r
  const targetDistance=wallTarget?wallDistance:seed?seedDistance:d
  const targetPoint=wallTarget
    ?{x:wall.x,y:wall.y+1.2,z:wall.z}
    :seed?{x:seed.x,y:heightAt(seed.x,seed.z)+1,z:seed.z}:point(r,1.3)
  const inSight=targetDistance<32&&clearLine(point(m,1.3),targetPoint)
  if(wallTarget){
    m.target='nut-wall'
    const reach=m.radius+1.05
    if(targetDistance<reach&&!m.attack){
      damageNutWall(r,wall,m.damage,m)
      m.attack=1.45
    }
  }else if(seed){
    m.target='seed'
    const reach=m.radius+1.05
    if(targetDistance<reach&&!m.attack){
      damageSeed(r,seed,8,m)
      m.attack=1.45
    }
  }else m.target='player'
  if(boss){
    const phase=m.hp>m.max*.66?1:m.hp>m.max*.32?2:3
    if(m.phase!==phase){
      m.phase=phase
      reinforce(r,['runner','runner',phase===2?'shield':'brute','thrower'])
      emit(r,'boss',{text:phase===2?'增援抵达，注意两翼':'巨型园丁进入狂暴状态'})
    }
    if(r.time>=m.sporeAt&&(phase>1&&inSight||!inSight&&d<25)){
      m.sporeAt=r.time+8-phase
      throwSpore(r,m)
    }
  }
  if(m.type==='thrower'&&inSight&&d<=25&&!m.cast){
    throwSpore(r,m)
    m.cast=5.6
  }
  if((boss||m.type==='brute')&&inSight&&!m.cast&&d>1.6&&d<(boss?30:17)){
    if(planCharge(r,m,d))return
  }
  const reach=m.radius+1.05
  if(!wallTarget&&!seed&&inSight&&d<reach&&!m.attack&&Math.abs(r.y-m.y)<1.4){
    hurt(r,m,boss?15:m.damage)
    m.attack=1.45
  }
  if(!m.direction||r.time>=m.pathAt){
    m.direction=wallTarget?seek(m,wall):seed?seek(m,seed):boss?seekMower(m,r):seek(m,r)
    m.pathAt=r.time+.14
  }
  const {x,z}=m.direction
  const yaw=Math.atan2(x,-z)
  if(m.type==='shield'){
    const diff=yaw-m.yaw
    m.yaw+=clamp(Math.atan2(Math.sin(diff),Math.cos(diff)),-1.55*dt,1.55*dt)
  }else m.yaw=yaw
  const stop=inSight&&(targetDistance<reach-.28||m.type==='thrower'&&d<15)
  const speed=stop?0:m.speed*(m.ice?.55:1)*(m.vine?.24:1)
  let vx=x*speed,vz=z*speed
  // Avoid stacking enemies in doorways. Limit repulsion so they can
  // still push through a formation while following a shared flow field.
  for(const other of r.mobs){
    if(other===m||!other.hp||Math.abs(m.y-other.y)>1.3)continue
    const gap=dist(other,m), desired=m.radius+other.radius+.26
    if(gap>=desired||!gap)continue
    const push=(desired-gap)/gap*3
    vx+=(m.x-other.x)*push
    vz+=(m.z-other.z)*push
  }
  slide(m,vx*dt,vz*dt,boss?m.radius:.65)
}

// Pressure increases from small scouting groups to mixed flanking packs.
// Keep the first wave north of the forecourt, then use all three approaches.
const packs=[
  [],
  [['walker','walker'],['runner','walker','walker']],
  [['walker','runner','shield'],['thrower','walker','runner']],
  [['walker','shield','runner','walker'],['thrower','walker','runner'],['brute','walker','walker']],
  [['brute','runner','walker','walker'],['runner','shield','thrower','walker'],['runner','runner','shield','walker']],
  [['runner','walker'],['shield','runner'],['thrower','walker']]
]
function reinforce(r,types){
  const angle=r.wave===1?(random(r)-.5)*1.6:random(r)*Math.PI*2
  for(let i=0;i<types.length;i++){
    const type=types[i]
    for(let j=0;j<40;j++){
      const a=angle+i*.3+(j>4?random(r)*Math.PI*2:0)
      const d=20+random(r)*12
      const x=r.x+Math.sin(a)*d,z=r.z-Math.cos(a)*d
      if(!walkable(x,z,.75))continue
      if(r.mobs.some(m=>(x-m.x)**2+(z-m.z)**2<3))continue
      spawn(r,type,x,z)
      break
    }
  }
}

// Restrict the mower's entrance to broad lawns. A clear line to the
// player is preferable, but a player inside the maze may have none.
function enterMower(r){
  const lawns=[[0,-16],[-10,0],[11,12],[2,21],[23,-4],[36,5],[-34,-5],
    [-2,-42],[-42,-1],[-36,8],[7,34],[40,19],[41,-11]]
  let best=Infinity, entrance
  for(const [x,z] of lawns){
    const p={x,y:1.4,z}
    const d=dist(r,p)
    if(d<15||!walkable(x,z,3))continue
    const cost=Math.abs(d-23)+(clearLine(p,point(r,1.4))?0:10)
    if(cost<best){best=cost;entrance=p}
  }
  const boss=spawn(r,'boss',entrance.x,entrance.z)
  boss.sporeAt=r.time+3
  r.objective={x:boss.x,z:boss.z,label:'巨型园丁'}
}

function nextWave(r){
  r.wave++
  r.waveTime=0
  r.pack=0
  r.progress=0
  r.nextSpawn=r.time+1
  r.hp=Math.min(100,r.hp+(r.wave===3?40:20))
  r.objective=null
  if(r.wave===2){
    r.mission=r.items[0].used?'拦截温室援军':'启动温室净化器'
    r.objective={...PURIFIER,label:'温室净化器'}
  }
  if(r.wave===3){
    activateSeeds(r)
    r.mission='保护阳光种子'
    r.objective={x:-10,z:-18,label:'阳光种子阵',radius:20}
  }
  if(r.wave===4)r.mission='抵御围攻'
  if(r.wave===5){
    r.mission='击败巨型园丁'
    enterMower(r)
    r.nextSpawn=r.time+8
  }
  emit(r,r.wave===5?'boss':'evolve',{text:'第 '+r.wave+' 波 · '+r.mission})
}

function director(r,dt){
  r.waveTime+=dt
  const distance=dist(r,PURIFIER)
  if(r.wave===2){
    const active=r.items[0].used
    r.progress=Math.min(active?1:.95,r.waveTime/46)
    if(active)r.mission='拦截温室援军'
    if(r.progress>=1)nextWave(r)
  }else if(r.wave===5){
    const m=r.mobs.find(m=>m.type==='boss')
    if(m){
      r.progress=1-m.hp/m.max
      r.objective={x:m.x,z:m.z,label:'巨型园丁'}
    }
  }else{
    const defending=r.wave===3
    if(defending&&!r.objective){
      if(!liveSeeds(r).length)activateSeeds(r)
      r.objective={x:-10,z:-18,label:'阳光种子阵',radius:20}
    }
    const alive=defending?syncSeedling(r):null
    if(defending&& !alive.length){r.status='lost';return}
    const center=defending?r.objective:PURIFIER
    const outside=defending&&dist(r,center)>r.objective.radius
    if(defending)r.mission=outside?'返回阳光种子阵':'保护阳光种子'
    if(!outside)r.progress=Math.min(1,r.progress+dt/[0,45,0,82,108][r.wave])
    if(r.progress>=1)nextWave(r)
  }
  if(r.time>=r.nextSpawn&&r.mobs.length<20){
    const pool=packs[r.wave]
    reinforce(r,pool[r.pack++%pool.length])
    r.nextSpawn=r.time+[0,4.4,4.75,4.05,3.85,7.5][r.wave]
  }
}

const prompts={purifier:'E 启动净化器',chest:'E 开启宝箱',supply:'E 领取补给',health:'E 恢复耐久'}
function interact(r,pressed){
  r.prompt=''
  r.items=r.items.filter(p=>!p.expires||(!p.used&&p.expires>r.time))
  let closest=2.9,item
  for(const p of r.items){
    if(p.kind==='seedling')continue
    if(p.used||p.kind==='health'&&r.hp>=100)continue
    const d=dist(r,p)
    if(d<closest&&clearLine(point(r,1),{x:p.x,y:heightAt(p.x,p.z)+1,z:p.z})){
      closest=d
      item=p
    }
  }
  if(!item)return
  r.prompt=prompts[item.kind]
  if(!pressed)return
  item.used=true
  r.prompt=''
  if(item.kind==='purifier'){
    emit(r,'upgrade',{text:'温室净化器已启动'})
    return
  }
  if(item.kind==='chest'){
    r.xp=Math.max(r.xp,r.nextXp)
    r.score+=500
    if(r.level===maxLevel){
      r.shield+=30
      emit(r,'upgrade',{text:'宝箱 · 获得 30 点护盾'})
    }
    return
  }
  const supply=item.kind==='supply'
  r.hp=Math.min(100,r.hp+(supply?100:35))
  if(supply){
    r.ammo=r.capacity
    r.energy=100
    r.reload=0
  }
  emit(r,'upgrade',{text:supply?'补给充足，耐久和能量已恢复':'恢复 35 点耐久'})
}

export function tick(r,input={},dt=1/60){
  if(r.status!=='playing')return
  r.events.length=0
  r.time+=dt
  for(const k of ['dodge','inv','rest','skill'])r[k]=Math.max(0,r[k]-dt)
  r.kick=Math.max(0,r.kick-7*dt)
  charge(r,dt*.75)
  movePlayer(r,input,dt)
  if(r.levelMode==='level1')constrainLevelPosition(r)
  if(input.vine||input.secondary){
    const aim=input.aimPoint??{x:r.x+Math.sin(r.yaw)*10,z:r.z-Math.cos(r.yaw)*10}
    deployVine(r,aim)
  }
  if(input.tacticalCycle)cycleTactical(r)
  let tacticalPlaced=false
  if(input.tacticalPlace){
    const aim=input.aimPoint??{x:r.x+Math.sin(r.yaw)*10,z:r.z-Math.cos(r.yaw)*10}
    tacticalPlaced=deployTactical(r,r.tacticalMode,aim)
  }
  updateTactical(r,dt)
  restoreWeaponAfterMineDepletion(r)
  updateVine(r,dt)
  interact(r,input.interact)
  if(r.levelMode==='level1')levelDirector(r,dt)
  else director(r,dt)
  const weaponInput=r.tacticalMode==='weapon'&&!tacticalPlaced?input:{...input,fire:false}
  weapon(r,weaponInput,dt)
  r.shots=r.shots.filter(s=>fly(r,s,dt))
  r.hazards=r.hazards.filter(h=>updateHazard(r,h,dt))
  for(const m of r.mobs){
    if(r.status!=='playing')break
    updateMob(r,m,dt)
  }
  r.mobs=r.mobs.filter(m=>m.hp>0)
  if(r.level>=maxLevel)r.xp=Math.min(r.nextXp,r.xp)
  else if(r.status==='playing'&&r.xp>=r.nextXp)offer(r)
}
