import * as T from '../vendor/three.module.js'

export const TAU = 2*Math.PI
export function seed(n) {
  return () => (n=Math.imul(n,1664525)+1013904223>>>0)/4294967296
}

// The same botanical atlases as the flight garden, with one sampler per species group.
export function loadArt() {
  const loading=[]
  const get=name=>{
    if(typeof document==='undefined') return new T.Texture()
    let map
    loading.push(new Promise((resolve,reject)=>{
      map=new T.TextureLoader().load(new URL('../assets/'+name+'.png',import.meta.url).href,resolve,undefined,reject)
      map.colorSpace=T.SRGBColorSpace
      map.anisotropy=2
    }))
    return map
  }
  const branches=get('branches'),flowers=get('flowers'),horizon=get('horizon')
  horizon.wrapS=T.MirroredRepeatWrapping
  const data=new Uint8Array(256*256*4),random=seed(2716)
  for(let i=0;i<data.length;i++) data[i]=random()*256
  const noise=new T.DataTexture(data,256,256)
  noise.wrapS=noise.wrapT=T.RepeatWrapping
  noise.minFilter=T.LinearMipmapLinearFilter
  noise.magFilter=T.LinearFilter
  noise.generateMipmaps=noise.needsUpdate=true
  return {branches,flowers,horizon,noise,ready:Promise.all(loading)}
}

const surface=`
  varying vec3 p;
  void main(){
    p=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    #ifdef SKY
      gl_Position.z=gl_Position.w;
    #endif
  }`

// The sky is sampled by direction. Two mirrored repeats close the panorama
// behind the player, including when the camera is near an edge of the estate.
function light(scene,art){
  const ambient=new T.HemisphereLight(0xfffaff,0x929795,1.46)
  const sun=new T.DirectionalLight(0xfff3cf,2.73)
  const rim=new T.DirectionalLight(0xfff3bd,1.11)
  sun.position.set(6,9,-4)
  rim.position.set(-4,3,5)
  scene.fog=new T.FogExp2(0xffefd1,.0056)
  scene.background=scene.fog.color
  const sky=new T.Mesh(new T.SphereGeometry(350,32,16),new T.ShaderMaterial({
    uniforms:{panorama:{value:art.horizon}},
    defines:{SKY:1},vertexShader:surface,side:T.BackSide,depthWrite:false,
    fragmentShader:`
      varying vec3 p;
      uniform sampler2D panorama;
      void main(){
        vec3 ray=normalize(p-cameraPosition);
        vec2 uv=vec2(.213-atan(ray.x,-ray.z)*.63662,.204+ray.y*1.44);
        if(uv.y<.0) uv.y=-.07*sin(uv.y*8.);
        vec3 sky=pow(texture2D(panorama,uv).rgb,vec3(.4545));
        float bloom=length(ray-normalize(vec3(.53,.51,-1.)));
        sky+=vec3(1.,.84,.48)*(.12*exp(-bloom*4.)+.52*exp(-bloom*19.));
        gl_FragColor=vec4(mix(sky,vec3(.20,.46,.87),smoothstep(.86,1.3,uv.y)),1.);
      }`
  }))
  sky.renderOrder=5
  sky.frustumCulled=false
  scene.add(ambient,sun,rim,sky)
}

