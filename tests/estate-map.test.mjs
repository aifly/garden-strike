import test from 'node:test'
import assert from 'node:assert/strict'
import {SPAWN, PURIFIER, SUPPLY, MAZE_CHEST, seek, slide, clearLine, walkable, heightAt, blocked} from '../garden-strike/estate/map.js'
test('both buildings, reward maze and high ground can be reached and exited by pursuing actors',()=>{
  for(const goal of [PURIFIER,SUPPLY,MAZE_CHEST,{x:30,z:-30}]){
    const actor={...SPAWN,y:0}
    for(const dest of [goal,SPAWN]){
      assert.ok(walkable(dest.x,dest.z))
      const distance=()=>Math.hypot(actor.x-dest.x,actor.z-dest.z)
      for(let i=0;i<1500&&distance()>1;i++){
        const dir=seek(actor,dest)
        slide(actor,dir.x*.14,dir.z*.14,.65)
      }
      assert.ok(distance()<=1,JSON.stringify({actor,dest}))
    }
  }
})
test('terrace slopes can be climbed, retaining walls cannot',()=>{
  const a={x:33,y:0,z:-1}
  slide(a,0,-24)
  assert.equal(a.y,5)
  assert.ok(heightAt(33,-12)>2 && heightAt(33,-12)<3)
  const b={x:25,z:-18,y:0}
  slide(b,0,-6)
  assert.equal(b.y,0)
  assert.ok(b.z>=-21)
})
test('walls and fountain block sight, greenhouse door is open',()=>{
  assert.ok(clearLine({x:-24,y:1,z:-15},{...PURIFIER,y:1}))
  assert.ok(!clearLine({x:-20,y:1,z:-15},{x:-20,y:1,z:-23}))
  assert.ok(!clearLine({x:2,y:2,z:10},{x:2,y:2,z:-9}))
  assert.ok(blocked(-20,1,-19))
  assert.ok(!walkable(2,0))
  const a={x:2,z:7,y:0}
  slide(a,0,-14)
  assert.ok(a.z>5)
})
