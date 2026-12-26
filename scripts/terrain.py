"""Generate the lightweight terrain mesh, sunlit albedo and conifer locations.
Inputs: Copernicus GLO-30 N46 E014 and OSM land-cover masks. Offline only.
"""
import json
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter
from PIL import Image,ImageDraw

ROOT=Path(__file__).resolve().parents[1]
src=ROOT/'.terrain'
out=ROOT/'public/data'
masks=ROOT/'scripts'/'geo'
rand=np.random.default_rng(815)
N=4096
M=448
def clamp(x):
    return np.clip(x,0,1)
def mix(a,b,x):
    return a+(b-a)*x
def axis(n):
    v=np.linspace(-1,1,n,dtype=np.float32)
    return (3350*v+24500*np.sign(v)*(np.maximum(0,(abs(v)-0.50)*2)**3))
def noise(n):
    a=rand.normal(size=(n,n)).astype('f')
    return np.array(Image.fromarray(a).resize((N,N), Image.Resampling.BICUBIC))
def sample(a,x,z,order=1):
    return map_coordinates(a, np.broadcast_arrays(z,x),order=order,mode='nearest',output='f')
def coast(layer):
    a=np.asarray(Image.open(masks/(layer+'.png')))
    return sample(a,(x/77050+0.067)*a.shape[1]/.145,(z/111170+.030)*a.shape[0]/.07)/255

x=axis(N)[None,:]
z=x.T
# One grid with more samples near the resort, no seams at LOD boundaries.
h=sample(np.asarray(Image.open(src/'cop.tif')), (x/77050+.532)*3600,(z/111170+.70)*3600,3)
print('Elevation', h.min(), h.max(), flush=True)
near=clamp(1.7-np.maximum(abs(z),abs(x))/2000)
dx=np.gradient(x,axis=1)
dz=dx.T
def derivatives(h):
    return np.gradient(h,axis=1)/dx, np.gradient(h,axis=0)/dz
def slope(h):
    a,b=derivatives(h)
    return np.hypot(a,b)
areas=coast('pistes')
water=coast('water')*near
# Protect ski, lift and building corridors from stray trees.
routes=Image.new('L',(N,N))
d=ImageDraw.Draw(routes)
resort=json.load(open(out/'resort.json'))
def pt(p):
    return tuple(np.interp([(p[0]-14.532)*77050,(46.30-p[1])*111170],x.ravel(),np.arange(N)))
for r in resort['runs']+resort['lifts']:
    d.line([pt(p) for p in r['points']],fill=255,width=20 if 'difficulty' in r else 11,joint='curve')
for q in json.load(open(out/'buildings.json')):
    pts=[pt(p) for p in q]
    d.polygon(pts,fill=255)
    d.line(pts,fill=255,width=8)
protected=np.array(routes,dtype='f')/255
run=gaussian_filter(np.maximum(areas,protected),1.4)
roughness=clamp((slope(h)-.14)*1.6)*(1-run)
# Ridged outcrops and small-scale relief absent in a 30 m DEM.
low=noise(93)
mid=noise(273)
fine=noise(850)
grain=noise(2500)
n=abs(.75*mid+.32*fine+.15*grain)
rugged=(low*.9-3*n+1.6)*roughness
h+=rugged*(.03+.97*near)
h+=(.38*mid+.09*fine+.025*grain)*near
h=mix(h,gaussian_filter(h,6),.54*run)
grid=np.linspace(0,N-1,M+1,dtype='f')
hg=sample(h,grid[None,:],grid[:,None])
np.rint(hg*10).astype('<u2').tofile(out/'height.bin')
# Lighting: terrain self-shadow from NW, ambient occlusion, local normals.
a,b=derivatives(h)
s=np.hypot(a,b)
sun=(.8+(a*.5+b*.85)*1.55)/np.sqrt((.8**2+.5**2+.85**2)*(1+2.4*s*s))
occlusion=clamp((gaussian_filter(h,11)-h)/(1.7+dx*.6))
v=np.arange(N,dtype=np.float32)
shade=np.ones_like(h)
for t in [8,17,32,55,90,150,240,350,500,700,980,1500,1950]:
    shifted=sample(h,np.interp(x-.5*t,x.ravel(),v),np.interp(z-.85*t,x.ravel(),v))
    shade=np.minimum(shade,clamp((h+t*.8/1.4-shifted)/(.035*t+2)+.55))
sun=clamp(sun)*(.05+.95*shade)
del shifted, protected, roughness, shade, rugged, areas, n, a,b
# Snow, wind-scoured rock and frozen water.
rock=clamp((s+near*(.095*mid+.10*fine+.095*grain+.07*low)-.63)*5)*(1-run)
rock=gaussian_filter(rock,.44)
vegetation=clamp((1640-h+near*(low*65+mid*22))/145)*clamp(1.68-1.6*s)
wood=coast('forest')
mask=clamp(1.5-np.maximum(abs(z),abs(x))/1800)
wood=mix(vegetation,wood,mask)*clamp((1860+60*low*near-h)/155)*(1-run)*(1-water)
wood=clamp(gaussian_filter(wood,2.1)*1.2-.08)
print('Terrain shadow ready',flush=True)
# Forest positions: draw a fraction as geometry, bake the rest as undergrowth.
rr,cc=np.indices((N//6,N//6),dtype=int)*6+3
rr=rr+rand.integers(-3,4,rr.shape)
cc=cc+rand.integers(-3,4,cc.shape)
radius=np.hypot(x[0,cc]/2450,z[rr,0]/2400)
density=clamp(1.4-radius)*wood[rr,cc]*clamp((1850-h[rr,cc])/285)
sel=(rand.random(density.shape)<density*.78)
rr=rr[sel]
cc=cc[sel]
heights=np.clip(rand.normal(19,5,len(rr)),7,32)*clamp((1910-h[rr,cc])/320)
trees=np.column_stack([x[0,cc],z[rr,0],heights])
trees=trees[trees[:,2]>5]
print('Conifers',len(trees),flush=True)
np.rint(trees*10).astype('<i2').tofile(out/'trees.bin')
sh=Image.new('L',(N,N))
d=ImageDraw.Draw(sh)
for i,j,H in zip(cc.tolist(),rr.tolist(),heights.tolist()):
    w=H/1.64
    d.polygon(((i-.2*w,j+.12*w),(i+.23*w,j-.11*w),(i+w*.7,j+w*1.12)),fill=205)
shadow=gaussian_filter(np.array(sh,dtype='f')/255,1.15)
forest=clamp(wood*(.71+near*(.26*fine+.14*mid+.29*grain)))
forest=gaussian_filter(forest,.46)
shimmer=rand.normal(size=(N,N)).astype('f')*3.1
img=np.empty((N,N,3),dtype='uint8')
for i in range(3):
    white=(np.array([95,134,182])[i]+np.array([164,127,82])[i]*clamp(sun*1.22))-occlusion*19
    white=white+near*(low*4+mid*2+fine*2+grain*3+shimmer)+run*3
    stone=np.array([50,67,86])[i]+sun*89+near*(fine*11+grain*16+shimmer*3)
    c=mix(white,stone,rock)
    c=mix(c,np.array([110,178,204])[i]+sun*13+2*grain,water)
    pine=np.array([22,43,59])[i]+sun*34+near*(shimmer*2+grain*12)
    c=mix(c,pine,forest)
    c=mix(c,np.array([47,74,108])[i],shadow*.84)
    img[:,:,i]=np.clip(c,0,255)
Image.fromarray(img).save(out/'alps.webp',quality=84,method=5)
print('Done',flush=True)
