// All plant parts are sculpted in local coordinates. The camera sees +Y and +Z.
// Batch rigid details (veins, stems and seeds) into one mesh per moving part.
import * as THREE from './vendor/three.module.js'

const { sin, cos, PI } = Math
const TAU = PI * 2
const sides = [-1, 1]
const v = (x, y, z) => new THREE.Vector3(x, y, z)
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), Math.max(0, Math.min(t, 1)))
const cream = 0xfff799, gold = 0xffba19

class Sculpture {
  positions = []
  colors = []
  indices = []

  patch(cols, rows, point, tint) {
    const first = this.positions.length / 3
    for (let y = 0; y <= rows; y++) {
      for (let x = 0; x <= cols; x++) {
        const s = x / cols, t = y / rows
        const p = point(s, t)
        const c = typeof tint === 'function' ? tint(s, t) : tint
        this.positions.push(p.x, p.y, p.z)
        const color = c.isColor ? c : new THREE.Color(c)
        this.colors.push(color.r, color.g, color.b)
        if (x && y) {
          const k = first + y * (cols + 1) + x
          this.indices.push(k - cols - 2, k - cols - 1, k, k - cols - 2, k, k - 1)
        }
      }
    }
  }

  oval(center, radii, tint, tilt = 0, n = 10) {
    this.patch(n, Math.ceil(n * .66), (u, t) => {
      const ring = sin(PI * t)
      const x = radii[0] * cos(TAU * u) * ring
      const y = radii[1] * cos(PI * t)
      return v(center.x + x * cos(tilt) - y * sin(tilt),
        center.y + x * sin(tilt) + y * cos(tilt),
        center.z + radii[2] * sin(TAU * u) * ring)
    }, tint)
  }

  strand(path, radius, tint, steps = 12, facets = 6) {
    const curve = new THREE.CatmullRomCurve3(path)
    const frames = curve.computeFrenetFrames(steps, false)
    const centers = curve.getSpacedPoints(steps)
    this.patch(steps, facets, (u, t) => {
      const i = Math.round(u * steps)
      const r = typeof radius === 'function' ? radius(u) : radius
      return centers[i].clone().addScaledVector(frames.normals[i], r * cos(t * TAU))
        .addScaledVector(frames.binormals[i], r * sin(t * TAU))
    }, tint)
  }

