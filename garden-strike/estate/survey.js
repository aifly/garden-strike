import {Vector3} from '../vendor/three.module.js'
import {surveyCamera} from './camera.js'
import {FOUNTAIN, GLASS, CABIN, MAZE_CHEST, PURIFIER, seek, slide, heightAt} from './map.js'

// Draw the same scene from above and project position, sighted threats and
// waypoints through the same lens. No baked screenshot or hidden second map.
export function survey(renderer,scene,c,w,h,r){
  const cam=surveyCamera(w/h)
  const fog=scene.fog.density
  scene.fog.density=.0014
  renderer.render(scene,cam)
  scene.fog.density=fog
  const pt=(x,z,y=heightAt(x,z))=>{
    const v=new Vector3(x,y,z).project(cam)
    return [(v.x+1)*w*.5,(1-v.y)*h*.5]
  }
  c.save()
  c.clearRect(0,0,w,h)
  c.beginPath()
  c.rect(0,0,w,h)
  c.moveTo(...pt(-51,-51))
  for(const [x,z] of [[51,-51],[51,51],[-51,51]])c.lineTo(...pt(x,z))
  c.closePath()
  c.fillStyle='#05231dea'
  c.fill('evenodd')
  const em=Math.max(11,Math.min(w/58,h/41))
  const label=(x,y,text,size,accent='#ffdf83')=>{
    c.font='900 '+size+'px "PingFang SC",sans-serif'
    c.textAlign='center'
    c.textBaseline='middle'
    const width=c.measureText(text).width+size*1.9
    c.fillStyle='#092d18ee'
    c.beginPath();c.roundRect(x-width/2,y-size*.92,width,size*1.84,size*.7)
    c.lineWidth=1.7;c.strokeStyle=accent;c.fill();c.stroke()
    c.fillStyle='#fffde7';c.fillText(text,x,y+1)
  }
  const target=r.objective??(r.wave===1&&!r.items[0].used?PURIFIER:null)
  if(target && r.wave<5){
    const pos={x:r.x,y:r.y,z:r.z}
    c.beginPath();c.moveTo(...pt(pos.x,pos.z))
    for(let i=0;i<225;i++){
      const dir=seek(pos,target)
      slide(pos,dir.x*.66,dir.z*.66)
      c.lineTo(...pt(pos.x,pos.z))
      if(Math.hypot(pos.x-target.x,pos.z-target.z)<.8)break
    }
    c.setLineDash([em*.17,em*.44]);c.lineCap='round'
    c.strokeStyle='#fff99b';c.lineWidth=em*.23;c.shadowColor='#ff9a00';c.shadowBlur=5
    c.stroke();c.setLineDash([]);c.shadowBlur=0
  }
  for(const [o,title,dz] of [[GLASS,'玻璃温室',-8],[{x:26,z:-29},'高地露台',-6],
    [MAZE_CHEST,'玫瑰迷宫',9],[CABIN,'木屋仓库',8],[FOUNTAIN,'中央喷泉',8]]){
    label(...pt(o.x,o.z+dz),title,em)
  }
  for(const m of r.mobs){
    const [x,y]=pt(m.x,m.z)
    c.fillStyle='#ff3e29';c.strokeStyle='#fff6dd';c.lineWidth=1.5
    c.beginPath();c.arc(x,y,em*(m.type==='boss'?.58:.28),0,Math.PI*2);c.fill();c.stroke()
  }
  for(const a of r.items){
    if(a.used||a.kind==='health')continue
    const [x,y]=pt(a.x,a.z)
    c.save()
    c.translate(x,y);c.rotate(Math.PI/4)
    c.fillStyle=a.kind==='purifier'?'#0de9b7':'#ffbc23'
    c.strokeStyle='#fff';c.lineWidth=1.8
    c.fillRect(-6,-6,12,12);c.strokeRect(-6,-6,12,12)
    c.restore()
  }
  label(w/2,h*.048,'阳光庄园',em*1.36)
  label(w/2,h-.069*h,'M   返回战斗',em,'#91ffdb')
  if(w/h>1.52){
    c.textAlign='left'
    c.font='800 '+em+'px system-ui'
    c.fillStyle='#ffe7a5';c.fillText('100 m × 100 m',em*1.7,h*.12)
    const legend=[['#ff6750','敌人'],['#40e7bf','净化器'],['#ffcb50','补给与宝箱']]
    for(const [i,[color,title]] of legend.entries()){
      const y=h*.2+i*em*2.1
      c.fillStyle=color;c.fillText(i?'◆':'●',em*1.7,y)
      c.fillStyle='#fffce6';c.fillText(title,em*3.2,y)
    }
    c.textAlign='right';c.fillStyle='#ffedc1'
    c.fillText('↑  北',w-em*1.7,h*.12)
  }
  c.translate(...pt(r.x,r.z));c.rotate(r.yaw);c.scale(em,em)
  c.beginPath();c.moveTo(0,-1.09);c.lineTo(.8,.86);c.lineTo(0,.51);c.lineTo(-.8,.86);c.closePath()
  c.strokeStyle='#fff';c.lineWidth=.17;c.fillStyle='#04c099';c.shadowBlur=6;c.shadowColor='#00483a'
  c.fill();c.stroke()
  c.restore()
}
