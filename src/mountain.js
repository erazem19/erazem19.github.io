import {
  BufferGeometry, CanvasTexture, Float32BufferAttribute, Fog, Group, Mesh,
  MeshBasicMaterial, SRGBColorSpace, TextureLoader, Vector3, MathUtils,
} from 'three'
import { makeStructures } from './structures.js'

const cells = 448
const side = cells + 1
export const exaggeration = 1.4
const axis = Array.from({length: side}, (_, i) => {
  const u = 2 * i / cells - 1
  return 3350*u + 24500*Math.sign(u)*Math.max(0, 2*Math.abs(u)-1)**3
})

// The DEM grid is denser in the centre and stretches out to the skyline.
function coordinate(value) {
  if (Math.abs(value) < 1675) return (value / 3350 + 1) * cells / 2
  let l = 0, r = cells
  while (r-l > 1) {
    const m = (r+l) >> 1
    if (axis[m] <= value) l = m
    else r = m
  }
  return l + (value-axis[l])/(axis[r]-axis[l])
}

export function makeGround(samples) {
  function height(x,z) {
    const i=coordinate(x), j=coordinate(z)
    const a=Math.floor(i), b=Math.floor(j)
    const u=i-a, v=j-b
    const k=b*side+a
    // Interpolate the actual two triangles, so lift pylons touch the ground.
    const h = u+v<=1 ?
      samples[k]*(1-u-v)+samples[k+1]*u+samples[k+side]*v :
      samples[k+side+1]*(u+v-1)+samples[k+1]*(1-v)+samples[k+side]*(1-u)
    return (h*.1-1550)*exaggeration
  }
  function project([lon,lat]) {
    const x=(lon-14.532)*77050, z=(46.3-lat)*111170
    return new Vector3(x,height(x,z),z)
  }
  return {height,project}
}

function land(samples,texture) {
  const group = new Group()
  const material = new MeshBasicMaterial({map:texture})
  // Atmospheric perspective changes with the camera distance. The near
  // snow stays white, the far ridges blend into the winter sky.
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying float altitude;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n altitude = position.y;')
    shader.fragmentShader = 'varying float altitude;\n'+shader.fragmentShader.replace(
      '#include <fog_fragment>', `
        float d = max(0., vFogDepth - fogNear);
        float valley = clamp(-altitude*.0007+.28, 0., 1.);
        float mist = 1. - exp(-d * (.000115 + valley*.00021));
        vec3 air = mix(vec3(.48,.655,.80), vec3(.835,.917,.985), smoothstep(1000., 15900., d));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, air, mist);
      `)
  }
  const span = 56
  for (let top=0; top<cells; top+=span) {
    for (let left=0;left<cells;left+=span) {
      const positions=[], uvs=[], indices=[]
      for(let j=0;j<=span;j++) for(let i=0;i<=span;i++) {
        const col=i+left, row=j+top, k=j*(span+1)+i
        positions.push(axis[col],(samples[row*side+col]*.1-1550)*exaggeration,axis[row])
        uvs.push(col/cells,1-row/cells)
        if(i<span&&j<span) indices.push(k,k+span+1,k+1, k+1,k+span+1,k+span+2)
      }
      const geometry=new BufferGeometry()
      geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
      geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2))
      geometry.setIndex(indices)
      // A lower-detail index buffer keeps software WebGL responsive during motion.
      const coarse=[]
      for(let j=0;j<span;j+=4)for(let i=0;i<span;i+=4){
        const k=j*(span+1)+i,step=(span+1)*4
        coarse.push(k,k+step,k+4,k+4,k+step,k+step+4)
      }
      geometry.userData.full=geometry.index
      geometry.setIndex(coarse)
      geometry.userData.coarse=geometry.index
      geometry.setIndex(geometry.userData.full)
      group.add(new Mesh(geometry,material))
    }
  }
  return group
}

