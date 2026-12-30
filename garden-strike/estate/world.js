import * as T from '../vendor/three.module.js'
import {FOUNTAIN,GLASS,CABIN,TERRACE,RAMPS,TREES,BEDS,HEDGES} from './map.js'
import {PATHS} from './paths.js'
import {seed,TAU,loadArt,terrain,batch} from './scenery.js'

const {sin,cos,PI}=Math
const ivory=0xffedca,sand=0xe5c393,gold=0xf3af43,iron=0x185458,teal=0x3a998c
const stone=[0xf4dbb8,0xe2c8a6,0xffe8cc,0xe6cca8]

// Turned stone bowls, a falling sheet over each scallop and sunlit spray.
function fountain(scene,{add,leaf},ground,art,clock){
  const {x,z,r}=FOUNTAIN
  const ring=(c,y,radius,h)=>add('disc',c,x,y,z,radius,h,radius)
  const profile=(points,n=56)=>{
    const geometry=new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),n)
    const mesh=new T.Mesh(geometry,new T.MeshLambertMaterial({color:ivory,side:T.DoubleSide}))
    mesh.position.set(x,0,z)
    scene.add(mesh)
  }
  ground.pool(x,z,8,8)
  ground.pool(x-1.9,z+1.3,6.7,5,.78)
  ring(sand,.14,r,.28)
  ring(0xdbc19f,.62,r-.17,.84)
  profile([[4.7,.9],[4.86,.95],[4.9,1.09],[4.83,1.19],[4.55,1.19],[4.46,1.04],[4.46,.9]])
  const rand=seed(339)
  for(let i=0;i<46;i++){
    const a=i*TAU/46
    add('box',stone[i%4],x+sin(a)*4.64,.599,z+cos(a)*4.64,.616,.61,.239,0,a)
    for(const s of [-1,1]) {
      const angle=a+s*.019
      add('orb',ivory,x+sin(angle)*4.754,.556,z+cos(angle)*4.754,.089,.249,.061,0,angle,-s*.586)
    }
  }
  for(const a of [-.9,.52,2.95]) leaf(1,x+sin(a)*4.88,.81,z+cos(a)*4.88,1.83,1.43,a,.26,.14,1.23)
  profile([[1.26,1],[1.24,1.21],[1.14,1.33],[.89,1.36],[.8,1.51],[1,1.64],[.97,1.79],[.78,1.9],[.76,2.03],
    [1.32,2.14],[1.95,2.52],[2.18,2.87],[2.19,3],[2.12,3.12],[1.99,3.13],[1.94,2.99]])
  profile([[.71,2.99],[.74,3.17],[.5,3.36],[.44,3.73],[.6,3.89],[.91,3.98],[1.29,4.32],[1.32,4.51],[1.22,4.57],[1.14,4.43]])
  for(const [y,w] of [[1.42,.93],[2.03,.94],[3.26,.697],[3.85,.59]]) ring(gold,y,w,.095)
  const water=new T.ShaderMaterial({
    uniforms:{noise:{value:art.noise},t:clock},
    vertexShader:`
      varying vec2 loc;
      void main(){
        loc=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 loc;
      uniform float t;
      uniform sampler2D noise;
      void main(){
        vec2 p=loc*vec2(.042,.09);
        vec2 n=texture2D(noise,p+.01*t).rg;
        float a=texture2D(noise,p*.53-n*.009-.013*t).b;
        float foam=smoothstep(.6,.86,a)+smoothstep(.72,.83,n.x);
        vec3 pool=mix(vec3(.02,.456,.515),vec3(.11,.826,.85),a);
        gl_FragColor=vec4(pool+vec3(.79,.88,1.)*foam,1.);
      }`
  })
  function surface(y,r){
    const pool=new T.Mesh(new T.CircleGeometry(r,64),water)
    pool.position.set(x,y,z)
    pool.rotation.x=-PI/2
    scene.add(pool)
  }
  surface(1.055,4.51);surface(3.09,2.14);surface(4.528,1.27)
  const falls=[]
  for(const [y,r,end,n,dr] of [[3.105,2.12,1.06,21,1.14],[4.56,1.21,3.09,13,.56],[4.55,.04,4.52,7,.57]]){
    for(let i=0;i<n;i++){
      const a=i*TAU/n
      if(r>1) add('orb',ivory,x+sin(a)*(r-.18),y-.371,z+cos(a)*(r-.18),r*PI/n,.415,.231,0,a)
      const point=p=>{
        const d=r+dr*p
        return new T.Vector3(x+sin(a)*d,y+(r>1 ? .40 : 2.5)*p*(1-p)+(end-y)*p*p,z+cos(a)*d)
      }
      const path=new T.CatmullRomCurve3(Array.from({length:8},(_,k)=>point(k/7)))
      falls.push(new T.TubeGeometry(path,10,r>1 ? .031 : .025,4))
      for(let j=0;j<8;j++){
        const p=point(1)
        add('drop',j%2?0x80ffff:0xe5ffff,p.x+rand()*.42-.21,p.y+rand()*.09,p.z+rand()*.41-.2,.058,rand()*.106+.034,.053)
      }
    }
  }
  const coords=[],indices=[]
  for(const g of falls){
    const base=coords.length/3
    coords.push(...g.attributes.position.array)
    for(const a of g.index.array) indices.push(a+base)
    g.dispose()
  }
  const stream=new T.BufferGeometry()
  stream.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  stream.setIndex(indices)
  scene.add(new T.Mesh(stream,new T.ShaderMaterial({
    uniforms:{t:clock},transparent:true,depthWrite:false,
    vertexShader:`
      varying vec3 p;
      void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}
    `,
    fragmentShader:`
      varying vec3 p;
      uniform float t;
      void main(){
        float sparkle=sin(36.*p.y+14.*p.x+9.*p.z+16.*t);
        gl_FragColor=vec4(.86+.14*sparkle,.988,1.,.748+.21*sparkle);
      }`
  })))
  const splash=new T.BufferGeometry()
  const droplets=[]
  for(let i=0;i<722;i++) {
    const a=rand()*TAU,d=3.19+.38*rand()
    droplets.push(x+d*cos(a),rand(),z+d*sin(a))
  }
  splash.setAttribute('position',new T.Float32BufferAttribute(droplets,3))
  scene.add(new T.Points(splash,new T.ShaderMaterial({
    uniforms:{t:clock},
    vertexShader:`
      uniform float t;
      void main(){
        vec3 p=position;
        float u=fract(p.y+1.68*t);
        if(p.y<.59){
          float a=floor(p.y*145.)*6.283185/21.+.033*sin(4.*p.z)*u;
          float d=2.12+1.14*u+.13*cos(3.*p.x);
          p=vec3(${x.toFixed(3)}+sin(a)*d,3.105+.414*u*(1.-u)-2.04*u*u,${z.toFixed(3)}+cos(a)*d);
        }else {
          p.y=1.07+(1.1+.88*p.y)*u*(1.-u);
          p.x+=.18*sin(8.*p.z)*u;
        }
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(17./-mv.z,1.,4.);
      }`,
    fragmentShader:`void main(){gl_FragColor=vec4(.93,1.,1.,1.);}`
  })))
}

