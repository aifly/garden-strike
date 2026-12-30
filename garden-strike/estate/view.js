import {survey} from './survey.js'
import * as T from '../vendor/three.module.js'
import {buildPlant} from '../plants.js?v=4'
import {buildEnemy,buildBoss} from '../enemies.js?v=4'
import {createEstate} from './world.js'
import {poseCamera,aimPoint} from './camera.js'
import {heightAt,clearLine} from './map.js'
import {paint,warningMap,itemModel,projectile,decal} from './props.js?v=3'
import {cabbageTarget} from './sim.js?v=5'

const {sin,cos,PI}=Math
const TAU=PI*2
const v=new T.Vector3()

function buildVineHero(){
  const model=buildPlant('pea')
  model.name='藤蔓捕手'
  const material=new T.MeshPhongMaterial({color:0x6eb51c,emissive:0x203b05,shininess:34})
  for(const side of [-1,1]){
    const curve=new T.CatmullRomCurve3([
      new T.Vector3(side*.22,.2,.18),
      new T.Vector3(side*.72,.34,.14),
      new T.Vector3(side*1.05,.1,-.02),
      new T.Vector3(side*.78,-.12,-.26),
      new T.Vector3(side*1.28,.02,-.38)
    ])
    const tendril=new T.Mesh(new T.TubeGeometry(curve,14,.052,6),material)
    tendril.name='vine tendril'
    model.add(tendril)
  }
  return model
}

