import * as THREE from './vendor/three.module.js'

// Local +Z faces the player. Each articulated part is baked once per species,
// then reused by all instances. Damage tint is independent for each actor.
const PI = Math.PI
const sides = [-1, 1]
// The first-level reference uses garden-zombie colors rather than the older
// purple monster palette. Keep the same articulated geometry so movement and
// hit reactions remain unchanged while the silhouettes read closer to the UI.
const skin = 0x839b76, blush = 0xb5c68e, shade = 0x4e6449
const hair = 0x3b3026, plum = 0x665142, dark = 0x1e241b
const sole = 0x2f3028, leather = 0x6e4930, brass = 0xd59a3d, leaf = 0x5d7c32
const primitives = new Map(), templates = new Map()
const unit = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
const matrix = new THREE.Matrix4(), normal = new THREE.Matrix3()
const quat = new THREE.Quaternion(), tint = new THREE.Color()

function primitive(key, make) {
  if (!primitives.has(key)) primitives.set(key, make())
  return primitives.get(key)
}

// Signed powers turn a sphere into a soft-edged almost-box. The corresponding
// inverse powers give the analytic surface normal, including at the corners.
function rounded(power, count) {
  const g = new THREE.SphereGeometry(1, count, count / 2)
  const { position, normal } = g.attributes
  const pow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v) < 1e-8 ? 0 : Math.abs(v), p)
  for (let i = 0; i < position.count; i++) {
    const { x, y, z } = unit.fromBufferAttribute(position, i)
    position.setXYZ(i, pow(x, power), pow(y, power), pow(z, power))
    unit.set(pow(x, 2 - power), pow(y, 2 - power), pow(z, 2 - power)).normalize()
    normal.setXYZ(i, unit.x, unit.y, unit.z)
  }
  return g
}

class Part {
  pos = []
  normals = []
  colors = []
  indices = []
  add(g, color, p, size, rotation = [0, 0, 0]) {
    const index = this.pos.length / 3
    matrix.compose(new THREE.Vector3(...p),
      rotation.isQuaternion ? rotation : quat.setFromEuler(new THREE.Euler(...rotation)),
      new THREE.Vector3(...size))
    normal.getNormalMatrix(matrix)
    tint.setHex(color)
    const a = g.attributes
    for (let i = 0; i < a.position.count; i++) {
      unit.fromBufferAttribute(a.position, i).applyMatrix4(matrix)
      this.pos.push(unit.x, unit.y, unit.z)
      unit.fromBufferAttribute(a.normal, i).applyMatrix3(normal).normalize()
      this.normals.push(unit.x, unit.y, unit.z)
      const ao = .89 + .11 * unit.y
      this.colors.push(tint.r * ao, tint.g * ao, tint.b * ao)
      if (!g.index) this.indices.push(i + index)
    }
    if (g.index) for (const j of g.index.array) this.indices.push(j + index)
  }
  // Dimensions are half-extents.
  oval(c, p, size, rot, power = 1, segments = 10) {
    this.add(primitive(power + ':' + segments, () => rounded(power, segments)), c, p, size, rot)
  }
  bar(c, p, size, rot) {
    this.add(primitive('box', () => new THREE.BoxGeometry(2, 2, 2)), c, p, size, rot)
  }
  rod(c, a, b, radius, tip = radius, n = 8) {
    const axis = new THREE.Vector3(...b).sub(new THREE.Vector3(...a))
    const len = axis.length()
    const ratio = tip / radius
    const g = primitive('rod:' + n + ':' + ratio, () => new THREE.CylinderGeometry(ratio, 1, 1, n))
    this.add(g, c, a.map((v, i) => (v + b[i]) / 2), [radius, len, radius],
      quat.setFromUnitVectors(up, axis.normalize()))
  }
  hoop(c, p, radius, tube, rot) {
    const k = tube / radius
    this.add(primitive('hoop:' + k, () => new THREE.TorusGeometry(1, k, 6, 20)), c, p,
      [radius, radius, radius], rot)
  }
  finish(parent, name, p, size = 1) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    g.setIndex(this.indices)
    const part = new THREE.Mesh(g, parent.material || enamel)
    part.name = name
    part.scale.setScalar(size)
    part.position.set(...p)
    part.castShadow = part.receiveShadow = true
    parent.add(part)
    return part
  }
}

