import { WebGLRenderer, PerspectiveCamera, Scene, Vector3, MathUtils, Box3 } from 'three'
import {makeMountain} from './mountain'
import {makeRoutes} from './routes'
import {makePanels} from './panels'
import {icon} from './icons'

const $=s=>document.querySelector(s)
const all=s=>[...document.querySelectorAll(s)]
const {clamp,lerp,degToRad}=MathUtils
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches
for(const slot of all('[data-icon]'))slot.outerHTML=icon(slot.dataset.icon)
const state={
  chapter:0,selected:null,
  layers:{easy:true,intermediate:true,advanced:true,lifts:true,peaks:true,numbers:true,lodges:false}
}
const {layers}=state
const scene=new Scene()
const camera=new PerspectiveCamera(36,1,3,48000)
const map=$('#map')
let renderer
try {
  renderer=new WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'})
} catch(e) {
  map.innerHTML='<p style="position:absolute;top:66%;left:5%">Enable WebGL 2 to explore the 3D terrain.</p>'
  throw e
}
map.append(renderer.domElement)
const gl=renderer.getContext()
const info=gl.getExtension('WEBGL_debug_renderer_info')
const software=!!info&&/swiftshader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
const mountain=await makeMountain(scene,renderer,software)
const routes=makeRoutes(mountain,select)
const panels=makePanels({...routes,onSelect:select,onClose:closePanel})
const progress=()=>clamp(scrollY/(document.documentElement.scrollHeight-innerHeight)*3,0,3)
const phone=()=>innerWidth<=760&&innerWidth<innerHeight
const aspect=()=>innerWidth/innerHeight

