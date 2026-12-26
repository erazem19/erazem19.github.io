import {Vector3, CatmullRomCurve3, Matrix4} from 'three'
import {icon} from './icons'
import {exaggeration} from './mountain'

const order=['13','10','14','7','16','1','9','3','11','22','12','18','21','17','19','2','5','15','4','6']
const title=p=>p.name+' · '+p.elevation.toLocaleString('en-US')+' m'
const glyph=p=>p.kind==='peak'?'MountainSnow':p.kind==='lift'?'CableCar':['bar','restaurant'].includes(p.type)?'Utensils':'BedDouble'
const fractions={13:.41,14:.64,10:.22,16:.54,7:.63,1:.53,3:.57,11:.58,12:.58,9:.55,17:.66,18:.74,21:.58,22:.33,15:.46}
export function makeRoutes({resort,project,height},select) {
  const {runs,lifts,places}=resort
  const peaks=places.filter(p=>['Veliki Zvoh','Krvavec','Kržišče'].includes(p.name))
  const lodges=places.filter(p=>['lodge','restaurant','hotel','guest_house','bar','shelter'].includes(p.type))
  const routes=[...runs,...lifts]
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  document.querySelector('#routes').append(svg)
  for(const f of routes) {
    f.kind=f.difficulty?'run':'lift'
    const curve=new CatmullRomCurve3(f.points.map(project))
    f.path=curve.getSpacedPoints(Math.max(5,Math.round(curve.getLength()/10)))
    for(const p of f.path) p.y=height(p.x,p.z)
    f.anchor=f.path[Math.round((f.path.length-1)*(fractions[f.ref]||.5))]
    const g=document.createElementNS(svg.namespaceURI,'g')
    g.setAttribute('class',f.kind)
    g.style.setProperty('--color','var(--'+(f.difficulty||'advanced')+')')
    g.innerHTML='<path class="halo"/><path class="line"/><path class="hit"/>'
    g.onclick=()=>select(f)
    svg.append(g)
    f.g=g
  }
  for(const f of [...peaks,...lodges]){
    f.kind=peaks.includes(f)?'peak':'lodge'
    f.anchor=project(f.point)
    f.elevation=f.name==='Veliki Zvoh'?1971:f.ele||Math.round(f.anchor.y/exaggeration+1550)
  }
  for(const f of [...peaks,...routes,...lodges]){
    const b=document.createElement('button')
    b.className='pin '+f.kind
    b.title=f.ref?f.ref+' · '+f.name:title(f)
    b.setAttribute('aria-label',b.title)
    b.innerHTML=f.kind==='run'?f.ref:icon(glyph(f),17)
    if(f.kind==='peak')b.innerHTML+=f.name+'<span>'+f.elevation.toLocaleString('en-US')+' m</span>'
    if(f.kind==='run')b.style.background='var(--'+f.difficulty+')'
    b.onclick=()=>select(f)
    b.hidden=true
    f.marker=b
    document.querySelector('#markers').append(b)
  }
  const numbers=[...runs]
  numbers.sort((a,b)=>(order.includes(a.ref)?order.indexOf(a.ref):33)-(order.includes(b.ref)?order.indexOf(b.ref):33))
  const matrix=new Matrix4(), v=new Vector3()
  function draw(camera,state) {
    const {layers,chapter,selected}=state
    const W=innerWidth,H=innerHeight,mobile=W<=760
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    const eye=camera.position
    function visible(p) {
      const steps=48
      for(let i=1;i<steps;i++){
        const k=(i/steps)**1.5
        if(height(p.x+(eye.x-p.x)*k,p.z+(eye.z-p.z)*k)>p.y+(eye.y-p.y)*k+9) return false
      }
      return true
    }
    const show=f=>f.kind==='run'?layers[f.difficulty]:layers[f.kind+'s']
    for(const f of routes){
      const on=show(f)
      f.g.style.display=on?'':'none'
      if(!on)continue
      f.g.classList.toggle('chosen',f===selected)
      f.g.classList.toggle('muted',f!==selected && (!!selected||chapter===2&&f.kind==='run'||chapter===3))
      let d='',pen=false,ok=true
      for(let i=0;i<f.path.length;i++){
        const p=f.path[i]
        v.copy(p)
        v.y+=f.kind==='run'?3:14
        v.applyMatrix4(matrix)
        if(i%4===0) ok=visible(p)
        if(v.z>1||v.z<0||!ok){pen=false;continue}
        d+=(pen?'L':'M')+((1+v.x)*W*.5).toFixed(1)+' '+((1-v.y)*H*.5).toFixed(1)
        pen=true
      }
      for(const path of f.g.children)path.setAttribute('d',d)
    }
    const occupied=[]
    const priority=[...peaks,...(chapter===3?lodges:[]),...lifts,...numbers,...(chapter!==3?lodges:[])]
    let count=0
    for(const f of priority){
      const marker=f.marker,peak=f.kind==='peak',run=f.kind==='run',special=f===selected
      let on=show(f)
      if(!special){
        if(selected)on=false
        if(f.kind==='lift')on=on&&chapter===2
        if(run)on=on&&layers.numbers&&chapter<2&&count<(mobile?8:chapter===0?13:19)
        if(peak&&f.name==='Kržišče'&&!chapter)on=false
      }
      if(on){
        v.copy(f.anchor).applyMatrix4(matrix)
        const x=(v.x+1)*W/2,y=(1-v.y)*H/2
        const w=peak?(mobile?61:86):run?(mobile?13:18):19
        const h=peak?(mobile?55:82):w
        const floor=mobile?H-123:H-86
        const rect=[x-w,y-h,x+w,y+(peak?5:w)]
        on=v.z<1&&v.z>0&&rect[0]>4&&rect[2]<W-4&&rect[1]>(mobile?65:76)&&rect[3]<floor
          &&(special||visible(f.anchor))&&(special||!occupied.some(o=>o[0]<rect[2]&&o[2]>rect[0]&&o[1]<rect[3]&&o[3]>rect[1]))
        if(on){
          occupied.push(rect)
          if(run)count++
          marker.style.left=x+'px'
          marker.style.top=y+'px'
        }
      }
      marker.hidden=!on
    }
  }
  return {runs,lifts,lodges,draw}
}