function spruceTexture() {
  const canvas=document.createElement('canvas')
  canvas.width=128; canvas.height=256
  const c=canvas.getContext('2d')
  const random=MathUtils.seededRandom
  random(12)
  c.fillStyle='#283c4c'
  c.fillRect(61,14,6,242)
  function twig(x,y,w,h,angle,color) {
    c.save()
    c.fillStyle=color
    c.translate(x,y)
    c.rotate(angle)
    c.beginPath()
    c.moveTo(-w*.1, -h*.5)
    c.lineTo(w*.35, -h)
    c.lineTo(w,0)
    c.lineTo(w*.33, h*.53)
    c.fill()
    c.restore()
  }
  for(let i=0;i<64;i++){
    const t=i/64, y=210-t*198, size=(1-.84*t)**.73*(31+29*random())
    for(const dir of [-1,1]) {
      const w=size*(.55+.45*random())
      const angle=dir===1 ? .35 : Math.PI-.35
      const x=64+(random()-.5)*8
      twig(x,y,w,16,angle,'#122e3c')
      for(let j=0;j<20;j++){
        const f=random()
        const h=f*w
        const snowy=random()<(dir===-1?.34:.24)
        const tint=snowy ? (dir===-1?'#cadce3':'#91acbf') : (dir===-1?'#395765':'#203c4a')
        twig(x+dir*h,y+.36*h+(random()-.5)*13-(snowy?5:0),4+random()*11,3+random()*6,angle-.6*dir,tint)
      }
    }
  }
  const tex=new CanvasTexture(canvas)
  tex.colorSpace=SRGBColorSpace
  return tex
}

function forest(trees,height) {
  const material=new MeshBasicMaterial({map:spruceTexture(),alphaTest:.32,vertexColors:true})
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec2 offset;\n'+shader.vertexShader.replace(
      '#include <project_vertex>', `
        vec4 mvPosition = modelViewMatrix * vec4(transformed + vec3(0.,offset.y,0.),1.);
        mvPosition.x += offset.x;
        gl_Position = projectionMatrix * mvPosition;
      `)
  }
  const pos=[],uv=[],offset=[],idx=[],colors=[]
  for(let k=0;k<trees.length;k+=3) {
    const x=trees[k]*.1,z=trees[k+1]*.1,h=trees[k+2]*.115
    const y=height(x,z)-1
    const i=pos.length/3, w=h*.23
    const tint=.55+(Math.abs(x*1.562+z*2.345)%1)*.92
    for(let n=0;n<4;n++){
      pos.push(x,y,z)
      colors.push(tint,tint,tint)
    }
    uv.push(0,0,1,0,1,1,0,1)
    offset.push(-w,0,w,0,w,h,-w,h)
    idx.push(i,i+1,i+2,i,i+2,i+3)
  }
  const geo=new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2))
  geo.setAttribute('offset',new Float32BufferAttribute(offset,2))
  geo.setAttribute('color',new Float32BufferAttribute(colors,3))
  geo.setIndex(idx)
  return new Mesh(geo,material)
}

// The standalone HTML supplies data URLs for local, offline use.
const asset = name => window.krvavecAssets?.[name] ?? '/data/'+name

async function file(name) {
  const response=await fetch(asset(name))
  if(!response.ok) throw new Error('Missing map data: '+name)
  return name.endsWith('json')?response.json():response.arrayBuffer()
}

export async function makeMountain(scene, renderer, software=false) {
  const [resort, buildings, heightmap, trees, texture]=await Promise.all([
    file('resort.json'),file('buildings.json'),file('height.bin'),file('trees.bin'),
    new TextureLoader().loadAsync(asset('alps.webp'))
  ])
  texture.colorSpace=SRGBColorSpace
  texture.anisotropy=software?1:Math.min(4,renderer.capabilities.getMaxAnisotropy())
  const samples=new Uint16Array(heightmap)
  const {height,project}=makeGround(samples)
  const objects=makeStructures({project,resort,buildings})
  scene.fog=new Fog(0xbcd4ea,3000,8900)
  const woods=forest(new Int16Array(trees),height)
  const terrain=land(samples,texture)
  scene.add(terrain,woods,objects.lifts,objects.buildings)
  function detail(moving) {
    if(!software)return
    for(const {geometry} of terrain.children)geometry.setIndex(moving?geometry.userData.coarse:geometry.userData.full)
    woods.visible=objects.buildings.visible=!moving
  }
  return {resort,project,height,woods,detail,...objects}
}
