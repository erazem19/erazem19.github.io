import { readFileSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'

const read = path => readFileSync('dist'+path,'utf8')
const mime = { '.bin':'application/octet-stream', '.json':'application/json', '.webp':'image/webp', '.svg':'image/svg+xml', '.png':'image/png', '.woff':'font/woff', '.woff2':'font/woff2' }
function embed(path) {
  const type = mime[extname(path)]
  if (!type) throw Error('Unsupported asset '+path)
  return 'data:'+type+';base64,'+readFileSync('dist'+path).toString('base64')
}
const assets = Object.fromEntries(['alps.webp','trees.bin','height.bin','resort.json','buildings.json'].map(name=>[name,embed('/data/'+name)]))
const html = read('/index.html')
  .replace(/<link rel="preload"[^>]+>/g,'')
  .replaceAll('/rtc-krvavec.png',embed('/rtc-krvavec.png'))
  .replace(/<link rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/, (_,path) => {
    const css=read(path).replace(/url\((\/[^)]+)\)/g,(_,url)=>'url('+embed(url)+')')
    return '<style>'+css+'</style>'
  })
  .replace(/<script type="module"[^>]+src="([^"]+)"[^>]*><\/script>/,(_,path)=>{
    const js = read(path).replace(/<\/script/gi,'<\\/script')
    return '<script type="module">window.krvavecAssets='+JSON.stringify(assets)+';\n'+js+'\n</script>'
  })
const notices = ['three','lucide','@fontsource-variable/manrope','@fontsource/barlow-condensed']
  .map(name=>name+'\n'+readFileSync('node_modules/'+name+'/LICENSE','utf8')).join('\n\n')
writeFileSync('Krvavec-3D.html',html.replace('</body>',()=>'<script type="text/plain" id="licenses">'+notices+'</script></body>'))
