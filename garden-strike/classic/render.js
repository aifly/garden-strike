import * as T from './vendor/three.module.js'
import { createWorld } from './world.js'
import { buildPlant } from './plants.js'
import { buildEnemy, buildBoss } from './enemies.js'
import { UPGRADES } from './simulation.js'

const PI=Math.PI, {sin,cos}=Math
function ink(width,height,paint){
  const canvas=document.createElement('canvas')
  canvas.width=width;canvas.height=height
  paint(canvas.getContext('2d'),width,height)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  return map
}
function card(width,height,map){
  return new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({
    map,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false
  }))
}
function tag(ctx,x,y,w,h,r,fill,line,width){
  ctx.beginPath();ctx.roundRect(x,y,w,h,r)
  ctx.fillStyle=fill;ctx.fill()
  if(line){ctx.lineWidth=width;ctx.strokeStyle=line;ctx.stroke()}
}
function gardenGate(name,left){
  const bright=left?'#62fff0':'#fff184',tone=left?'#08cdb7':'#ffac19'
  const texture=ink(768,512,(c,w,h)=>{
    for(const x of [46,722]){
      c.shadowBlur=16;c.shadowColor=tone
      tag(c,x-11,80,22,410,9,tone,bright,6)
      c.shadowBlur=0
      for(let side of [-1,1]){
        c.save();c.translate(x,424+side*14);c.rotate(side*.63)
        tag(c,-9,-57,18,96,9,'#95cc31','#4b741c',3)
        c.restore()
      }
      tag(c,x-35,447,70,51,9,'#72532a','#fee598',6)
      tag(c,x-45,483,90,18,8,'#573814','#e8a83f',5)
    }
    const grad=c.createLinearGradient(0,12,0,140)
    grad.addColorStop(0,left?'#048b7f':'#c16a09')
    grad.addColorStop(1,left?'#043936':'#77400c')
    c.shadowBlur=14;c.shadowColor=tone
    tag(c,17,15,734,139,40,grad,bright,9)
    c.shadowBlur=0
    tag(c,26,24,716,120,34,'transparent',tone,3)
    c.fillStyle='#fffde6';c.textAlign='center';c.textBaseline='middle'
    c.shadowColor='#1e2815';c.shadowBlur=3;c.shadowOffsetY=4
    c.font='bold 82px "PingFang SC","Microsoft YaHei",sans-serif'
    c.fillText(UPGRADES[name],384,87,600)
    c.shadowOffsetY=0;c.shadowBlur=0
    for(let x of [62,706]){
      c.save();c.translate(x,84);c.rotate(.8)
      tag(c,-12,-12,24,24,5,bright);c.restore()
    }
    const veil=c.createLinearGradient(0,150,0,490)
    veil.addColorStop(0,tone+'44');veil.addColorStop(.5,tone+'00');veil.addColorStop(1,tone+'66')
    tag(c,62,155,644,330,1,veil)
  })
  return card(6.35,4.2,texture)
}
function makeBee(){
  const g=new T.Group()
  for(const [x,y,z,w,h,d,color] of [[0,0,0,.26,.23,.33,0xffba0d],[0,0,.1,.255,.23,.105,0x53361d],[-.22,.17,.04,.26,.09,.16,0xfffddd],[.22,.17,.04,.26,.09,.16,0xfffddd]]){
    const m=new T.Mesh(new T.SphereGeometry(1,12,8),new T.MeshStandardMaterial({color}))
    m.scale.set(w,h,d);m.position.set(x,y,z);g.add(m)
  }
  return g
}
function shell(){
  const g=new T.Group()
  for(let i=0;i<7;i++){
    const a=i*PI/3
    const leaf=new T.Mesh(new T.SphereGeometry(1,12,9),new T.MeshStandardMaterial({color:i%2?0x9bd649:0x68b334}))
    leaf.position.set(sin(a)*.18,0,cos(a)*.18)
    leaf.scale.set(.29,.38,.21);leaf.rotation.y=a;leaf.rotation.z=.32
    g.add(leaf)
  }
  return g
}
function makeHazard(spore){
  const map=ink(256,512,(c,w,h)=>{
    c.fillStyle=spore?'#c63acf99':'#f32326aa';c.fillRect(0,0,w,h)
    c.strokeStyle='#fff3b6';c.lineWidth=6;c.strokeRect(2,0,w-4,h)
    for(let i=0;i<4;i++){
      const y=28+i*126
      c.fillStyle='#fff2c5b3';c.beginPath()
      c.moveTo(50,y);c.lineTo(128,y+40);c.lineTo(206,y);c.lineTo(206,y+21)
      c.lineTo(128,y+61);c.lineTo(50,y+21);c.closePath();c.fill()
    }
  })
  const mesh=card(1,1,map)
  mesh.rotation.x=-PI/2
  return mesh
}
const tVec=new T.Vector3()
export function positionCamera(camera,r){
  const portrait=camera.aspect<1
  // Pull back as the gardener enters, so dodging never pushes his core off a phone screen.
  const intro=portrait&&r.boss?Math.min(1,r.boss.clock/1.25):0
  const halfWidth=camera.aspect*Math.tan(camera.fov*PI/360)
  const pull=intro*Math.max(0,7.5/halfWidth-8)
  const follow=portrait?.83-.73*intro:.55
  camera.position.set(r.x*follow+sin(r.time*52)*r.hit*.18,portrait?6+.85*pull:4.6,7.6+.62*pull)
  camera.rotation.set(-(portrait?.37+.16*intro:.195),0,r.hit*.018*cos(r.time*60))
  camera.updateMatrixWorld()
}
export function createView(canvas,hud){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(44,1.8,.12,220)
  const world=createWorld(scene)
  const overlay=hud.getContext('2d')
  const pool=new Map()
  const heroMap={pea:buildPlant('pea'),cabbage:buildPlant('cabbage')}
  let w,h,scale,particles=[],lastRun
  const shade=ink(96,96,c=>{
    const g=c.createRadialGradient(48,48,0,48,48,48)
    g.addColorStop(0,'#152609a6');g.addColorStop(.55,'#1d340e66');g.addColorStop(1,'#11281100')
    c.fillStyle=g;c.fillRect(0,0,96,96)
  })
  const pellet=new T.SphereGeometry(1,12,8)
  const cabbageBall=shell()
  const shotColors={normal:0xb2f819,ice:0x60dfff,fire:0xff7736,shock:0xf1d4ff,drone:0xffe14b}
  const mats=Object.fromEntries(Object.entries(shotColors).map(([key,color])=>[key,new T.MeshStandardMaterial({
    color,emissive:color,emissiveIntensity:.28,roughness:.25
  })]))
  function resize(){
    w=canvas.clientWidth||window.innerWidth;h=canvas.clientHeight||window.innerHeight
    const dpi=Math.min(window.devicePixelRatio||1,1.8,Math.sqrt(2350000/(w*h)))
    renderer.setPixelRatio(dpi);renderer.setSize(w,h,false)
    hud.width=Math.round(w*dpi);hud.height=Math.round(h*dpi)
    overlay.setTransform(dpi,0,0,dpi,0,0)
    scale=Math.max(.63,h/780)
    camera.aspect=w/h
    camera.fov=Math.min(77,Math.max(44,2*Math.atan(.49/(w/h))*180/PI))
    camera.updateProjectionMatrix()
  }
  resize()
  window.addEventListener('resize',resize)
  // Share assets across runs and size the pools to the busiest frame.
  function take(key,factory,x,y,d){
    if(!pool.has(key))pool.set(key,{items:[],used:0})
    const p=pool.get(key)
    if(!p.items[p.used]){
      const item=factory();p.items.push(item);scene.add(item)
    }
    const item=p.items[p.used++]
    item.visible=true;item.position.set(x,y,-d)
    return item
  }
  function shadow(x,d,sx,sz){
    const m=take('shade',()=>card(1,1,shade),x,.018,d)
    m.rotation.x=-PI/2;m.scale.set(sx,sz,1)
  }
  function project(x,y,d){
    tVec.set(x,y,-d).project(camera)
    return [(1+tVec.x)*w/2,(1-tVec.y)*h/2]
  }
  function pixelsPerUnit(x,y,d,screenX){
    // On a phone the lens widens and the camera moves back during a charge.
    return w<h?Math.abs(project(x+1,y,d)[0]-screenX):h/(8+Math.max(0,d))
  }
  function drawGate(g){
    if(!g)return
    for(const side of [-1,1]){
      const key=side<0?g.left:g.right
      const m=take(key+'-gate',()=>gardenGate(key,side<0),side*3.67,2.1,g.d)
      m.material.opacity=Math.min(1,(g.d-.6)/2.4,(41-g.d)/4)
    }
  }
  function event(e){
    if(!['blast','kill','impact','arc','upgrade'].includes(e.type))return
    particles.push({...e,age:0,life:e.boss?1.1:e.type==='impact'?.14:e.type==='arc'?.18:.48,
      seed:Math.random()*10})
  }
  function line(a,b,ink,width){
    const c=overlay
    c.strokeStyle=ink;c.lineWidth=width
    c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke()
  }
  function dot(x,y,size,color){
    overlay.fillStyle=color;overlay.beginPath();overlay.arc(x,y,size,0,PI*2);overlay.fill()
  }
  function impactFx(r,elapsed){
    const c=overlay
    for(const f of particles){
      f.age+=elapsed
      const a=Math.min(1,f.age/f.life)
      const [x,y]=project(f.x,f.y??1.2,f.d)
      c.globalAlpha=1-a*a
      if(f.type==='arc'){
        const [tx,ty]=project(f.tx,1.25,f.td)
        let prev=[x,y]
        for(let i=1;i<=6;i++){
          const next=[x+(tx-x)*i/6,y+(ty-y)*i/6+(i===6?0:sin(i*46+r.time*23)*9)]
          line(prev,next,'#a950ff',6*scale);line(prev,next,'#fff5ff',2*scale);prev=next
        }
      }else{
        const px=pixelsPerUnit(f.x,f.y??1.2,f.d,x)
        const rad=px*(f.radius??(f.boss?4:f.type==='impact'?.45:1.26))
        if(f.type==='blast'){
          c.strokeStyle=f.color?'#ff5342':'#ffe466';c.lineWidth=4*scale*(1-a)
          c.beginPath();c.ellipse(x,y,rad*a,rad*a*.25,0,0,PI*2);c.stroke()
        }
        const count=f.boss?58:f.type==='impact'?6:18
        for(let i=0;i<(w<h?count/2:count);i++){
          const theta=i*2.4+f.seed, dist=rad*Math.sqrt(a)*(.35+.65*(i%7)/6)
          const dx=x+cos(theta)*dist,dy=y+sin(theta)*dist*.66-a*(1-a)*rad
          const color=f.color?'#ff773d':['#ffff9c','#fffce8','#aee83c','#ffbb20'][i%4]
          if(i%2)line([dx,dy],[dx+cos(theta)*7*scale,dy+sin(theta)*7*scale],color,2.7*scale)
          else dot(dx,dy,(2+i%4)*scale,color)
        }
      }
      c.globalAlpha=1
    }
    particles=particles.filter(f=>f.age<f.life)
  }
  function marks(r){
    const c=overlay
    c.lineCap='round'
    for(const e of r.mobs){
      if(e.d>25 || e.d<.5 || (r.gate && e.d>r.gate.d))continue
      const [x,y]=project(e.x,2.88*e.scale,e.d)
      const size=Math.min(14,180/(e.d+6))*scale
      if(e.burn>0||e.frost>0){
        dot(x,y-8,size*.75,e.frost?'#64eaff':'#ff6531')
      }
      if(e.hp<e.max){
        tag(c,x-2*size,y,4*size,5,2,'#371923')
        tag(c,x-2*size,y,4*size*e.hp/e.max,5,2,'#ff5e55')
      }else if(e===r.aim||e.type==='thrower'||e.type==='runner'){
        line([x-size,y-size*.6],[x,y],'#ff4c50',4*scale)
        line([x,y],[x+size,y-size*.6],'#ff4c50',4*scale)
      }
    }
    const target=r.aim
    if(target?.hp>0){
      const boss=target===r.boss
      const [x,y]=project(target.x,boss?2.2:1.43*target.scale,target.d-(boss?2:0))
      const radius=Math.max(11,Math.min(55,.075*w,(boss?1.2:.65)*h/(8+target.d)))
      for(let i=0;i<4;i++){
        const dx=i%2?1:-1,dy=i<2?1:-1
        c.beginPath();c.moveTo(x+dx*radius*.58,y+dy*radius);c.lineTo(x+dx*radius,y+dy*radius)
        c.lineTo(x+dx*radius,y+dy*radius*.58)
        c.strokeStyle='#21322188';c.lineWidth=4*scale;c.stroke()
        c.strokeStyle='#fffde0';c.lineWidth=2.1*scale;c.stroke()
      }
    }
    for(const hzd of r.hazards){
      if(hzd.delay<0)continue
      const [x,y]=project(hzd.x,0,2.8)
      c.textAlign='center';c.textBaseline='middle'
      c.font='900 '+Math.round(17*scale)+'px system-ui'
      tag(c,x-36*scale,y-14*scale,72*scale,28*scale,8,'#8b192bee')
      c.fillStyle='white';c.fillText('! '+hzd.delay.toFixed(1)+' s',x,y)
    }
  }
  function render(r,elapsed){
    if(lastRun!==r){lastRun=r;particles=[]}
    const t=r.time
    positionCamera(camera,r)
    world.update(r.distance,t,r.stage)
    for(const p of pool.values())p.used=0
    const plant=take(r.plant,()=>heroMap[r.plant],r.x,1.24+.072*sin(t*5),0)
    plant.rotation.set(.03*sin(t*3),-r.vx*.011,-r.vx*.025)
    plant.userData.animate(t,r.level,r.kick)
    plant.updateMatrixWorld()
    shadow(r.x,0,4.6,2.18)
    if(r.shield>0 || r.inv>0){
      const bubble=take('bubble',()=>new T.Mesh(new T.SphereGeometry(1,24,14),new T.MeshBasicMaterial({transparent:true,color:0x66edff,depthWrite:false})),r.x,1.22,0)
      bubble.scale.set(2.46,1.26,1.47);bubble.material.opacity=.16+.08*sin(t*10)
    }
    for(const s of [-1,1])if(r.level>=5 || (r.buffs.drone && s===1)){
      const bee=take('bee',makeBee,r.x+s*2.08,1.85+.14*sin(t*9+s),.4)
      bee.rotation.z=s*.12*sin(t*27)
    }
    for(const m of r.mobs){
      const g=take(m.type,()=>buildEnemy(m.type),m.x,0,m.d)
      g.scale.setScalar(1.12)
      g.rotation.x=0
      g.rotation.z=-m.hit*1.3
      g.rotation.y=Math.atan2(r.x-m.x,Math.max(7,m.d))*.6
      g.userData.animate(t*(m.type==='runner'?1.4:1)+m.id)
      shadow(m.x,m.d,2.6*m.scale,1.7*m.scale)
    }
    for(const f of particles){
      if(!f.mob || f.boss)continue
      const a=f.age/f.life, side=f.seed>5?1:-1
      const g=take(f.mob,()=>buildEnemy(f.mob),f.x+side*a*2.4,4*a*(1-a)*1.8,f.d+3*a)
      g.rotation.set(-1.4*a,a*side,-a*side*1.7)
      g.scale.setScalar(1.12*(1-a*a))
    }
    if(r.boss && r.boss.hp>0){
      const b=r.boss
      const model=take('boss',buildBoss,b.x,0,b.d)
      model.userData.animate(t,b.phase)
      shadow(b.x,b.d,11,8)
    }
    for(const hzd of r.hazards){
      const charge=hzd.kind==='charge'
      const mesh=take(hzd.kind,()=>makeHazard(!charge),hzd.x,.04,charge?3:1.35)
      mesh.scale.set(hzd.width,charge?11:6,1)
      mesh.material.opacity=hzd.spent?.3:.83+sin(t*20)*.16
    }
    drawGate(r.gate)
    const c=overlay
    c.clearRect(0,0,w,h)
    const muzzles=plant.userData.muzzles.map(m=>m.getWorldPosition(new T.Vector3()))
    const tint=r.buffs.ice?'ice':r.buffs.fire?'fire':r.buffs.shock?'shock':'normal'
    for(const s of r.shots){
      const f=s.elapsed/s.duration
      const muzzle=muzzles[s.sx>r.x?muzzles.length-1:0]
      const blend=s.drone?0:Math.max(0,1-f*2)
      const x=s.x+(muzzle.x-s.sx)*blend,y=s.y+(muzzle.y-s.sy)*blend,d=s.d-muzzle.z*blend
      if(s.arc){
        const m=take('shell',()=>cabbageBall.clone(),x,y,d)
        m.rotation.x=-t*9
        const [tx,ty]=project(s.tx,0,s.td)
        const rad=pixelsPerUnit(s.tx,0,s.td,tx)*3.2
        c.strokeStyle='#ffe66fbb';c.lineWidth=2*scale;c.beginPath()
        c.ellipse(tx,ty,rad,rad*.23,0,0,PI*2);c.stroke()
        for(let i=f+.035;i<1;i+=.047){
          const pt=project(s.sx+(s.tx-s.sx)*i,s.sy+(s.ty-s.sy)*i+4*i*(1-i)*Math.min(5,1+s.td*.16),s.td*i)
          dot(...pt,2.4*scale,'#fff6a1')
        }
      }else{
        const key=s.drone?'drone':tint
        const m=take('pea-'+key,()=>new T.Mesh(pellet,mats[key]),x,y,d)
        m.scale.setScalar(s.drone?.082:r.skill>0?.194:.13)
        const a=project(x,y,d),b=project(x-(s.tx-s.sx)*.065,y-(s.ty-s.sy)*.065,d-.59)
        line(a,b,'#fff887aa',2.35*scale)
      }
    }
    for(const p of pool.values())for(let i=p.used;i<p.items.length;i++)p.items[i].visible=false
    renderer.render(scene,camera)
    for(let i=0;i<46;i++){
      const f=(t*1.5+i*.37)%1,sgn=i%2?1:-1
      const [px,py]=project(r.x+sgn*(1.3+f*.45)+sin(72*i)*.085,1.08-f*.36+.08*cos(t*7+i),-f*2.25)
      dot(px,py,scale*(.7+1.5*(1-f)),'#fff38bcc')
    }
    impactFx(r,elapsed)
    marks(r)
  }
  return {render,event,ready:world.ready,resize}
}
