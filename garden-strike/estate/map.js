// Shared world coordinates in metres. North is -Z. Y denotes the walkable surface.
export const SPAWN={x:0,z:39}, PURIFIER={x:-24,z:-22}, SUPPLY={x:29,z:27}, MAZE_CHEST={x:-27,z:27}
export const FOUNTAIN={x:2,z:0,r:4.9}
export const GLASS={x:-24,z:-27,w:22,d:16,h:8}, CABIN={x:29,z:27,w:16,d:12,h:5}
export const TERRACE={x1:15,x2:37,z1:-37,z2:-21,h:5}
export const RAMPS=[{x1:30,x2:37,z1:-21,z2:-3,h:5},{x1:15,x2:21,z1:-21,z2:-11,h:5}]
export const TREES=[[-41,-10,.86],[-9,-30,.75],[8,-40,.72],[41,-15,.84],[40,12,.73],
  [-13,6,.74],[15,7,.78],[-42,4,.68],[-14,44,.76],[19,39,.7],[-41,-40,.86]].map(([x,z,r])=>({x,z,r}))
export const BEDS=[[-7,22,2.5],[8,22,2.3],[-21,-6,2.6],[13,-12,2.2],[-40,-19,2.1],
  [31,12,2.8],[-33,-14,2.1],[8,-27,2.5],[-6,-11,1.8],[43,30,2.6]].map(([x,z,r])=>({x,z,r}))
export const HEDGES=[
  [-40,15,-30,15],[-24,15,-14,15],[-40,15,-40,39],[-14,15,-14,24],[-14,30,-14,39],
  [-40,39,-30,39],[-24,39,-14,39],[-35,15,-35,23],[-29,20,-20,20],[-20,20,-20,25],
  [-30,20,-30,25],[-35,28,-35,34],[-35,34,-25,34],[-25,30,-25,34],[-30,30,-25,30],
  [-19,30,-19,39],[-25,25,-25,25.5]
].map(([x1,z1,x2,z2])=>({x1:x1-.7,x2:x2+.7,z1:z1-.7,z2:z2+.7,h:2.7}))

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
function inside({x1,x2,z1,z2},x,z){
  return x>=x1 && x<=x2 && z>=z1 && z<=z2
}
export function heightAt(x,z){
  if(inside(TERRACE,x,z))return TERRACE.h
  for(const r of RAMPS)if(inside(r,x,z))return (r.z2-z)*r.h/(r.z2-r.z1)
  return 0
}

// Index the geometry once. Combat, camera occlusion and navigation share this table.
const cell=(x,z)=>Math.floor((x+60)/5)+24*Math.floor((z+60)/5)
const groups=Array.from({length:576},()=>[])
function insert(shape,x1,z1,x2,z2){
  const lo=cell(x1-4,z1-4),hi=cell(x2+4,z2+4)
  for(let i=lo;i<=hi;i+=24)for(let k=0;k<=hi%24-lo%24;k++)groups[i+k].push(shape)
}
function wall(x1,z1,x2,z2,h){
  insert({x1,x2,z1,z2,h},x1,z1,x2,z2)
}
for(const a of HEDGES)insert(a,a.x1,a.z1,a.x2,a.z2)
for(const a of [GLASS,CABIN]){
  const {x,z,w,d,h}=a,L=x-w/2,R=x+w/2,N=z-d/2,S=z+d/2
  wall(L,N-.3,R,N+.3,h)
  wall(L,S-.3,x-3,S+.3,h)
  wall(x+3,S-.3,R,S+.3,h)
  const door=a===GLASS?R:L, side=a===GLASS?L:R
  wall(side-.3,N,side+.3,S,h)
  wall(door-.3,N,door+.3,z-2.5,h)
  wall(door-.3,z+2.5,door+.3,S,h)
}
function circle({x,z,r},h){
  insert({x,z,r,h},x-r,z-r,x+r,z+r)
}
circle(FOUNTAIN,1.15)
circle({...FOUNTAIN,r:1.25},5)
for(const t of TREES)circle(t,6.5)
for(const b of BEDS)circle(b,.85)

