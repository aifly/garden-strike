import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
const dir=new URL('../garden-strike/estate/',import.meta.url)
test('standalone estate has a local boot module, independent 3D view and input layer',()=>{
  const html=readFileSync(new URL('index.html',dir),'utf8')
  assert.match(html,/id="scene"/)
  assert.match(html,/id="effects"/)
  assert.match(html,/src="\.\/main\.js(?:\?[^" ]*)?"/)
  for(const file of ['main.js','view.js','input.js','hud.js','world.js','style.css']){
    assert.ok(existsSync(new URL(file,dir)),file)
  }
})
test('the default garden-strike entry opens the free-roam estate and keeps classic mode explicit',()=>{
  const html=readFileSync(new URL('../garden-strike/index.html',import.meta.url),'utf8')
  assert.match(html,/\.\/estate\//)
  assert.match(html,/\.\/classic\//)
})

test('the estate lobby exposes the vine catcher trial and its secondary action HUD',()=>{
  const html=readFileSync(new URL('index.html',dir),'utf8')
  assert.match(html,/data-plant="chomper"/)
  assert.ok(existsSync(new URL('../assets/chomper.svg',dir)))
  assert.match(html,/data-plant="vine"/)
  assert.ok(existsSync(new URL('../assets/vine.svg',dir)))
  assert.match(html,/二期答题后解锁/)
  assert.match(html,/id="vineAction"/)
})
