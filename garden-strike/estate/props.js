import * as T from '../vendor/three.module.js'

export function paint(size,draw){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  draw(canvas.getContext('2d'),size)
  const texture=new T.CanvasTexture(canvas)
  texture.colorSpace=T.SRGBColorSpace
  return texture
}

const quad=new T.PlaneGeometry(1,1)
export function decal(map,opacity=1){
  const mesh=new T.Mesh(quad,new T.MeshBasicMaterial({
    map,transparent:true,opacity,depthWrite:false,side:T.DoubleSide,toneMapped:false
  }))
  mesh.rotation.x=-Math.PI/2
  return mesh
}
export function warningMap(charge){
  return paint(256,(c,n)=>{
    if(charge){
      const g=c.createLinearGradient(0,0,n,0)
      g.addColorStop(0,'#fc3910f7');g.addColorStop(.5,'#ff5515b8');g.addColorStop(1,'#fc3910f7')
      c.fillStyle=g;c.fillRect(0,0,n,n)
      c.fillStyle='#ffdc85';c.fillRect(0,0,6,n);c.fillRect(n-6,0,6,n)
      c.fillStyle='#fff9e4'
      for(let y=30;y<240;y+=65){
        c.beginPath();c.moveTo(60,y-8);c.lineTo(128,y+5);c.lineTo(196,y-8)
        c.lineTo(196,y);c.lineTo(128,y+13);c.lineTo(60,y);c.fill()
      }
    }else{
      const g=c.createRadialGradient(128,128,0,128,128,122)
      g.addColorStop(0,'#ae19eda0');g.addColorStop(1,'#cc32fff2')
      c.fillStyle=g;c.strokeStyle='#fff2ff';c.lineWidth=5
      c.beginPath();c.arc(128,128,122,0,Math.PI*2);c.fill();c.stroke()
      c.font='bold 162px sans-serif';c.textAlign='center';c.fillStyle='#fff';c.fillText('!',128,183)
    }
  })
}