// Arcs lie in a local vertical plane facing +z, rotated about their uprights.
function arch({beam},color,width,x,y,z,w,h,yaw=0,segments=14){
  let prev
  for(let i=0;i<=segments;i++){
    const a=PI*i/segments
    const point=[x+cos(yaw)*w*cos(a),y+h*sin(a),z-sin(yaw)*w*cos(a)]
    if(prev) beam(color,width,...prev,...point)
    prev=point
  }
}
function urn({add,flower},x,y,z,s=1) {
  add('column',ivory,x,y+.12*s,z,.66*s,.24*s,.66*s)
  add('pot',sand,x,y+.485*s,z,.81*s,.65*s,.81*s)
  add('column',ivory,x,y+.795*s,z,.845*s,.18*s,.845*s)
  for(const a of [0,PI/2]) flower(1,x,y+1.19*s,z,2.06*s,1.41*s,a,0,0,1.31)
}

function glasshouse(b,ground){
  const {add,box,beam,leaf,flower}=b
  const {x,z,w,d,h}=GLASS
  ground.floor(GLASS)
  ground.quad(x,z,w,d,0,.41)
  // Crossed ribs cast onto the interior tile floor.
  for(let i=-10;i<=10;i+=2) ground.quad(x+i,z,.13,d,0,.72)
  for(let i=-7;i<=7;i+=2) ground.quad(x,z+i,w,.16,0,.69)
  function side(cx,cz,len,yaw,door){
    const u=cos(yaw),v=-sin(yaw)
    const place=(kind,c,k,y,dt,w,h,d)=>add(kind,c,cx+u*k-v*dt,y,cz+v*k+u*dt,w,h,d,0,yaw)
    for(let sign of [-1,1]) {
      const size=len/2-door,off=sign*(len/2-size/2)
      place('stone',sand,off,.43,0,size,.86,.65)
      place('pane',teal,off,4,0,size,6.32,.067)
      for(const y of [.9,1.21,3.1,5.49,6.84]){
        place('box',y===.9?ivory:iron,off,y,0,size,.155,y===.9 ? .78 : .325)
      }
      const n=Math.round(size/1.93)
      for(let j=0;j<=n;j++){
        const k=sign*(door+size*j/n)
        place('box',iron,k,3.98,0,.165,6.4,.37)
        place('box',teal,k,5.51,0,.305,.37,.536)
        if(j===n) continue
        const at=k+sign*size/n*.5
        arch(b,iron,.062,cx+u*at-v*.13,5.52,cz+v*at+u*.13,size/n*.52,1.28,yaw,7)
        if(j%2===1){
          const xx=cx+u*at-v*.64,zz=cz+v*at+u*.64
          leaf(1,xx,1,zz,3.1,2.6,yaw)
          flower(j%4,xx-v*.48,1,zz+u*.48,2.6,2.36,yaw,.14)
          leaf(2,xx,5.98,zz,3.24,2.7,yaw)
          ground.pool(xx,zz,2.1,2.1,.84)
        }
      }
      if(door){
        place('box',teal,door*sign,2.69,0,.38,5.38,.67)
        place('box',gold,door*sign,5.26,0,.65,.17,.91)
        place('box',ivory,door*sign,.58,0,.62,1.16,.82)
        urn(b,cx+u*(door+.98)*sign-v*.81,1,cz+v*(door+.98)*sign+u*.81,.83)
        place('box',sand,(door+.98)*sign,.5,.81,1.29,1,1.23)
      }
    }
    for(const [y,c,thick] of [[6.92,iron,.31],[7.15,teal,.22],[7.29,gold,.12]]) place('box',c,0,y,0,len+.57,thick,.7)
    if(!door) return
    for(const r of [door-.19,door+.157,door+.42]){
      arch(b,r===door+.157?gold:iron,.133,cx-v*.43,5.25,cz+u*.43,r,r*.83,yaw)
    }
    place('box',iron,0,5.3,.34,door*2+.86,.24,.62)
    for(let j=1;j<=9;j++){
      const a=j*PI/10
      beam(teal,.065,cx-v*.49,5.26,cz+u*.49,cx+u*cos(a)*door-v*.49,5.26+door*.86*sin(a),cz+v*cos(a)*door+u*.49)
    }
    place('orb',gold,0,5.37,.62,.46,.46,.23)
  }
  side(x,z+d/2,w,0,3)
  side(x,z-d/2,w,PI,0)
  side(x+w/2,z,d,PI/2,2.5)
  side(x-w/2,z,d,-PI/2,0)
  const roof=h-.8
  add('vault',teal,x,roof,z,w,4.73,d/2)
  for(let i=-6;i<=6;i++) arch(b,iron,.117,x+i*w/12,roof,z,d/2+.08,4.78,PI/2)
  for(let i=1;i<=8;i++){
    const a=i*PI/9
    box(teal,x,roof+4.8*sin(a),z+8.07*cos(a),w,.109,.109)
  }
  add('dome',teal,x,10.58,z,5,4.69,5)
  for(let i=0;i<9;i++) arch(b,iron,.124,x,10.62,z,5.08,4.73,i*PI/9)
  for(let j=0;j<2;j++) {
    const y=11.75+1.46*j,r=j?4.246:4.92
    for(let i=0;i<28;i++) {
      const a=i*TAU/28,c=(i+1)*TAU/28
      beam(j?teal:gold,.116,x+r*cos(a),y,z+r*sin(a),x+r*cos(c),y,z+r*sin(c))
    }
  }
  add('column',iron,x,15.42,z,.96,.46,.96)
  add('orb',gold,x,15.77,z,.807,.48,.807)
  add('column',gold,x,16.49,z,.124,1.55,.124)
  add('orb',gold,x,16.58,z,.365,.475,.365)
  for(let i=0;i<8;i++){
    const px=x-9.4+i*2.66,pz=z-7.3
    leaf(0,px,1.55,pz,4.3,4.02,i*.86)
    flower(i%4,px,.91,pz+.81,3.26,2.41)
    ground.pool(px,pz,2.4,2.4)
  }
}

