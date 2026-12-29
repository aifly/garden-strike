import * as THREE from './vendor/three.module.js'

// The flight corridor is straight. The distant skyline stays still, with the
// verge and its shadows cycling together past the camera in a continuous loop.
const TAU = Math.PI * 2
const PERIOD = 64
function seed(n) {
  return () => ((n = Math.imul(n, 1664525) + 1013904223 >>> 0) / 4294967296)
}

// Share one sampler per atlas. Textures are decoded only once and don't
// require DOM stubs when simulation tests import this module in Node.
function loadGardenAssets() {
  const files = []
  const loader = new THREE.TextureLoader()
  function texture(file) {
    if (typeof document === 'undefined') return new THREE.Texture()
    let tex
    files.push(new Promise((resolve, reject) => {
      tex = loader.load(new URL('./assets/'+file+'.png',import.meta.url).href, resolve, undefined, reject)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 2
    }))
    return tex
  }
  const branches = texture('branches')
  const flowers = texture('flowers')
  const horizon = texture('horizon')
  return {branches, flowers, horizon, ready:Promise.all(files)}
}

// A periodic noise tile is shared by the dappled lawn and mowing stripes.
// A DataTexture keeps the scene usable on headless platforms without canvas.
function makeNoise() {
  const rand = seed(914)
  const n = 256
  const data = new Uint8Array(4 * n * n)
  for (let i = 0; i < data.length; i++) data[i] = rand() * 256
  const map = new THREE.DataTexture(data, n, n)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.minFilter = THREE.LinearMipMapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

const surfaceVertex = `
  varying vec3 p;
  void main() {
    p = (modelMatrix * vec4(position,1.)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
    #ifdef SKY
      gl_Position.z = gl_Position.w;
    #endif
  }`
const common = `
  varying vec3 p;
  uniform sampler2D noiseMap;
  uniform float shift;
  uniform vec3 sunColor;
  uniform vec3 zenith;
  uniform vec3 horizon;
  float noise2(vec2 pos) { return texture2D(noiseMap, pos/256.).r; }
`

// Gradients and noise are authored directly in display RGB. They use the same
// horizon colour as the distance fog so the lawn and sky meet seamlessly.
// The distant hills are projected by view direction. Head movement changes
// parallax in front of the horizon but never scrolls the sky with the grass.
const skyFragment = common + `
  uniform sampler2D panorama;
  void main() {
    vec3 ray = normalize(p-cameraPosition);
    vec2 uv = vec2(.5 + atan(ray.x,-ray.z)*.73,.408 + ray.y/max(.32,-ray.z)*1.45);
    vec3 sampleColor = texture2D(panorama,uv).rgb;
    vec3 sky = pow(sampleColor,vec3(.4545));
    sky *= mix(sunColor,zenith,.22)*1.08;
    sky = mix(horizon,sky,smoothstep(.035,.35,uv.y));
    float d = length(ray-normalize(vec3(-.31,.11,-1.)));
    sky += sunColor*(.13*exp(-d*4.)+.56*exp(-d*22.));
    gl_FragColor = vec4(sky,1.);
  }`
const lawnFragment = common + `
  void main() {
    vec2 uv = vec2(p.x, p.z-shift);
    float band = smoothstep(-.15,.15,sin(uv.y*.9817477));
    float macro = noise2(uv*vec2(.58,.5));
    float speck = texture2D(noiseMap,uv*vec2(.625,.203125)).g;
    float grain = texture2D(noiseMap,uv*vec2(.25,.09375)).b;
    float blade = texture2D(noiseMap,uv*vec2(.125,.0625)).a;
    vec3 grass = mix(vec3(.29,.477,.09), vec3(.794,.861,.323),
                     .10 + band*.16 + macro*.5 + (grain-.5)*.33);
    grass += vec3(.22,.18,.065) * (speck-.5) + vec3(.14,.12,.035)*(blade-.5);
    float edge = smoothstep(5.3,9.0,abs(p.x)+macro);
    grass = mix(grass,grass*vec3(.51,.74,.61),edge);
    // Cast a feathered canopy shadow from each row of shade trees.
    float tree = min(length(vec2((uv.x+7.1)*.83,mod(uv.y+15.,16.)-8.)),
                     length(vec2((uv.x-8.5)*.75,mod(uv.y+5.,16.)-8.)));
    float mottled = .58*noise2(uv*4.)+.42*noise2(uv*12.);
    float shade = 1.-smoothstep(1.9,5.8,tree+2.7*mottled);
    grass *= mix(vec3(1.), vec3(.48,.66,.70),shade);
    float side = sign(p.x);
    float inset = .26 + .33*sin(uv.y*.49087385+side*2.7) + .22*cos(uv.y*.78539816-side);
    float contact = smoothstep(6.8,8.65,abs(p.x) - inset + mottled * .73);
    grass *= mix(vec3(1.),vec3(.43,.55,.31),contact);
    grass *= sunColor;
    grass = mix(grass, horizon, .47*smoothstep(23.,80.,-p.z));
    gl_FragColor = vec4(grass,1.);
  }`

const palettes = [
  { sky:0x438ff3, haze:0xfff1cd, sun:0xffffee, ambient:0xfff9ec, shade:0x91ae82, tint:0xfffffc, angle:-1 },
  { sky:0x499cdb, haze:0xffedd6, sun:0xffecc5, ambient:0xfff4ee, shade:0x9eb0a4, tint:0xfff5ea, angle:1 },
  { sky:0x787ccc, haze:0xffc797, sun:0xffc882, ambient:0xffe7ea, shade:0xaf9aab, tint:0xffdfcb, angle:-1 }
]

function installLightAndGround(scene, noiseMap, panorama) {
  const ambient = new THREE.HemisphereLight(0xfff9ec, 0x91ae82, 1.93)
  const sun = new THREE.DirectionalLight(0xffffee, 2.15)
  const rim = new THREE.DirectionalLight(0xffe891, 1.3)
  rim.position.set(1,2,-4)
  const fog = new THREE.FogExp2(0xfff1cd,.0091)
  scene.fog = fog
  const uniforms = {
    panorama:{value:panorama}, noiseMap:{value:noiseMap}, shift:{value:0},
    sunColor:{value:new THREE.Color()}, zenith:{value:new THREE.Color()}, horizon:{value:new THREE.Color()}
  }
  const sky = new THREE.Mesh(new THREE.SphereGeometry(160,24,12), new THREE.ShaderMaterial({
    uniforms, defines:{SKY:1}, vertexShader:surfaceVertex, fragmentShader:skyFragment, side:THREE.BackSide, depthWrite:false
  }))
  sky.renderOrder = 10
  // Draw at the far plane even with a short camera frustum.
  sky.frustumCulled = false
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(170,140),new THREE.ShaderMaterial({
    uniforms, vertexShader:surfaceVertex, fragmentShader:lawnFragment
  }))
  lawn.renderOrder = 5
  lawn.rotation.x = -Math.PI/2
  lawn.position.z = -48
  scene.add(ambient,sun,rim,sky,lawn)
  let last
  return (distance,stage) => {
    uniforms.shift.value = distance % 256
    if (last === stage) return
    last = stage
    const mood = palettes[stage-1] || palettes[0]
    ambient.color.set(mood.ambient)
    ambient.groundColor.set(mood.shade)
    sun.position.set(5*mood.angle,8,3)
    sun.color.set(mood.sun)
    fog.color.set(mood.haze)
    scene.background = fog.color
    uniforms.horizon.value.copy(fog.color).convertLinearToSRGB()
    uniforms.zenith.value.set(mood.sky).convertLinearToSRGB()
    uniforms.sunColor.value.set(mood.tint).convertLinearToSRGB()
  }
}

