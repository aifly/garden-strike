import test from 'node:test'
import assert from 'node:assert/strict'
import {controls} from '../garden-strike/estate/input.js'

test('holding movement and fire across maps and upgrades survives, one-shot inputs and lost focus do not',t=>{
  globalThis.document=new EventTarget()
  globalThis.window=new EventTarget()
  t.after(()=>{delete globalThis.document;delete globalThis.window})
  const canvas=new EventTarget()
  let mode='playing'
  const input=controls(canvas,{
    playing:()=>mode==='playing',choosing:()=>mode==='choice',mapOpen:()=>mode==='map',
    paused:()=>false,choose:()=>{mode='playing'},toggleMap:()=>{mode=mode==='map'?'playing':'map'}
  })
  const press=code=>document.dispatchEvent(Object.assign(new Event('keydown'),{code}))
  press('KeyW');press('KeyF');press('Space')
  assert.ok(input.read(0).dodge)
  press('KeyM');press('KeyM')
  assert.equal(input.read(0).z,-1)
  assert.ok(input.read(0).fire)
  assert.equal(input.read(0).dodge,false)
  mode='choice'
  input.leave(true)
  press('Digit1')
  assert.equal(input.read(0).z,-1)
  assert.ok(input.read(0).fire)
  window.dispatchEvent(new Event('blur'))
  assert.equal(input.read(0).z,0)
  assert.equal(input.read(0).fire,false)
})

test('the vine secondary action is a one-shot command that survives held movement',t=>{
  globalThis.document=new EventTarget()
  globalThis.window=new EventTarget()
  t.after(()=>{delete globalThis.document;delete globalThis.window})
  const canvas=new EventTarget()
  const input=controls(canvas,{
    playing:()=>true,choosing:()=>false,mapOpen:()=>false,paused:()=>false,
    acceptLock:()=>true,pause:()=>{},resume:()=>{},choose:()=>{},toggleMap:()=>{}
  })
  document.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyW'}))
  document.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyC'}))
  assert.equal(input.read(0).z,-1)
  assert.equal(input.read(0).secondary,true)
  input.consume()
  assert.equal(input.read(0).secondary,false)
})

test('V cycles the tactical slot and primary press exposes a one-shot placement command',t=>{
  globalThis.document=new EventTarget()
  globalThis.window=new EventTarget()
  t.after(()=>{delete globalThis.document;delete globalThis.window})
  const canvas=new EventTarget()
  const input=controls(canvas,{
    playing:()=>true,choosing:()=>false,mapOpen:()=>false,paused:()=>false,
    acceptLock:()=>true,pause:()=>{},resume:()=>{},choose:()=>{},toggleMap:()=>{}
  })
  document.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyV'}))
  assert.equal(input.read(0).tacticalCycle,true)
  input.consume()
  assert.equal(input.read(0).tacticalCycle,false)
  canvas.dispatchEvent(Object.assign(new Event('mousedown'),{button:0,preventDefault(){}}))
  assert.equal(input.read(0).tacticalPlace,true)
  input.consume()
  assert.equal(input.read(0).tacticalPlace,false)
})