function terrace(b,ground){
  const {x1,x2,z1,z2,h}=TERRACE
  const {add,box,stone,beam,leaf,flower}=b
  const x=(x1+x2)/2,z=(z1+z2)/2,w=x2-x1,d=z2-z1
  stone(0xe3be92,x,h/2,z,w,h,d)
  add('tiles',0xf1cf9f,x,h-.21,z,w+.34,.42,d+.34)
  box(sand,x,h-.56,z,w+.19,.22,d+.19)
  ground.quad(x,z,w,d,h)
  const col=(xx,zz)=>{
    add('column',sand,xx,h+.4,zz,.574,.8,.574)
    add('column',ivory,xx,h+2.87,zz,.31,4.69,.31)
    for(const y of [.72,4.73,5]) box(y===4.73?sand:ivory,xx,h+y,zz,1,.26,1)
    ground.pool(xx,zz,1,1)
  }
  // Wisteria shades the back and side colonnades.
  const arcade=(x,z,len,n,yaw)=>{
    const dx=cos(yaw),dz=-sin(yaw)
    box(ivory,x+dx*len/2,h+5.31,z+dz*len/2,len+1,.51,.87,0,yaw)
    for(let i=0;i<=n;i++){
      const u=x+dx*len*i/n,v=z+dz*len*i/n
      if(!i||yaw===0) col(u,v)
      if(i===n) continue
      const l=len/n
      for(let j=0;j<3;j++){
        const k=(j+.52)*l/3
        leaf(2,u+dx*k,h+4.69+sin(i+j)*.22,v+dz*k,3.22,3.42+cos(i*2+j)*.44,yaw,.08,.14*sin(i+j),1.24)
      }
      box(ivory,u+dx*l/2,h+1.12,v+dz*l/2,l,.19,.426,0,yaw)
      for(let j=1;j<=7;j++) add('column',sand,u+dx*l*j/8,h+.53,v+dz*l*j/8,.11,1.12,.11)
    }
  }
  arcade(x1+.58,z1+.56,w-1.16,5,0)
  for(const u of [x1+.58,x2-.58]) arcade(u,z2-.8,d-1.36,3,PI/2)
  arcade(21.46,z2-.6,8.05,2,0)
  for(const u of [21.76,29.38]){
    urn(b,u,h+1.13,z2+.02,.84)
    leaf(2,u,h-.48,z2+.39,3.64,3.72)
    flower(3,u,.91,z2+.73,3.1,2.12)
  }
  // A recessed arch and lanterns decorate the solid retaining wall.
  const cx=25.48
  box(0x604328,cx,1.02,z2+.03,4.74,2.04,.1)
  add('orb',0x63442a,cx,2,z2+.049,2.37,1.99,.113)
  for(let i=-7;i<=7;i++){
    const top=1.98+1.95*Math.sqrt(1-(i/7.5)**2)
    box(i%2?0x8c5734:0x764122,cx+i*.308,top/2,z2+.162,.282,top,.09)
  }
  box(iron,cx,2,z2+.223,.089,4,.143)
  for(const s of [-1,1]){
    add('orb',gold,cx+s*.23,1.56,z2+.31,.118,.137,.128)
    for(const y of [.58,2.39]){
      box(0x36302a,cx+s*1.65,y,z2+.245,1.29,.086,.1)
      add('orb',gold,cx+s*1.016,y,z2+.292,.081,.081,.074)
    }
  }
  for(const r of [2.39,2.64]) arch(b,ivory,.185,cx,2,z2+.27,r,r*.825)
  for(const s of [-1,1]){
    stone(ivory,cx+2.52*s,1,z2+.27,.61,2,.59)
    box(sand,cx+2.52*s,2,z2+.27,.86,.26,.69)
    box(0x654421,cx+2.5*s,2.7,z2+.79,.49,.96,.46)
    box(0xffdf73,cx+2.5*s,2.7,z2+.79,.54,.68,.52)
  }
  for(const [j,r] of RAMPS.entries()){
    const u=(r.x1+r.x2)/2,k=r.x2-r.x1,l=r.z2-r.z1
    ground.quad(u,(r.z1+r.z2)/2,k,l,1.2)
    const count=j?19:12
    if(!j) add('ramp',sand,u,-.064,(r.z1+r.z2)/2,k,h,l)
    for(let i=0;j && i<count;i++){
      const hh=h*(1-i/count)
      stone(sand,u,hh/2,r.z1+l*(i+.5)/count,k,hh,l/count+.006)
      box(ivory,u,hh-.055,r.z1+l*(i+.5)/count,k+.08,.11,l/count+.087)
    }
    const a=Math.atan(h/l)
    if(!j) add('tiles',0xe6c89d,u,h/2-.13,(r.z1+r.z2)/2,k,.27,Math.hypot(h,l),a)
    for(const v of [r.x1,r.x2]){
      box(ivory,v,h/2+.98,(r.z1+r.z2)/2,.436,.22,Math.hypot(h,l),a)
      box(sand,v,h/2+.051,(r.z1+r.z2)/2,.537,.318,Math.hypot(h,l),a)
      for(let i=0;i<=count;i++){
        const y=h*(1-i/count)
        box(0xc0986e,v,y+.421,r.z1+i*l/count,.214,1.15,.214)
      }
      box(sand,v,.715,r.z2,.78,1.43,.78)
      urn(b,v,1.377,r.z2,.763)
      urn(b,v,h+1.05,r.z1,.68)
    }
  }
}