// Each stop defines the bearing, tilt, radius, focal point and screen offset.
// Interpolate through the stops as the document scrolls.
function itinerary() {
  const ratio=aspect(), small=phone()
  const fit=clamp(1.60/ratio,.99,1.58)
  const d=small?clamp(2250/ratio,3350,5300):3220*fit
  return [
    [-76,21,d,0,175,0,small?.126:.134,small?.11:.005],
    [-56,43,small?3150:2190*fit,90,222,-275,small?0:.139,small?.105:0],
    [-111,32,small?3630:2530*fit,-175,105,73,small?0:.135,small?.10:0],
    [-136,36,small?2250:1580*fit,-320,60,158,small?0:.14,small?.10:0],
  ]
}
function desired() {
  const f=state.selected, small=phone()
  if(f){
    const box=f.path?new Box3().setFromPoints(f.path):null
    const focus=box?box.getCenter(new Vector3()):f.anchor
    const width=box?box.getSize(new Vector3()).length():0
    const dist=clamp(width*(small?2.7:1.75),small?1040:880,6500)
    return [f.kind==='lift'?-53:f.kind==='lodge'?-118:-70,38,dist,focus.x,focus.y,focus.z,small?0:.14,small?.1:0]
  }
  const views=itinerary(),p=progress(),i=Math.min(2,Math.floor(p))
  return views[i].map((n,j)=>lerp(n,views[i+1][j],p-i))
}
let current=desired(),goal=current.slice(),frame=0,last=0,settled=0
function size(moving=false){
  const maxPixels=moving?(software?300000:1250000):2500000
  mountain.detail(moving)
  mountain.lifts.visible=layers.lifts&&!(moving&&software)
  renderer.setPixelRatio(Math.min(moving?1:1.65,devicePixelRatio,Math.sqrt(maxPixels/innerWidth/innerHeight)))
  renderer.setSize(innerWidth,innerHeight,false)
}
function render() {
  const [angle,pitch,d,x,y,z,ox,oy]=current
  const a=degToRad(angle),b=degToRad(pitch)
  const target=new Vector3(x,y,z)
  camera.setViewOffset(innerWidth,innerHeight,-ox*innerWidth,-oy*innerHeight,innerWidth,innerHeight)
  camera.position.set(Math.sin(a)*Math.cos(b), Math.sin(b),Math.cos(a)*Math.cos(b)).multiplyScalar(d).add(target)
  camera.lookAt(target)
  camera.updateMatrixWorld()
  scene.fog.near=d*.91
  scene.fog.far=d+8300
  renderer.render(scene,camera)
  routes.draw(camera,state)
  $('#north svg').style.transform='rotate('+(-angle)+'deg)'
  $('#in').disabled=goal[2]<=600
  $('#out').disabled=goal[2]>=7350
}
function animate(now) {
  frame=0
  const dt=last?Math.min(245,now-last):30
  last=now
  const t=reduce?1:1-Math.exp(-dt/88)
  let moving=false
  current=current.map((n,i)=>{
    const m=lerp(n,goal[i],t)
    if(Math.abs(m-goal[i])< (i>5?.0005:i<2?.04:1.5))return goal[i]
    moving=true
    return m
  })
  if(moving&&!settled)size(true)
  if(moving){
    settled=1
    frame=requestAnimationFrame(animate)
  }else{
    last=0
    if(settled)size()
    settled=0
  }
  render()
}
function update(next=goal) {
  goal=next
  if(!frame)frame=requestAnimationFrame(animate)
}
function refresh(){
  $('#intro').hidden=!!state.chapter||!!state.selected
  $('#explore').classList.toggle('back',state.chapter===3)
  $('#explore b').textContent=state.chapter===3?'Back to overview':phone()?'Swipe to explore':'Scroll to explore'
  $('#position strong').textContent='0'+(state.chapter+1)
  all('nav button').forEach((b,i)=>b.setAttribute('aria-current',i===state.chapter))
  panels(state.chapter,state.selected)
  syncLayers()
}
function syncLayers(){
  mountain.lifts.visible=layers.lifts
  all('[data-layer]').forEach(b=>{
    const key=b.dataset.layer
    const on=key==='runs'?layers.easy||layers.intermediate||layers.advanced:layers[key]
    b.setAttribute('aria-pressed',String(on))
  })
}
function select(f){
  state.selected=f
  layers[f.difficulty||f.kind+'s']=true
  refresh()
  update(desired())
}
function closePanel(){
  if(!state.selected)return go(0)
  state.selected=null
  refresh()
  update(desired())
}
function go(chapter){
  menus()
  state.selected=null
  window.scrollTo({top:(document.documentElement.scrollHeight-innerHeight)*chapter/3,behavior:reduce?'instant':'smooth'})
  if(Math.abs(progress()-chapter)<.002){refresh();update(desired())}
}
function scroll(){
  const p=progress(),chapter=Math.round(p)
  if(chapter!==state.chapter||state.selected){
    state.selected=null
    if(chapter===3)layers.lodges=true
    if(state.chapter===3&&chapter!==3)layers.lodges=false
    state.chapter=chapter
    refresh()
  }
  $('#position').style.setProperty('--progress',25+p*25+'%')
  update(desired())
}
function menus(which=''){
  $('#layer-list').hidden=which!=='layers'
  $('#layers').setAttribute('aria-expanded',which==='layers')
  $('#sections').classList.toggle('open',which==='nav')
  $('#menu-button').setAttribute('aria-expanded',which==='nav')
}
$('#layers').onclick=()=>menus($('#layer-list').hidden?'layers':'')
$('#menu-button').onclick=()=>menus($('#sections').classList.contains('open')?'':'nav')
$('#layer-list .close').onclick=()=>menus()
document.addEventListener('pointerdown',e=>{if(!e.target.closest('header'))menus()})
for(const b of all('[data-layer]'))b.onclick=()=>{
  const key=b.dataset.layer,on=b.getAttribute('aria-pressed')!=='true'
  if(key==='runs')layers.easy=layers.intermediate=layers.advanced=on
  else layers[key]=on
  if(state.selected&&!layers[state.selected.difficulty||state.selected.kind+'s'])closePanel()
  syncLayers()
  if(key==='lifts')update()
  else routes.draw(camera,state)
}
for(const b of all('[data-chapter]'))b.onclick=()=>go(+b.dataset.chapter)
$('#explore').onclick=()=>go((state.chapter+1)%4)
$('#fullscreen').onclick=async()=>{
  if(document.fullscreenElement)await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
}
if(!document.fullscreenEnabled)$('#fullscreen').hidden=true
document.onfullscreenchange=()=>{
  const full=document.fullscreenElement
  const b=$('#fullscreen')
  b.innerHTML=icon(full?'Minimize':'Maximize')
  b.title=full?'Exit fullscreen':'Enter fullscreen'
  b.setAttribute('aria-label',b.title)
}
for(const b of all('.credits button,#info')) b.onclick=()=>{menus();$('#guide').showModal()}
$('#guide .close').onclick=()=>$('#guide').close()
function zoom(scale){goal[2]=clamp(goal[2]*scale,600,7350);update()}
$('#in').onclick=()=>zoom(.76)
$('#out').onclick=()=>zoom(1/.76)
$('#reset').onclick=()=>{if(state.selected)closePanel();else update(desired())}
$('#north').onclick=()=>{goal[0]=360*Math.round(goal[0]/360);goal[1]=Math.max(46,goal[1]);update()}
window.addEventListener('keydown',e=>{
  if($('#guide').open)return
  if(e.key==='Escape'){
    if(!$('#layer-list').hidden||$('#sections').classList.contains('open'))menus()
    else if(state.selected||state.chapter)closePanel()
  }
  if(e.ctrlKey||e.metaKey)return
  if(e.key==='+'||e.key==='=')zoom(.8)
  if(e.key==='-')zoom(1.25)
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    goal[0]+=e.key==='ArrowRight'?12:-12;update()
  }
})
let drag
map.onpointerdown=e=>{
  map.setPointerCapture(e.pointerId)
  drag=[e.clientX,e.clientY,...goal]
}
map.onpointermove=e=>{
  if(!drag)return
  goal[0]=drag[2]-(e.clientX-drag[0])*.25
  goal[1]=clamp(drag[3]+(e.clientY-drag[1])*.16,15,77)
  update()
}
map.onlostpointercapture=map.onpointercancel=map.onpointerup=()=>drag=null
let pinch
function gap(e){return Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY)}
map.addEventListener('touchstart',e=>{if(e.touches.length===2){drag=null;pinch=gap(e)}},{passive:true})
map.addEventListener('touchmove',e=>{
  if(e.touches.length===2&&pinch){e.preventDefault();const n=gap(e);zoom(pinch/n);pinch=n}
},{passive:false})
window.addEventListener('scroll',scroll,{passive:true})
window.addEventListener('resize',()=>{size();refresh();update(desired())})
state.chapter=Math.round(progress())
if(state.chapter===3)layers.lodges=true
size()
refresh()
render()
document.body.dataset.ready=true
