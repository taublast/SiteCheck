'use strict'
let host,controller,issues=[],cards=new Map()
function rust(...args){
 const m=host.module,bytes=new TextEncoder().encode(JSON.stringify(args)),p=m._dui_alloc(bytes.length)
 try{m.HEAPU8.set(bytes,p);return JSON.parse(m.UTF8ToString(m._sitecheck_call(p,bytes.length)))}
 finally{m._dui_free(p,bytes.length)}
}
function normalize(raw,base,keep=true){
 const u=new URL(raw,base)
 if(!/^https?:$/.test(u.protocol)||u.username||u.password)throw Error('Use public HTTP or HTTPS URLs without credentials.')
 u.hash='';if(!keep)u.search=''
 if(u.href.length>=2048)throw Error('URL exceeds sitemap length limit.')
 return u
}
function date(s){return s&&Number.isFinite(Date.parse(s))?new Date(s).toISOString().slice(0,10):''}
function parse(text){
 let rows=text.trim().split(/\r?\n/).map(s=>[s.trim(),'']).filter(([s])=>s)
 if(text.trim().startsWith('<')){
 if(/<!DOCTYPE/i.test(text))throw Error('Remove DOCTYPE before importing.')
 const doc=new DOMParser().parseFromString(text,'application/xml')
 if(doc.documentElement.localName!=='urlset')throw Error('Choose sitemap XML with urlset root or plain URL list.')
 rows=Array.from(doc.getElementsByTagNameNS('*','url'),el=>['loc','lastmod'].map(k=>el.getElementsByTagNameNS('*',k)[0]?.textContent.trim()))
 }
 if(!rows.length||rows.length>10000)throw Error('Import between 1 and 10,000 URLs.')
 let origin
 return rows.map(([s,d],i)=>{
 let u;try{u=normalize(s)}catch{throw Error('Invalid absolute URL at entry '+(i+1)+'.')}
 origin??=u.origin;if(origin!==u.origin)throw Error('All URLs must share protocol, host and port.')
 return [u.href,date(d)]
 })
}
const historyKey='sitecheck-v1',legacyKey='maplet-v1'
function historyData(){
 try{
  const current=localStorage.getItem(historyKey)
  const saved=current??localStorage.getItem(legacyKey)
  if(!saved)return []
  const records=JSON.parse(saved)
  if(current===null){
   try{localStorage.setItem(historyKey,saved);localStorage.removeItem(legacyKey)}catch{}
  }
  return records
 }catch{return []}
}
// Interpret wildcard user-agent groups. Longest matching rule wins.
function policy(text){
 let group=[],rules=[],started=false,delay=0
 for(const raw of text.split(/\r?\n/)){
 const line=raw.split('#')[0],i=line.indexOf(':');if(i<0)continue
 const k=line.slice(0,i).trim().toLowerCase(),v=line.slice(i+1).trim()
 if(k==='user-agent'){if(started)group=[];group.push(v);started=false;continue}
 if(!group.includes('*')){if(k==='allow'||k==='disallow')started=true;continue}
 if(k==='crawl-delay'&&Number.isFinite(+v))delay=Math.max(delay,+v*1000)
 if(!['allow','disallow'].includes(k))continue
 started=true;if(!v)continue
 rules.push([v,k==='allow'])
 }
 rules.sort(([a,x],[b,y])=>b.length-a.length||Number(y)-Number(x))
 function match(pattern,path){
 const exact=pattern.endsWith('$'),parts=(exact?pattern.slice(0,-1):pattern).split('*')
 let pos=0
 for(let i=0;i<parts.length;i++){
 const part=parts[i]
 const next=exact&&i===parts.length-1?path.lastIndexOf(part):path.indexOf(part,pos)
 if(next<pos||(!i&&next!==0))return false
 pos=next+part.length
 }
 return !exact||pos===path.length
 }
 return {delay,allowed:u=>rules.find(([p])=>match(p,u.pathname+u.search))?.[1]??true}
}
async function request(url,signal){
 const options={credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])}
 let r
 try{r=await fetch(url,options)}
 catch(e){
 // Sites without CORS headers are read through SiteCheck's own worker (worker/worker.js).
 if(signal.aborted||!(e instanceof TypeError))throw e
 r=await fetch('/fetch?url='+encodeURIComponent(url),options).catch(()=>{throw e})
 if(r.headers.has('X-Proxy-Error')&&r.status!==429)throw Error(await r.text())
 }
 if(r.status===429||r.status===503)throw Error('Site requested a pause (HTTP '+r.status+'). Try again later.')
 return r
}
async function imageBlob(url){
 const r=await request(url,new AbortController().signal)
 if(!r.ok)throw Error('HTTP '+r.status)
 return r.blob()
}
async function read(r){
 const reader=r.body.getReader(),decoder=new TextDecoder();let out='',size=0
 while(true){
 const {done,value}=await reader.read();if(done)return out+decoder.decode()
 size+=value.length;if(size>15000000){await reader.cancel();throw Error('Response exceeds 15 MB.')}
 out+=decoder.decode(value,{stream:true})
 }
}
function wait(ms,signal){
 signal.throwIfAborted()
 return new Promise((resolve,reject)=>{
 function abort(){clearTimeout(t);reject(signal.reason)}
 const t=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},ms)
 signal.addEventListener('abort',abort,{once:true})
 })
}
// Keep HTML text in memory only. Send one report across WASM boundary on demand.
const reports=new Map(),maxText=64000,maxCache=4000000,drawn=new Map()
let cachedChars=0,textRequest,drawnFolder
function forget(url){
 const old=reports.get(url)
 if(old){cachedChars-=old.text.length;reports.delete(url)}
}
function resetReports(){
 textRequest?.abort()
 reports.clear()
 drawn.clear()
 drawnFolder=undefined
 cachedChars=0
}
function robotsTags(doc,r){
 return [r.headers.get('x-robots-tag'),...Array.from(doc.querySelectorAll('meta[name="robots" i]'),m=>m.content)].filter(Boolean).join(', ')
}
// DrawnUI SEO Pre-render pages: tags it manages appear once, route pages name their route, links stay
// inside the app's folder, each page has text of its own.
function drawnChecks(doc,url,base){
 const marked=doc.querySelector('meta[name="generator" i][content="drawnui prerender" i]')
 const stat=doc.getElementById?.('dui-static')||doc.querySelector('#dui-static')
 if(!marked&&!stat)return []
 // The app's folder from the page's own route and address, never from its base (a wrong base is
 // one of the faults to find): a route page sits at <folder><address>/, the home page at <folder>.
 const page=url.split(/[?#]/)[0].replace(/index\.html$/,'')
 const route=doc.querySelector('meta[name="dui-route" i]')?.content
 let map={};try{map=JSON.parse(doc.querySelector('#dui-pages')?.textContent||'{}')}catch{}
 const slug=route&&map[route]
 const folder=slug&&page.endsWith('/'+slug+'/')?page.slice(0,-slug.length-1):route?new URL('../',page).href:new URL('./',page).href
 drawnFolder??=folder
 const notes=[]
 const count=(sel)=>doc.querySelectorAll(sel).length
 const keys=['description','og:title','og:description','og:url','og:image','og:image:alt','twitter:title','twitter:description','twitter:image','twitter:image:alt']
 const twice=[['title',count('title')],['base',count('base')],['canonical',count('link[rel~="canonical" i]')]]
 for(const k of keys)twice.push([k,count(`meta[name="${k}" i],meta[property="${k}" i]`)])
 const dup=twice.filter(([,n])=>n>1).map(([k,n])=>k+' ×'+n)
 if(dup.length)notes.push('DrawnUI · duplicate head tags: '+dup.join(', '))
 if(page!==drawnFolder&&!route)notes.push('DrawnUI · route page without dui-route meta')
 const canonical=doc.querySelector('link[rel~="canonical" i]')?.getAttribute('href')
 if(canonical){try{if(new URL(canonical,base).href!==url.split('#')[0])notes.push('DrawnUI · canonical '+new URL(canonical,base).href+' is not this page')}catch{}}
 const text=(n)=>(n?.textContent||'').replace(/\s+/g,' ').trim()
 const main=stat?Array.from(stat.children).filter(n=>n.localName!=='nav').map(text).join(' ').trim():''
 const nav=stat?text(stat.querySelector('nav')):''
 notes.push('DrawnUI · main text '+main.length+' characters, navigation '+nav.length)
 if(!main)notes.push('DrawnUI · page has no text of its own')
 else{
  const same=[...drawn].find(([u,m])=>m===main&&u!==url)
  if(same)notes.push('DrawnUI · same main text as '+same[0])
  drawn.set(url,main)
 }
 const outside=new Set()
 for(const a of doc.querySelectorAll('#dui-static a[href]')){try{const u=new URL(a.getAttribute('href'),base).href;if(!u.startsWith(folder))outside.add(u)}catch{}}
 if(outside.size)notes.push('DrawnUI · links outside the app folder: '+[...outside].slice(0,5).join(', '))
 return notes
}
function report(doc,r,url,base){
 const notes=[],lines=[]
 let line='',size=0,headings=0,cut=false
 function flush(){
  if(line.trim())lines.push(line.trim())
  line=''
 }
 function walk(node){
  if(cut)return
  if(node.nodeType===3){
   const part=node.data.replace(/\s+/g,' ')
   size+=part.length
   line+=part.slice(0,Math.max(0,maxText-size+part.length))
   cut=size>maxText
   return
  }
  if(node.nodeType!==1)return // Skip comments, including prerender markers.
  const tag=node.localName
  if(/^(script|style|template|title|noscript|iframe|object|svg|head)$/.test(tag)||node.hasAttribute('hidden')||node.style?.display==='none'||node.style?.visibility==='hidden')return
  const block=/^(address|article|aside|blockquote|br|caption|dd|details|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|summary|table|td|th|tr|ul)$/.test(tag)
  if(block)flush()
  if(tag==="a"&&node.previousSibling?.localName==="a")line+=" "
  if(/^h[1-6]$/.test(tag))headings++
  for(let child=node.firstChild;child&&!cut;child=child.nextSibling)walk(child)
  if(block)flush()
 }
 for(const node of doc.childNodes)walk(node)
 flush()
 const text=lines.join('\n').replace(/ +/g,' ')
 if(!text)notes.push('No readable body text found. Check server rendering or prerendering.')
 if(doc.querySelector('canvas'))notes.push('Canvas detected. Drawn pixels are missing from HTML text.')
 if(doc.querySelector('script')&&text.length<150)notes.push('Limited HTML text. Scripts may supply most content.')
 if(cut)notes.push('Large page. Preview, counts and copy cover first 64,000 source text characters only.')
 const canonical=doc.querySelector('link[rel~="canonical" i]')?.getAttribute('href')
 const tags=robotsTags(doc,r)
 if(tags)notes.push('Robots · '+tags.slice(0,500))
 const google=Array.from(doc.querySelectorAll('meta[name="googlebot" i]'),m=>m.content).join(', ')
 if(google)notes.push('Googlebot · '+google.slice(0,500))
 if(canonical){
  try{notes.push('Canonical · '+normalize(canonical,base).href)}
  catch{notes.push('Invalid canonical URL')}
 }
 const title=doc.querySelector('title')?.textContent.trim()
 const description=doc.querySelector('meta[name="description" i]')?.content.trim()
 notes.push('Title · '+(title?.slice(0,300)||'Missing'),'Description · '+(description?.slice(0,500)||'Missing'))
 notes.push(...drawnChecks(doc,url,base))
 const words=text.match(/\S+/g)?.length||0
 const summary=words+' words · '+headings+' headings · HTTP '+r.status
 forget(url)
 while(cachedChars+text.length>maxCache)forget(reports.keys().next().value)
 reports.set(url,{text,summary,notes})
 cachedChars+=text.length
}
async function fetchText(url,delay){
 textRequest?.abort()
 const task=textRequest=new AbortController()
 try{
  await inspect([url],delay,task.signal,true)
 }catch(e){
  if(!task.signal.aborted)emit('text',url,{error:e instanceof TypeError?'Check URL.':e.message})
 }
}

async function crawl(seed,signal,max,depth,delay,keep,modified){
 const root=normalize(seed,undefined,keep)
 emit('main',root.href,null)
 const robots=await request(root.origin+'/robots.txt',signal)
 if(!robots.ok&&![404,410].includes(robots.status))throw Error('Cannot verify robots.txt (HTTP '+robots.status+'). Try Import URLs.')
 const rules=policy(robots.ok?await read(robots):'')
 if(!rules.allowed(root))throw Error('robots.txt disallows this starting page.')
 if(rules.delay>300000)throw Error('Requested crawl delay exceeds five minutes. Crawl stopped.')
 const pause=Math.max(rules.delay,delay)
 let pending=rust('queue',[root.href],0,max),checked=0,skipped=0,blocked=0
 const rows=[]
 try{
 while(pending){
 signal.throwIfAborted()
 const [url,level]=rust('next');pending--
 emit('progress',checked+' checked · '+rows.length+' included · '+(pending+1)+' pending',url)
 await wait(pause,signal);checked++
 let r,html
 try{
 r=await request(url,signal)
 if(!r.ok||!/(?:text\/html|application\/xhtml\+xml)/i.test(r.headers.get('content-type'))){
 if(checked===1)throw Error('Starting page must return HTML. HTTP '+r.status)
 skipped++;continue
 }
 html=await read(r)
 }catch(e){
 if(checked===1||signal.aborted||e.message.includes('requested a pause'))throw e
 skipped++;continue
 }
 // Template contents are inert, including scripts and embedded resources.
 const template=document.createElement('template');template.innerHTML=html
 const doc=template.content
 const directives=robotsTags(doc,r).toLowerCase().split(/[\s,]+/)
 let base=url
 try{base=new URL(doc.querySelector('base[href]')?.getAttribute('href')??'',url).href}catch{}
 report(doc,r,url,base)
 const meta=extract(doc,base);cards.set(url,meta);if(level===0)emit('main',url,meta)
 const canonical=doc.querySelector('link[rel~="canonical" i]')?.getAttribute('href')
 let duplicate=false
 try{duplicate=!!canonical&&normalize(canonical,base,keep).href!==url}catch{}
 if(!duplicate&&!directives.some(x=>['none','noindex'].includes(x)))rows.push([url,modified?date(r.headers.get('last-modified')):''])
 else {meta.excluded=true;skipped++}
 emit('found',url,meta,meta.excluded?'':rows.at(-1)[1])
 if(level>=depth||directives.some(x=>['none','nofollow'].includes(x)))continue
 const links=[]
 for(const a of doc.querySelectorAll('a[href],area[href]')){
 if(a.relList.contains('nofollow'))continue
 try{
 const u=normalize(a.getAttribute('href'),base,keep)
 if(u.origin!==root.origin||/\.(png|jpe?g|webp|gif|svg|mp[34]|zip|pdf|css|js|woff2?|ico|xml)$/i.test(u.pathname))continue
 if(!rules.allowed(u)){blocked++;continue}
 links.push(u.href)
 }catch{}
 }
 pending=rust('queue',links,level+1,max)
 }
 }catch(e){
 if(signal.aborted)issues.push('Stopped by you')
 else if(rows.length)issues.push(e.message)
 else throw e
 }
 if(drawn.size)try{
  // DrawnUI pages: the sitemap next to the app lists the pages the crawl reached, and no others.
  const folder=drawnFolder,listed=new Set()
  for(const name of ['sitemap.xml','sitemap-pages.xml']){
   const m=await request(new URL(name,folder).href,signal)
   if(m.ok)for(const x of (await read(m)).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g))listed.add(x[1].replace(/&amp;/g,'&'))
  }
  if(listed.size){
   const found=new Set(rows.map(x=>x[0]))
   const missing=[...listed].filter(u=>u.startsWith(folder)&&!found.has(u)),extra=[...found].filter(u=>drawn.has(u)&&!listed.has(u))
   if(missing.length)issues.push('DrawnUI · in sitemap, not reached by links: '+missing.slice(0,5).join(', '))
   if(extra.length)issues.push('DrawnUI · reached by links, missing from sitemap: '+extra.slice(0,5).join(', '))
  }
 }catch(e){if(signal.aborted)throw e}
 if(skipped)issues.push(skipped+' skipped or unreadable pages')
 if(blocked)issues.push(blocked+' links excluded by robots.txt')
 if(checked>=max)issues.push('Page limit reached')
 return rows
}
function emit(...event){
 rust('event',event)
 host.requestFrame()
}
const picker=document.getElementById('file')
picker.onchange=async()=>{
 const file=picker.files[0];picker.value=''
 if(!file)return
 try{
 if(file.size>10000000)throw Error('Choose file under 10 MB.')
 emit('file',await file.text())
 }catch(e){emit('error',e.message)}
}
let activeRecord
function save(record){
 try{
 const history=historyData().filter(r=>r.time!==record.time)
 history.unshift(record);history.length=Math.min(history.length,5)
 while(history.length){
 try{localStorage.setItem(historyKey,JSON.stringify(history));return}
 catch{history.pop()}
 }
 }catch{}
 emit('storage','History storage unavailable.')
}
function finish(rows){
 const pages=Array.from(new Map(rows.map(row=>[row[0],row])).values())
 if(!pages.length&&!cards.size)throw Error(issues[0]||'No indexable pages found.')
 activeRecord={time:Date.now(),pages,issues,cards:[...cards],mainURL:cards.keys().next().value||''}
 emit('results',activeRecord);if(pages.length)save(activeRecord);setTimeout(checkVersion,1000)
}
async function inspect(urls,delay,signal,textOnly=false){
 const origin=normalize(urls[0]).origin
 const robots=await request(origin+'/robots.txt',signal)
 if(!robots.ok&&![404,410].includes(robots.status))throw Error('Cannot verify robots.txt.')
 const rules=policy(robots.ok?await read(robots):'')
 if(rules.delay>300000)throw Error('Crawl delay exceeds five minutes.')
 let checked=0
 for(const url of urls){
 signal.throwIfAborted()
 const target=normalize(url)
 let data
 if(target.origin!==origin||!rules.allowed(target))data={error:'Excluded by crawl rules'}
 else{
 await wait(Math.max(delay,rules.delay),signal)
 try{
 const r=await request(url,signal)
 if(!r.ok||!/(text\/html|application\/xhtml\+xml)/i.test(r.headers.get('content-type')))throw Error('HTML unavailable · HTTP '+r.status)
 const t=document.createElement('template');t.innerHTML=await read(r)
 let base=url
 try{base=new URL(t.content.querySelector('base[href]')?.getAttribute('href')||url,url).href}catch{}
 signal.throwIfAborted()
 report(t.content,r,url,base)
 data=extract(t.content,base)
 }catch(e){
 if(signal.aborted||e.message.includes('requested a pause'))throw e
 data={error:e instanceof TypeError?'Blocked or unreachable':e.message}
 }
 }
 signal.throwIfAborted()
 if(textOnly)return emit("text",url,reports.get(url)||data)
 cards.set(url,data)
 emit('card',url,data,++checked+' of '+urls.length+' checked')
 }
}
async function execute([action,arg,...options]){
 try{
 switch(action){
 case 'file':picker.click();return
 case 'reset':
 controller?.abort();controller=null;resetReports();cards.clear();activeRecord=null;rust('reset');return
 case 'text':return emit('text',arg,reports.get(arg)||{})
 case 'fetchText':return fetchText(arg,options[0])
 case 'stop':controller?.abort();return
 case 'reload':location.reload();return
 case 'download':{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([arg],{type:options[0]==='xml'?'application/xml':'text/plain'}))
 a.download='sitemap.'+options[0];a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);return
 }
 case 'copyImage':{
 // Clipboards take PNG: the picture is redrawn as PNG. The write starts now, inside the click.
 const png=imageBlob(arg).then(b=>createImageBitmap(b)).then(bmp=>{const c=new OffscreenCanvas(bmp.width,bmp.height);c.getContext('2d').drawImage(bmp,0,0);return c.convertToBlob({type:'image/png'})})
 return navigator.clipboard.write([new ClipboardItem({'image/png':png})]).then(()=>emit('storage','Image copied.'),e=>emit('storage','Could not copy image: '+e.message))
 }
 case 'downloadImage':
 return imageBlob(arg).then(b=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(b)
 a.download=decodeURIComponent(new URL(arg).pathname.split('/').pop()||'image')||'image';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 },e=>emit('storage','Could not download image: '+e.message))
 case 'history':return emit('history',historyData().map(r=>[new URL(r.pages[0][0]).host,r.pages.length,new Date(r.time).toLocaleString()]))
 case 'clear':localStorage.removeItem(historyKey);localStorage.removeItem(legacyKey);return emit('history',[])
 case 'restore':
 resetReports()
 activeRecord=historyData()[arg]
 if(!activeRecord)throw Error('History item no longer available.')
 cards=new Map(activeRecord.cards||[]);return emit('results',activeRecord)
 case 'inspect':{
 const task=controller=new AbortController()
 let status='Checks complete'
 try{await inspect(arg,options[0],task.signal)}
 catch(e){status=task.signal.aborted?'Stopped':e instanceof TypeError?'Check URL.':e.message}
 if(controller!==task)return
 controller=null
 if(activeRecord){activeRecord.cards=[...cards];activeRecord.mainURL=cards.keys().next().value||'';save(activeRecord)}
 return emit('checked',status)
 }
 case 'import':
 case 'crawl':{
 resetReports();rust('reset');cards.clear();issues=[]
 if(action==='import')return finish(parse(arg))
 if(/^[a-z]+:\/\//i.test(arg)&&!/^https?:/i.test(arg))throw Error('Use HTTP or HTTPS.')
 const url=normalize(/^https?:\/\//i.test(arg.trim())?arg.trim():'https://'+arg.trim())
 controller=new AbortController()
 try{
 const rows=await crawl(url.href,controller.signal,...options)
 if(!rows.length&&controller.signal.aborted)return emit('error','Crawl stopped.')
 finish(rows)
 }finally{controller=null}
 }
 }
 }catch(e){emit('error',e instanceof TypeError?'Cannot read site. Check URL or import URLs.':e.message)}
}
// New build on the server: the page carries its build stamp, version.json the newest one.
// Checked when the tab comes back, every 30 minutes and after a scan; never during a crawl.
let updateShown=false
async function checkVersion(){
 if(updateShown||!window.siteVersion||location.protocol==='file:'||controller)return
 try{
 const v=(await (await fetch('version.json?t='+Date.now(),{cache:'no-store'})).json()).version
 if(v&&v!==window.siteVersion){updateShown=true;emit('update')}
 }catch{}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkVersion()})
setInterval(checkVersion,30*60*1000)
window.sitecheckDispatch=()=>{for(const command of rust('commands'))execute(command)}
DrawnUi.start({canvas:document.getElementById('canvas'),create:createDrawnUi,
 // Share pictures come from other sites, most without CORS headers: read them through SiteCheck's worker.
 resolveAsset:u=>/^https?:/i.test(u)&&location.protocol!=='file:'&&new URL(u).origin!==location.origin?'/fetch?url='+encodeURIComponent(u):undefined
})
.then(h=>{host=h;const b=document.getElementById('boot');b.classList.add('out');setTimeout(()=>b.remove(),300)})
.catch(e=>{document.querySelector('#boot span').textContent='Could not start DrawnUI SiteCheck.';document.querySelector('#boot i').remove();console.error(e)})