const enamel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72 })
function instance(key, create) {
  if (!templates.has(key)) templates.set(key, create())
  const actor = templates.get(key).clone()
  const finish = enamel.clone()
  actor.traverse(o => { if (o.isMesh) o.material = finish })
  return actor
}

function mushroom(m, x, y, z, r) {
  m.rod(0xffe6ca, [x, y, z], [x, y+r, z], r*.37, r*.27)
  m.oval(0xff4531, [x, y+r, z], [r, r*.74, r])
  m.oval(0xffffdd, [x+r*.24, y+r*1.29, z+r*.84], [r*.23, r*.17, r*.13], undefined, 1, 6)
  m.oval(0xffffdd, [x-r*.46, y+r*1.5, z+r*.38], [r*.19, r*.14, r*.17], undefined, 1, 6)
}

function sunHat(m, boss) {
  const rim = boss ? .7 : .56
  const tilt = [.11, 0, boss ? -.105 : .09]
  m.oval(0xbd7626, [0,.33,-.03], [rim,.041,rim*.88], tilt, 1, 18)
  m.oval(0xffcf54, [0,.35,-.03], [rim,.042,rim*.88], tilt, 1, 18)
  m.oval(0xe59d32, [0,.4,-.08], [.37,.145,.33], tilt, .6, 14)
  m.oval(0xc6432b, [0,.39,-.064], [.387,.041,.349], tilt, .57)
  // The edge of the straw braid catches light as the head bobs.
  for (let i = 0; i < 12; i++) {
    const a = (i-6)*PI/12
    const x = Math.sin(a)*.38, z = Math.cos(a)*.35
    const y = .39 + tilt[2]*x - tilt[0]*z
    m.rod(brass,[x-.011,y-.013,z-.055],[x+.011,y+.013,z-.055],.007,.007,4)
  }
  for (let i = 0; i < (boss ? 40 : 16); i++) {
    const a = i * 2 * PI / (boss ? 40 : 16)
    const x = Math.sin(a), z = Math.cos(a)
    const y = .337 + (tilt[2] * x - tilt[0] * z * .88) * rim
    const len = rim + .027 + .013 * Math.sin(i * 11)
    m.rod(0xfbd568, [rim*.9*x,y,-.03+rim*.78*z], [len*x,y-.027,-.03+len*.86*z], .012,.003,4)
  }
  if (boss) mushroom(m, .32,.32,.19,.102)
  else {
    for (let i = 0; i < 6; i++) {
      const a = i*PI/3
      m.oval(0xff8144, [.24+.065*Math.sin(a),.37+.065*Math.cos(a),.214], [.035,.06,.033], [0,0,-a],1,6)
    }
    m.oval(0xffec46,[.24,.37,.24],[.055,.055,.04])
  }
}