  attach(parent, name, center = v(0, 0, 0), shiny = false) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    const material = new THREE.MeshPhongMaterial({
      vertexColors: true, side: THREE.DoubleSide, shininess: shiny ? 65 : 24,
      specular: shiny ? 0xf8ffc7 : 0x48513b,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = name
    mesh.position.copy(center)
    mesh.castShadow = true
    parent.add(mesh)
    return mesh
  }
}

function shine(sculpt, center, r) {
  sculpt.oval(center, [r, r, r], (_, t) => mix(0xc9ff13, 0x65af00, t ** 2), 0, 20)
  sculpt.oval(center.clone().addScaledVector(v(.41, .64, .65), r), [r*.15, r*.12, r*.09], 0xffffee, 0, 8)
}

// The main rib and secondary veins follow the *same* folded surface as the blade.
function blade(sculpt, surface, tint, rib, width, veins = 4, rim = true) {
  sculpt.patch(24, 14, (u, t) => surface(u, 2*t-1), tint)
  const draw = (at, thick, color) => {
    const curve = Array.from({length: 9}, (_, i) => at(i / 8))
    sculpt.strand(curve, t => thick * (1 - .8*t), color, 12, 5)
  }
  draw(u => surface(u, 0), width, rib)
  for (const sign of sides) {
    if (rim) draw(u => surface(u, sign), width*.48, rib)
    for (let i = 0; i < veins; i++) {
      const start = .05 + .7 * i / veins
      draw(u => surface(start + u * (.33 - start*.17), sign * (u*u*.64+.36*u)), width*.42, rib)
    }
  }
}

function wing(root, side, cabbage, small = false) {
  const model = new Sculpture()
  if (cabbage) {
    // Broad cupped savoy leaves, with a crimped edge instead of the pointed pea silhouette.
    blade(model, (u, s) => {
      const wave = sin(19*u+9*s) * .075 * s**2 * sin(u*PI)**.35
      const span = Math.pow(sin(u*PI), .55) * s
      return v(side*(u*1.89 + wave), .34*u - .15*sin(TAU*u) + span*.46 + wave,
        -.22*u - span*.92 + span**2 * .48 + wave*1.6)
    }, (u, t) => mix(mix(0x15532d, 0x349146, u), 0xd3f361, (2*t-1)**8 * .68 + .38*u**8),
    0xbce575, .036, 5)
  } else {
    blade(model, (u, s) => {
      const notch = Math.max(0, -s)**4 * Math.max(0, sin(6*PI*u))**6
      const span = sin(u*PI) ** 1.05 * (1.10 - .5*u - .15*notch)
      return v(side*(2.24*u - .15*u**14 - .12*s*span),
        .18*sin(TAU*u) - .05*u + .26*s*span + .10*u**14,
        .32*u - .60*s*span + .16*s*s*span - .12*u**10)
    }, (u, t) => {
      const body = mix(0x104c21, 0x55aa09, u + .17*t)
      return mix(body, 0xffd924, Math.max(0, u-.55)*2.3 + .13*(2*t-1)**6)
    }, 0xc2de2d, .025, 4)
  }
  const node = model.attach(root, small ? 'underside frond' : 'wing', v(side*(cabbage ? .43 : .24), -.075, -.03))
  if (small) {
    node.scale.set(.64, .76, .68)
    node.position.add(v(0, -.12, .2))
    node.rotation.y = -side * .21
  }
  return node
}

function flower(sculpt, x, y, z) {
  for (let i = 0; i < 9; i++) {
    const a = TAU*i/9
    sculpt.oval(v(x-.101*sin(a), y+.085*cos(a), z-.05*cos(a)),
      [.053,.099,.039], (_, t) => mix(0xffb223, 0xe64202, t), a, 9)
  }
  sculpt.oval(v(x, y+.02, z+.04), [.068,.065,.048], 0xffd72b)
}

function peaBody(root) {
  const shell = new Sculpture(), seeds = new Sculpture()
  // Spine pitched so the seed cavity reads clearly in the chase camera.
  const spine = (x, length, depth) => v(x, length*.61 + depth*.792, -length*.792 + depth*.61)
  const hull = (u, t) => {
    const width = .336 * sin(u*PI) ** .82
    const a = .84 + (TAU-1.68)*t
    return spine(width*sin(a), (u-.5)*1.32, .99*width*cos(a) + .17*(2*u-1)**4)
  }
  shell.patch(28, 26, hull, (_, t) => mix(0x547b00, 0xcbe715, Math.abs(2*t-1)))
  for (const side of sides) {
    const lip = Array.from({length: 15}, (_, i) => hull(i/14, side === 1 ? 0 : 1))
    shell.strand(lip, u => .022 + .014*sin(u*PI), 0xffdf3c, 24)
  }
  // Deep shadow under three glossy peas, framed by the golden seam.
  shell.patch(16, 12, (u, t) => spine((t-.5)*.49*sin(u*PI), (u-.5)*1.08, .035), 0x27520c)
  for (const i of [-1,0,1]) shine(seeds, spine(0, i*.305, .19 - i*i*.02), i ? .147 : .178)
  shell.strand([v(0,.5,-.45), v(-.11,.6,-.5), v(-.08,.69,-.5), v(.04,.71,-.48), v(.096,.63,-.47), v(.045,.55,-.45)],
    t => .023*(1-.7*t), 0xcbb321, 20)
  for (let i = -2; i <= 2; i++) {
    const feather = (u, s) => v(i*u*.24 + s*.15*sin(PI*u),
      -.13-.42*u + .055*i*i*u+.067*sin(PI*u), .25+.46*u+.035*s*s)
    shell.patch(9,6,(u,t)=>feather(u,t*2-1),(u,t)=>mix(0x1d651c,0x90c40e, .35*u+.55*(2*t-1)**4))
    shell.strand([feather(0,0),feather(.5,0),feather(1,0)], t=>.015*(1-t), 0xc7d94a, 6, 4)
  }
  flower(shell, -.30, .36, -.055)
  shell.attach(root, 'split pea pod')
  seeds.attach(root, 'seeds', undefined, true)
}

// A grounded pea-shooter silhouette for the estate battle camera. The old
// pod body read like a flying craft at small scale, so the level art uses a
// thick stem, broad leaf collar and a glossy pea head with a clear muzzle.
function peaShooterBody(root) {
  const stem = new Sculpture()
  stem.strand([v(0,.02,.04),v(-.04,.36,.02),v(.03,.72,-.02),v(0,.96,-.04)],
    t=>.145-.035*t,t=>mix(0x2f731e,0x9fd02b,t),16,8)
  stem.attach(root,'pea shooter stem')

  const head = new THREE.Group()
  head.name='pea shooter head'
  head.position.set(0,1.26,-.07)
  root.add(head)
  const shell = new THREE.Mesh(new THREE.SphereGeometry(.56,24,16),new THREE.MeshPhongMaterial({
    color:0x91d52b,emissive:0x173c08,shininess:54,specular:0xdfff97
  }))
  shell.scale.set(1,.95,.92)
  head.add(shell)
  const cheek = new THREE.Mesh(new THREE.SphereGeometry(.18,14,10),new THREE.MeshPhongMaterial({
    color:0xc9f36a,emissive:0x264d0c,shininess:74,specular:0xffffd5
  }))
  cheek.position.set(-.19,.2,.42)
  cheek.scale.set(.72,.5,.24)
  head.add(cheek)
  const collar = new THREE.Mesh(new THREE.TorusGeometry(.44,.065,8,24),new THREE.MeshPhongMaterial({
    color:0x4d9d1d,emissive:0x102d08,shininess:26
  }))
  collar.rotation.x=PI/2
  collar.position.z=.04
  head.add(collar)
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(.13,.17,.13,16),new THREE.MeshPhongMaterial({
    color:0x245b16,emissive:0x071d05,shininess:32
  }))
  nozzle.rotation.x=PI/2
  nozzle.position.set(0,-.04,.52)
  nozzle.name='pea nozzle'
  head.add(nozzle)
  const muzzle = new THREE.Object3D()
  muzzle.position.set(0,-.04,.61)
  head.add(muzzle)
  root.userData.shooterPart=head
  root.userData.shooterMuzzle=muzzle
}