export function createEstate(scene){
  const art=loadArt(),ground=terrain(scene,art),b=batch(scene,art)
  const time={value:0}
  for(const path of PATHS) ground.walk(path,1.95)
  fountain(scene,b,ground,art,time)
  b.flush()
  glasshouse(b,ground)
  b.flush()
  terrace(b,ground)
  b.flush()
  cottage(b,ground)
  b.flush()
  park(b,ground)
  b.flush()
  maze(b,ground)
  b.flush()
  return {ready:art.ready,update(t){time.value=t}}
}

function cottage(b,ground) {
  const {x,z,w,d,h}=CABIN
  const {add,stone,box,beam,leaf,flower}=b
  const timber=0x78472b,plank=0xb67c42,slate=0x3a645f
  ground.floor(CABIN)
  ground.quad(x,z,w,d,h,.89)
  const side=(u,v,width,yaw,door)=>{
    const put=(kind,c,k,y,r,w,h,d)=>add(kind,c,u+k*cos(yaw)+r*sin(yaw),y,v-k*sin(yaw)+r*cos(yaw),w,h,d,0,yaw)
    for(const s of [-1,1]){
      const span=width/2-door,dx=s*(door+span/2)
      put('stone',0xffe3aa,dx,h/2,0,span,h,.61)
      put('stone',0xbb8d62,dx,.52,0,span,1.04,.76)
      for(const k of [s*door,s*width/2]){
        put('box',timber,k,h/2,0,.34,h,.78)
        put('box',plank,k,4.26,0,.56,.18,.87)
      }
      put('box',timber,dx,2.47,.36,2.51,2.49,.16)
      put('box',slate,dx,2.47,.46,2.24,2.25,.08)
      for(let i=-1;i<=1;i++) put('box',plank,dx+i*.69,2.47,.57,.09,2.24,.14)
      for(const y of [1.38,2.39,3.54]) put('box',plank,dx,y,.58,2.39,.12,.14)
      put('box',timber,dx,1.24,.63,2.68,.32,.75)
      const ax=u+dx*cos(yaw)+.78*sin(yaw),az=v-dx*sin(yaw)+.78*cos(yaw)
      flower(0,ax,1.62,az,2.14,1.13,yaw)
      leaf(1,ax,.41,az,3.36,1.29,yaw)
      if(!door) continue
      const left=s*(door+.41)
      put('box',0x362815,left,2.71,.62,.49,.97,.51)
      put('box',0xffcf57,left,2.71,.62,.525,.67,.54)
      for(const k of [-1,1]) put('box',0x51351d,left+.215*k,2.71,.89,.06,.74,.11)
    }
    for(const y of [4.56,4.96]) put('box',timber,0,y,0,width+.31,.28,.92)
  }
  side(x,z+d/2,w,0,3)
  side(x,z-d/2,w,PI,0)
  side(x-w/2,z,d,-PI/2,2.5)
  side(x+w/2,z,d,PI/2,0)
  const slope=.486
  for(const s of [-1,1]){
    const yy=z+s*(d/2+.08)
    for(let i=0;i<20;i++){
      const l=(1-i/20)*w
      box(0xffd594,x,5+(i+.5)*.197,yy,l,.2,.38)
    }
    box(timber,x,6.98,yy,.421,4,.62)
    for(const t of [-1,1]){
      beam(timber,.159,x,6,yy+t*.265,x+2.68*t,7.51,yy+t*.265)
      box(timber,x+t*4,6.92,yy,9.05,.38,.73,0,0,-t*.458)
    }
    box(0x692e19,x+4.37*s,6.79,z,10.02,.25,d+2.35,0,0,-s*.458)
    for(let i=0;i<13;i++){
      const dx=.7*i+.35
      box(i%2?0xe98440:0xcb5928,x+s*dx,9.118-slope*dx,z,.94,.27,d+2.28,0,0,-s*.369)
    }
    for(let i=-14;i<=14;i++) {
      beam(i%3?0xef7b38:0xd16a34,.124,x+9.04*s,4.89,z+i*.492,x,9.33,z+i*.492)
    }
  }
  beam(0xd45622,.26,x,9.37,z-7.2,x,9.37,z+7.2)
  stone(0xffdeb7,x+4.1,8.56,z-3,1.51,3.46,1.64)
  box(0xae4c21,x+4.1,10.34,z-3,1.74,.283,1.94)
  box(0x4a3022,x+4.1,10.49,z-3,1.19,.047,1.35)
  // Supplies line the rear wall, well clear of both doorways.
  for(let i=0;i<7;i++){
    const u=x-6+i*2
    if(i%3===0) {
      add('column',plank,u,.731,z-5,.69,1.46,.69)
      for(const y of [.23,1.17]) add('column',0x534435,u,y,z-5,.712,.125,.712)
    } else {
      for(let j=0;j<=i%2;j++){
        box(plank,u,.76+j*1.52,z-5,1.61,1.5,1.53)
        box(timber,u,.76+j*1.52,z-4.21,1.91,.195,.12,0,0,.74)
        for(const y of [.16,1.35]) box(timber,u,y+j*1.52,z-4.21,1.62,.22,.13)
      }
    }
  }
}