function collides(x,z,r,y){
  if(Math.abs(x)+r>=49.65 || Math.abs(z)+r>=49.65)return true
  for(const a of groups[cell(x,z)]){
    if(y>a.h)continue
    if(a.r){
      if((x-a.x)**2+(z-a.z)**2<(a.r+r)**2)return true
    } else if(x>=a.x1-r && x<=a.x2+r && z>=a.z1-r && z<=a.z2+r)return true
  }
  return false
}
export const MOWER_RADIUS=2.28
export function walkable(x,z,r=.6){
  if(collides(x,z,r,0))return false
  // The wheels can follow the steepest ramp (1:2), but must stay
  // clear of the steps at the edges of the raised terrace.
  if(r>=MOWER_RADIUS&&x>10&&x<42&&z>-42&&z<2){
    const h=heightAt(x,z),delta=.5*r+.01
    if(Math.abs(heightAt(x+r,z)-h)>delta||Math.abs(heightAt(x-r,z)-h)>delta||
       Math.abs(heightAt(x,z+r)-h)>delta||Math.abs(heightAt(x,z-r)-h)>delta)return false
  }
  return true
}
export function blocked(x,y,z){
  if(y<heightAt(x,z) || collides(x,z,0,y))return true
  for(const a of [GLASS,CABIN]){
    if(Math.abs(x-a.x)<a.w/2 && Math.abs(z-a.z)<a.d/2 && y>a.h-.2 && y<a.h+1.5)return true
  }
  return false
}
export function clearLine(a,b){
  const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,n=Math.ceil(Math.hypot(x,y,z)/.32)
  for(let i=1;i<=n;i++){
    const t=i/n
    if(blocked(a.x+x*t,a.y+y*t,a.z+z*t))return false
  }
  return true
}
function stepOK(x,z,y,r){
  return Math.abs(heightAt(x,z)-y)<=.29 && walkable(x,z,r)
}
export function slide(o,dx,dz,r=.6){
  const n=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/.25))
  let y=heightAt(o.x,o.z)
  for(let i=0;i<n;i++){
    if(stepOK(o.x+dx/n,o.z,y,r))o.x+=dx/n
    y=heightAt(o.x,o.z)
    if(stepOK(o.x,o.z+dz/n,y,r))o.z+=dz/n
    y=heightAt(o.x,o.z)
  }
  o.y=y
}

// Build a shared shortest-path field, refreshed only when the target changes grid cell.
// A graph edge across a retaining wall is invalid even if both end points are walkable.
function makeNavigation(radius){
  const size=101, count=size*size, grid=new Array(count)
  const index=(x,z)=>Math.round(x)+50+size*(Math.round(z)+50)
  const dist=new Int16Array(count),queue=new Int16Array(count)
  let current=-1
  for(let z=-49;z<=49;z++)for(let x=-49;x<=49;x++){
    if(walkable(x,z,radius+.08))grid[index(x,z)]={x,z,y:heightAt(x,z),edges:[]}
  }
  function straight(a,b){
    const dx=b.x-a.x,dz=b.z-a.z,n=Math.ceil(Math.hypot(dx,dz)/.4)
    let y=heightAt(a.x,a.z)
    for(let j=1;j<=n;j++){
      const x=a.x+dx*j/n,z=a.z+dz*j/n
      if(!stepOK(x,z,y,radius))return false
      y=heightAt(x,z)
    }
    return true
  }
  grid.forEach((p,i)=>{
    for(const off of [-1,1,-size,size,1-size,-1-size,1+size,-1+size]){
      const q=grid[i+off]
      if(q && straight(p,q))p.edges.push(i+off)
    }
  })
  function closest(o){
    const k=index(o.x,o.z)
    let best=-1,sq=Infinity
    for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
      const key=k+j*size+i,p=grid[key]
      if(!p || Math.abs(p.y-heightAt(o.x,o.z))>1.2)continue
      const d=(p.x-o.x)**2+(p.z-o.z)**2
      if(d<sq&&straight(o,p)){best=key;sq=d}
    }
    return best
  }
  function flow(goal){
    if(goal===current)return
    current=goal
    dist.fill(-1)
    let first=0,last=1
    queue[0]=goal
    dist[goal]=0
    while(first<last){
      const k=queue[first++]
      for(const i of grid[k].edges)if(dist[i]<0){
        dist[i]=dist[k]+1
        queue[last++]=i
      }
    }
  }
  // In a narrow corridor the player's own cell can be unreachable for
  // the mower. Find the nearest point in its own connected component.
  let lastTarget=-1,lastApproach=-1
  function approach(start,target){
    const cell=index(target.x,target.z)
    if(cell===lastTarget&&current===lastApproach&&dist[start]>=0)return lastApproach
    flow(start)
    const y=heightAt(target.x,target.z)
    let nearest=start,best=Infinity
    grid.forEach((p,i)=>{
      if(dist[i]<0)return
      const d=(p.x-target.x)**2+(p.z-target.z)**2+(p.y-y)**2
      if(d<best){best=d;nearest=i}
    })
    lastTarget=cell
    lastApproach=nearest
    return nearest
  }
  return function seek(o,target){
    let next=target
    if(!straight(o,target)){
      let start=closest(o)
      let end=closest(target)
      if(end!==-1)flow(end)
      if(radius===MOWER_RADIUS&&start!==-1&&(end===-1||dist[start]<0)){
        end=approach(start,target)
        flow(end)
      }
      if(start!==-1 && end!==-1){
        next=grid[start]
        for(let n=0;n<5;n++){
          let candidate=start,best=Infinity
          const p=grid[start]
          for(const i of p.edges){
            if(dist[i]!==dist[start]-1)continue
            const q=grid[i],d=(q.x-target.x)**2+(q.z-target.z)**2
            if(d<best && straight(o,q)){candidate=i;best=d}
          }
          if(start===candidate)break
          start=candidate
          next=grid[start]
        }
      }
    }
    const x=next.x-o.x,z=next.z-o.z,len=Math.hypot(x,z)
    if(!len||radius===MOWER_RADIUS&&len<.18)return {x:0,z:0}
    return {x:x/len,z:z/len}
  }
}

export const seek=makeNavigation(.65)
let mowerField
export function seekMower(o,target){
  mowerField??=makeNavigation(MOWER_RADIUS)
  return mowerField(o,target)
}