function face(type) {
  const m = new Part()
  const boss = type === 'boss'
  m.oval(skin,[0,0,0],[.371,.352,.326],undefined,.82,16)
  // Broad jaw, coloured lips, dark mouth and slightly crooked teeth.
  m.oval(skin,[0,-.166,.126],[.322,.226,.255],undefined,.6,14)
  m.oval(shade,[0,-.177,.332],[.274,.153,.069],undefined,.62,14)
  m.oval(0x321021,[0,-.177,.35],[.255,.137,.065],undefined,.58,14)
  m.oval(0xe55876,[.036,-.26,.4],[.127,.043,.026])
  for (let i = -2; i <= 2; i++) {
    const top = i !== 1, h = top ? .042 : .023
    m.oval(0xffdf93,[i*.083,-.057-h,.421-i*i*.005],[.036,h,.02],[0,0,i*.137],.46,8)
    if (i !== 0 && i !== 2) m.oval(0xffefbc,[i*.086,-.287,.409-i*i*.005],[.03,.036,.022],[0,0,i*.18],.55,8)
  }
  m.oval(blush,[0,-.018,.344],[.07,.057,.061])
  for (const s of sides) {
    m.oval(dark,[.027*s,-.033,.4],[.012,.017,.008],[0,0,s*.21],1,6)
    m.oval(skin,[s*.35,.014,-.01],[.09,.126,.08],[.08,.13,s*-.47])
    m.oval(shade,[s*.389,.017,.049],[.042,.078,.024],[.08,.13,s*-.47])
    const big = (s > 0 && !boss) || type === 'walker'
    const x = s*.143
    m.oval(0x4b205c,[x,.091,.306],[.157,big ? .127 : .115,.068],[0,.21*s,s*.18],.92,12)
    m.oval(0xffcb33,[x,.095,.345],[.131,big ? .111 : .09,.067],[0,.22*s,s*.23],1,12)
    m.oval(dark,[x*.83,.084,.412],[.034,.044,.014])
    m.oval(0xfff6e6,[x*.83-.009,.102,.426],[.01,.012,.007],undefined,1,6)
    const angle = type==='walker' ? .08 : boss || type==='brute' ? .46 : .34
    m.oval(hair,[s*.148,.192,.352],[.19,.053,.064],[0,s*.13,s*angle],.83)
    m.oval(0x702082,[s*.175,.219,.351],[.16,.031,.044],[0,s*.13,s*angle])
  }
  // Stitches and a tiny scar are most visible on the mower driver.
  m.rod(shade,[-.293,-.011,.29],[-.224,-.063,.342],.009)
  for(let i=0;i<3;i++)
    m.rod(dark,[-.287+i*.024,-.034-i*.015,.306+i*.016],[-.268+i*.024,-.008-i*.015,.327+i*.016],.006,.006,5)
  // Swept locks frame the eyes, with tips pointing away from the forehead.
  const hat = boss || type==='walker'
  for (let i=-3; i<=3; i++) {
    const x = i*.094
    const y = (hat ? .223 : .297)-i*i*.009
    const z = .21-i*i*.011
    const tilt = .42+.09*i
    m.oval(i%2 ? hair : plum,[x,y,z],[.084,hat ? .089 : .166,.095],[-.37,0,tilt])
    if (!hat) {
      m.rod(i%2 ? hair : plum,[x-.04,y+.074,z-.03],[x-.204,y+.185+.046*Math.cos(i*4),z-.101],.072,.005)
    }
  }
  if (boss || type==='walker') sunHat(m,boss)
  if (type==='runner' || type==='skater') {
    const cloth = type==='runner' ? 0xf04b24 : 0xf59f28
    m.oval(cloth,[0,.259,0],[.397,.068,.383],[0,0,.045],.54)
    if (type==='skater') {
      m.oval(0xfcb427,[.14,.313,.284],[.304,.024,.27],[-.082,-.34,.035])
      m.oval(0xffda75,[.02,.269,.387],[.042,.031,.016])
    }
    else m.rod(cloth,[-.2,.26,-.08],[-.6,.31,-.48],.08,.013)
  }
  if (type==='thrower') {
    m.rod(hair,[0,.22,0],[0,.47,-.21],.112)
    m.oval(0xe7b32e,[0,.44,-.18],[.14,.059,.139])
    m.oval(plum,[0,.49,-.25],[.18,.15,.18])
  }
  return m
}

const uniforms = {
  walker: [0xf2a122,0x5f8125], runner: [0xe84d33,0x794235],
  shield: [0x377aa0,0x924923], skater: [0x008d94,0xbb7325],
  thrower: [0x79336d,0x497c32], brute: [0x316793,0x8a962b]
}

