// Distances are measured forward from the plant. The renderer maps d to -Z.
export const STAGES = [
  { name:'阳光庭院', seconds:98, goal:95, intro:'穿过强化门，击退庭院里的入侵者' },
  { name:'玫瑰回廊', seconds:106, goal:150, intro:'小心投掷手，沿空隙避开孢子' },
  { name:'温室决战', seconds:115, goal:205, intro:'突破重甲编队，摧毁割草机核心' }
]
export const PLANTS = {
  pea:{name:'豌豆飞梭', skill:'万豆齐发', levels:['嫩芽射击','双芽连射','三重速射','裂荚连射','飞蜂齐射','翡翠风暴']},
  cabbage:{name:'卷心菜重炮', skill:'陨石重击', levels:['抛射菜球','弹跳菜球','爆裂菜球','震荡重炮','飞蜂轰炸','陨石连击']}
}
export const enemies = {
  walker:{hp:3,speed:6,damage:10},runner:{hp:3,speed:11,damage:12},
  shield:{hp:12,speed:5,damage:15}, skater:{hp:5,speed:8,damage:14},
  thrower:{hp:6,speed:5.4,damage:10},brute:{hp:21,speed:4.2,damage:18}
}
export const UPGRADES = {
  burst:'弹道 +1',speed:'射速 +30%',ice:'冰霜减速',fire:'火焰灼烧',shock:'闪电连锁',
  heal:'修复 +30',ward:'藤盾 +30',power:'伤害 +25%',pierce:'穿透攻击',
  charge:'充能 +50%',drone:'蜜蜂僚机',area:'爆破范围'
}
const pairs=[['burst','speed'],['ice','fire'],['shock','power'],['ward','heal'],['drone','pierce'],['area','charge']]
const clamp=(v,l,h)=>Math.min(h,Math.max(l,v))
const sq=v=>v*v
const xpAt=[0,5,13,24,37,52]
export const levelFraction=r=>r.level===6?1:(r.xp-xpAt[r.level-1])/(xpAt[r.level]-xpAt[r.level-1])
export function createRun(plant='pea',stage=1) {
  return {
    plant,stage, status:'playing',time:0,distance:0,hp:100,shield:0,energy:18,inv:0,
    x:0,vx:0,score:0,kills:0,combo:0,bestCombo:0,sun:0,level:1,xp:0,
    attack:0,skill:0,kick:0,hit:0,lastKill:-10,aim:null,events:[],id:0,
    mobs:[],shots:[],hazards:[],boss:null,gate:null,gateCount:0, wave:0,nextWave:0,
    buffs:Object.fromEntries(Object.keys(UPGRADES).map(k=>[k,0])),
    seed:90831+stage*415
  }
}
const random=r=>((r.seed=(1664525*r.seed+1013904223)>>>0)/4294967296)
const emit=(r,type,detail={})=>r.events.push({type,...detail})
function addXP(r,n){
  r.xp+=n
  if(r.level<6 && r.xp>=xpAt[r.level]){
    r.level++
    emit(r,'evolve',{text:'进化 · '+ PLANTS[r.plant].levels[r.level-1]})
  }
}
export function chooseGate(r){
  if(!r.gate)return
  const key=r.x<=0?r.gate.left:r.gate.right
  r.gate=null
  r.buffs[key]++
  if(key==='ward')r.shield+=30
  if(key==='heal')r.hp=Math.min(100,r.hp+30)
  if(key==='charge')r.energy=Math.min(100,r.energy+50)
  emit(r,'upgrade',{text:UPGRADES[key],x:r.x,d:0})
  addXP(r,3)
}
export function hurt(r,n) {
  if(r.inv>0 || r.status!=='playing')return
  const blocked=Math.min(r.shield,n)
  r.shield-=blocked
  r.hp=Math.max(0,r.hp-n+blocked)
  r.inv=1.05
  r.hit=0.38
  r.combo=0
  emit(r,'hurt',{amount:n-blocked})
  if(r.hp<=0)r.status='lost'
}
function spawn(r,type,x,d){
  const spec=enemies[type], hp=spec.hp*(1+(r.stage-1)*0.16)
  r.mobs.push({id:++r.id,type,x,home:x,d,hp,max:hp,speed:spec.speed,
    hit:0,frost:0,burn:0,cast:false,scale:type==='brute'?1.35:1})
}
function wave(r){
  const n=r.wave++, stage=r.stage
  const variants=['walker','walker','runner','walker','shield','skater','thrower','brute']
  const count=(n===0?5:3+(n%3))+stage-1
  const depth=n===0?11:32
  for(let i=0;i<count;i++){
    const col=(i+Math.floor(count/2))%count
    let type=variants[Math.floor(random(r)*Math.min(8,2+Math.floor(n/2)+stage))]
    if(!i && n>0) type=variants[2+(n-1)%6]
    const x=clamp((col-(count-1)/2)*(12/(count-1))+(random(r)-.5)*1.2,-6.3,6.3)
    spawn(r,type,x,depth+(n===0?-Math.abs(x)*1.3:Math.abs(x)*.56)+random(r)*2)
  }
  r.nextWave=r.time+(n===0?0.55:2.94-.22*stage+random(r)*.36)
}
function warning(r,x,width,delay,damage,kind){
  r.hazards.push({x,width,delay,total:delay,damage,kind,spent:false})
  emit(r,'warning')
}
function enterBoss(r){
  const max=[0,2920,3360,4000][r.stage]
  r.boss={type:'boss',x:0,d:38,hp:max,max,clock:0,phase:1,attack:2.8,hit:0,frost:0,burn:0,charge:0}
  emit(r,'boss',{text:'巨型园丁 · 躲开红色冲撞区'})
}
const rushSeconds=.55
function driveBoss(r,dt){
  const b=r.boss
  b.clock+=dt
  b.attack-=dt
  b.charge=Math.max(0,b.charge-dt)
  const targetX=b.charge?b.lane:Math.sin(b.clock*.72)*2.6
  b.x+=clamp(targetX-b.x,-11*dt,11*dt)
  if(b.clock<=2)b.d=38-14*b.clock
  else {
    // Cross the warning line at the midpoint of the out-and-back motion.
    const approach=b.charge<2*rushSeconds?Math.sin(Math.PI*b.charge/(2*rushSeconds)):0
    const idle=10+Math.sin(b.clock*1.5)
    b.d=idle+(3.2-idle)*approach
  }
  const phase=b.hp/b.max>.7?1:b.hp/b.max>.35?2:3
  if(b.phase!==phase){
    b.phase=phase
    emit(r,'boss',{text:phase===2?'增援抵达 · 先清理两翼':'核心暴露 · 全力攻击'})
  }
  if(b.attack<=0){
    const windup=1.85-.16*b.phase
    const lane=clamp(r.x,-5,5)
    b.lane=lane
    b.charge=windup+rushSeconds-dt
    warning(r,lane,3.6+.55*b.phase,windup,22+r.stage*2,'charge')
    if(b.phase>=2){
      spawn(r,'runner',lane>0?-4.6:4.6,22)
      spawn(r,'walker',lane>0?-2:2,23)
    }
    if(b.phase===3)warning(r, lane>0?-5.5:5.5,2.4,windup+.65,14,'spore')
    b.attack=5.2-.5*b.phase-.15*r.stage
  }
}
function move(r,dt){
  for(const e of r.mobs){
    if(e.hp<=0)continue
    e.d-=dt*e.speed*(e.frost>0?.45:1)
    if(e.type==='skater')e.x=clamp(e.home+2.3*Math.sin(e.d*.33),-6.6,6.6)
    if(e.type==='runner'&&e.d>3)e.x+=clamp(r.x-e.x,-1.6*dt,1.6*dt)
    if(e.type==='thrower'&&!e.cast&&e.d<24){
      e.cast=true
      warning(r,r.x,2.6,1.7,12,'spore')
    }
    if(e.d<.8 && Math.abs(e.x-r.x)<1.15*e.scale){
      hurt(r,enemies[e.type].damage)
      e.hp=0
    } else if(e.d<-.6)e.hp=0
  }
  for(const h of r.hazards){
    h.delay-=dt
    if(h.delay<0 && !h.spent){
      h.spent=true
      emit(r,'blast',{x:h.x,d:0,y:.1,color:0xff5420,radius:h.width/2})
      if(Math.abs(r.x-h.x)<h.width/2)hurt(r,h.damage)
    }
  }
  r.hazards=r.hazards.filter(h=>h.delay>-.32)
}
function damage(r,e,n){
  if(e.hp<=0||r.status!=='playing')return
  e.hit=.1
  e.hp=Math.max(0,e.hp-n)
  if(e.hp>0)return
  const boss=e===r.boss
  emit(r,'kill',{x:e.x,d:e.d,y:boss?2:1,boss,mob:e.type})
  r.combo++
  r.lastKill=r.time
  r.bestCombo=Math.max(r.bestCombo,r.combo)
  r.sun+=boss?100:5
  r.score+=boss?1500:100+Math.min(10,r.combo)*10
  if(boss){
    r.status='won'
    return
  }
  r.kills++
  addXP(r,1)
  r.energy=Math.min(100,r.energy+2)
}
function strike(r,e,amount){
  const b=r.buffs
  if(b.fire)e.burn=2.1
  if(b.ice)e.frost=1.7
  if(b.shock){
    const next=r.mobs.find(m=>m!==e&&m.hp>0&&sq(m.x-e.x)+sq(m.d-e.d)<35)
    if(next){
      emit(r,'arc',{x:e.x,d:e.d,tx:next.x,td:next.d})
      damage(r,next,amount*.6)
    }
  }
  damage(r,e,amount)
}
export function fireSkill(r){
  if(r.status!=='playing'||r.energy<100)return false
  r.energy=0
  r.skill=r.plant==='pea'?4.4:2.8
  r.attack=0
  r.inv=Math.max(r.inv,1.25)
  emit(r,'skill',{text:PLANTS[r.plant].skill})
  for(const e of r.mobs){
    if(e.hp<=0)continue
    emit(r,'blast',{x:e.x,d:e.d,y:1,radius:2.4})
    damage(r,e,18)
  }
  if(r.boss)damage(r,r.boss,115)
  return true
}
function lock(r){
  let priority=Infinity,target=null
  for(const e of r.mobs){
    const dx=Math.abs(e.x-r.x)
    if(e.hp<=0||e.d<0||e.d>12.5 || dx>3.6+e.d*.16)continue
    const p=e.d+dx*3.8
    if(p<priority){priority=p;target=e}
  }
  if(r.boss && r.boss.clock>=1.25 && priority>12)return r.boss
  return target
}
function volley(r){
  const e=r.aim,b=r.buffs,cab=r.plant==='cabbage',level=r.level
  const main=(cab?1:Math.min(3,level))+b.burst+(r.skill>0?(cab?1:3):0)
  const count=main+b.drone+(level>=5?2:0)
  const interval=(cab?.84:.23)/(1+.3*b.speed+.05*(level-1)+(r.skill>0?1:0))
  r.attack=interval
  r.kick=1
  const dmg=(cab?7+level*1.6:1.6+.23*level)*(1+.25*b.power)
  for(let i=0;i<count;i++){
    const drone=i>=main,arc=cab&&!drone
    const spread=i-(main-1)/2
    let target=e
    if(i>0 && i<main && e!==r.boss){
      const alt=r.mobs.filter(m=>m.hp>0&&m.d<15&&m!==e&&Math.abs(r.x-m.x)<6)
      target=alt[i-1]||e
    }
    const x=r.x+(drone?(i%2?2:-2):spread*(arc?.7:.52))
    const y=drone?1.85:arc?2.1:1.6
    r.shots.push({x,y,d:0,sx:x,sy:y,target,arc,drone,elapsed:0,ty:target===r.boss?2.2:arc?.35:1.3,
      tx:target?.x??x+spread*3,td:target?.d??38,amount:dmg*(drone?(cab?.23:.5):1),
      duration:arc?Math.min(.8,.27+(target?.d??33)/65):.04+(target?.d??38)/58})
  }
  emit(r,'fire',{cab})
}
function advanceShot(r,s,dt){
  const target=s.target,b=r.buffs
  s.elapsed+=dt
  const t=Math.min(1,s.elapsed/s.duration)
  if(target?.hp>0){
    s.tx=target.x
    s.td=Math.max(.5,target.d-(target===r.boss?2:0))
  }
  s.x=s.sx+(s.tx-s.sx)*t
  s.d=s.td*t
  s.y=s.sy+(s.ty-s.sy)*t+(s.arc?Math.min(5,1+s.td*.16)*4*t*(1-t):0)
  if(t<1)return true
  const radius=(s.arc?3.25:0)+b.area*1.7+(s.arc&&r.skill>0?2.5:0)
  if(s.arc||radius>0)emit(r,'blast',{x:s.x,d:s.d,y:.22,radius})
  if(target?.hp>0){
    emit(r,'impact',{x:s.x,d:s.d,y:s.ty})
    strike(r,target,s.amount)
    if(s.arc&&r.level===2){
      emit(r,'blast',{x:s.x,d:s.d+3,y:.22,radius:2})
    }
  }
  for(const other of r.mobs){
    if(other===target||other.hp<=0)continue
    if(sq(s.x-other.x)+sq(s.d-other.d)<sq(radius) ||
       (b.pierce&&other.d>s.d&&other.d-s.d<12&&Math.abs(s.x-other.x)<1.5) ||
       (s.arc&&r.level===2&&sq(s.x-other.x)+sq(s.d+3-other.d)<4)){
      strike(r,other,s.amount*.8)
    }
  }
  return false
}
export function tick(r,input={},dt=1/60){
  if(r.status!=='playing')return
  r.events.length=0
  r.time+=dt
  const route=STAGES[r.stage-1]
  const desired=input.axis?input.axis*11:Number.isFinite(input.target)?clamp((input.target-r.x)*14,-14,14):0
  const before=r.x
  r.x=clamp(r.x+desired*dt,-6,6)
  r.vx+=((r.x-before)/dt-r.vx)*Math.min(1,dt*12)
  r.distance+=dt*(r.boss?4:9)
  for(const k of ['inv','skill','attack','hit'])r[k]=Math.max(0,r[k]-dt)
  r.kick=Math.max(0,r.kick-dt*6)
  r.energy=Math.min(100,r.energy+dt*1.6)
  if(r.time-r.lastKill>3)r.combo=0
  if(input.skill)fireSkill(r)
  if(r.status!=='playing')return
  if(!r.boss){
    if(r.time>=route.seconds)enterBoss(r)
    else if(r.time>=r.nextWave && r.time<route.seconds-4)wave(r)
    if(r.gateCount<6 && r.time>=4+r.gateCount*(route.seconds-14)/5){
      const pair=pairs[r.gateCount++]
      r.gate={d:40,left:pair[0],right:pair[1]}
    }
    if(r.gate && (r.gate.d-=dt*9)<.8)chooseGate(r)
  }else driveBoss(r,dt)
  move(r,dt)
  if(r.status!=='playing')return
  for(const e of r.boss?[...r.mobs,r.boss]:r.mobs){
    if(e.burn>0)damage(r,e,4*dt)
    e.hit=Math.max(0,e.hit-dt)
    e.burn=Math.max(0,e.burn-dt)
    e.frost=Math.max(0,e.frost-dt)
  }
  r.aim=lock(r)
  if(r.attack<=0 && (r.aim||!r.boss))volley(r)
  r.shots=r.shots.filter(s=>advanceShot(r,s,dt))
  r.mobs=r.mobs.filter(m=>m.hp>0)
}
export function stars(r){
  return r.status==='won'?1+Number(r.hp>=50)+Number(r.kills>=STAGES[r.stage-1].goal):0
}
// Trial scores have no relationship to the permanent collection.
export const RECORD_KEY='garden-strike.trials.v1'
export function readRecords(raw){
  let value
  try {value=JSON.parse(raw)} catch{return {}}
  const result={}
  for(let n=1;n<=STAGES.length;n++){
    const v=value?.[n]
    if(Number.isSafeInteger(v?.stars)&&v.stars>=0&&v.stars<=3&&Number.isSafeInteger(v.score)&&v.score>=0){
      result[n]={score:v.score,stars:v.stars}
    }
  }
  return result
}
export function record(history,r){
  const last=history[r.stage]
  return {...history,[r.stage]:{score:Math.max(last?.score||0,r.score),stars:Math.max(last?.stars||0,stars(r))}}
}