// Bake paths, cast shadows and tile footprints into separate channels of a
// single map. Fine blades, dappled light and flagstones are shaded at runtime.
export function terrain(scene,art) {
  light(scene,art)
  const n=1536,extent=112
  const canvas=typeof document!=='undefined'?document.createElement('canvas'):null
  if(canvas) canvas.width=canvas.height=n
  const ctx=canvas?.getContext('2d')
  if(ctx) {
    ctx.fillStyle='black'
    ctx.fillRect(0,0,n,n)
    ctx.globalCompositeOperation='lighten'
    ctx.translate(n/2,n/2)
    ctx.scale(n/extent,n/extent)
    ctx.lineCap=ctx.lineJoin='round'
  }
  function pool(x,z,w,d,intensity=1){
    if(!ctx) return
    ctx.save()
    ctx.translate(x,z)
    ctx.scale(w,d)
    const gradient=ctx.createRadialGradient(0,0,.08,0,0,1)
    const ink='rgb(0,'+Math.round(intensity*255)+',0)'
    gradient.addColorStop(0,ink)
    gradient.addColorStop(.49,ink)
    gradient.addColorStop(1,'black')
    ctx.fillStyle=gradient
    ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }
  function quad(x,z,w,d,h=0,strength=1){
    if(!ctx) return
    const l=x-w/2,r=x+w/2,b=z+d/2,t=z-d/2,dx=h*.65,dz=h*.45
    ctx.fillStyle='rgb(0,'+Math.round(strength*255)+',0)'
    ctx.beginPath()
    ctx.moveTo(l,t);ctx.lineTo(r,t);ctx.lineTo(r,b)
    ctx.lineTo(r-dx,b+dz);ctx.lineTo(l-dx,b+dz);ctx.lineTo(l-dx,t+dz)
    ctx.closePath()
    ctx.fill()
  }
  function walk(points,width){
    if(!ctx) return
    ctx.lineWidth=width
    ctx.strokeStyle='red'
    ctx.beginPath()
    ctx.moveTo(...points[0])
    for(let i=1;i<points.length-1;i++) {
      const [x,z]=points[i],[u,v]=points[i+1]
      ctx.quadraticCurveTo(x,z,(x+u)/2,(z+v)/2)
    }
    ctx.lineTo(...points[points.length-1])
    ctx.stroke()
  }
  function floor({x,z,w,d}){
    if(!ctx) return
    ctx.fillStyle='blue'
    ctx.fillRect(x-w/2,z-d/2,w,d)
  }
  function paver(x,z){
    if(!ctx) return
    pool(x,z,.752,.653,.86)
    ctx.fillStyle='#000068'
    ctx.beginPath();ctx.arc(x,z,.76,0,TAU);ctx.fill()
  }
  const lawnMap=ctx?new T.CanvasTexture(canvas):new T.Texture()
  lawnMap.flipY=false
  lawnMap.anisotropy=4
  const lawn=new T.Mesh(new T.PlaneGeometry(extent,extent),new T.ShaderMaterial({
    uniforms:{lawnMap:{value:lawnMap},noise:{value:art.noise}},
    vertexShader:surface,
    fragmentShader:`
      varying vec3 p;
      uniform sampler2D lawnMap,noise;
      void main(){
        vec2 u=p.xz;
        vec4 field=texture2D(noise,u*.0027);
        vec4 grain=texture2D(noise,u*vec2(.124,.066));
        vec4 grass=texture2D(noise,u*vec2(.61,.235));
        vec4 tufts=texture2D(noise,u*vec2(.023,.018));
        vec2 uv=.5+u/${extent}.;
        vec3 plan=texture2D(lawnMap,uv+.0026*(tufts.zw-.5)).rgb;
        float blade=(grain.r-.5)*.27+(grass.r-.5)*.36+(tufts.b-.5)*.19;
        float mow=.035*sin(u.y*1.14);
        float tint=field.r*.28+field.g*.27+field.b*.15+tufts.g*.22+mow;
        vec3 turf=mix(vec3(.234,.408,.068),vec3(.836,.827,.31),tint)+vec3(1.,.87,.52)*blade;
        vec3 path=vec3(.923,.805,.623)+.13*(grain.b-.5)+.113*(field.b-.5)+.155*(grass.b-.5);
        float edge=smoothstep(.085,.94,plan.r+.49*(tufts.x-.5));
        vec3 col=mix(turf,path,edge);
        vec2 tile=u/vec2(1.23,.82);
        float aa=min(.3,length(fwidth(tile)));
        tile.x+=.5*mod(floor(tile.y),2.);
        vec2 gap=abs(fract(tile)-.5);
        float mortar=smoothstep(.467-aa*.5,.503+aa*.5,max(gap.x,gap.y))*(1.-2.8*aa);
        vec3 stone=vec3(.923,.832,.693)+.1*(tufts.a-.5)+.1*(grain.b-.5)-.27*mortar;
        col=mix(col,stone,smoothstep(.5,.95,plan.b));
        float occlusion=clamp(plan.g*(1.18+.53*(tufts.r-.5)+.36*(grain.g-.5)),0.,1.);
        col*=mix(vec3(1.),vec3(.355,.472,.613),occlusion);
        float d=length(cameraPosition-p)*(cameraPosition.y>70.0 ? 0.0014 : 0.0056);
        gl_FragColor=vec4(mix(col,vec3(1.,.937,.82),1.-exp(-d*d)),1.);
      }`
  }))
  lawn.rotation.x=-Math.PI/2
  lawn.renderOrder=2
  scene.add(lawn)
  grass(scene,lawnMap)
  return {quad,pool,walk,floor,paver}
}