export function createView(canvas,overlay){
  const renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:true,powerPreference:'high-performance'})
  const c=overlay.getContext('2d'),camera=new T.PerspectiveCamera(54,16/9,.075,260)
  const scene=new T.Scene(),garden=createEstate(scene)
  const heroes={pea:buildPlant('pea'),cabbage:buildPlant('cabbage'),vine:buildVineHero()}
  const pools=new Map(),fx=[],worldBlasts=[]
  const blastCoreGeometry=new T.SphereGeometry(1,18,12)
  const blastSparkGeometry=new T.TetrahedronGeometry(1,0)
  const blastFlameGeometry=new T.TetrahedronGeometry(1,0)
  const blastDirtGeometry=new T.DodecahedronGeometry(1,0)
  const blastSmokeGeometry=new T.SphereGeometry(1,10,8)
  const shade=paint(96,c=>{
    const gradient=c.createRadialGradient(48,48,0,48,48,48)
    gradient.addColorStop(0,'#142200b5');gradient.addColorStop(.53,'#11240767');gradient.addColorStop(1,'#14300400')
    c.fillStyle=gradient;c.fillRect(0,0,96,96)
  })
  const glow=paint(128,c=>{
    const gradient=c.createRadialGradient(64,64,0,64,64,64)
    gradient.addColorStop(0,'#fff');gradient.addColorStop(.22,'#ffffffad');gradient.addColorStop(1,'#fff0')
    c.fillStyle=gradient;c.fillRect(0,0,128,128)
  })
  const blastFire=paint(256,c=>{
    const g=c.createRadialGradient(128,128,0,128,128,126)
    g.addColorStop(0,'#fffde5');g.addColorStop(.12,'#fff3a1');g.addColorStop(.28,'#ffb52e');g.addColorStop(.54,'#ff5a18cc');g.addColorStop(.78,'#d6281200');g.addColorStop(1,'#8b1b0000')
    c.fillStyle=g;c.fillRect(0,0,256,256)
    c.save();c.translate(128,128)
    for(let i=0;i<16;i++){
      const a=i*TAU/16
      const len=70+(i*23)%64
      c.save();c.rotate(a);c.fillStyle=i%3?'#ff9b20aa':'#fff2a477'
      c.beginPath();c.moveTo(-11,22);c.lineTo(-5,-len*.48);c.lineTo(0,-len);c.lineTo(8,-len*.52);c.lineTo(12,22);c.closePath();c.fill();c.restore()
    }
    c.restore()
  })
  const blastSmoke=paint(192,c=>{
    const g=c.createRadialGradient(96,96,0,96,96,92)
    g.addColorStop(0,'#4d3525aa');g.addColorStop(.4,'#6d4a3290');g.addColorStop(.72,'#3d2b2470');g.addColorStop(1,'#231b1800')
    c.fillStyle=g;c.fillRect(0,0,192,192)
  })
  const warnings={charge:warningMap(true),spore:warningMap(false)}
  const zone=new T.RingGeometry(.986,1,128)
  let w=0,h=0,dpi=1,zoom=0,boom=1,bank=0,flash=0,hand=0,lastRun
  function resize(){
    w=canvas.clientWidth||window.innerWidth;h=canvas.clientHeight||window.innerHeight
    dpi=Math.min(window.devicePixelRatio||1,1.7,Math.sqrt(2130000/(w*h)))
    renderer.setPixelRatio(dpi);renderer.setSize(w,h,false)
    overlay.width=Math.round(w*dpi);overlay.height=Math.round(h*dpi)
    c.setTransform(dpi,0,0,dpi,0,0)
    camera.aspect=w/h;camera.updateProjectionMatrix()
  }
  function take(key,make,x,y,z){
    if(!pools.has(key))pools.set(key,{arr:[],count:0})
    const p=pools.get(key)
    if(!p.arr[p.count]){
      const m=make();p.arr.push(m);scene.add(m)
    }
    const node=p.arr[p.count++]
    node.visible=true
    node.position.set(x,y,z)
    return node
  }
  function createWorldBlast(){
    const root=new T.Group()
    const fire=new T.Sprite(new T.SpriteMaterial({map:blastFire,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false}))
    const coreSprite=new T.Sprite(new T.SpriteMaterial({map:glow,color:0xffffd0,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false}))
    const smokeCloud=new T.Sprite(new T.SpriteMaterial({map:blastSmoke,transparent:true,opacity:0,depthWrite:false}))
    const core=new T.Mesh(blastCoreGeometry,new T.MeshBasicMaterial({color:0xff6b18,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false}))
    const flash=new T.Mesh(blastCoreGeometry,new T.MeshBasicMaterial({color:0xffffe0,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false}))
    const ringOuter=new T.Mesh(new T.TorusGeometry(1,.045,8,64),new T.MeshBasicMaterial({color:0xffb52e,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false}))
    const ringInner=new T.Mesh(new T.TorusGeometry(1,.028,8,64),new T.MeshBasicMaterial({color:0xfff2a1,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false}))
    ringOuter.rotation.x=PI/2
    ringInner.rotation.x=PI/2
    const groundGlow=new T.Sprite(new T.SpriteMaterial({map:glow,color:0xff8a25,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false}))
    groundGlow.position.y=.025
    root.add(groundGlow,fire,coreSprite,smokeCloud,core,flash,ringOuter,ringInner)
    const sparks=[]
    for(let i=0;i<16;i++){
      const mesh=new T.Mesh(blastSparkGeometry,new T.MeshBasicMaterial({color:i%4===0?0xfff7ad:i%3===0?0xff7b1c:0xffc13a,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false}))
      root.add(mesh)
      sparks.push({mesh,angle:i*TAU/16+(i%3)*.08,speed:.58+(i%5)*.1,lift:.7+(i%4)*.18,size:.045+(i%3)*.018})
    }
    const dirt=[]
    for(let i=0;i<10;i++){
      const mesh=new T.Mesh(blastDirtGeometry,new T.MeshBasicMaterial({
        color:i%3===0?0x51321f:i%2?0x744322:0x9b5a28,
        transparent:true,opacity:0,depthWrite:false
      }))
      root.add(mesh)
      dirt.push({mesh,angle:i*TAU/10+.12,speed:.35+(i%4)*.12,lift:.55+(i%3)*.16,size:.06+(i%3)*.025})
    }
    const flames=[]
    for(let i=0;i<8;i++){
      const mesh=new T.Mesh(blastFlameGeometry,new T.MeshBasicMaterial({color:i%2?0xff4a14:0xffb52e,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false}))
      root.add(mesh)
      flames.push({mesh,angle:i*TAU/8+.18,speed:.22+(i%3)*.08,size:.12+(i%4)*.025})
    }
    const smoke=[]
    for(let i=0;i<8;i++){
      const mesh=new T.Mesh(blastSmokeGeometry,new T.MeshBasicMaterial({color:i%2?0x6e4934:0xa86132,transparent:true,opacity:0,depthWrite:false}))
      root.add(mesh)
      smoke.push({mesh,angle:i*TAU/8+.18,speed:.22+(i%3)*.08,size:.12+(i%4)*.025})
    }
    root.visible=false
    scene.add(root)
    return {root,groundGlow,fire,coreSprite,smokeCloud,core,flash,ringOuter,ringInner,sparks,dirt,flames,smoke,active:false,age:0,life:1.02,radius:3.2}
  }
  function spawnWorldBlast(e){
    let fx=worldBlasts.find(item=>!item.active)
    if(!fx){
      if(worldBlasts.length<8){fx=createWorldBlast();worldBlasts.push(fx)}
      else fx=worldBlasts.reduce((old,item)=>item.age>old.age?item:old,worldBlasts[0])
    }
    fx.active=true
    fx.age=0
    fx.life=1.02
    fx.radius=Math.max(2.4,e.radius||3.2)
    fx.root.visible=true
    fx.root.position.set(e.x,e.y+.06,e.z)
    return fx
  }
  function updateWorldBlasts(dt){
    for(const fx of worldBlasts){
      if(!fx.active)continue
      fx.age+=dt
      const q=Math.min(1,fx.age/fx.life)
      if(q>=1){
        fx.active=false
        fx.root.visible=false
        continue
      }
      const radius=fx.radius
      const pop=Math.min(1,fx.age/.14)
      const fade=Math.max(0,1-q)
      const ringFade=Math.max(0,1-q/.92)
      fx.root.position.y+=0
      fx.groundGlow.scale.setScalar(radius*(.52+.7*pop))
      fx.groundGlow.material.opacity=ringFade*.24
      fx.fire.position.set(0,.58+.2*pop,0)
      fx.fire.scale.setScalar(radius*(.48+.5*pop))
      fx.fire.material.opacity=Math.min(.92,fade*1.16)
      fx.coreSprite.position.set(0,.58+.25*pop,0)
      fx.coreSprite.scale.setScalar(radius*(.14+.28*pop))
      fx.coreSprite.material.opacity=Math.max(0,1-q/.38)*.85
      const smokeRise=Math.min(1,Math.max(0,(fx.age-.2)/.82))
      fx.smokeCloud.position.set(0,.78+radius*(.25+.7*smokeRise),0)
      fx.smokeCloud.scale.setScalar(radius*(.3+.72*smokeRise))
      fx.smokeCloud.material.opacity=Math.max(0,(1-smokeRise)*.24)
      fx.core.position.set(0,.34+.14*pop,0)
      fx.core.scale.setScalar(radius*(.07+.17*pop)*(1-q*.2))
      fx.core.material.opacity=.46*fade
      fx.flash.position.set(0,.42,0)
      fx.flash.scale.setScalar(radius*(.06+.3*Math.max(0,1-q/.2)))
      fx.flash.material.opacity=Math.max(0,1-q/.22)*.7
      fx.ringOuter.position.y=.055
      fx.ringOuter.scale.setScalar(radius*(.16+.94*pop))
      fx.ringOuter.rotation.z+=dt*1.7
      fx.ringOuter.material.opacity=ringFade*.85
      fx.ringInner.position.y=.08
      fx.ringInner.scale.setScalar(radius*(.08+.66*Math.min(1,fx.age/.28)))
      fx.ringInner.rotation.z-=dt*2.4
      fx.ringInner.material.opacity=ringFade*.92
      for(const spark of fx.sparks){
        const flight=Math.min(1,fx.age/.78)
        const distance=radius*(.18+spark.speed*flight)
        const lift=spark.lift*radius*flight-2.8*radius*flight*flight
        spark.mesh.position.set(cos(spark.angle)*distance,.25+lift,sin(spark.angle)*distance)
        spark.mesh.rotation.set(fx.age*5+spark.angle,fx.age*7,spark.angle+fx.age*3)
        spark.mesh.scale.setScalar(spark.size*radius*(1-q*.72))
        spark.mesh.material.opacity=fade*.95
      }
      for(const chunk of fx.dirt){
        const flight=Math.min(1,fx.age/.76)
        const distance=radius*(.12+chunk.speed*flight)
        const lift=chunk.lift*radius*flight-2.9*radius*flight*flight
        chunk.mesh.position.set(cos(chunk.angle)*distance,.16+lift,sin(chunk.angle)*distance)
        chunk.mesh.rotation.set(fx.age*5+chunk.angle,fx.age*7,chunk.angle+fx.age*3)
        chunk.mesh.scale.setScalar(chunk.size*radius*(1-q*.62))
        chunk.mesh.material.opacity=fade*.88
      }
      for(const flame of fx.flames){
        const flameQ=Math.min(1,fx.age/.48)
        const distance=radius*(.08+flame.speed*flameQ)
        flame.mesh.position.set(cos(flame.angle)*distance,.2+radius*(.12+.26*flameQ),sin(flame.angle)*distance)
        flame.mesh.rotation.set(flameQ*4+flame.angle,flameQ*5,flame.angle)
        const size=radius*flame.size*(.7+1.15*flameQ)
        flame.mesh.scale.set(size*.72,size,size*.72)
        flame.mesh.material.opacity=Math.max(0,1-flameQ)*fade*.72
      }
      for(const puff of fx.smoke){
        const rise=Math.min(1,Math.max(0,(fx.age-.28)/.74))
        const distance=radius*(.42+puff.speed*rise)
        puff.mesh.position.set(cos(puff.angle)*distance,.52+radius*(.48+.64*rise),sin(puff.angle)*distance)
        puff.mesh.scale.setScalar(puff.size*radius*(.72+.9*rise))
        puff.mesh.material.opacity=Math.max(0,(1-rise)*.13)
      }
    }
  }
  function shadow(o,sx,sz){
    const m=take('shadow',()=>decal(shade),o.x,o.y+.04,o.z)
    m.scale.set(sx,sz,1)
    m.rotation.x=-PI/2+Math.atan((heightAt(o.x,o.z-.16)-heightAt(o.x,o.z+.16))/.32)
  }
  function halo(x,y,z,size,color){
    const m=take('glow'+color,()=>new T.Sprite(new T.SpriteMaterial({
      map:glow,color,blending:T.AdditiveBlending,depthWrite:false,opacity:.84})),x,y,z)
    m.scale.set(size,size,1)
  }
  const levelRoute=[
    {id:'A',segment:1,x:0,z:25,label:'花坛小径'},
    {id:'B',segment:2,x:0,z:10,label:'喷泉广场'},
    {id:'C',segment:3,x:1,z:-17,label:'温室前廊'},
    {id:'D',segment:4,x:0,z:-30,label:'BOSS 庭院'},
    {id:'BOSS',segment:5,x:0,z:-40,label:'BOSS 入口',boss:true}
  ]
  function makeRouteGate(){
    const g=new T.Group()
    const gold=new T.MeshPhongMaterial({color:0xffc43a,emissive:0x5b2905,shininess:70})
    const green=new T.MeshPhongMaterial({color:0x3e8a2d,emissive:0x102e0b,shininess:35})
    const post=new T.Mesh(new T.BoxGeometry(.22,2.5,.22),gold)
    const panel=new T.Mesh(new T.BoxGeometry(3.2,.16,.18),green)
    const arch=new T.Mesh(new T.TorusGeometry(1.55,.09,8,28,PI),gold)
    arch.rotation.z=PI
    post.position.set(-1.55,1.25,0)
    const post2=post.clone()
    post2.position.x=1.55
    panel.position.y=2.35
    arch.position.set(0,2.3,0)
    g.add(post,post2,panel,arch)
    const flower=new T.Mesh(new T.SphereGeometry(.18,12,8),new T.MeshBasicMaterial({color:0xffe36a}))
    flower.position.set(0,2.3,.05)
    g.add(flower)
    g.userData.flower=flower
    g.userData.gold=gold
    g.userData.green=green
    return g
  }
  function makeCheckpoint(){
    const g=new T.Group()
    const plate=new T.Mesh(new T.CylinderGeometry(.48,.48,.08,8),new T.MeshPhongMaterial({color:0x4aa65c,emissive:0x103c16,shininess:44}))
    const gem=new T.Mesh(new T.OctahedronGeometry(.22),new T.MeshBasicMaterial({color:0xffe26a}))
    gem.position.y=.36
    g.add(plate,gem)
    g.userData.gem=gem
    return g
  }
  function levelDecor(r){
    if(!r.levelMode)return
    const gates=Array.isArray(r.levelGates)&&r.levelGates.length?r.levelGates:levelRoute
    const segment=r.levelSegment??r.segment??1
    for(const gate of gates){
      const current=Number(gate.segment??0)===Number(segment)
      const open=gate.open??(segment>(gate.segment??0)||(current&&r.routeOpen)||((gate.boss||gate.id==='BOSS')&&r.bossSpawned))
      if(open)continue
      const y=heightAt(gate.x,gate.z)
      const model=take('levelGate'+gate.id,makeRouteGate,gate.x,y,gate.z)
      model.rotation.y=gate.yaw??0
      const boss=gate.boss||gate.id==='BOSS'
      model.userData.gold.color.setHex(boss?0xff5a35:0xffc43a)
      model.userData.green.color.setHex(boss?0x6d1d16:0x3e8a2d)
      model.userData.flower.material.color.setHex(boss?0xff6a3b:0xffe36a)
      model.userData.flower.scale.setScalar(1+.12*sin(r.time*5))
      halo(gate.x,y+2.1,gate.z,boss?3.2:1.7,boss?0xff4e2f:0xffd85d)
      shadow({x:gate.x,y,z:gate.z},2.4,1)
    }
    const checkpoint=(r.checkpoint&&typeof r.checkpoint==='object')
      ?r.checkpoint
      :(r.checkpointState||r.levelCheckpoint)
    if(checkpoint&&Number.isFinite(checkpoint.x)&&Number.isFinite(checkpoint.z)){
      const y=heightAt(checkpoint.x,checkpoint.z)
      const model=take('levelCheckpoint',makeCheckpoint,checkpoint.x,y+.06,checkpoint.z)
      model.userData.gem.position.y=.36+.08*sin(r.time*4)
      model.rotation.y=r.time*.4
      halo(checkpoint.x,y+1,checkpoint.z,1.5,0x74ff8c)
      shadow({x:checkpoint.x,y,z:checkpoint.z},1.1,.8)
    }
  }
  function enemy(m,t){
    const boss=m.type==='boss'
    const model=take(m.type,boss?buildBoss:()=>buildEnemy(m.type),m.x,m.y,m.z)
    model.scale.setScalar(1)
    model.userData.animate(boss?t:t+m.id,m.phase)
    const swing=(m.attack>1.05?sin((1.45-m.attack)*7.85)*.27:0)
    model.rotation.set(swing+(m.rush?.19:0),PI-m.yaw,m.stun?.22*sin(t*18):m.hit*1.4,'YXZ')
    if(!boss){
      const mat=model.children[0].getObjectByName('body').material
      mat.emissive.setHex(m.hit?0xffd179:m.burn?0xff5521:m.ice?0x3ac7ff:0)
      mat.emissiveIntensity=m.hit?m.hit*5:.29
    }
    shadow(m,boss?10.5:4.2*m.radius,boss?9:3.3*m.radius)
  }
  function gardenItems(r){
    for(const itm of r.items){
      if(itm.used && itm.kind!=='purifier')continue
      const y=heightAt(itm.x,itm.z)
      const health=itm.kind==='health', crystal=itm.kind==='purifier', seedling=itm.kind==='seedling'
      const m=take(itm.kind,()=>itemModel(itm.kind),itm.x,y+(health?.96+.1*sin(r.time*3):seedling?.12+.08*sin(r.time*3):0),itm.z)
      if(crystal){
        const gem=m.userData.crystal
        gem.rotation.y=r.time
        gem.position.y=2.25+.15*sin(r.time*3)
        halo(itm.x,y+2.25,itm.z,3.15,itm.used?0xa6ff46:0x34fdda)
      }else if(health)m.rotation.y=r.time
      else if(seedling){
        m.rotation.y=r.time*.45
        halo(itm.x,y+1.28,itm.z,1.9,itm.hit>0?0xfff06a:0xffd84b)
      }else halo(itm.x,y+1.32,itm.z,1.9,0xffb412)
      shadow({x:itm.x,y,z:itm.z},2.9,2.3)
    }
    if(r.objective?.radius){
      const {x,z,radius}=r.objective
      const ring=take('defense',()=>new T.Mesh(zone,new T.MeshBasicMaterial({
        color:0x7affd0,transparent:true,opacity:.82,side:T.DoubleSide,depthWrite:false
      })),x,.09,z)
      ring.rotation.x=-PI/2
      ring.scale.setScalar(radius)
    }
  }
  function mineWarning(){
    const group=new T.Group()
    const points=[]
    const segments=24
    for(let i=0;i<segments;i++){
      const a=i*TAU/segments+.045
      const b=(i+.68)*TAU/segments-.045
      points.push(cos(a),.012,sin(a),cos(b),.012,sin(b))
    }
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
    const ring=new T.LineSegments(geometry,new T.LineBasicMaterial({
      color:0xff6b1c,transparent:true,opacity:.9,depthWrite:false,toneMapped:false
    }))
    group.add(ring)
    const disk=new T.Mesh(new T.CircleGeometry(.985,64),new T.MeshBasicMaterial({
      color:0xff5b19,transparent:true,opacity:.075,side:T.DoubleSide,depthWrite:false,toneMapped:false
    }))
    disk.rotation.x=-PI/2
    disk.position.y=-.006
    group.add(disk)
    const arrows=[]
    const up=new T.Vector3(0,1,0)
    for(let i=0;i<8;i++){
      const a=i*TAU/8
      const arrow=new T.Mesh(new T.ConeGeometry(.105,.26,3),new T.MeshBasicMaterial({
        color:0xff8a25,transparent:true,opacity:.92,depthWrite:false,toneMapped:false
      }))
      arrow.position.set(cos(a),.034,sin(a))
      arrow.quaternion.setFromUnitVectors(up,new T.Vector3(cos(a),0,sin(a)))
      group.add(arrow)
      arrows.push(arrow)
    }
    group.userData.ring=ring
    group.userData.disk=disk
    group.userData.arrows=arrows
    return group
  }
  function tacticalItems(r,control){
    const mines=r.potatoMines||r.tacticalMines||r.mines||[]
    for(const mine of mines){
      if(mine.used||mine.destroyed||mine.expired)continue
      const y=heightAt(mine.x,mine.z)
      const model=take('potatoMine'+mine.id,()=>itemModel('potatoMine'),mine.x,y-.035,mine.z)
      model.rotation.y=mine.id*.73
      const armed=!!mine.active
      const bob=1+.025*sin(r.time*5+mine.id)
      model.scale.setScalar((armed?1.08:1)*bob)
      const beacon=model.userData.beacon
      const beaconCore=model.userData.beaconCore
      const flash=.5+.5*sin(r.time*(armed?13:5)+mine.id)
      const beaconPulse=.84+.26*flash
      if(beacon){beacon.scale.set(.18*beaconPulse,.16*beaconPulse,.18*beaconPulse);beacon.material.color.setHex(armed?0xff2815:0xff6b24)}
      if(beaconCore){const corePulse=.8+.35*flash;beaconCore.scale.set(.08*corePulse,.07*corePulse,.06*corePulse)}
      const ring=take('mineWarning'+mine.id,mineWarning,mine.x,y+.045,mine.z)
      const pulse=armed?1+.08*flash:1
      ring.scale.setScalar((mine.radius||3.2)*pulse)
      ring.rotation.y=(mine.id*.41+r.time*(armed?.35:.08))%TAU
      const ringOpacity=armed?.58+.34*flash:.48
      ring.userData.ring.material.color.setHex(armed?0xff5b19:0xffb52e)
      ring.userData.ring.material.opacity=ringOpacity
      ring.userData.disk.material.opacity=armed?.09+.04*flash:.06
      for(const arrow of ring.userData.arrows){
        arrow.material.color.setHex(armed?0xff4912:0xffa02e)
        arrow.material.opacity=armed?.68+.3*flash:.58
      }
      shadow({x:mine.x,y,z:mine.z},1.8,1.4)
    }
    const walls=r.nutWalls||r.walls||[]
    for(const wall of walls){
      if(wall.destroyed||wall.hp<=0)continue
      const y=heightAt(wall.x,wall.z)
      const model=take('nutWall'+wall.id,()=>itemModel('nutWall'),wall.x,y,wall.z)
      model.rotation.y=wall.yaw??wall.angle??0
      const ratio=Math.max(0,Math.min(1,(wall.hp??wall.max??1)/(wall.max||1)))
      model.scale.set(1,.78+.22*ratio,1)
      const shell=model.userData.shell
      if(shell?.material?.color)shell.material.color.setHex(ratio<.34?0x86562f:ratio<.66?0xa97135:0xc78a3d)
      shadow({x:wall.x,y,z:wall.z},4.5,1.6)
    }
    const mode=r.tacticalMode
    const aim=control?.aimPoint
    const mineReady=mode==='mine'&&(r.mineCharges??0)>0
    const wallReady=mode==='wall'&&(r.nutWallCooldown??0)<=0&&!walls.some(w=>w.hp>0&&!w.destroyed)
    if((mineReady||wallReady)&&aim&&Number.isFinite(aim.x)&&Number.isFinite(aim.z)){
      const x=aim.x,z=aim.z,y=heightAt(x,z)+.04
      const ghost=take('tacticalGhost'+mode,()=>itemModel(mode==='mine'?'potatoMine':'nutWall'),x,y,z)
      ghost.rotation.y=r.yaw
      ghost.scale.setScalar(mode==='wall'?1:.82)
      ghost.traverse(node=>{
        if(!node.material)return
        if(!node.userData.tacticalGhostMaterial){
          node.material=node.material.clone()
          node.userData.tacticalGhostMaterial=true
        }
        node.material.transparent=true
        node.material.opacity=.32
        node.material.depthWrite=false
      })
      if(mode==='mine'){
        const ring=take('mineGhostWarning',mineWarning,x,y+.04,z)
        ring.scale.setScalar(3.2)
        ring.rotation.y=r.time*.08
        ring.userData.ring.material.opacity=.33
        ring.userData.disk.material.opacity=.035
        for(const arrow of ring.userData.arrows)arrow.material.opacity=.34
      }
    }
  }
  function vinePreview(r){
    const anchors=Array.isArray(r.vineAnchors)?r.vineAnchors:[]
    if(anchors.length<2)return
    const points=anchors.slice(0,2).map(a=>new T.Vector3(a.x,a.y??heightAt(a.x,a.z)+.25,a.z))
    const line=take('vineAnchors',()=>new T.Line(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xc8ff43,transparent:true,opacity:.95})),0,0,0)
    line.geometry.setFromPoints(points)
    line.geometry.computeBoundingSphere()
    if(r.vineNet){
      const net=take('vineNet',()=>new T.Mesh(new T.PlaneGeometry(1,1,1,1),new T.MeshBasicMaterial({color:0x9dff42,transparent:true,opacity:.24,side:T.DoubleSide,depthWrite:false})),0,0,0)
      const a=points[0],b=points[1],mid=a.clone().add(b).multiplyScalar(.5)
      net.position.copy(mid).setY(mid.y+.05)
      net.scale.set(a.distanceTo(b),1,1)
      net.rotation.set(-PI/2,Math.atan2(b.z-a.z,b.x-a.x),0)
    }
  }
  function seedlingTarget(r){
    const o=(r.objective?.kind==='seedling'?r.objective:r.seedling)
    if(!o || !Number.isFinite(o.x) || !Number.isFinite(o.z))return
    const y=heightAt(o.x,o.z)
    const model=take('seedlingTarget',()=>itemModel('seedling'),o.x,y,o.z)
    model.rotation.y=r.time*.5
    if(r.targetHit||o.hit)halo(o.x,y+1.05,o.z,2.5,0xfff06a)
    shadow({x:o.x,y,z:o.z},1.8,1.5)
  }
  function hazard(a,t){
    const charge=a.kind==='charge'
    const dx=a.tx-a.x,dz=a.tz-a.z
    const length=charge?Math.hypot(dx,dz):a.width
    const y=heightAt(a.x,a.z), end=heightAt(a.tx,a.tz)
    const m=take(a.kind+'zone',()=>decal(warnings[a.kind]),a.x+dx/2,(y+end)/2+.12,a.z+dz/2)
    m.rotation.set(-PI/2-Math.atan2(end-y,length),charge?Math.atan2(dx,dz):0,0,'YXZ')
    m.scale.set(a.width,Math.hypot(length,end-y),1)
    m.material.opacity=a.delay<=0?.72:.85+.15*sin(t*18)
  }
  function project(x,y,z){
    v.set(x,y,z).project(camera)
    if(Math.abs(v.z)>1||Math.abs(v.x)>1.25||Math.abs(v.y)>1.2)return null
    return [(1+v.x)*w/2,(1-v.y)*h/2]
  }
  function dot(x,y,r,color){
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,PI*2);c.fill()
  }
  function stroke(from,to,color,width){
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(...from);c.lineTo(...to);c.stroke()
  }
  function caption(pt,text,color,size){
    c.font='900 '+size+'px system-ui,sans-serif'
    c.textAlign='center';c.textBaseline='middle';c.lineJoin='round'
    c.strokeStyle='#152613c9';c.lineWidth=4;c.strokeText(text,...pt)
    c.fillStyle=color;c.fillText(text,...pt)
  }
  function marker(r){
    const o=r.objective
    if(!o)return
    const distance=Math.hypot(o.x-r.x,o.z-r.z)
    if(distance<3||r.wave===3&&distance<o.radius)return
    const y=heightAt(o.x,o.z)+(r.wave===5?7:3.8)
    const p=project(o.x,y,o.z)
    if(!p || p[1]<.15*h)return
    const tint=r.wave===5?'#ffb789':'#86fff0'
    caption([p[0],p[1]-18],o.label+' '+Math.round(distance)+'m',tint,Math.max(13,h*.021))
    const size=7+1.5*sin(r.time*5)
    c.fillStyle=tint;c.beginPath()
    c.moveTo(p[0]-size,p[1]);c.lineTo(p[0]+size,p[1]);c.lineTo(p[0],p[1]+size);c.fill()
  }
  function forecast(r,control){
    const {from,to,peak,radius}=cabbageTarget(r,control)
    let landing=from
    for(let i=1;i<=36;i++){
      const t=i/36
      const p={x:from.x+(to.x-from.x)*t,z:from.z+(to.z-from.z)*t,
        y:from.y+(to.y-from.y)*t+peak*4*t*(1-t)}
      if(!clearLine(landing,p))break
      landing=p
      const px=project(p.x,p.y,p.z)
      if(px && i%2)dot(...px,2.4,'#fff5ae')
    }
    const ring=take('aimRing',()=>new T.Mesh(new T.RingGeometry(.964,1,80),
      new T.MeshBasicMaterial({color:0xffdf49,side:T.DoubleSide,transparent:true,
        opacity:.89,depthWrite:false})),landing.x,heightAt(landing.x,landing.z)+.135,landing.z)
    ring.rotation.x=-PI/2
    ring.scale.setScalar(radius)
  }
  function effects(r,muzzle,dt){
    if(flash>0&&boom>.54){
      const a=project(muzzle.x,muzzle.y,muzzle.z)
      if(a){
        const rad=Math.min(h*.055,h*flash*.73)
        for(let i=0;i<10;i++){
          const f=i*.628+r.time,l=rad*(i%2?.46:1)
          stroke(a,[a[0]+cos(f)*l,a[1]+sin(f)*l],'#ffffa3',2)
        }
        dot(...a,rad*.3,'#ffffec')
      }
    }
    for(let i=fx.length-1;i>=0;i--){
      const f=fx[i],q=f.age/f.life
      f.age+=dt
      if(q>=1){fx.splice(i,1);continue}
      const kill=f.type==='kill', impact=f.type==='hit', blast=f.type==='blast'
      const y=f.y+(kill?1:0)
      const pt=project(f.x,y,f.z)
      if(!pt)continue
      const [x,py]=pt,d=camera.position.distanceTo(v.set(f.x,y,f.z))
      const scale=Math.min(h*.26,h/(d+.5))
      if(blast){
        const flashPhase=Math.max(0,1-q/.17)
        if(flashPhase>0){
          c.globalAlpha=flashPhase*.26
          const base=Math.min(h*.25,Math.max(34,(f.radius||3.2)*scale))
          const flashRadius=base*(.12+flashPhase*.34)
          const flashGradient=c.createRadialGradient(x,py,0,x,py,flashRadius)
          flashGradient.addColorStop(0,'#ffffff')
          flashGradient.addColorStop(.18,'#fff7b0')
          flashGradient.addColorStop(1,'#ff8b1800')
          c.fillStyle=flashGradient
          c.beginPath();c.arc(x,py,flashRadius,0,TAU);c.fill()
        }
        c.globalAlpha=1
        continue
      }
      const rad=(impact?.57:kill?1.65:f.radius)*scale*Math.sqrt(q)
      const color=kill?'#ffd44b':impact?'#f1ff82':'#ffca49'
      c.globalAlpha=1-q*q
      if(!impact&&!kill){
        c.strokeStyle='#fff4a1';c.lineWidth=5*(1-q)
        c.beginPath();c.ellipse(x,py,rad,.28*rad,0,0,2*PI);c.stroke()
      }
      for(let j=0;j<(impact?9:24);j++){
        const a=j*2.4+f.seed,len=rad*(.4+j%7*.1)
        const px=x+cos(a)*len, yy=py+sin(a)*len*.69-q*(1-q)*scale*1.8
        if(j%2)dot(px,yy,(1-q)*3.5,color)
        else stroke([px,yy],[px+cos(a)*7,yy+sin(a)*7],j%4?'#fffde8':'#c2fc37',2)
      }
      if(impact){
        caption([x+18,py-26-q*35],String(f.damage),f.headshot?'#ffdf43':'#fffefa',f.headshot?21:16)
      }
      c.globalAlpha=1
    }
    marker(r)
  }
  function event(e){
    if(e.type==='fire'){flash=.094;hand++}
    if(e.type==='blast')spawnWorldBlast(e)
    if(['blast','hit','kill'].includes(e.type)){
      fx.push({...e,age:0,life:e.type==='blast'?1.02:e.type==='kill'?.55:.38,seed:Math.random()*PI})
    }
  }
  function prepare(r,control,dt){
    if(lastRun!==r){
      lastRun=r;fx.length=0
      for(const blast of worldBlasts){blast.active=false;blast.root.visible=false}
      boom=1;bank=flash=zoom=hand=0
    }
    zoom+=(Number(control.aim)-zoom)*(1-Math.exp(-dt*16))
    boom=poseCamera(camera,r,control.yaw,control.pitch,zoom,Math.min(1,boom+dt*3.7))
    return aimPoint(camera,r)
  }
  function draw(r,control,dt){
    garden.update(r.time)
    const t=r.time
    poseCamera(camera,r,control.yaw,control.pitch,zoom,boom)
    for(const p of pools.values())p.count=0
    c.clearRect(0,0,w,h)
    levelDecor(r)
    gardenItems(r)
    tacticalItems(r,control)
    vinePreview(r)
    if(control.aim && control.aimPoint && r.plant==='cabbage' && !r.reload)forecast(r,control)
    for(const m of r.mobs)enemy(m,t)
    for(const a of r.hazards)hazard(a,t)
    const hero=take('hero'+r.plant,()=>heroes[r.plant],r.x,r.y+1.3+.046*sin(t*6),r.z)
    const lean=control.right*.21+(r.dash?.32*Math.sign(control.right):0)
    bank+=(lean-bank)*Math.min(1,dt*11)
    hero.rotation.set(control.pitch*.55+(r.sprinting?-.17:.06),-control.yaw-.13,-bank,'YXZ')
    hero.userData.animate(t,r.level,r.kick)
    hero.visible=boom>.27 && Math.abs(control.pitch)<1.1
    const size=.87*Math.pow(boom,.93)
    hero.scale.set(size*(1-.19*zoom),size,size)
    shadow(r,4.5,2.25)
    const guns=hero.userData.muzzles
    const muzzle=guns[hand%guns.length].getWorldPosition(new T.Vector3())
    if(flash>.01&&hero.visible)halo(muzzle.x,muzzle.y,muzzle.z,flash*11,0xe9ff72)
    if(r.shield||r.skill||r.inv){
      const glow=take('shieldAura',()=>new T.Mesh(new T.SphereGeometry(1,20,14),
        new T.MeshBasicMaterial({transparent:true,opacity:.13,depthWrite:false})),r.x,r.y+1.28,r.z)
      glow.material.color.setHex(r.skill?0xffe355:r.inv?0xe8ffad:0x68fff6)
      glow.rotation.y=-control.yaw
      glow.scale.set(2.18,1.13,1.25)
    }
    for(const s of r.shots){
      const pea=s.kind==='pea', spore=s.kind==='spore'
      const blend=spore||!hero.visible?0:Math.max(0,1-s.age/.16)
      const x=s.x+(muzzle.x-r.x)*blend,z=s.z+(muzzle.z-r.z)*blend,y=s.y+(muzzle.y-r.y-1.44)*blend
      const orb=take('round'+s.kind,()=>projectile(s.kind),x,y,z)
      orb.scale.setScalar(pea?.123:spore?.26:1)
      orb.rotation.x=t*9
      if(pea||spore)halo(x,y,z,pea?.57:1.2,pea?0xb8ff14:0xff4fff)
      const a=project(x,y,z)
      if(!a)continue
      if(pea){
        const b=project(x-s.vx*.019,y-s.vy*.019,z-s.vz*.019)
        if(b)stroke(a,b,'#e7ff7399',2.6)
      }else{
        const u=s.age/s.duration
        for(let q=spore?0:u;q<(spore?u:1);q+=.045){
          const point=project(s.from.x+(s.to.x-s.from.x)*q,
            s.from.y+(s.to.y-s.from.y)*q+s.peak*4*q*(1-q),s.from.z+(s.to.z-s.from.z)*q)
          if(point)dot(...point,2,spore?'#e964ff':'#fff6a8')
        }
      }
    }
    for(const f of fx)if(f.type==='kill'&&f.mob!=='boss'){
      const q=f.age/f.life
      const model=take(f.mob,()=>buildEnemy(f.mob),f.x-sin(f.yaw)*q,f.y+q*(1-q)*3,f.z+cos(f.yaw)*q)
      model.rotation.set(-q*2,PI-f.yaw,q*.68,'YXZ')
      model.scale.setScalar(Math.max(.02,1-q*q))
    }
    updateWorldBlasts(dt)
    for(const p of pools.values())for(let i=p.count;i<p.arr.length;i++)p.arr[i].visible=false
    renderer.render(scene,camera)
    effects(r,muzzle,dt)
    flash=Math.max(0,flash-dt)
  }
  resize()
  return {ready:garden.ready,resize,prepare,draw,event,map:r=>survey(renderer,scene,c,w,h,r)}
}
