import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3, Scene } from '../garden-strike/vendor/three.module.js'
import { buildPlant } from '../garden-strike/plants.js'
import { buildEnemy, buildBoss } from '../garden-strike/enemies.js'
import { createWorld } from '../garden-strike/world.js'
test('all models have a physical volume, valid animation and no growing node count', () => {
  for (const obj of [buildPlant('pea'), buildPlant('cabbage'), buildPlant('chomper'), ...['walker','runner','shield','skater','thrower','brute'].map(buildEnemy), buildBoss()]) {
    const count = obj.children.length
    for (const t of [0,0.25,2,15]) {
      obj.userData.animate(t)
      const size = new Box3().setFromObject(obj).getSize(new Vector3())
      assert.ok(size.x > 0.3 && size.y > 0.3 && size.z > 0.3 && size.length() < 22)
      assert.equal(obj.children.length, count)
    }
  }
})
test('scene reuses roadside geometry after travelling a long distance', () => {
  const scene = new Scene()
  const world = createWorld(scene)
  world.update(10,1,1)
  const n = scene.children.length
  world.update(3200,160,3)
  assert.equal(scene.children.length, n)
})
test('portrait camera keeps the boss core and pilot in view on opposite sides',async()=>{
  const {positionCamera}=await import('../garden-strike/render.js')
  const {PerspectiveCamera}=await import('../garden-strike/vendor/three.module.js')
  for(const aspect of [390/844,360/800,3/4]){
    const camera=new PerspectiveCamera(77,aspect,.12,220)
    for(const side of [-1,1])for(const [x,d] of [[2.6,9],[5,3]]){
      const r={x:6*side,hit:0,time:120,boss:{clock:5,x:-x*side,d}}
      positionCamera(camera,r)
      const aim=new Vector3(r.boss.x,2.2,2-d).project(camera)
      const pilot=new Vector3(r.x,1.24,0).project(camera)
      assert.ok(Math.abs(aim.x)<.84,'leave space for the reticle')
      assert.ok(Math.abs(pilot.x)<.84,'leave space for the pilot')
    }
  }
})