function gardener(type) {
  const rig = new THREE.Group()
  const [suit,gloves] = uniforms[type]
  const big = type==='brute', skate = type==='skater', shield = type==='shield'
  const chest = new Part()
  chest.oval(skin,[0,.15,-.03],[.325,.417,.241])
  chest.oval(suit,[0,-.067,-.01],[.334,.275,.235],undefined,.73)
  chest.oval(suit,[0,.11,.15],[.23,.186,.103],undefined,.53)
  chest.bar(0xfbc564,[0,.128,.258],[.102,.013,.008])
  // A worn red tie and pale collar make the garden zombies readable at a
  // distance, matching the reference art's old-school gardener outfit.
  if(type!=='boss') {
    chest.bar(0xd13b32,[0,.018,.255],[.036,.125,.012],[0,0,.02])
    chest.bar(0xe4d7b8,[-.067,.117,.253],[.052,.026,.012],[0,0,-.28])
    chest.bar(0xe4d7b8,[.067,.117,.253],[.052,.026,.012],[0,0,.28])
  }
  chest.oval(0x432c35,[0,-.138,0],[.335,.062,.238],undefined,.62)
  chest.bar(brass,[0,-.139,.247],[.06,.039,.008])
  for (const s of sides) {
    chest.oval(suit,[s*.221,.274,.13],[.055,.197,.07],[.42,0,-s*.13],.5)
    chest.oval(brass,[s*.198,.174,.218],[.043,.041,.018])
    chest.oval(skin,[s*.316,.328,0],[.148,.158,.15])
    chest.bar(0xe4b674,[.134*s,.008,.245],[.033,.006,.012],[0,0,.125*s])
    if (big) mushroom(chest, s*.385,.394,.033,.077)
  }
  // Terracotta pack.
  if (big || type==='thrower') {
    chest.rod(0xae4b29,[0,-.08,-.297],[0,.52,-.337],.272,.383,12)
    chest.rod(0xde6732,[0,.437,-.337],[0,.571,-.337],.405,.415,12)
    for (const s of sides) {
      chest.oval(leaf,[.242*s,.65,-.35],[.089,.28,.069],[.04,.07,s*-.77])
      mushroom(chest,.318*s,.54,-.31,.128)
    }
  }
  const body = chest.finish(rig,'body',[0,.89,0])
  face(type).finish(body,'face',[0,.706,.108])
  for (const s of sides) {
    const arm = new Part()
    arm.oval(skin,[0,-.153,0],[.117,.227,.12])
    if(big) {
      arm.oval(skin,[.024*s,-.106,0],[.19,.24,.18])
      arm.rod(shade,[-.075,-.195,.161],[.078,-.066,.16],.012)
      for(let i=-1;i<=1;i++)
        arm.rod(dark,[.051*i-.024,-.11+i*.042,.173],[.051*i+.024,-.16+i*.042,.17],.008)
    }
    arm.oval(skin,[0,-.364,.055],[.126,.192,.128],[-.52,0,0])
    arm.oval(gloves,[0,-.444,.11],[.147,.075,.143],[-.5,0,0],.66)
    arm.oval(gloves,[0,-.539,.184],[.14,.135,.143])
    arm.oval(gloves,[-s*.109,-.514,.218],[.072,.069,.104])
    for(let j=-1; j<=1; j++)
      arm.oval(gloves,[.073*j,-.622,.235],[.047,.081,.06],[-.63,0,0],.8,8)
    if (s===1 && type==='thrower') {
      arm.oval(0xef56da,[0,-.722,.215],[.188,.188,.188])
      arm.hoop(0x861caf,[0,-.725,.213],.174,.033,[.85,.4,0])
      arm.oval(0xffd1fa,[-.057,-.743,.382],[.047,.045,.031])
    }
    arm.finish(body,'arm'+s,[s*.354,.343,.028])
    const leg = new Part()
    leg.oval(skin,[0,-.194,0],[.115,.19,.142])
    leg.oval(suit,[0,-.128,0],[.155,.171,.167],undefined,.69)
    const thigh = leg.finish(body,'leg'+s,[s*.169,-.209,skate ? s*.165 : 0])
    const boot = new Part()
    boot.oval(skin,[0,-.052,0],[.112,.14,.117])
    boot.oval(leather,[0,-.15,.013],[.129,.135,.141],undefined,.79)
    boot.oval(0xc57432,[0,-.12,.01],[.136,.033,.144])
    boot.oval(leather,[0,-.247,.071],[.142,.101,.217],undefined,.64)
    for(const j of sides)
      boot.bar(0xe09c56,[0,-.16,.205],[.078,.011,.028],[-.35,0,j*.374])
    boot.oval(sole,[0,-.319,.071],[.146,.052,.221],undefined,.58)
    boot.finish(thigh,'boot'+s,[0,-.307,0])
  }
  if (skate) {
    const deck = new Part()
    deck.oval(0xe88712,[0,.157,0],[.317,.048,.746],undefined,.55)
    for (const s of sides) {
      deck.rod(sole,[-.329,.078,.392*s],[.329,.078,.392*s],.079,.079,10)
      for (const j of sides) deck.rod(brass,[j*.33,.078,.392*s],[j*.34,.078,.392*s],.042)
    }
    const board = deck.finish(rig,'skateboard',[0,0,0])
    board.rotation.y = .51
  }
  if (shield) {
    const cart = new Part()
    // Shield zombies carry a broad wooden planter lid with a white flower,
    // closer to the warm garden prop shown in the level UI.
    cart.oval(0x6a4329,[0,.032,.12],[.502,.382,.128],[.19,0,0],.36,14)
    cart.oval(0xa96f3d,[0,.032,.149],[.475,.342,.133],[.19,0,0],.4,14)
    cart.bar(0xd7a04d,[0,.398,.205],[.535,.039,.036])
    cart.bar(0x5a351f,[0,.032,.29],[.034,.34,.018],[.19,0,0])
    for(const s of sides)cart.bar(0x7c4b2c,[s*.21,.032,.286],[.022,.32,.015],[.19,0,0])
    const flowerCenter=[0,.08,.314]
    for(let i=0;i<5;i++){
      const a=i*2*PI/5
      cart.oval(0xfff1c7,[flowerCenter[0]+Math.sin(a)*.095,flowerCenter[1]+Math.cos(a)*.095,flowerCenter[2]],
        [.055,.075,.018],[0,0,-a],1,8)
    }
    cart.oval(0xf0b72d,flowerCenter,[.042,.042,.022],undefined,1,8)
    for (const s of sides) {
      cart.rod(0x8e4c27,[s*.391,.184,.111],[s*.38,.183,-.479],.043)
      cart.bar(0xfdb638,[s*.104,.036,.292],[.136,.042,.016],[.19,0,-s*.567])
      cart.rod(0x6e3937,[s*.316,-.149,.177],[s*.079,-.484,.389],.026)
    }
    cart.rod(sole,[-.081,-.481,.381],[.081,-.481,.381],.217,.217,14)
    cart.rod(brass,[-.09,-.481,.381],[.09,-.481,.381],.113,.113,12)
    cart.finish(rig,'cart',[0,.7,.602])
  }
  return rig
}