// A local patch of grass wraps only beyond the visible blade distance. Roots
// stay fixed in world space as the camera moves and sample the same shadows
// as the ground. Paths and tiled areas suppress the blades entirely.
function grass(scene,lawnMap){
  const rand=seed(7287),vertices=[],roots=[]
  for(let i=0;i<2350;i++){
    const x=rand()*26,z=rand()*26,h=.55+rand()*.8
    for(let j=0;j<5;j++){
      const a=rand()*TAU,r=.24*rand(),u=r*Math.cos(a),v=r*Math.sin(a)
      const dx=.025*Math.cos(a+.94),dz=.025*Math.sin(a+.94)
      vertices.push(u-dx,-.017,v-dz,u+dx,-.017,v+dz,1.39*u,h*(.065+.112*rand()),1.39*v)
      roots.push(x,z,x,z,x,z)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geo.setAttribute('root',new T.Float32BufferAttribute(roots,2))
  const mesh=new T.Mesh(geo,new T.ShaderMaterial({
    uniforms:{lawnMap:{value:lawnMap}},side:T.DoubleSide,
    vertexShader:`
      uniform sampler2D lawnMap;
      attribute vec2 root;
      varying vec3 color;
      void main(){
        vec2 delta=mod(root-cameraPosition.xz+13.,26.)-13.;
        vec2 point=delta+cameraPosition.xz;
        vec3 plan=texture2D(lawnMap,.5+point/112.).rgb;
        float fade=1.-smoothstep(8.4,13.,length(delta));
        float height=position.y*fade-.005-max(.3*plan.r,.88*plan.b);
        color=mix(vec3(.22,.34,.043),vec3(.718,.773,.228),smoothstep(.0,.15,position.y));
        color*=1.-.54*plan.g;
        vec3 p=vec3(point.x+position.x,height,point.y+position.z);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 color;
      void main(){gl_FragColor=vec4(color,1.);}
    `
  }))
  mesh.renderOrder=3
  mesh.frustumCulled=false
  scene.add(mesh)
}

const atlas={
  branches:[[.002,.552,.497,.446],[.502,.578,.496,.420],[.002,.021,.496,.518],[.633,.001,.227,.575]],
  flowers:[[.002,.504,.485,.494],[.495,.514,.503,.484],[.002,.002,.485,.496],[.496,.002,.502,.506]]
}

function leaves(texture){
  const material=new T.MeshBasicMaterial({map:texture,alphaTest:.355,side:T.DoubleSide,vertexColors:true})
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec4 crop; varying float clipStart;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      vMapUv=crop.xy+crop.zw*uv;
      vec2 base=instanceMatrix[3].xz;
      bool hedge=base.x < -13. && base.x > -41. && base.y > 14. && base.y < 40.;
      clipStart=hedge ? .08 : 2.15;
    `)
    // Thin nearby petals out from the camera to keep aim clear. The maze
    // stays solid, even if the camera has backed up against one of its walls.
    shader.fragmentShader='varying float clipStart;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`
      #include <alphatest_fragment>
      #ifdef USE_FOG
        float distanceToClip=vFogDepth-clipStart;
        if(distanceToClip<1.05){
          float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
          if(distanceToClip < min(1.05,clipStart)*dither) discard;
        }
      #endif
    `)
  }
  return material
}

function bark(noise){
  const material=new T.MeshLambertMaterial({vertexColors:true})
  material.onBeforeCompile=shader=>{
    shader.uniforms.grit={value:noise}
    shader.vertexShader='varying vec2 along;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      along=vec2(uv.x*length(instanceMatrix[0].xyz),uv.y*length(instanceMatrix[1].xyz));
    `)
    shader.fragmentShader='varying vec2 along; uniform sampler2D grit;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 q=along*vec2(.58,.017);
      q.x+=.023*(texture2D(grit,q*vec2(.174,.54)).b-.5);
      float stripes=texture2D(grit,q).r;
      float ridges=texture2D(grit,q*vec2(2.4,4.6)).a;
      float flecks=texture2D(grit,q*vec2(4.,17.)).g;
      diffuseColor.rgb*=.38+.92*stripes+.45*ridges+.44*(flecks-.5);
      diffuseColor.rgb+=vec3(.18,.107,.037)*smoothstep(.63,.94,.54*stripes+.46*ridges);
    `)
  }
  return material
}

function masonry(noise,tiles=false){
  const m=new T.MeshLambertMaterial({vertexColors:true})
  m.customProgramCacheKey=()=>tiles?'estate-floor':'estate-wall'
  m.onBeforeCompile=shader=>{
    shader.uniforms.grit={value:noise}
    shader.vertexShader='varying vec3 at;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      at=(instanceMatrix*vec4(position,1.)).xyz;
    `)
    shader.fragmentShader='varying vec3 at; uniform sampler2D grit;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 uv=${tiles?'at.xz':'vec2(at.x+at.z,at.y)'};
      vec4 grain=texture2D(grit,uv*.093);
      vec2 brick=uv/vec2(1.19,.652);
      brick.x+=.5*mod(floor(brick.y),2.);
      vec2 gap=abs(fract(brick)-.5);
      float aa=min(.25,length(fwidth(uv)));
      float mortar=smoothstep(.46-aa*.5,.489+aa*.5,max(gap.x,gap.y))*(1.-2.*aa);
      float shade=texture2D(grit,(floor(brick)+.5)/256.).r;
      diffuseColor.rgb*=.94+.13*(grain.b-.5)+.22*(shade-.5)-.32*mortar;
      ${tiles?`
        float edge=1.-smoothstep(.06,1.1,abs(at.x-36.6));
        float railShade=1.-smoothstep(.06,.23,abs(fract((at.z-.43)*.67)-.5));
        diffuseColor.rgb*=1.-edge*(.33+.24*railShade);`:''}
    `)
  }
  return m
}

// Reflect the horizon in the roof and upper windows. Looking through the
// lower panes still reveals the plants and ironwork on the opposite side.
function glazing(panorama){
  return new T.ShaderMaterial({
    uniforms:{sky:{value:panorama}},transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    vertexShader:`
      varying vec3 at,n;
      void main(){
        at=(instanceMatrix*vec4(position,1.)).xyz;
        n=transpose(inverse(mat3(instanceMatrix)))*normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);
      }`,
    fragmentShader:`
      varying vec3 at,n;
      uniform sampler2D sky;
      void main(){
        vec3 view=normalize(at-cameraPosition);
        vec3 norm=normalize(n);
        vec3 refl=reflect(view,norm);
        vec3 tint=texture2D(sky,vec2(.49+.45*refl.x,.63+.34*refl.y)).rgb;
        float roof=smoothstep(3.,9.,at.y);
        float glint=pow(max(0.,dot(refl,normalize(vec3(.6,.9,-.4)))),52.);
        float fresnel=pow(1.-abs(dot(norm,view)),2.);
        vec3 pixel=vec3(.032,.182,.207)+tint*vec3(.6,.74,.75)+glint*vec3(1.,.96,.73);
        gl_FragColor=vec4(pixel,.45+.33*roof+.25*fresnel);
        #include <colorspace_fragment>
      }`
  })
}

export function batch(scene,art) {
  const foliage=()=>new T.PlaneGeometry(1,1,3,2)
  const shapes={
    box:new T.BoxGeometry(),stone:new T.BoxGeometry(),tiles:new T.BoxGeometry(),ramp:new T.BoxGeometry(),
    rod:new T.CylinderGeometry(1,1,1,6,1,true),trunk:new T.CylinderGeometry(.61,1,1,9),
    drop:new T.OctahedronGeometry(1),
    orb:new T.SphereGeometry(1,8,5),column:new T.CylinderGeometry(1,1,1,12),
    branches:foliage(),flowers:foliage(),
    pane:new T.BoxGeometry(),dome:new T.SphereGeometry(1,32,14,0,TAU,0,Math.PI/2),
    vault:new T.CylinderGeometry(1,1,1,30,1,false,0,Math.PI).rotateZ(Math.PI/2),
    pot:new T.CylinderGeometry(1,.52,1,12),paver:new T.CylinderGeometry(.91,1,1,10),
    disc:new T.CylinderGeometry(1,1,1,60)
  }
  const normal=new T.MeshLambertMaterial({vertexColors:true})
  const glass=glazing(art.horizon)
  const stone=masonry(art.noise)
  const materials={stone,ramp:stone,tiles:masonry(art.noise,true),trunk:bark(art.noise),branches:leaves(art.branches),flowers:leaves(art.flowers),
    pane:glass,dome:glass,vault:glass}
  for(const [name,shape] of Object.entries(shapes)){
    const p=shape.attributes.position,colors=[]
    for(let i=0;i<p.count;i++){
      const y=p.getY(i)
      if(name==='ramp') p.setY(i,(y+.5)*(.5-p.getZ(i)))
      if(name==='paver'){
        const k=1+.103*Math.sin(Math.atan2(p.getX(i),p.getZ(i))*3+.4)
        p.setX(i,k*p.getX(i));p.setZ(i,k*p.getZ(i))
      }
      if(atlas[name]){
        const x=p.getX(i)
        p.setZ(i,.095-.42*x*x-.15*y*y)
        const k=.85+.66*y
        colors.push(k,k+.044,k)
      } else {
        const k=.94+.22*y
        colors.push(k,k,k)
      }
    }
    shape.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  }
  const rand=seed(859),o=new T.Object3D(),up=new T.Vector3(0,1,0),v=new T.Vector3(),q=new T.Quaternion()
  let items={}
  function add(kind,color,x,y,z,w,h,d,a=0,b=0,c=0,crop=null){
    o.position.set(x,y,z);o.scale.set(w,h,d)
    if(a instanceof T.Quaternion) o.quaternion.copy(a)
    else o.rotation.set(a,b,c,'YXZ')
    o.updateMatrix()
    items[kind]??=[]
    items[kind].push({matrix:o.matrix.clone(),color,crop})
  }
  function plant(name,id,x,y,z,w,h,yaw=0,tilt=0,roll=0,gain=1){
    const [u,v,s,t]=atlas[name][id]
    const rect=rand()<.5?[u+s,v,-s,t]:[u,v,s,t]
    add(name,new T.Color().setScalar(gain),x,y,z,w,h,Math.min(w,h),tilt,yaw,roll,rect)
  }
  function beam(color,r,x,y,z,u,vv,w,kind='rod'){
    v.set(u-x,vv-y,w-z)
    const len=v.length()
    const length=kind==='trunk'?len+.48*r:len
    add(kind,color,(x+u)/2,(y+vv)/2,(z+w)/2,r,length,r,q.setFromUnitVectors(up,v.normalize()))
  }
  function flush(){
    const tint=new T.Color()
    for(const [name,list] of Object.entries(items)){
      const shape=atlas[name]?shapes[name].clone():shapes[name]
      if(atlas[name]) shape.setAttribute('crop',new T.InstancedBufferAttribute(new Float32Array(list.flatMap(i=>i.crop)),4))
      const mesh=new T.InstancedMesh(shape,materials[name]||normal,list.length)
      mesh.name=name
      list.forEach(({matrix,color},i)=>{
        mesh.setMatrixAt(i,matrix)
        mesh.setColorAt(i,tint.set(color))
      })
      mesh.computeBoundingSphere()
      scene.add(mesh)
    }
    items={}
  }
  return {add,beam,flush,box:(...args)=>add('box',...args),stone:(...args)=>add('stone',...args),
    leaf:(...args)=>plant('branches',...args),flower:(...args)=>plant('flowers',...args)}
}