// Compact instance buffers let thousands of differently scaled petals, leaves
// and architectural details share a handful of draw calls.
function batchFactory() {
  const shapes = {
    cube:new THREE.BoxGeometry(1,1,1),
    facade:new THREE.BoxGeometry(1,1,1),
    round:new THREE.SphereGeometry(1,8,5),
    branch:new THREE.CylinderGeometry(.61,1,1,9),
    glass:new THREE.CylinderGeometry(1,1,1,24),
    stem:new THREE.CylinderGeometry(1,1,1,6,1,true),
    dome:new THREE.SphereGeometry(1,32,12,0,TAU,0,Math.PI/2),
    drum:new THREE.CylinderGeometry(1,1,1,32)
  }
  const material = new THREE.MeshLambertMaterial({ vertexColors:true })
  for (const shape of Object.values(shapes)) {
    const pos = shape.attributes.position
    const colors = []
    for (let i=0; i<pos.count; i++) {
      const y=pos.getY(i)
      const color = .80 + .20 * y
      colors.push(color, color, color*.98)
    }
    shape.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  }
  const matrix = new THREE.Matrix4(), quaternion = new THREE.Quaternion()
  const scratch = new THREE.Vector3(), up = new THREE.Vector3(0,1,0)
  const euler = new THREE.Euler()
  const add = (shape,c,x,y,z,w,h,d,rx=0,ry=0,rz=0) => {
    if (rx instanceof THREE.Quaternion) quaternion.copy(rx)
    else quaternion.setFromEuler(euler.set(rx,ry,rz))
    matrix.makeRotationFromQuaternion(quaternion).scale(scratch.set(w,h,d)).setPosition(x,y,z)
    buffers[shape] ??= []
    buffers[shape].push([matrix.clone(),c])
  }
  const beam = (c,r,x1,y1,z1,x2,y2,z2,shape='stem') => {
    scratch.set(x2-x1,y2-y1,z2-z1)
    const length = scratch.length()
    const rot = quaternion.setFromUnitVectors(up,scratch.normalize())
    add(shape,c,(x1+x2)/2,(y1+y2)/2,(z1+z2)/2,r,length,r,rot)
  }
  let buffers = {}
  function finish(parent,materials={}) {
    for (const [shape,items] of Object.entries(buffers)) {
      const mesh = new THREE.InstancedMesh(shapes[shape],materials[shape] || material,items.length)
      const col = new THREE.Color()
      items.forEach(([mat,c],i)=>{
        mesh.setMatrixAt(i,mat)
        mesh.setColorAt(i,col.set(c))
      })
      mesh.name=shape
      mesh.computeBoundingSphere()
      parent.add(mesh)
    }
    buffers = {}
  }
  return { add,beam,finish }
}

