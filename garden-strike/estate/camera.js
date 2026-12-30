import {Vector3,PerspectiveCamera} from '../vendor/three.module.js'
import {blocked} from './map.js'

const forward=new Vector3(),side=new Vector3(),up=new Vector3()
export function moveVector(right,forward,yaw){
  const len=Math.max(1,Math.hypot(right,forward))
  return {x:(right*Math.cos(yaw)+forward*Math.sin(yaw))/len,
    z:(right*Math.sin(yaw)-forward*Math.cos(yaw))/len}
}

// Cast from the centre of the plant, not the offset shoulder. If the shoulder
// hits cover, the whole camera boom retracts so the view cannot see through it.
export function poseCamera(cam,r,yaw,pitch,zoom,limit=1){
  const fov=54-zoom*11
  if(cam.fov!==fov){cam.fov=fov;cam.updateProjectionMatrix()}
  cam.rotation.set(pitch,-yaw,0,'YXZ')
  forward.set(0,0,-1).applyQuaternion(cam.quaternion)
  side.set(1,0,0).applyQuaternion(cam.quaternion)
  up.set(0,1,0).applyQuaternion(cam.quaternion)
  const distance=5.78-.35*zoom
  // A fixed two-metre offset makes a melee target inside that radius impossible
  // to put under the reticle. Move inward continuously as the gap closes.
  let clearance=2.16
  for(const m of r.mobs){
    const range=Math.hypot(m.x-r.x,m.z-r.z,m.y-r.y)
    if(m.hp>0 && m.type!=='boss')clearance=Math.min(clearance,Math.max(.42,range*.39))
  }
  const shift=clearance*Math.min(1,cam.aspect/1.55)
  const lift=1.19
  const dx=side.x*shift+up.x*lift-forward.x*distance
  const dy=up.y*lift-forward.y*distance
  const dz=side.z*shift+up.z*lift-forward.z*distance
  let reach=dy<-.6?-.6/dy:1
  for(let i=1;i<=44;i++){
    const t=i/44
    if(blocked(r.x+t*dx,r.y+1.3+t*dy,r.z+t*dz)){
      reach=Math.min(reach,Math.max(0,(i-2.5)/44))
      break
    }
  }
  reach=Math.min(reach,limit)
  cam.position.set(r.x+dx*reach,r.y+1.3+dy*reach,r.z+dz*reach)
  cam.updateMatrixWorld()
  return reach
}

// Project the same reticle ray onto the visible enemy's vertical centre plane.
// The projectile still comes from the weapon and can be intercepted by cover.
export function aimPoint(cam,r){
  const {x,y,z}=cam.position
  const ray=cam.getWorldDirection(forward)
  let stop=82
  for(let t=.1;t<=stop;t+=.23){
    if(blocked(x+ray.x*t,y+ray.y*t,z+ray.z*t)){stop=t;break}
  }
  const denom=ray.x**2+ray.z**2
  for(const m of r.mobs){
    if(m.hp<=0)continue
    const t=((m.x-x)*ray.x+(m.z-z)*ray.z)/denom
    if(t<.3||t>stop)continue
    if(y+t*ray.y<m.y-.07 || y+t*ray.y>m.y+m.height+.07)continue
    if((x+t*ray.x-m.x)**2+(z+t*ray.z-m.z)**2<=(m.radius+.08)**2)stop=t
  }
  return {x:x+stop*ray.x,y:y+stop*ray.y,z:z+stop*ray.z}
}

// Keep the entire site visible, including the near corners, at any aspect ratio.
export function surveyCamera(aspect){
  const fov=Math.max(39,2*Math.atan(.545/aspect)*180/Math.PI)
  const cam=new PerspectiveCamera(fov,aspect,1,470)
  cam.position.set(0,96,92)
  cam.lookAt(0,0,11.6)
  cam.updateMatrixWorld()
  return cam
}