function peaGun(root, side) {
  const gun = new Sculpture()
  const joint = v(side*.23,.23,-.26)
  const bud = v(side*.42,.32,-.28)
  gun.strand([v(0,0,0), v(side*.23,.03,-.1), v(side*.37,.13,-.15), bud],
    t=>.048-.02*sin(t*PI), (t)=>mix(0x725412,0x98b400,t))
  gun.oval(bud, [.155,.16,.17], (_,t)=>mix(0xddfb13,0x63a106,t), 0,16)
  for (const sign of sides) {
    gun.strand([v(.4*side,.195,-.18), v(side*.42+sign*.096,.30,-.16), v(side*.42+sign*.076,.431,-.20), v(.42*side,.47,-.33)],
      u=>.025*(1-u*.8), 0xffdc23)
    gun.oval(v(side*.42 + sign*.077,.20,-.215),[.09,.042,.08],0x4a940a, -sign*.5)
  }
  gun.strand([v(side*.495,.20,-.22),v(side*.68,.26,-.26),v(side*.67,.4,-.3),v(side*.57,.41,-.31),v(side*.56,.35,-.31)],
    t=>.018*(1-.8*t),cream,16)
  const part = gun.attach(root,'pea launcher',joint)
  const muzzle = new THREE.Object3D()
  muzzle.position.copy(bud).add(v(0,.045,-.125))
  part.add(muzzle)
  return {part,muzzle}
}

function cabbageBody(root) {
  const leaves = new Sculpture()
  const heart = v(0, 0, 0)
  leaves.oval(heart,[.684,.60,.62], (_,t)=>mix(0xeaf57a,0x58951e,t),0,24)
  // Each leaf wraps around the head in polar coordinates and peels off at the rim.
  for (let i = 0; i < 10; i++) {
    const outer = i >= 5
    const phi = i*TAU/5 + (outer ? .68 : 0)
    const radius = outer ? .79 : .697
    const surface = (u, s) => {
      const theta = phi + s * (.85 + .17*sin(u*PI)) + .3*u
      const ruffle = .045*sin(12*s + 8*u+i) * (s*s+u**3)
      const a = -.98 + u * ((outer ? 1.42 : 2.28) - .35*s*s) + .18*s + ruffle
      const offset = radius + .067*s*s + .085*u**7 + ruffle*.31
      return v(offset*sin(theta)*cos(a), .91*offset*sin(a)-.035, offset*cos(theta)*cos(a))
    }
    blade(leaves, surface, (u, t) => {
      const b = (t*2-1)
      return mix(outer ? 0x3c8b1b : 0x92bc24, outer ? 0xc5e827 : 0xe9fa7c,
        .7*u + .42*b*b + .10*sin(23*b+u*9))
    }, 0xedfa95, .028, 3, false)
    const edge = Array.from({length: 17}, (_, k) => surface(1,k/8-1))
    leaves.strand(edge,.015,0xe2f35a,24,5)
  }
  for (const sign of sides) {
    leaves.strand([v(-sign*.6,-.43,.3),v(0,-.49,.78),v(sign*.53,-.24,.7),v(sign*.84,-.12,.36),
      v(sign*.99,-.26,.3),v(sign*.93,-.4,.4),v(sign*.84,-.34,.47)],
    u => .062*(1-u*.76),gold,28,8)
  }
  leaves.attach(root,'savoy cabbage')
}