const cube=new T.BoxGeometry(),cylinder=new T.CylinderGeometry(1,1,1,16)
const gem=new T.OctahedronGeometry(),materials=new Map()
function piece(parent,geometry,color,x,y,z,w,h,d,glow=false){
  const key=color+':'+glow
  if(!materials.has(key))materials.set(key,glow?new T.MeshBasicMaterial({color}):
    new T.MeshPhongMaterial({color,shininess:27,specular:0xffe29c}))
  const m=new T.Mesh(geometry,materials.get(key))
  m.position.set(x,y,z);m.scale.set(w,h,d);parent.add(m)
  return m
}
export function itemModel(kind){
  const g=new T.Group()
  const block=(...args)=>piece(g,cube,...args)
  const gold=0xffb835
  if(kind==='purifier'){
    for(const [i,r] of [1.08,.91,.71,.86].entries())
      piece(g,cylinder,i%2?gold:0x286559,0,.15+i*.26,0,r,.27,r)
    piece(g,cylinder,0x60ffce,0,1.1,0,.65,.09,.65,true)
    g.userData.crystal=piece(g,gem,0x39ecc4,0,2,0,.58,1,.58)
    const wire=new T.LineSegments(new T.EdgesGeometry(gem),new T.LineBasicMaterial({color:0xe1fffa}))
    g.userData.crystal.add(wire)
  }else if(kind==='health'){
    block(0xfff4d4,0,0,0,1,.78,.56)
    for(const s of [-1,1]){
      block(0x2f7054,.48*s,0,0,.1,.84,.6)
      block(0xed3c2b,0,0,.29*s,.49,.15,.05)
      block(0xed3c2b,0,0,.29*s,.16,.51,.05)
    }
    block(0x16402a,0,.44,0,.4,.16,.15)
  }else if(kind==='seedling'){
    // Small procedural target used by the seed-protection objective.
    piece(g,cylinder,0x2d7a31,0,.42,0,.16,.84,.16)
    piece(g,new T.SphereGeometry(1,12,8),0xa8e83a,-.22,.84,0,.42,.25,.16)
    piece(g,new T.SphereGeometry(1,12,8),0x73c52c,.22,.98,0,.42,.25,.16)
    piece(g,new T.SphereGeometry(1,12,8),0xffe65a,0,1.22,.02,.2,.2,.2,true)
  }else if(kind==='potatoMine'){
    // A chunky potato body, leafy crown and readable warning bud keep the
    // placed mine visually solid while only the tactical preview is ghosted.
    // A low dirt mound keeps the mine grounded while leaving the beacon and
    // angry face readable from the gameplay camera.  The body sinks into this
    // mound when the model is placed on the lawn, matching the UI reference.
    const mound=piece(g,new T.SphereGeometry(1,18,10),0x694022,0,.13,.02,1.24,.18,1.02)
    const moundTop=piece(g,new T.SphereGeometry(1,16,10),0x87542d,0,.23,.02,1.08,.12,.9)
    const body=piece(g,new T.SphereGeometry(1,22,14),0xb86b32,0,.6,0,1.05,.74,.88)
    piece(g,new T.SphereGeometry(1,18,12),0xc9823c,-.05,.63,.75,.52,.22,.16)
    const spots=[[-.5,.78,.84,.1,.075,.045],[.38,.82,.86,.09,.07,.04],[-.18,.43,.88,.075,.055,.035],[.5,.5,.7,.07,.05,.035]]
    for(const [x,y,z,sx,sy,sz] of spots)
      piece(g,new T.SphereGeometry(1,8,6),0x72401f,x,y,z,sx,sy,sz)
    const leaves=[]
    for(const [x,y,z,rx,rz,sx,sy,sz] of [
      [-.22,1.32,.02,-.2,-.55,.3,.13,.62],
      [.22,1.36,.02,.18,.55,.3,.13,.62],
      [0,1.42,.08,0,0,.27,.13,.66]
    ]){
      const leaf=piece(g,new T.SphereGeometry(1,12,8),0x5aa52d,x,y,z,sx,sy,sz)
      leaf.rotation.set(rx,0,rz)
      leaves.push(leaf)
    }
    const stalk=piece(g,cylinder,0x3f7d23,0,1.58,.02,.07,.32,.07)
    const beacon=piece(g,new T.SphereGeometry(1,16,10),0xff3b22,0,1.88,.02,.18,.16,.18,true)
    const beaconCore=piece(g,new T.SphereGeometry(1,12,8),0xfff28b,0,1.91,.14,.08,.07,.06,true)
    g.userData.beacon=beacon
    g.userData.beaconCore=beaconCore
    g.userData.stalk=stalk
    g.userData.leaves=leaves
    g.userData.body=body
    g.userData.mound=mound
    g.userData.moundTop=moundTop
  }else if(kind==='nutWall'){
    const shell=piece(g,new T.SphereGeometry(1,22,14),0xc78a3d,0,1.18,0,2.15,1.35,.48)
    shell.scale.y=.9
    const ridge=piece(g,new T.TorusGeometry(1.55,.08,6,18,Math.PI),0x8a5428,0,1.18,-.49,1,1,1)
    ridge.rotation.x=Math.PI/2
    for(const side of [-1,1]){
      piece(g,new T.SphereGeometry(1,12,8),0x3e8d24,side*1.15,.28,.12,.65,.25,.3)
        .rotation.z=side*.35
    }
    const eye=piece(g,new T.SphereGeometry(1,10,8),0x23190e,-.58,1.5,-.52,.16,.2,.08)
    piece(g,new T.SphereGeometry(1,10,8),0x23190e,.58,1.5,-.52,.16,.2,.08)
    g.userData.shell=shell
    g.userData.ridge=ridge
    g.userData.eye=eye
  }else{
    const color=kind==='chest'?0xbc4e18:0x2d8368
    block(color,0,.51,0,1.71,.99,1.03)
    const lid=piece(g,cylinder,color,0,.92,0,.53,1.71,.53)
    lid.rotation.z=Math.PI/2
    for(const y of [.15,.91])block(gold,0,y,0,1.8,.13,1.14)
    for(const x of [-.64,.64]){
      block(gold,x,.51,0,.127,1.04,1.11)
      piece(g,cylinder,gold,x,.92,0,.57,.132,.57).rotation.z=Math.PI/2
    }
    block(gold,0,.82,.6,.45,.48,.11)
    block(0x513720,0,.84,.667,.12,.22,.02)
  }
  return g
}

export function projectile(kind){
  const ball=new T.SphereGeometry(1,14,9)
  if(kind==='cabbage'){
    const g=new T.Group()
    for(let i=0;i<7;i++){
      const a=i*Math.PI/3
      const m=piece(g,ball,i%2?0x99d11d:0x6ab507,Math.sin(a)*.17,0,Math.cos(a)*.17,.26,.42,.18)
      m.rotation.set(.23,a,.26)
    }
    return g
  }
  const pea=kind==='pea'
  return new T.Mesh(ball,new T.MeshPhongMaterial({
    color:pea?0xb9fe1e:0xca33ff,emissive:pea?0x669c00:0x6900cf,shininess:82,specular:0xffffed}))
}
