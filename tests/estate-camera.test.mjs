import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,PerspectiveCamera} from '../garden-strike/vendor/three.module.js'
import {poseCamera,aimPoint,moveVector} from '../garden-strike/estate/camera.js'
import {clearLine} from '../garden-strike/estate/map.js'

const state=()=>({x:0,y:0,z:39,mobs:[]})
test('right shoulder framing leaves room for the reticle on both zoom settings',()=>{
  for(const zoom of [0,1]){
    const cam=new PerspectiveCamera(54,16/9,.08,230),r=state()
    const reach=poseCamera(cam,r,0,-.065,zoom)
    assert.ok(reach>=.98)
    const p=new Vector3(0,1.3,39).project(cam)
    assert.ok(p.x<-.28 && p.x>-.72)
    assert.ok(p.y<-.2 && p.y>-.7)
    r.mobs=[{x:2.15,z:25,y:0,hp:45,radius:.7,height:2.35}]
    const target=aimPoint(cam,r)
    assert.ok(target.y>1 && target.y<2)
    assert.ok(Math.abs(target.z-25)<.01)
  }
})
test('camera boom retracts in the maze and crosshair stops at a solid wall',()=>{
  const cam=new PerspectiveCamera(54,16/9,.08,230),r={...state(),x:-37,z:37}
  const reach=poseCamera(cam,r,0,0,0)
  assert.ok(reach<.5)
  assert.ok(clearLine({...r,y:1.3},cam.position))
  r.x=-20;r.z=-14
  poseCamera(cam,r,0,-.06,0)
  const target=aimPoint(cam,r)
  assert.ok(Math.abs(target.z+19)<.45)
})
test('W respects a quarter turn, strafing stays perpendicular and diagonals are normalized',()=>{
  const forward=moveVector(0,1,Math.PI/2)
  assert.ok(Math.abs(forward.x-1)<.001&&Math.abs(forward.z)<.001)
  const diag=moveVector(-1,1,0)
  assert.ok(diag.z<0&&diag.x<0)
  assert.ok(Math.abs(Math.hypot(diag.x,diag.z)-1)<.001)
})
test('looking up never pushes the lens into the grass',()=>{
  const cam=new PerspectiveCamera(54,16/9,.08,230)
  for(const pitch of [.46,.64,.92]){
    poseCamera(cam,state(),0,pitch,0)
    assert.ok(cam.position.y>.65)
  }
})
test('a point-blank attacker can still be lined up with the crosshair',()=>{
  const cam=new PerspectiveCamera(54,16/9,.08,230)
  const r=state()
  r.mobs.push({x:.42,z:37.75,y:0,radius:.56,height:2.35,hp:60})
  poseCamera(cam,r,0,-.12,0)
  const hit=aimPoint(cam,r)
  assert.ok(Math.abs(hit.z-37.75)<.03)
})
test('the tactical map frames all four boundaries with north up in wide and compact windows', async()=>{
  const {surveyCamera}=await import('../garden-strike/estate/camera.js')
  for(const aspect of [16/9,4/3,390/844]){
    const cam=surveyCamera(aspect)
    for(const x of [-50,50])for(const z of [-50,50]){
      const p=new Vector3(x,0,z).project(cam)
      assert.ok(Math.abs(p.x)<.99 && Math.abs(p.y)<.99)
      assert.ok(p.y*z<0)
    }
  }
})