function cabbageSling(root) {
  const sling = new Sculpture()
  const stalk = [v(0,0,0), v(.06,.43,-.17), v(.25,.74,-.36), v(.41,.82,-.59)]
  sling.strand(stalk,t=>.101-.046*t, t=>mix(0x457708,0xbedb13,t),15,10)
  for (const side of sides) {
    const ridge = stalk.map(p => p.clone().add(v(side*.05,0,.044)))
    sling.strand(ridge,t=>.021-.011*t,0xdde92c)
    const cup = (u,s) => v(.405+.32*u + side*(.025+.31*sin(PI*u))*s,
        .80 + .16*u - .09*sin(u*PI)+.12*s*s + .014*sin(s*10+u*13),
        -.52 - u*.64 + .08*s*s)
    sling.patch(16,9,cup,(u,t)=>mix(0x75ad09,0xe6ef36,.42*u + .49*t))
    sling.strand([cup(0,0),cup(.35,1),cup(.7,1),cup(1,1)],.019,cream)
  }
  sling.strand([v(.2,.68,-.30),v(.31,.82,-.22),v(.42,.74,-.2),v(.37,.62,-.22),v(.31,.67,-.22)],
    t=>.033-.018*t,0xb7d318,20)
  const part = sling.attach(root,'catapult',v(0,.16,-.265))
  const muzzle = new THREE.Object3D()
  muzzle.position.set(.565,.96,-.82)
  part.add(muzzle)
  return {part,muzzle}
}

// 大嘴花 uses a clear silhouette in the battle camera.  Its purple petals,
// green lip and rows of teeth stay readable even when the hero is scaled down.
function chomperBody(root) {
  const green = new THREE.MeshPhongMaterial({color:0x6bb52a,emissive:0x142b05,shininess:34})
  const leafGreen = new THREE.MeshPhongMaterial({color:0x3f8f20,emissive:0x0b2208,shininess:22})
  const petal = new THREE.MeshPhongMaterial({color:0x8b2ca8,emissive:0x280a32,shininess:38})
  const petalHi = new THREE.MeshPhongMaterial({color:0xc649c8,emissive:0x39113d,shininess:42})
  const mouthMat = new THREE.MeshPhongMaterial({color:0x24101f,emissive:0x12040f,shininess:10})
  const toothMat = new THREE.MeshPhongMaterial({color:0xfff4cf,emissive:0x5a4221,shininess:54})

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.14,.22,.78,12),green)
  stem.position.set(0,.34,.02)
  stem.rotation.z=-.04
  stem.name='chomper stem'
  root.add(stem)

  for (const side of [-1,1]) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(1,12,8),leafGreen)
    leaf.scale.set(.5,.12,.84)
    leaf.position.set(side*.48,.23,.10)
    leaf.rotation.z=side*.35
    leaf.rotation.x=-.28
    leaf.name='chomper leaf'
    root.add(leaf)
  }

  const flower = new THREE.Group()
  flower.position.set(0,1.02,-.08)
  flower.name='大嘴花花冠'
  root.add(flower)
  for (let i=0;i<8;i++) {
    const a=TAU*i/8
    const p=new THREE.Mesh(new THREE.SphereGeometry(1,14,9),i%2?petal:petalHi)
    p.scale.set(.34,.14,.58)
    p.position.set(Math.sin(a)*.38,Math.cos(a)*.36,.04+Math.cos(a)*.04)
    p.rotation.z=-a
    p.rotation.x=-.16
    p.name='purple petal'
    flower.add(p)
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(1,18,12),green)
  head.scale.set(.55,.5,.48)
  head.position.set(0,0,-.02)
  head.name='chomper head'
  flower.add(head)
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(1,18,10),mouthMat)
  mouth.scale.set(.43,.32,.10)
  mouth.position.set(0,-.02,-.45)
  mouth.name='open mouth'
  flower.add(mouth)
  const lip = new THREE.Mesh(new THREE.TorusGeometry(.43,.105,10,28),green)
  lip.scale.set(1,.78,1)
  lip.position.set(0,-.02,-.51)
  lip.name='green mouth rim'
  flower.add(lip)
  const topTeeth=[], bottomTeeth=[]
  for (let i=0;i<5;i++) {
    const x=(i-2)*.17
    const top=new THREE.Mesh(new THREE.ConeGeometry(.055,.16,7),toothMat)
    top.position.set(x,.205,-.58); top.rotation.x=PI
    flower.add(top); topTeeth.push(top)
    const bottom=new THREE.Mesh(new THREE.ConeGeometry(.05,.14,7),toothMat)
    bottom.position.set(x,-.20,-.58)
    flower.add(bottom); bottomTeeth.push(bottom)
  }
  const eyes=[]
  for (const side of [-1,1]) {
    const eye=new THREE.Mesh(new THREE.SphereGeometry(.085,10,8),toothMat)
    eye.position.set(side*.20,.20,-.42)
    flower.add(eye); eyes.push(eye)
    const pupil=new THREE.Mesh(new THREE.SphereGeometry(.038,8,6),mouthMat)
    pupil.position.set(side*.20,.20,-.493)
    flower.add(pupil)
  }
  const muzzle=new THREE.Object3D()
  muzzle.position.set(0,1.00,.97)
  root.add(muzzle)
  root.userData.muzzles=[muzzle]
  root.userData.animate=(time,level=1,kick=0)=>{
    const bite=Math.min(1,Math.max(0,kick))*Math.max(0,1-Math.max(0,kick-1))
    const pulse=.035*sin(time*4)
    // The chase camera sits behind the plant. Turn the flower face toward
    // the camera so the purple petals, mouth and teeth remain readable while
    // the attack direction is still handled by the simulation yaw.
    flower.rotation.y=PI
    flower.rotation.z=pulse
    flower.position.y=1.02+.018*sin(time*3)
    for (const p of flower.children) if (p.name==='purple petal') p.rotation.x=-.16+.05*sin(time*2+p.position.x*3)
    for (const tooth of topTeeth) tooth.position.y=.205+.075*bite
    for (const tooth of bottomTeeth) tooth.position.y=-.20-.075*bite
    mouth.scale.y=.32+.13*bite
    lip.scale.y=.78+.16*bite
    stem.scale.y=1+.025*sin(time*3)
  }
  root.userData.animate(0)
}

