// Short, synthetic action effects only. The browser starts audio on a gesture.
let ctx, bus, muted=false
export function wake(){
  try{
    if(muted || !window.AudioContext)return
    if(!ctx){
      ctx=new AudioContext()
      bus=ctx.createGain();bus.gain.value=.38;bus.connect(ctx.destination)
    }
    if(ctx.state==='suspended')ctx.resume().catch(()=>{})
  }catch{/* Gameplay stays available on silent devices. */}
}
export function toggle(){
  muted=!muted
  wake()
  if(bus)bus.gain.value=muted?0:.38
  return muted
}
export function sound(type,cab=false){
  if(!bus||muted||ctx.state!=='running')return
  const presets={
    fire:cab?[186,50,.19,.13]:[580,215,.059,.065],
    kill:[260,54,.094,.09],blast:[140,38,.24,.1],choose:[670,1100,.081,.08],
    hurt:[108,35,.35,.18],skill:[230,1650,.55,.15],evolve:[450,1280,.29,.16],
    upgrade:[640,1400,.2,.13],boss:[132,52,.52,.17],warning:[330,184,.24,.12],
    won:[425,1780,.64,.15],lost:[245,40,.72,.14]
  }
  const preset=presets[type]
  if(!preset)return
  const [from,to,duration,level]=preset,t=ctx.currentTime
  const o=ctx.createOscillator(), g=ctx.createGain()
  o.type=['hurt','boss','blast','warning'].includes(type)?'triangle':'sine'
  o.frequency.setValueAtTime(from,t)
  o.frequency.exponentialRampToValueAtTime(to,t+duration)
  g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(level,t+.008)
  g.gain.exponentialRampToValueAtTime(.0001,t+duration)
  o.connect(g);g.connect(bus);o.start(t);o.stop(t+duration)
}