function park(b,ground) {
  const {add,box,stone,leaf,flower,beam}=b
  const rand=seed(258)
  const range=(a,b)=>a+rand()*(b-a)
  // Groups of rooted flowers with crossed faces allow free rotation close up.
  function patch(x,z,height,kind=2,y=0){
    const h=height*range(.88,1.18),w=h*range(1.05,1.47),a=rand()*PI
    const sway=range(-.23,.23)
    leaf(1,x,y+h*.31,z,w*1.27,h*.91,a-.58,.32,-sway,.85)
    flower(kind,x,y+h*.437,z,w,h,a,.16,sway,1.04)
    flower(kind,x,y+h*.38,z,w*.978,h*.92,a+1.5,-.12,-sway,1.06)
    ground.pool(x-.21,z+.15,w*.87,w*.77,.97)
  }
  function row(x,z,w,d,n,kinds,height=1){
    for(let i=0;i<n;i++){
      const u=(i+.5)/n
      patch(x+u*w+range(-.44,.44),z+u*d+range(-.41,.41),range(.7,1.45)*height,kinds[Math.floor(u*kinds.length)])
    }
  }
  function oak({x,z,r}){
    // The two lawn trees bend outward so their crowns frame the cupola
    // and colonnade from the entrance while their roots stay on the map.
    const framing=z===6||z===7
    const spread=framing?Math.sign(x)*4.44:0
    const bark=0x76492b,h=range(7.66,9.3)+(framing?2.55:0),lean=range(-.59,.53)
    const root=[x,-.11,z],fork=[x+lean+.158*spread,2.63,z+.256],joint=[x-lean+.46*spread,h*.448,z-.18]
    beam(bark,r,...root,...fork,'trunk')
    beam(bark,r*.64,...fork,...joint,'trunk')
    ground.pool(x,z,2.36,2.36)
    const tx=x+spread-h*.58,tz=z+h*.41
    ground.pool(tx,tz,6.3,5.46,.704)
    for(let j=0;j<6;j++){
      const a=j*TAU/6+lean
      const start=[x+cos(a)*1.52,-.084,z+sin(a)*1.54]
      const mid=[x+cos(a)*1.96+.608*spread,h*range(.515,.654),z+sin(a)*1.9]
      const tip=[x+spread+cos(a)*3.23,h*range(.72,.96),z+sin(a)*3.23]
      beam(bark,.376,x,.784,z,...start,'trunk')
      beam(bark,.279,...(j%2?joint:fork),...mid,'trunk')
      beam(bark,.169,...mid,...tip,'trunk')
      for(let k=0;k<2;k++){
        const angle=a+1.55*k
        const [u,y,v]=tip
        leaf(1,u,y-.46,v,5.24,4.26,angle,.31,range(-.27,.29),.78)
        leaf(0,u+.5*cos(angle),y+.39,v+.5*sin(angle),5.27,4.17,angle+.24,-.16,.23*sin(angle),1.29)
        const canopy=[u*.68+(x+spread)*.32,y+1.87,v*.68+z*.32]
        leaf(0,...canopy,4.79,4.51,angle,-.27,range(-.37,.4),1.02)
        ground.pool(tx+cos(a)*3+rand(),tz+sin(a)*2.9,range(2,3.8),range(2,3.5),range(.57,.88))
      }
      if((j+1)%3) patch(x+cos(a)*1.29,z+sin(a)*1.28,range(.75,1.42),j%4)
    }
    leaf(1,x+spread,h-.31,z,7.18,5.69,1.05,-.4)
    leaf(0,x+spread,h+.44,z,7.51,5.83,-.36,.28)
    leaf(1,x+.71*spread,h*.64,z,4.09,3.04,lean,-.16,.24,.72)
  }
  for(const tree of TREES) oak(tree)
  for(const [index,{x,z,r}] of BEDS.entries()){
    add('disc',sand,x,.375,z,r,.75,r)
    add('disc',ivory,x,.74,z,r+.06,.16,r+.06)
    add('disc',0x56331d,x,.831,z,r-.26,.044,r-.26)
    ground.pool(x,z,1.58*r,1.53*r)
    for(let i=0;i<8;i++){
      const a=TAU*i/8
      patch(x+cos(a)*r*.655,z+sin(a)*r*.655,range(1.09,1.69),(index+Math.floor(i/3))%4,.71)
    }
    patch(x,z,2.16,index%2?3:1,.76)
  }
  row(-11.5,8.9,2.9,2.5,6,[3,0,2],1.59)
  row(9,9.6,3.9,-1.2,6,[2,1,3],1.38)
  row(-10.9,35.8,6.33,1.9,8,[3,2,0,1],1.32)
  row(5.27,36.9,6.79,-3,8,[1,2,3,0],1.44)
  row(-6.63,38.7,4.32,.39,5,[3,2,0],1.27)
  row(20.1,-19.23,3.2,-1,4,[3,0],1.51)
  row(27.8,-20.03,2.21,2.12,4,[2,1,3],1.43)
  row(38.4,-19,1,13,10,[3,0,2,1],1.48)
  row(14.3,-35,-.7,13,11,[1,2,3],1.33)
  row(-15.78,-17.8,2.76,3.77,6,[2,0,3],1.45)
  row(34.8,34.1,4.7,1.78,6,[3,2,1],1.12)
  // Low stepping stones connect the longer sandy loops.
  function stepping(x,z,u,v,n){
    for(let i=0;i<n;i++){
      const t=(i+.49)/n,a=range(-.35,.35)
      const px=x+(u-x)*t+sin(t*TAU)*.47,pz=z+(v-z)*t+cos(t*TAU)*.41
      add('paver',i%2?0xd8bfab:0xe0ceb5,px,.004,pz,.48+.09*cos(i*2.17),.061,.34+.054*sin(i*3.2),0,a+Math.atan2(u-x,v-z))
      ground.paver(px,pz)
    }
  }
  stepping(3.6,33.5,5.8,13,16)
  stepping(17,13.66,24,24.1,10)
  stepping(-5,8,-16,-7.7,14)
  stepping(-32.6,2.37,-27,-11,10)
  stepping(2,-9,14.06,-19,11)
  stepping(15.1,-3.8,6.86,.7,6)
  // A planted wall and distant canopy completely encircle the playable ground.
  for(let k=0;k<4;k++){
    const a=k*PI/2,dx=cos(a),dz=-sin(a)
    const x=(u,v=0)=>dx*u+dz*(50.55-v),z=(u,v=0)=>dz*u-dx*(50.55-v)
    for(const s of [-1,1]){
      stone(0xe7bb85,x(s*27.55),1.88,z(s*27.55),46.24,3.76,.96,0,a)
      box(ivory,x(s*27.55),3.78,z(s*27.55),46.52,.31,1.28,0,a)
      for(let i=0;i<=8;i++){
        const at=(4.51+i*5.69)*s
        stone(ivory,x(at),2.032,z(at),.97,4.064,1.38,0,a)
        box(sand,x(at),4.09,z(at),1.35,.28,1.64,0,a)
        if(i%2===0){
          leaf(2,x(at,1.05),3.38,z(at,1.05),3.84,3.41,a)
          const h=range(11.7,18.65)
          for(const yaw of [a,a+PI/2])leaf(3,x(at,-3.5),h*.47,z(at,-3.5),h*.357,h,yaw)
        }
        if(i===8) continue
        const offset=at+s*2.85
        leaf(i%2,x(offset,-5.7),4.9,z(offset,-5.7),range(10,15),range(8,13),a,-.08,.13,.96)
        leaf(1,x(offset,1.1),1.46,z(offset,1.1),7.3,4.73,a,.17,.08,.86)
        flower(i%4,x(offset,1.79),1.12,z(offset,1.79),3.36,2.74,a)
        flower((i+1)%4,x(offset-1.71,1.92),.73,z(offset-1.71,1.92),2.52,1.99,a,.17)
        ground.pool(x(offset,1.69),z(offset,1.69),4,4,.92)
      }
      add('column',ivory,x(s*4.18),2.27,z(s*4.18),.554,4.54,.554)
      urn(b,x(s*4.18),4.37,z(s*4.18))
      flower(1,x(s*3.16,0),5.67,z(s*3.16,0),3.21,2.33,a)
    }
    arch(b,sand,.548,x(0),3.43,z(0),4.21,3.12,a,22)
    arch(b,ivory,.178,x(0,.48),3.43,z(0,.48),4.31,3.24,a,22)
    leaf(2,x(0,.63),6.45,z(0,.63),5.66,2.51,a)
    leaf(1,x(0,-9),2.37,z(0,-9),11.62,6.38,a)
    if(k===2) stone(sand,x(0),1.6,z(0),8.54,3.2,.69,0,a)
  }
}