export function buildPlant(type) {
  if (type === 'chomper') {
    const root = new THREE.Group()
    root.name = '大嘴花'
    chomperBody(root)
    return root
  }
  const root = new THREE.Group()
  const cabbage = type === 'cabbage'
  root.name = cabbage ? '卷心菜重炮' : '豌豆飞梭'
  if (cabbage) cabbageBody(root)
  else peaShooterBody(root)
  const wings = sides.map(s => wing(root,s,cabbage))
  const secondary = sides.map(s => wing(root,s,cabbage,true))
  const guns = cabbage ? [cabbageSling(root)] : [{part:root.userData.shooterPart,muzzle:root.userData.shooterMuzzle}]
  const flowering = new Sculpture()
  if (cabbage) for (const side of sides) {
    flowering.strand([v(side*.1,.07,-.13),v(side*.49,.15,.01),v(side*.67,.34,-.09),
      v(side*.80,.39,-.15),v(side*.84,.27,-.14),v(side*.75,.26,-.14)], t=>.037*(1-.73*t), gold,18)
    flower(flowering,side*.87,.21,-.03)
  }
  const blossoms = flowering.attach(root,'golden bloom')
  root.userData.muzzles = guns.map(g => g.muzzle)
  root.userData.animate = (time, level = 1, kick = 0) => {
    const flap = sin(time*(cabbage ? 5 : 8))
    const pump = Math.min(1,Math.max(0,kick))
    for (let i = 0; i < 2; i++) {
      const side = sides[i]
      wings[i].rotation.z = side * ((cabbage ? -.05 : .02) + .09*flap)
      wings[i].rotation.x = -.08 * cos(time*8)
      secondary[i].visible = level >= 3
      secondary[i].rotation.z = side * (-.17 - .065*flap)
      secondary[i].scale.x = level >= 6 ? .87 : .64
    }
    for (const {part} of guns) {
      // Catapult snaps forward on launch and slowly springs back.
      part.rotation.x = cabbage ? .035*sin(4*time) - .40*pump : .05*flap + .26*pump
      part.scale.setScalar(1 + (cabbage ? .008 : .018)*(level-1))
    }
    blossoms.visible = level >= 4
    blossoms.scale.setScalar((level >= 5 ? 1.24 : .95) + .035*flap)
  }
  root.userData.animate(0)
  return root
}