export function buildEnemy(type) {
  const rig = instance(type, () => gardener(type))
  const body = rig.getObjectByName('body'), head = rig.getObjectByName('face')
  const limbs = sides.map(s => ({s, arm:rig.getObjectByName('arm'+s),
    leg:rig.getObjectByName('leg'+s), boot:rig.getObjectByName('boot'+s)}))
  const skate = type==='skater', shield = type==='shield', throwing = type==='thrower'
  const stride = { walker: 7, runner: 11, shield: 7.5, skater: 4.1, thrower: 8.4, brute: 6.7 }[type]
  const scale = {walker:1,runner:.92,shield:1.12,skater:.93,thrower:.977,brute:1.34}[type]
  // Scale the inner rig; the renderer is free to animate the outer actor.
  const actor = new THREE.Group()
  actor.add(rig)
  rig.scale.setScalar(scale)
  actor.userData.animate = t => {
    const a = t*stride
    const wave = Math.sin(a)
    body.position.y = skate ? 1.052 + .017*wave : .943 - .01*wave*wave + .013*Math.sin(a*2)
    body.rotation.set(skate ? .13 : .075, skate ? .245 : .081*wave, skate ? .17*wave : .068*wave)
    head.rotation.set(-.22+.063*Math.cos(2*a),-body.rotation.y*.85,.087*Math.cos(a))
    for (const {s,leg,boot,arm} of limbs) {
      if (skate) {
        arm.rotation.set(-.55+s*.36*wave,0,s*1.23)
        leg.rotation.x = -.448
        boot.rotation.x = .69
      } else {
        leg.rotation.x = -.28 + s*wave*.685
        boot.rotation.x = .4 + .316*Math.sin(a+1.34)*s
        if (shield) arm.rotation.set(-1.08,0,s*.064)
        else if (throwing && s===1) arm.rotation.set(-2.61+.484*wave,0,.508)
        else arm.rotation.set(-.564-s*wave*.914,0,s*(.338+.104*wave))
      }
    }
  }
  actor.userData.animate(0)
  return actor
}

