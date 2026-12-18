// Run from project root after cargo build --release --target wasm32-unknown-emscripten.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process')
const target='wasm32-unknown-emscripten'
const metadata=JSON.parse(execFileSync('cargo',['metadata','--locked','--format-version','1','--filter-platform',target],{maxBuffer:32*1024*1024}))
const engine=metadata.packages.find(p=>p.name==='drawnui')
fs.cpSync('web','dist',{recursive:true})
for(const file of ['sitecheck.js','sitecheck.wasm'])fs.copyFileSync(path.join(metadata.target_directory,target,'release',file),'dist/'+file)
fs.copyFileSync(path.join(path.dirname(engine.manifest_path),'web','drawnui_host.js'),'dist/drawnui_host.js')
fs.copyFileSync('assets/OpenSans-LICENSE.txt','dist/OpenSans-LICENSE.txt')
fs.copyFileSync('DrawnUI-LICENSE.txt','dist/DrawnUI-LICENSE.txt')
// Search engines: the desktop build writes the page's text into dist/index.html, plus robots.txt (crawlers
// skip the wasm) and sitemap.xml. Needs cargo build --release for the host first.
const exe=path.join(metadata.target_directory,'release','sitecheck'+(process.platform==='win32'?'.exe':''))
const site=new URL(process.env.SITECHECK_URL||'https://sitecheck.drawnui.net/')
const index=fs.readFileSync('web/index.html','utf8')
fs.writeFileSync('dist/index.html',index.replaceAll('https://sitecheck.drawnui.net/og.jpg',()=>new URL('og.jpg',site).href))
execFileSync(exe,[],{stdio:'inherit',env:{...process.env,DRAWNUI_PRERENDER:path.resolve('dist'),DRAWNUI_SITE_URL:site.href}})
fs.rmSync('dist/index.template.html',{force:true})
// Build stamp: the page knows its own, version.json always holds the newest (app.js compares them).
const version=require('node:crypto').createHash('sha256').update(['sitecheck.wasm','sitecheck.js','app.js','drawnui_host.js','social.js','style.css'].map(f=>fs.readFileSync('dist/'+f)).reduce((a,b)=>Buffer.concat([a,b]))).digest('hex').slice(0,16)
fs.writeFileSync('dist/version.json',JSON.stringify({version}))
fs.writeFileSync('dist/index.html',fs.readFileSync('dist/index.html','utf8').replace('<script src="sitecheck.js">',`<script>window.siteVersion="${version}"</script><script src="sitecheck.js">`))
const read=(file,encoding='utf8')=>fs.readFileSync('dist/'+file,encoding)
const html=read('index.html')
 .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('style.css')+'</style>')
 .replaceAll('mark.svg','data:image/svg+xml;base64,'+read('mark.svg','base64'))
 .replace(/<script src="([^"]+)"><\/script>/g,(_,src)=>{
 let js=read(src)
 if(src==='app.js')js=js.replace('create:createDrawnUi',()=>`create:()=>createDrawnUi({instantiateWasm:(imports,done)=>done(new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob('${read('sitecheck.wasm','base64')}'),c=>c.charCodeAt(0))),imports))})`)
 return '<script>'+js.replace(/<\/script/gi,'<\\/script')+'</script>'
 })
fs.writeFileSync('SiteCheck.html',html+'\n<!--\n'+read('DrawnUI-LICENSE.txt')+'\n'+read('OpenSans-LICENSE.txt')+'\n-->')