function maze(b,ground){
  const {box,leaf,flower}=b,rand=seed(583)
  for(const {x1,x2,z1,z2,h} of HEDGES){
    const w=x2-x1,d=z2-z1
    const x=(x1+x2)/2,z=(z1+z2)/2
    const length=Math.max(w,d),n=Math.ceil(length/1.12)
    const yaw=w>d?0:PI/2,u=cos(yaw),v=-sin(yaw)
    box(0x375612,x,h*.48,z,w-.08,h*.96,d-.08)
    ground.quad(x,z,w+.3,d+.3,h,.915)
    for(let i=0;i<n;i++){
      const off=(i+.5)*length/n-length/2
      const px=x+off*u,pz=z+off*v
      leaf(0,px,h-.015,pz,2.23,1.85,yaw,-PI/2,.13)
      for(const s of [-1,1]){
        const xx=px-v*s*.72,zz=pz+u*s*.72
        leaf(1,xx,1.1,zz,2.64,3.24,yaw,s*.07,.127*rand())
        leaf(0,xx,2.19,zz,2.16,1.43,yaw,.14*s,.136*rand(),.91)
        if(rand()<.26) flower(1,xx-v*s*.154,1.04+rand(),zz+u*s*.154,1.58,1.41,yaw)
      }
    }
  }
  for(const [x,z,yaw] of [[-27,15,0],[-27,39,0],[-14,27,PI/2]]){
    arch(b,sand,.204,x,2.58,z,2.48,1.82,yaw)
    for(let i=0;i<9;i++){
      const a=PI*i/8
      const u=x+cos(yaw)*cos(a)*2.46,v=z-sin(yaw)*cos(a)*2.46
      flower(1,u,2.53+1.84*sin(a),v,1.79,1.51,yaw,.11,.23)
    }
  }
}