const steel = 0x574351, tire = 0x211f31, orange = 0xf48b0e, gold = 0xffc42b

function mowerWheel(side) {
  const m = new Part()
  m.rod(tire,[-.63,0,0],[.63,0,0],1.31,1.31,26)
  for(let i=0;i<22;i++) {
    const a = i*PI/11
    for (const j of sides)
      m.bar(0x382939,[j*.335,1.346*Math.cos(a),1.346*Math.sin(a)],[.329,.102,.125],[a,j*.18,0])
  }
  m.rod(steel,[.5*side,0,0],[.68*side,0,0],.941,.847,22)
  m.rod(orange,[.666*side,0,0],[.742*side,0,0],.66,.617,22)
  m.rod(tire,[.72*side,0,0],[.77*side,0,0],.46,.38,10)
  m.rod(gold,[.73*side,0,0],[.84*side,0,0],.192,.192,8)
  for (let i=0;i<8;i++) {
    const a = i*PI/4
    m.rod(brass,[.68*side,.52*Math.sin(a),.52*Math.cos(a)],[.79*side,.52*Math.sin(a),.52*Math.cos(a)],.056,.056,6)
  }
  return m
}

function mower() {
  const rig = new THREE.Group()
  const m = new Part()
  m.oval(steel,[0,1.52,0],[2.63,1.02,1.51],undefined,.28,16)
  m.oval(orange,[0,1.86,.095],[2.48,.891,1.506],undefined,.33,16)

  // Chassis, armored headlamps and crystal socket.
  m.oval(steel,[0,2.134,1.035],[1.147,.975,.617],undefined,.51,16)
  m.rod(tire,[0,2.2,1.442],[0,2.2,1.867],.928,.87,24)
  m.hoop(orange,[0,2.2,1.869],.845,.084)
  m.hoop(gold,[0,2.2,1.96],.697,.039)
  for(let j=0;j<8;j++) {
    const a=j*PI/4
    m.bar(0x774629,[.834*Math.sin(a),2.2+.834*Math.cos(a),1.955],[.104,.153,.091],[0,0,-a])
    m.rod(brass,[.854*Math.sin(a),2.2+.854*Math.cos(a),2.03],[.854*Math.sin(a),2.2+.854*Math.cos(a),2.082],.063,.063,6)
  }
  for(const s of sides) {
    mowerWheel(s).finish(rig,'wheel'+s,[3.176*s,1.447,.051])
    m.oval(orange,[3.017*s,2.949,-.253],[.901,.18,1.173],[.19,0,-.128*s],.47)
    m.oval(gold,[s*3.06,2.888,.275],[.601,.113,.682],[.23,0,-.132*s],.57)
    m.rod(steel,[2.367*s,2.144,-.038],[2.917*s,2.933,-.041],.146)
    m.rod(steel,[s*2.614,2.226,-.862],[s*2.927,4.184,-.976],.142,.143,12)
    m.rod(0xb76f34,[s*2.911,4.048,-.974],[s*2.957,4.314,-.98],.2,.193,12)
    m.rod(tire,[s*2.957,4.314,-.98],[s*2.96,4.327,-.98],.131,.131,12)
    m.oval(steel,[1.733*s,1.94,1.499],[.507,.365,.263],undefined,.37)
    m.oval(0xfad445,[1.733*s,1.94,1.669],[.412,.285,.184],undefined,.42)
    for(let j=-1;j<=1;j++)
      m.bar(0xfff7c7,[1.733*s+j*.21,1.94,1.85],[.082,.157,.026])
    m.rod(plum,[1.425*s,2.141,1.52],[1.124*s,2.796,1.381],.153,.146)
    m.rod(0xfe96ff,[1.39*s,2.326,1.487],[1.21*s,2.637,1.431],.17,.166)
    m.rod(steel,[2.166*s,2.019,-.75],[2.166*s,3.764,-.75],.151,.151,12)
    m.rod(steel,[2.166*s,3.72,-.75],[2.431*s,3.92,-.75],.165,.236,12)
    m.rod(brass,[2.166*s,2.441,-.75],[2.166*s,2.85,-.75],.214,.214)
    // Front roller linkage.
    m.rod(steel,[s*1.92,1.67,.617],[s*2.184,.619,2.618],.163,.191)
    m.oval(orange,[s*2.161,.66,2.463],[.134,.529,.735],undefined,.47)
    m.rod(steel,[s*2.283,.58,2.524],[s*2.33,.58,2.524],.22,.22)
    for (let i=0;i<5;i++) {
      m.bar(steel, [s*(.61+i*.315),1.194,3.092],[.081,.086,.014],[0,0,-.58*s])
    }
    m.rod(steel,[s*1.8,1.362,2.3],[s*1.811,1.419,2.3],.071,.071,6)
  }
  m.oval(orange,[0,1.223,2.34],[2.394,.192,.688],[.14,0,0],.37,14)
  m.oval(gold,[0,1.188,2.921],[2.312,.096,.177],undefined,.37,14)
  m.oval(steel,[0,1.252,2.915],[.431,.197,.226],undefined,.52)
  for(const s of sides) m.oval(gold,[s*.11,1.27,3.132],[.068,.151,.038],[0,0,s*-.792])
  m.finish(rig,'mower',[0,0,0])

  const roller = new Part()
  roller.rod(tire,[-2.105,0,0],[2.105,0,0],.456,.456,20)
  for(let i=0;i<24;i++) {
    const a=i*PI/12
    for(const s of sides)
      roller.bar(steel,[s*1.05,.461*Math.sin(a),.461*Math.cos(a)],[1.04,.052,.083],[-a,0,.156*s])
  }
  roller.finish(rig,'roller',[0,.567,2.547])
  const crystal = new Part()
  const gem = new THREE.IcosahedronGeometry(1,0).scale(.635,.635,.598)
  crystal.add(gem, 0xe259ff,[0,0,0],[1,1,1])
  crystal.hoop(0xff8fff,[0,0,.038],.61,.026)
  const edges = new THREE.EdgesGeometry(gem).attributes.position.array
  for (let i=0; i<edges.length; i+=6) {
    if (edges[i+2] < 0 || edges[i+5] < 0) continue
    crystal.rod(0xffc3ff,Array.from(edges.subarray(i,i+3)),Array.from(edges.subarray(i+3,i+6)),.011,.011,4)
  }
  crystal.finish(rig,'core',[0,2.2,2])

  // Gardener, steering wheel, gloves and fungal planter.
  const driver = new Part()
  driver.oval(skin,[0,0,-.4],[1.6,1.342,.929],undefined,.83,16)
  driver.oval(0xe7b779,[0,-.406,.04],[1.198,.933,.544],undefined,.648)
  driver.hoop(tire,[0,-.241,1.276],1.242,.126,[-.836,0,0])
  driver.rod(steel,[0,-.63,.72],[0,-.241,1.28],.144,.174)
  driver.rod(tire,[-1.15,-.241,1.28],[1.15,-.241,1.28],.092)
  for(const s of sides) {
    driver.rod(0x395331,[s*1.26,.661,-.253],[s*.964,-.425,.514],.187,.151)
    driver.bar(brass,[s*1.14,.118,.357],[.185,.167,.065],[0,0,-s*.18])
    driver.bar(0x3b4e27,[s*1.14,.124,.418],[.117,.106,.034],[0,0,-s*.18])
    driver.oval(skin,[1.65*s,.276,-.227],[.659,.701,.692])
    driver.rod(skin,[s*1.748,.419,-.24],[s*1.974,-.215,.76],.594,.477,12)
    driver.oval(skin,[s*1.951,-.107,.742],[.495,.528,.498])
    driver.rod(leaf,[s*1.94,-.136,.741],[s*1.263,-.174,1.331],.476,.393,12)
    driver.rod(0xbb9e44,[s*1.83,-.136,.834],[s*1.747,-.148,.908],.511,.505,12)
    driver.oval(0xa3993c,[s*1.253,-.124,1.311],[.462,.409,.506],undefined,.8,12)
    for(let j=-1;j<=1;j++)
      driver.oval(0xc1a64b,[s*(1.207+.204*j),-.173,1.67],[.137,.314,.184],[.236,0,.192*s],.695)
    driver.oval(0xcab356,[.954*s,.074,1.483],[.184,.183,.288])
    // Stitch on upper arm.
    driver.rod(shade,[1.548*s,.56,.345],[1.987*s,.348,.411],.033)
    for(let j=0;j<3;j++)
      driver.rod(0x4a2830,[(1.613+j*.128)*s,.601-j*.05,.358+j*.024],[(1.73+j*.128)*s,.456-j*.06,.391+j*.022],.023)
  }
  driver.rod(0xbd512c,[-.937,-.966,-1.261],[-1.28,1.164,-1.531],1.221,1.477,16)
  driver.rod(0xe37940,[-1.25,.914,-1.526],[-1.319,1.24,-1.556],1.55,1.55,16)
  for(let i=0;i<8;i++) {
    const x = -1.2-.193*i
    const y = 1.64+.326*Math.cos(i*2.473)
    const z = -1.671-.433*Math.sin(i*2.45)
    driver.rod(leaf,[-1.634,1,-1.565],[x,y,z],.046,.041)
    driver.oval(i%2?0xb238ce:0xf55bea,[x,y,z],[.192,.179,.173])
    driver.oval(leaf,[x+.24,y-.294,z],[.094,.357,.163],[0,0,.827])
  }
  const chest = driver.finish(rig,'driver',[0,3.368,-.417])
  face('boss').finish(chest,'head',[0,1.245,.498],2.834)
  return rig
}

export function buildBoss() {
  const rig = instance('gardener', mower)
  const [core,driver,head,left,right,roller] = ['core','driver','head','wheel-1','wheel1','roller']
    .map(name => rig.getObjectByName(name))
  core.material = enamel.clone()
  core.material.emissive.setHex(0xb40aff)
  const light = new THREE.PointLight(0xd81aff, 1.7, 2.36)
  light.position.set(0,2.2,2.65)
  rig.add(light)
  rig.userData.animate = (t,phase=1) => {
    left.rotation.x = right.rotation.x = t*5
    roller.rotation.x = t*9
    driver.position.y = 3.368+.038*Math.sin(t*17)
    driver.rotation.z = .032*Math.sin(t*4)
    head.rotation.set(-.081+.077*Math.sin(t*6), .163*Math.sin(t*2), -.147+.08*Math.cos(t*3))
    const pulse = Math.sin(t*(6+phase))
    core.rotation.z = t*2
    core.scale.setScalar(.96+.06*pulse)
    core.material.emissiveIntensity = .49+.31*pulse+.15*phase
    light.intensity = phase*1.32+.727*pulse
  }
  rig.userData.animate(0)
  return rig
}