// Permanent skyline. Teal wrought-iron ribs stand proud of the blue glass to
// preserve the silhouette in motion, even when the canopy is behind the HUD.
function conservatory({add,beam,finish},scene,plant,panorama) {
  const iron=0x1c6d68, trim=0x53bbb5, gild=0xffc957, pane=0x94dfea
  const stone=0xffe1ae
  const rand=seed(913)
  const z=-62
  const box = (c,x,y,d,w,h,b) => add('cube',c,x,y,z+d,w,h,b)
  const ring = (cx,cy,cz,rx,ry,c,line,steps=12) => {
    for(let i=0;i<steps;i++) {
      const a=Math.PI*i/steps,b=Math.PI*(i+1)/steps
      beam(c,line,cx+Math.cos(a)*rx,cy+Math.sin(a)*ry,cz,cx+Math.cos(b)*rx,cy+Math.sin(b)*ry,cz)
    }
  }
  // Garden steps and long glazed wings.
  for(let s=0;s<6;s++) box(stone,0,.125+s*.23,9-s*.54,12-s*.4,.25,1.3)
  box(0xdec39f,0,.72,0,36,1.44,11)
  box(stone,0,1.42,0,36.5,.33,11.4)
  add('facade',pane,0,4.15,z,35,5.2,10)
  add('glass',pane,0,6.7,z,3.59,35,5,0,0,Math.PI/2)
  // Barrel ribs on both wings.
  for(let x=-17.5;x<=17.5;x+=1.75) {
    box(iron,x,4.1,5.09,.18,5.2,.28)
    box(trim,x,5.9,5.18,.27,.65,.34)
    for(let i=0;i<6;i++) {
      const a=Math.PI*i/12,b=Math.PI*(i+1)/12
      beam(iron,.096,x,6.7+Math.sin(a)*3.62,z+Math.cos(a)*5.08,x,6.7+Math.sin(b)*3.62,z+Math.cos(b)*5.08)
    }
    if(x<17.5)ring(x+.875,5.35,z+5.22,.89,1,iron,.06,6)
  }
  for(const y of [1.85,3.5,5.4,6.75])box(iron,0,y,5.24,35.6,.19,.23)
  box(gild,0,6.96,5.24,35.6,.09,.23)

  for(let i=-5;i<=5;i++) {
    const x = 1.22*i
    const y = 6.95 + Math.sqrt(Math.max(0,1-x*x/49))*2.7
    add('round',gild,x,y,z+Math.sqrt(49-x*x),.093,.14,.095)
  }
  // Main pavilion with a round lantern at the crown.
  add('drum',0x89dce6,0,4.9,z,6.7,7.2,6.7)
  add('dome',pane,0,8.34,z,6.75,5.14,6.75)
  for(let i=0;i<=16;i++) {
    const a=Math.PI*(i/16-.5),dx=Math.sin(a),dz=Math.cos(a)
    const x=6.85*dx,zz=z+6.85*dz
    add('stem',iron,x,4.9,zz,.14,7.2,.14)
    for(let j=0;j<8;j++){
      const b=j*Math.PI/16,e=(j+1)*Math.PI/16
      beam(iron,.1,x*Math.cos(b),8.3+5.32*Math.sin(b),z+6.85*dz*Math.cos(b),
         x*Math.cos(e),8.3+5.32*Math.sin(e),z+6.85*dz*Math.cos(e))
    }
    if(i%2===0)add('round',gild,x,8.64,zz,.18,.27,.18)
    if(i<16){
      const next=a+Math.PI/16
      for(const y of [7.97,8.26])
        beam(y>8?trim:iron,.14,x,y,zz,6.85*Math.sin(next),y,z+6.85*Math.cos(next))
    }
  }
  add('stem',iron,0,13.67,z,1.07,.93,1.07)
  add('round',trim,0,14.22,z,1.18,.46,1.18)
  add('stem',iron,0,14.75,z,.125,1.2,.125)
  add('round',gild,0,15.4,z,.24,.4,.24)
  // Recessed central doors.
  box(0x164b45,0,3.78,7,5.26,4.52,1)
  add('facade',pane,0,3.73,z+7.52,4.88,4.29,.11)
  add('round',0x204c47,0,5.93,z+7,2.6,2.4,.48)
  for(const r of [1.8,2.53,3.36])ring(0,5.85,z+7.6,r,r*.89,r===2.53?gild:iron,.145)
  for(let i=-3;i<=3;i++){
    const a=i*Math.PI/6
    beam(gild,.052,0,5.85,z+7.66,2.5*Math.sin(a),5.85+2.24*Math.cos(a),z+7.66)
  }
  box(gild,0,5.81,7.72,6.25,.115,.2)
  box(iron,0,3.56,7.7,.14,4.5,.2)
  for(const s of [-1,1]) {
    for (const y of [2.1,3.75,5.25]) box(trim,s*1.26,y,7.63,2.32,.08,.13)
    for (let i=0;i<3;i++) box(trim,s*(.53+.76*i),3.52,7.61,.06,4.32,.09)
    for(let i=0;i<8;i++){
      const x=s*(5.88+i*1.78)
      plant('branches',1,x,1.65,z+6.41,4.6,4.25,s*.19,0,.1)
      plant('flowers',1,x,1.52,z+7.94,3.85,3.21,-.08,0,.04)
      plant('flowers',2,x,.79,z+8.59,1.82,1.79,s*.31)
    }
    // Two rose urns flank the stairs.
    for (let j=0;j<2;j++) {
      const x=s*(4.9+j*3.38)
      add('stem',stone,x,2.04,z+8.77,.63,1.55,.63)
      add('round',0xffc47f,x,2.8,z+8.77,1.12,.82,1.12)
      add('stem',stone,x,3.07,z+8.77,1.24,.32,1.24)
      plant('flowers',1,x,3.89,z+8.94,3.27,2.29)
    }
    box(iron,3*s,3.55,7.74,.66,4.75,.74)
    box(trim,3*s,5.66,7.8,.97,.32,.96)
    box(gild,3*s,5.86,7.88,1.08,.14,1.08)
    for(let i=0;i<11;i++){
      const x=s*(15.7+i*2.9)
      const h=11+rand()*8
      plant('branches',3,x,h*.45,z-rand()*7,h*.39,h)
      plant('branches',0,x,4.42,z-3,13.2,10.2)
    }
    for(let i=0;i<6;i++) {
      plant('branches',2,s*(5.6+i*2.05),5.6,z+5.7,3,2.8)
    }
  }
  // Highlights on rounded panes use the same horizon as the distant sky.
  const glazing = new THREE.MeshBasicMaterial()
  glazing.onBeforeCompile = shader => {
    shader.uniforms.envSky = {value:panorama}
    shader.vertexShader = 'varying vec3 lightDir; varying vec3 at;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `
      vec3 transformed = position;
      at = (instanceMatrix*vec4(position,1.)).xyz;
      lightDir = mat3(instanceMatrix) * (normal / vec3(
        dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz),
        dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),
        dot(instanceMatrix[2].xyz,instanceMatrix[2].xyz)
      ));`)
    shader.fragmentShader = 'uniform sampler2D envSky; varying vec3 lightDir; varying vec3 at;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `
      vec3 norm = normalize(lightDir);
      vec3 refl = reflect(normalize(at-cameraPosition),norm);
      vec2 coords = vec2(.5 + .45*refl.x, .53 + .45*refl.y);
      vec3 sky = texture2D(envSky,coords).rgb;
      float glint = smoothstep(.89,.995,sin(2.2*at.x + .79*at.y))*.15;
      float lower = 1.-smoothstep(1.,9.,at.y);
      float highlight = pow(max(0.,dot(norm,normalize(vec3(-.27,.46,1.)))),60.);
      diffuseColor.rgb = vec3(.028,.129,.127) + sky*vec3(.39,.63,.61) + vec3(1.,.94,.71)*highlight;
      diffuseColor.rgb *= 1.-lower*.44;
      diffuseColor.rgb += vec3(.96,.98,.71) * glint * lower;
      if (at.z > -54.7) diffuseColor.rgb = texture2D(envSky,vec2(.6+at.x*.075,.20+at.y*.045)).rgb*.74;

    `)
  }
  finish(scene,{dome:glazing,drum:glazing,glass:glazing,facade:glazing})
}

// Each entry draws just one organ or bouquet from an RGBA atlas. Crossed,
// bowed patches on separate three-dimensional branches give the crown depth.
const windows = {
  branches:[
    [.002,.552,.497,.446],[.502,.578,.496,.420],
    [.002,.021,.496,.518],[.633,.001,.227,.575]
  ],
  flowers:[
    [.002,.504,.485,.494],[.495,.514,.503,.484],
    [.002,.002,.485,.496],[.496,.002,.502,.506]
  ]
}

function wrapShader(shader,travel) {
  shader.uniforms.uTravel=travel
  shader.vertexShader = 'uniform float uTravel;\n' + shader.vertexShader.replace(
    '#include <project_vertex>', `
      vec4 mvPosition = instanceMatrix * vec4(transformed,1.);
      mvPosition.z += uTravel - ${PERIOD}. * floor((instanceMatrix[3].z + uTravel + 54.) / ${PERIOD}.);
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;`
  )
}

function plantPatches(scene,assets,track) {
  const buffers = {flowers:[],branches:[]}
  const scratch = new THREE.Object3D()
  const rand = seed(51073)
  function plant(atlas,index,x,y,z,width,height,yaw=0,tilt=0,roll=0,gain=1) {
    const [u,v,w,h] = windows[atlas][index]
    const flip=rand()>.5
    scratch.rotation.set(tilt,yaw,roll,'YXZ')
    scratch.position.set(x,y,z)
    scratch.scale.set(width,height,Math.min(width,height))
    scratch.updateMatrix()
    buffers[atlas].push({
      matrix:scratch.matrix.clone(),
      rect:[flip?u+w:u,v,flip?-w:w,h],
      gain
    })
  }
  function finish() {
    for(const [atlas,items] of Object.entries(buffers)) {
      if(!items.length) continue
      const patch = new THREE.PlaneGeometry(1,1,4,3)
      const pos = patch.attributes.position
      for(let i=0;i<pos.count;i++) {
        const x=pos.getX(i),y=pos.getY(i)
        pos.setZ(i,.095 - .43*x*x - .18*y*y)
      }
      patch.setAttribute('crop',new THREE.InstancedBufferAttribute(new Float32Array(items.flatMap(item=>item.rect)),4))
      // Depth-tested alpha leaves do not need back-to-front sorting when
      // interleaved with limbs, flowers, arches and flying actors.
      const m = new THREE.MeshBasicMaterial({
        map:assets[atlas], side:THREE.DoubleSide, alphaTest:.335, alphaToCoverage:true
      })
      m.customProgramCacheKey = () => track ? 'garden-moving' : 'garden-fixed'
      m.onBeforeCompile = shader => {
        if(track) wrapShader(shader,track.travel)
        shader.uniforms.gardenTone=track?.season || {value:1}
        shader.vertexShader = 'attribute vec4 crop; varying float topLeaf; varying float baseShade;\n' + shader.vertexShader.replace(
          '#include <uv_vertex>', `
          #include <uv_vertex>
          vMapUv = crop.xy + crop.zw*uv;
          baseShade = smoothstep(.01,.75,uv.y);
          topLeaf = smoothstep(3.2,5.9,instanceMatrix[3].y);
        `)
        shader.fragmentShader = 'uniform float gardenTone; varying float topLeaf; varying float baseShade;\n' + shader.fragmentShader.replace(
          '#include <color_fragment>',`
            #include <color_fragment>
            vec3 col=diffuseColor.rgb;
            col *= mix(vec3(.39,.55,.42),vec3(1.14,1.10,1.02), baseShade);
            vec3 autumn = col.g * vec3(1.9,.84,.13);
            vec3 rose = col.g * vec3(2.36,.61,1.02);
            if (gardenTone > 2.5) col=mix(col,autumn,topLeaf*.66);
            else if (gardenTone > 1.5) col=mix(col,rose,topLeaf*.80);
            diffuseColor.rgb=col;
          `)
      }
      const mesh=new THREE.InstancedMesh(patch,m,items.length)
      const tint = new THREE.Color()
      items.forEach(({matrix,gain},i)=>{
        mesh.setMatrixAt(i,matrix)
        mesh.setColorAt(i,tint.setScalar(gain))
      })
      mesh.name=atlas
      mesh.frustumCulled = false
      scene.add(mesh)
    }
  }
  return {plant,finish}
}

// Two wavelengths that each fit the wrap distance, shared by the grass
// shadow, sloping bed edges and the rooted blades. Left and right are offset.
function inset(s,z) {
  return .26+.33*Math.sin(z*TAU*5/PERIOD+s*2.7)+.22*Math.cos(z*TAU*8/PERIOD-s)
}

// Real blade geometry softens the transition between rooted bouquets and turf.
// All clumps share one native mesh, with a dark base and fine sunlit tips.
function grassFringe(scene,track) {
  const rnd=seed(61142)
  const coords=[], colors=[], indices=[]
  for(let i=0;i<11;i++) {
    const a=rnd()*TAU, x=Math.cos(a)*.19, z=Math.sin(a)*.19
    const tip=.11+.22*rnd(), w=.018+.022*rnd()
    const k=coords.length/3
    coords.push(x-w,-.018,z,x+w,-.018,z, x*1.34-w*.55,tip*.59,z*1.39,
      x*1.34+w*.55,tip*.59,z*1.39, x*1.89,tip,z*1.80)
    colors.push(.013,.038,.004,.013,.038,.004,.078,.21,.012,.078,.21,.012,.28,.46,.035)
    indices.push(k,k+1,k+2, k+1,k+3,k+2, k+2,k+3,k+4)
  }
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position',new THREE.Float32BufferAttribute(coords,3))
  shape.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  shape.setIndex(indices)
  const material = new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide})
  material.customProgramCacheKey=()=> 'garden-fringe'
  material.onBeforeCompile = shader => wrapShader(shader,track.travel)
  const tufts = new THREE.InstancedMesh(shape,material,630)
  const m = new THREE.Object3D()
  for(let i=0;i<tufts.count;i++){
    const s=i%2?1:-1
    const z=rnd()*PERIOD
    m.position.set(s*(7.1+inset(s,z)+rnd()*.76),0,z)
    m.scale.set(1,.45+rnd()*.76,1)
    m.rotation.y=rnd()*TAU
    m.updateMatrix()
    tufts.setMatrixAt(i,m.matrix)
  }
  tufts.frustumCulled = false
  scene.add(tufts)
}

function roadside(batch,scene,assets,noiseMap) {
  const {add,beam,finish}=batch
  const group = new THREE.Group()
  const track={travel:{value:0},season:{value:1}}
  grassFringe(scene,track)
  const cards=plantPatches(scene,assets,track)
  const {plant} = cards
  const rand = seed(15721)
  const range = (min,max) => min + rand()*(max-min)
  const leaf = (kind,...args) => plant('branches',kind,...args)
  const flower = (kind,...args) => plant('flowers',kind,...args)
  const branch = (r,...points)=>beam(0x643716,r,...points,'branch')
  function oak(s,z,h) {
    const x=s*range(11.5,13.23)
    const lean=range(-.7,.7)
    const elbow=[x+lean,.35*h,z+.65]
    const joint=[x-s*.4,h*.65,z-.12]
    branch(.72,x,0,z,...elbow)
    branch(.47,...elbow,...joint)
    for(let i=0;i<5;i++){
      const a=i*TAU/5+lean
      const tip=[joint[0]+Math.cos(a)*2.96,h*range(.75,1.06),z+Math.sin(a)*2.81]
      const mid=[(tip[0]+elbow[0])*.5,tip[1]*.66,(tip[2]+elbow[2])*.5]
      branch(.32,...(i%2===0?elbow:joint),...mid)
      branch(.19,...mid,...tip)
      // Dark leaf clusters sprout from the branch tips. Upper branches
      // carry gilded leaves, rotated away from the trunk on swivelled forks.
      const yaw=-s*.48+range(-.68,.68)
      leaf(1,...tip,5.96,4.85,yaw,range(-.52,.17),range(-.43,.43),.73)
      leaf(1,tip[0],tip[1]+.84,tip[2],5.21,4.54,yaw+1.39,-.36,range(-.25,.25),.88)
      for(let k=0;k<2;k++) {
        const b=a+k*2.48
        const foot=[tip[0]+Math.cos(b)*1.13,tip[1]+range(.3,1.37),tip[2]+Math.sin(b)*1.24]
        branch(.102,...tip,...foot)
        leaf(0,...foot,range(3.5,5.77),range(2.9,4.46),yaw+range(-.71,.71),range(-.5,.34),range(-.52,.52),range(.82,1.32))
      }
    }
    // Water sprouts around the lower fork hide straight silhouettes.
    leaf(1,elbow[0],h*.54,z+.84,4.3,2.6,-s*.62,-.28,lean,.61)
    if(rand()<.48) leaf(2,x-s*1.6,h*.65,z+1.5,3.75,3.69,-s*.53,.04,.21*s)
  }
  function arbor(s,z) {
    const cream=0xfff2cb, r=1.37
    const x=s*10.44
    for(let i=0;i<3;i++) {
      const depth=z-1.8*i
      for(const d of [-1,1]) {
        add('cube',cream,x+r*d,1.42,depth,.18,2.84,.24)
        add('cube',cream,x+r*d,2.78,depth,.38,.22,.38)
      }
      for(let j=0;j<10;j++) {
        const a=Math.PI*j/10,b=Math.PI*(j+1)/10
        beam(cream,.13,x+r*Math.cos(a),2.83+r*Math.sin(a),depth,x+r*Math.cos(b),2.83+r*Math.sin(b),depth)
      }
      leaf(2,x-s*.72,3.12,depth+.08,range(1.75,2.64),range(1.65,2.48),-s*.87,.04,s*.13)
    }
    for(let i=0;i<=6;i++){
      const a=Math.PI*i/6
      add('cube',cream,x+r*Math.cos(a),2.83+r*Math.sin(a),z-1.8,.13,.15,4.23)
    }
    leaf(0,x-s*.45,4.06,z-1.8,5.1,1.63,-s*1.16,-.65,.1)
    leaf(2,x,3.4,z+.21,2.74,2.08,-s*.31)
    for(let j=0;j<2;j++) {
      leaf(1,x-s,1.85,z-j*2.98,1.9,3.22,-s*.58)
      flower(1,x-s*1.23,1.71,z-j*2.98,1.22,1.53,-s*.55)
    }
  }
  const planting = seed(3617)
  const between = (a,b) => a + (b-a)*planting()
  function bushes(s,z,kind) {
    const curve = inset(s,z)
    const x = s*(between(8.14,9.12)+curve)
    const h = between(1.01,2.13)*(kind===3 ? 1.24 : 1)
    const width=h*between(.97,1.54)
    const sway=between(-.21,.21)
    // The dark, irregular foliage tier behind every bed.
    leaf(1,s*10.35,.92,z,4.26,between(2.18,3.12),-s*.95,.37,sway,.53)
    leaf(0,s*10.17,1.02,z-.62,3.24,between(1.94,3.18),-s*.46,.31,-sway,.76)
    // Break up the flower rhythm with pockets of broad, leafy ground cover.
    if (kind<0) {
      const depth=kind===-1 ? 0 : .72
      const height=between(1.18,2.74)
      leaf(1,x+depth*s,height*.27,z,3.65,height,-s*.85,.35,sway,.88)
      leaf(0,s*(8.13+curve+depth),height*.21,z+.42,between(1.34,2.62),height*.76,-s*1.26,.43,-sway,.83)
      if (planting()<.43) flower(2,x,.33,z-.44,.81,.83,-s*1.01,.3,sway,.9)
      return
    }
    if (planting()<.61)
      flower((kind+1)%4,s*9.62,h*.52,z-.39,width*1.15,h*1.27,-s*.84,.36,-sway,.79)
    flower(kind,x,h*.42,z,width,h,-s*between(.21,.99),.26,sway,between(.91,1.17))
    flower(kind,x+s*.12,h*.44,z+.07,width*.91,h*.86,-s*1.59,.08,-sway,.95)
    if (planting()<.64)
      flower(planting()<.42?2:kind,s*(between(7.95,8.4)+curve),h*.22,z+.57,width*.68,h*.64,-s*1.04,.18,sway,.96)
  }
  for(const s of [-1,1]) {
    for(let i=0;i<16;i++){
      const z=-i*4
      const h=range(6.7,14)
      leaf(3,s*range(15.8,23),h*.46,z,h*.38,h,range(-.28,.1),0,0,.84)
      leaf(1,s*15.9,2.2,z,8.5,6.1,-s*.61,0,0,.56)
      add('cube',0xf1ba7c,s*13.8,1.48,z,1,2.96,4.01)
      add('cube',0xb6663a,s*13.8,3.02,z,1.34,.23,4.05)
      add('cube',0xffedc9,s*13.21,1.64,z,.7,3.28,.68)
      add('cube',0xffd495,s*13.21,3.32,z,1,.24,.97)
      add('round',0xffefbd,s*13.21,3.63,z,.25,.33,.25)
      leaf(2,s*12.76,2.63,z-.45,range(2.5,4.12),range(1.36,2.27),-s*1.26,.06,range(-.18,.18),.85)
    }
    for(let i=0;i<4;i++){
      const z=-16*i-(s<0?7:13)
      oak(s,z,range(6.24,8.69))
      if(s>0||i%2===0)arbor(s,z+9)
    }
    const kinds = s<0
      ? [0,0,-1,3,3,2,-2,-1,1,1,2,-1,3,3,0,0,-1,-1,1,2,-2,2,3,0,-2,0]
      : [1,-2,2,2,-1,3,1,-1,-1,0,0,2,3,-1,2,1,1,-2,-2,3,3,1,0,-1,1,2]
    for(let i=0;i<kinds.length*2;i++){
      const z = -i*PERIOD/(kinds.length*2) + between(-.33,.33)
      bushes(s,z,kinds[Math.floor(i/2)])
    }
  }
  const accent = seed(7934)
  for(let i=0;i<44;i++) {
    const h = .42+accent()*.6
    const s = i%2 ? -1:1
    const z=-accent()*PERIOD
    flower(i%3===0 ? 2 : i%4, s*(7.26+accent()*.65+inset(s,z)),h*.38,z,
      h*1.38,h,-s*.94,.12,accent()*.44-.22)
  }
  finish(group)
  const stone = group.children[0].material.clone()
  stone.onBeforeCompile = shader => wrapShader(shader,track.travel)
  const bark=stone.clone()
  bark.onBeforeCompile = shader => {
    wrapShader(shader,track.travel)
    shader.uniforms.noiseMap = {value:noiseMap}
    shader.vertexShader = 'varying vec2 barkCoord;\n'+shader.vertexShader.replace(
      '#include <uv_vertex>', '#include <uv_vertex>\nbarkCoord = uv;'
    )
    shader.fragmentShader = 'uniform sampler2D noiseMap; varying vec2 barkCoord;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>', `
        #include <color_fragment>
        vec2 q=barkCoord*vec2(.25,.0625);
        diffuseColor.rgb *= .52+texture2D(noiseMap,q).g+texture2D(noiseMap,q*3.).b*.32;`
    )
  }
  for(const mesh of group.children) {
    mesh.material = mesh.name==='branch'?bark:stone
    mesh.frustumCulled = false
  }
  scene.add(group)
  cards.finish()
  return (distance,stage) => {
    track.travel.value = distance%PERIOD
    track.season.value = stage
  }
}

// Warm pollen and occasional pink petals drift inward from the two borders.
function driftingPetals(scene) {
  const rand = seed(684)
  const petals = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1,0), new THREE.MeshBasicMaterial(), 92
  )
  petals.frustumCulled = false
  const seeds = []
  for(let i=0;i<petals.count;i++){
    const size=i%3===0 ? .065 : .021
    petals.setColorAt(i,new THREE.Color(i%3===0?0xffabc2:0xfffabb))
    seeds.push({x:(rand()-.5)*19,y:rand()*4.6,z:rand()*40,size})
  }
  scene.add(petals)
  const obj = new THREE.Object3D()
  return (distance,t)=>{
    seeds.forEach(({x,y,z,size},i)=>{
      obj.position.set(x+Math.sin(i+t)*.9,y+.52*Math.cos(i+t*1.4),4-(z+40-(distance*.83+t*1.42)%40)%40)
      obj.scale.set(size,size*.29,size*1.6)
      obj.rotation.set(t*2,z+t,t+y)
      obj.updateMatrix()
      petals.setMatrixAt(i,obj.matrix)
    })
    petals.instanceMatrix.needsUpdate=true
  }
}

export function createWorld(scene) {
  const batch=batchFactory()
  const noiseMap=makeNoise()
  const assets=loadGardenAssets()
  const lighting=installLightAndGround(scene,noiseMap,assets.horizon)
  const fixed=plantPatches(scene,assets)
  conservatory(batch,scene,fixed.plant,assets.horizon)
  fixed.finish()
  const scroll=roadside(batch,scene,assets,noiseMap)
  const petals=driftingPetals(scene)
  function update(distance,timeSeconds,stage=1) {
    lighting(distance,stage)
    scroll(distance,stage)
    petals(distance,timeSeconds)
  }
  update(0,0,1)
  return {update,ready:assets.ready}
}
