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
 const r=await fetch(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])})
 if(r.status===429||r.status===503)throw Error('Site requested a pause (HTTP '+r.status+'). Try again later.')
 return r
}
async function read(r){
 const reader=r.body.getReader(),decoder=new TextDecoder();let out='',size=0
 while(true){
 const {done,value}=await reader.read();if(done)return out+decoder.decode()
 size+=value.length;if(size>5000000){await reader.cancel();throw Error('Response exceeds 5 MB.')}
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
 const directives=[r.headers.get('x-robots-tag'),...Array.from(doc.querySelectorAll('meta[name="robots" i]'),m=>m.content)].join(',').toLowerCase().split(/[\s,]+/)
 let base=url
 try{base=new URL(doc.querySelector('base[href]')?.getAttribute('href')??'',url).href}catch{}
 const meta=extract(doc,base);cards.set(url,meta);if(level===0)emit('main',url,meta)
 const canonical=doc.querySelector('link[rel~="canonical" i]')?.getAttribute('href')
 let duplicate=false
 try{duplicate=!!canonical&&normalize(canonical,base,keep).href!==url}catch{}
 if(!duplicate&&!directives.some(x=>['none','noindex'].includes(x)))rows.push([url,modified?date(r.headers.get('last-modified')):''])
 else skipped++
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
 if(!pages.length)throw Error(issues[0]||'No indexable pages found.')
 activeRecord={time:Date.now(),pages,issues,cards:[...cards],mainURL:cards.keys().next().value||''}
 emit('results',activeRecord);save(activeRecord)
}
async function inspect(urls,delay,signal){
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
 data=extract(t.content,base)
 }catch(e){
 if(signal.aborted||e.message.includes('requested a pause'))throw e
 data={error:e instanceof TypeError?'Blocked or unreachable':e.message}
 }
 }
 cards.set(url,data)
 emit('card',url,data,++checked+' of '+urls.length+' checked')
 }
}
async function execute([action,arg,...options]){
 try{
 switch(action){
 case 'file':picker.click();return
 case 'stop':controller?.abort();return
 case 'download':{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([arg],{type:options[0]==='xml'?'application/xml':'text/plain'}))
 a.download='sitemap.'+options[0];a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);return
 }
 case 'history':return emit('history',historyData().map(r=>[new URL(r.pages[0][0]).host,r.pages.length,new Date(r.time).toLocaleString()]))
 case 'clear':localStorage.removeItem(historyKey);localStorage.removeItem(legacyKey);return emit('history',[])
 case 'restore':
 activeRecord=historyData()[arg]
 if(!activeRecord)throw Error('History item no longer available.')
 cards=new Map(activeRecord.cards||[]);return emit('results',activeRecord)
 case 'inspect':{
 controller=new AbortController()
 let status='Checks complete'
 try{await inspect(arg,options[0],controller.signal)}
 catch(e){status=controller.signal.aborted?'Stopped':e instanceof TypeError?'Check URL and CORS permissions.':e.message}
 controller=null
 if(activeRecord){activeRecord.cards=[...cards];activeRecord.mainURL=cards.keys().next().value||'';save(activeRecord)}
 return emit('checked',status)
 }
 case 'import':
 case 'crawl':{
 rust('reset');cards.clear();issues=[]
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
 }catch(e){emit('error',e instanceof TypeError?'Cannot read site. Check URL and CORS permissions or import URLs.':e.message)}
}
window.sitecheckDispatch=()=>{for(const command of rust('commands'))execute(command)}
DrawnUi.start({canvas:document.getElementById('canvas'),create:createDrawnUi,
 // WebKit can lose WebGL canvas contents after viewport changes.
 configure(module){
  if(navigator.vendor==='Apple Computer, Inc.' || /iPhone|iPad|iPod/.test(navigator.userAgent)){
   module._sitecheck_cpu_presentation()
  }
 }
})
.then(h=>{host=h;const b=document.getElementById('boot');b.classList.add('out');setTimeout(()=>b.remove(),300)})
.catch(e=>{document.querySelector('#boot span').textContent='Could not start DrawnUI SiteCheck.';document.querySelector('#boot i').remove();console.error(e)})
