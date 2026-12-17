'use strict'
const $=id=>document.getElementById(id)
const icons={
history:'M3 5v5h5 M3 10a9 9 0 1 1 1 7 M12 7v5l3 2',
help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 3q-1 .4-1 2 M12 17h.01',
globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M2 12h20 M12 2q-8 10 0 20 8-10 0-20',
upload:'M4 15v5h16v-5 M12 15V3m-5 5 5-5 5 5',
download:'M4 15v5h16v-5 M12 3v12m-5-5 5 5 5-5',
link:'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2 M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
arrow:'M3 12h17m-7-7 7 7-7 7',down:'M6 9l6 6 6-6',
sliders:'M3 7h4m4 0h10M3 17h10m4 0h4 M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
play:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M10 8v8l6-4z',
lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2',
user:'M5 21v-2a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v2M16 6a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
check:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M8 12l3 3 5-6',
again:'M4 5v5h5 M4 10a8 8 0 1 1 1 7'}
for(const el of document.querySelectorAll('i')) el.outerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[el.dataset.icon]+'"/></svg>'
let host,importing=false,busy=false,controller,pages=[],selected=new Set(),shown=[],issues=[],hot=0
const fail=msg=>{ $('error').textContent=msg;$('error').hidden=!msg }
const ready=DrawnUi.start({canvas:$('canvas'),create:createDrawnUi}).then(h=>{
 host=h;$('go').disabled=false
}).catch(e=>{fail('WASM failed to start. Serve this folder over HTTP and reload.');console.error(e)})
function rust(...args){
 const m=host.module,bytes=new TextEncoder().encode(JSON.stringify(args)),p=m._dui_alloc(bytes.length)
 try{m.HEAPU8.set(bytes,p);return JSON.parse(m.UTF8ToString(m._atlas_call(p,bytes.length)))}
 finally{m._dui_free(p,bytes.length)}
}
function draw(i=0){if(host){hot=i;rust('draw',i,busy);host.requestFrame()}}
$('canvas').onpointermove=e=>{
 const r=e.target.getBoundingClientRect(),z=Math.min(r.width/460,r.height/190)
 const x=(e.clientX-r.left-r.width/2)/z,y=(e.clientY-r.top-r.height/2)/z
 const index=[0,-126,0,126].findIndex((v,i)=>Math.abs(x-v)<45&&Math.abs(y-(i?48:-53))<35)+1
 if(index!==hot)draw(index)
}
$('canvas').onpointerleave=()=>draw()
function mode(value){
 importing=value;fail('')
 $('importTab').setAttribute('aria-pressed',value);$('crawlTab').setAttribute('aria-pressed',!value)
 $('paste').hidden=!value;$('address').hidden=$('settings').hidden=value
 $('advanced').hidden=value||$('settings').getAttribute('aria-expanded')==='false'
 for(const el of $('advanced').querySelectorAll('input,select'))el.disabled=value
}
$('crawlTab').onclick=()=>mode(false);$('importTab').onclick=()=>mode(true)
$('settings').onclick=()=>{$('advanced').hidden=!$('advanced').hidden;$('settings').setAttribute('aria-expanded',!$('advanced').hidden)}
$('file').onchange=async e=>{
 const f=e.target.files[0];if(!f)return
 if(f.size>10000000)return fail('Choose file under 10 MB.')
 $('urls').value=await f.text();e.target.value=''
}
function dialog(title){
 $('title').textContent=title;$('content').replaceChildren();$('modal').showModal()
 return (tag,text,action)=>{const item=document.createElement(tag);item.textContent=text;if(action)item.onclick=action;$('content').append(item);return item}
}
$('closeBtn').onclick=()=>$('modal').close()
$('help').onclick=()=>{
 const add=dialog('How it works')
 add('p','1. Enter your website URL. Maplet checks robots.txt, then follows same-origin HTML links one request at a time. Use final URLs. Redirects and JavaScript-rendered links are skipped.')
 add('p','2. If browser access is blocked, host Maplet on your site or import URLs from TXT or sitemap XML. Delays control request speed. Cross-origin reads still require CORS permission.')
 add('p','3. Review pages and download sitemap.xml. Place it at your site root and submit its URL to your search console.')
 add('p','Social previews use Open Graph and X / Twitter tags, then HTML title and description. Select any card for details. Imported lists stay offline until you choose Check social previews. Images may load from external hosts, including when reopening history.')
 add('p','Only crawl sites you have permission to scan. Requests omit credentials. Recent results stay in local browser storage until cleared or evicted.')
}
function historyData(){try{return JSON.parse(localStorage.getItem('maplet-v1'))||[]}catch{return []}}
function remember(){
 try{recordId ||= Date.now();let items=historyData().filter(item=>item.time!==recordId);items.unshift({time:recordId,pages,issues,cards:[...cards],mainURL});items=items.slice(0,5)
 while(items.length){try{localStorage.setItem('maplet-v1',JSON.stringify(items));return}catch{items.pop()}}}catch{}
 $('note').textContent+=' History storage unavailable.'
}
$('historyBtn').onclick=()=>{
 const add=dialog('Recent sitemaps'),items=historyData()
 if(!items.length)return add('p','No saved sitemaps in this browser yet.')
 items.forEach(item=>add('button',new URL(item.pages[0][0]).host+' · '+item.pages.length+' URLs · '+new Date(item.time).toLocaleString(),async()=>{
 if(busy)return
 await ready;$('modal').close();reset();issues=item.issues;recordId=item.time;cards=new Map(item.cards||[]);feature(item.mainURL||"");finish(item.pages,false)
 }).disabled=busy)
 add('button','Clear history',()=>{localStorage.removeItem('maplet-v1');$('modal').close()})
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
function screen(id){
 for(const key of ['start','progress','result'])$(key).hidden=key!==id
 document.body.classList.toggle('active',id!=='start')
}
function reset(){cards.clear();recordId=offset=0;feature('');$('checks').textContent='';$('socialOn').checked=true;rust('reset');pages=[];issues=[];selected.clear();fail('');$('search').value='';screen('start');draw()}
$('restart').onclick=reset
function finish(rows,save=true){
 pages=rust('pages',rows)
 if(!pages.length)throw Error(issues[0]||'No indexable HTML pages found.')
 selected=new Set(pages.map((_,i)=>i))
 screen('result');$('note').textContent=issues.join(' · ')
 render();draw();if(save)remember()
}
function sync(){
 $('count').textContent=selected.size+' of '+pages.length+' URLs selected'
 $('toggle').textContent=shown.every(i=>selected.has(i))?'Deselect shown':'Select shown'
 $('toggle').disabled=!shown.length
 $('download').disabled=$('preview').disabled=!selected.size
}
function render(){
 const q=$('search').value.toLowerCase(),list=$('list');shown=[];list.replaceChildren()
 pages.forEach(([url],i)=>{
 if(!url.toLowerCase().includes(q))return
 shown.push(i);if(shown.length<=offset||shown.length>offset+pageSize)return;const l=document.createElement('label'),box=document.createElement('input')
 box.type='checkbox';box.checked=selected.has(i)
 box.onchange=()=>{box.checked?selected.add(i):selected.delete(i);sync()}
 l.append(box,url);const row=element('div','entry');row.dataset.idx=i;row.append(l);list.append(row)
 })
 if(!shown.length)list.textContent='No matching URLs'
 sync();renderSocial();list.scrollTop=0
}
$('search').oninput=()=>{offset=0;render()}
$('toggle').onclick=()=>{const remove=shown.every(i=>selected.has(i));shown.forEach(i=>remove?selected.delete(i):selected.add(i));render()}
$('format').onchange=()=>$('download').lastChild.textContent='Download '+$('format').value.toUpperCase()
function output(){rust('select',[...selected]);return rust('export',$('format').value)}
$('preview').onclick=()=>dialog('sitemap.'+$('format').value)('pre',output())
$('download').onclick=()=>{
 const a=document.createElement('a'),ext=$('format').value
 a.href=URL.createObjectURL(new Blob([output()],{type:ext==='xml'?'application/xml':'text/plain'}))
 a.download='sitemap.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('demo').onclick=async()=>{await ready;if(!host)return;reset();issues=['Sample data · No website requests sent'];sample()}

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
async function crawl(seed,signal){
 const max=+$('limit').value,depth=+$('depth').value,keep=$('query').checked
 const root=normalize(seed,undefined,keep)
 feature(root.href);$('status').textContent='Checking robots.txt';$('current').textContent=root.origin
 const robots=await request(root.origin+'/robots.txt',signal)
 if(!robots.ok&&![404,410].includes(robots.status))throw Error('Cannot verify robots.txt (HTTP '+robots.status+'). Try Import URLs.')
 const rules=policy(robots.ok?await read(robots):'')
 if(!rules.allowed(root))throw Error('robots.txt disallows this starting page.')
 if(rules.delay>300000)throw Error('Requested crawl delay exceeds five minutes. Crawl stopped.')
 const pause=Math.max(rules.delay,+$('delay').value)
 let pending=rust('queue',[root.href],0,max),checked=0,skipped=0,blocked=0
 const rows=[]
 try{
 while(pending){
 signal.throwIfAborted()
 const [url,level]=rust('next');pending--
 $('status').textContent=checked+' checked · '+rows.length+' included · '+(pending+1)+' pending'
 $('current').textContent=url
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
 rememberCard(url,doc,base)
 const canonical=doc.querySelector('link[rel~="canonical" i]')?.getAttribute('href')
 let duplicate=false
 try{duplicate=!!canonical&&normalize(canonical,base,keep).href!==url}catch{}
 if(!duplicate&&!directives.some(x=>['none','noindex'].includes(x)))rows.push([url,$('modified').checked?date(r.headers.get('last-modified')):''])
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
$('stop').onclick=()=>controller?.abort()
$('form').onsubmit=async e=>{
 e.preventDefault();if(!host||busy)return
 reset()
 try{
 if(importing)return finish(parse($('urls').value))
 const raw=$('url').value.trim()
 if(!raw)throw Error('Enter website URL to start.')
 if(/^[a-z]+:\/\//i.test(raw)&&!/^https?:/i.test(raw))throw Error('Use HTTP or HTTPS.')
 const root=normalize(/^https?:\/\//i.test(raw)?raw:'https://'+raw)
 busy=true;controller=new AbortController();screen('progress');draw()
 const rows=await crawl(root.href,controller.signal)
 if(!rows.length&&controller.signal.aborted){feature('');return screen('start')}
 finish(rows)
 }catch(err){
 screen('start')
 if(!controller?.signal.aborted)fail(err instanceof TypeError&&!importing?'Cannot read site. Check URL, redirects and CORS permissions for website and robots.txt, or use Import URLs.':err.message)
 }finally{busy=false;controller=null;draw()}
}

