// Keep social metadata separate from exported sitemap fields.
let cards=new Map(),mainURL='',offset=0,recordId=0
const pageSize=40
function element(tag,cls,text){
 const el=document.createElement(tag)
 el.className=cls
 if(text)el.textContent=text
 return el
}
function extract(doc,base){
 const tags=new Map()
 for(const el of doc.querySelectorAll('meta[content]')){
  const value=el.content.trim().replace(/\s+/g,' ').slice(0,2048)
  for(const key of [el.getAttribute('property'),el.name]){
   const name=key?.trim().toLowerCase()
   if(name&&value&&!tags.has(name))tags.set(name,value)
  }
 }
 const used=new Set()
 function pick(keys,image=false){
  for(const key of keys){
   let value=tags.get(key)
   if(!value)continue
   if(image){try{value=normalize(value,base).href}catch{continue}}
   used.add(key.startsWith('og:')?'Open Graph':key.startsWith('twitter:')?'X / Twitter':'HTML')
   return value
  }
  return ''
 }
 const title=pick(['og:title','twitter:title'])||doc.querySelector('title')?.textContent.trim().slice(0,300)||''
 const description=pick(['og:description','twitter:description','description'])
 const image=pick(['og:image','og:image:url','og:image:secure_url','twitter:image','twitter:image:src'],true)
 const alt=tags.get('og:image:alt')||tags.get('twitter:image:alt')||''
 const site=tags.get('og:site_name')||''
 const source=['Open Graph','X / Twitter'].filter(name=>used.has(name)).join(' + ')||'No social tags'
 return {title,description,image,alt,site,source}
}
function socialCard(url,data,hero=false){
 const card=element('div','social'+(hero?' featured':''))
 const visual=element('div','visual')
 const copy=element('div','copy')
 const domain=new URL(url).host
 const placeholder=msg=>{visual.replaceChildren(element('span','',msg))}
 if(data?.demo){
  visual.classList.add('sample','sample'+data.demo)
  visual.append(element('span','','Studio.'))
 }else if(data?.image){
  const img=new Image()
  img.loading=hero?'eager':'lazy';img.decoding='async';img.referrerPolicy='no-referrer'
  img.alt=data.alt||'';img.onerror=()=>placeholder('Image unavailable')
  try{img.src=normalize(data.image).href;visual.append(img)}catch{placeholder('Invalid image')}
 }else placeholder(data?.error?'Unavailable':data?'No image':'Checking…')
 const meta=element('div','byline')
 meta.append(element('span','',data?.site||domain),element('span','badge',data?.source||(data?.error?'Not checked':'Loading')))
 copy.append(meta,element('strong','',data?.title||(!data?domain:data.error||'Missing title')))
 if(data&&!data.error)copy.append(element('p','',data.description||'Missing description'))
 if(hero)copy.append(element('small','',url))
 if(data&&!data.error){
  card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label','Inspect social preview for '+url)
  card.onclick=()=>{
   const add=dialog('Social preview')
   if(data.image){
    const picture=add('img','');picture.referrerPolicy='no-referrer';picture.alt=data.alt||'Social image';picture.src=normalize(data.image).href
   }
   add('h3',data.title||'Missing title');add('p',data.description||'Missing description')
   add('p',data.source+' · '+url)
   if(!data.demo)add('p',data.image||'No social image specified')
  }
  card.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();card.click()}}
 }
 card.append(visual,copy)
 return card
}
function feature(url){
 mainURL=url
 $('feature').hidden=!url
 $('feature').replaceChildren(...(url?[socialCard(url,cards.get(url),true)]:[]))
}
function rememberCard(url,doc,base){
 cards.set(url,extract(doc,base))
 if(url===mainURL)feature(url)
}
function renderSocial(){
 const off=!$('socialOn').checked
 $('list').classList.toggle('compact',off)
 for(const row of $('list').children){
  const url=pages[row.dataset.idx][0],data=cards.get(url)
  row.querySelector('.social')?.remove()
  if(!off&&data)row.append(socialCard(url,data))
 }
 const missing=pages.some(([url])=>!cards.has(url)||cards.get(url).error)
 $('inspect').hidden=!missing&&!scanning
 $('inspect').textContent=scanning?'Stop checks':'Check social previews'
 $('pager').hidden=shown.length<=pageSize
 $('previous').disabled=offset===0
 $('next').disabled=offset+pageSize>=shown.length
 $('range').textContent=(offset+1)+'–'+Math.min(offset+pageSize,shown.length)+' of '+shown.length
}
let scanning=false
$('socialOn').onchange=renderSocial
$('previous').onclick=()=>{offset-=pageSize;render()}
$('next').onclick=()=>{offset+=pageSize;render()}
// Imported files remain offline until user explicitly requests page checks.
$('inspect').onclick=async()=>{
 if(scanning){controller.abort();return}
 if(busy)return
 const pending=pages.map(([url])=>url).filter(url=>!cards.has(url)||cards.get(url).error)
 if(!pending.length)return
 scanning=busy=true;controller=new AbortController()
 const signal=controller.signal
 $('restart').disabled=true;$('socialOn').checked=true
 const origin=new URL(pending[0]).origin
 if(!mainURL)feature(pending[0])
 const report=msg=>{$('checks').textContent=msg}
 let done=0,failed=0
 try{
  renderSocial();report('Checking robots.txt…')
  const robots=await request(origin+'/robots.txt',signal)
  if(!robots.ok&&![404,410].includes(robots.status))throw Error('Cannot verify robots.txt.')
  const rules=policy(robots.ok?await read(robots):'')
  if(rules.delay>300000)throw Error('Crawl delay exceeds five minutes.')
  for(const url of pending){
   signal.throwIfAborted()
   report('Checking '+(done+1)+' of '+pending.length+'…')
   const target=normalize(url)
   if(target.origin!==origin||!rules.allowed(target))cards.set(url,{error:'Excluded by crawl rules'})
   else{
    await wait(Math.max(rules.delay,+$('delay').value),signal)
    let r
    try{
     r=await request(url,signal)
     if(!r.ok||!/(text\/html|application\/xhtml\+xml)/i.test(r.headers.get('content-type')))throw Error('HTML unavailable · HTTP '+r.status)
     const t=document.createElement('template');t.innerHTML=await read(r)
     let base=url
     try{base=new URL(t.content.querySelector('base[href]')?.getAttribute('href')||url,url).href}catch{}
     cards.set(url,extract(t.content,base))
    }catch(e){
     if(signal.aborted||e.message.includes('requested a pause'))throw e
     cards.set(url,{error:e instanceof TypeError?'Blocked or unreachable':e.message})
    }
   }
   done++;if(cards.get(url).error)failed++
   if(url===mainURL)feature(url)
   if(shown.slice(offset,offset+pageSize).some(i=>pages[i][0]===url))renderSocial()
  }
  report(done+' checked · '+failed+' unavailable')
 }catch(e){
  const msg=signal.aborted?'Checks stopped':e instanceof TypeError?'Cannot read site. Check CORS permissions.':e.message
  report(msg)
  if(!cards.has(mainURL))feature('')
 }finally{
  scanning=busy=false;controller=null;$('restart').disabled=false;renderSocial()
  if(done)remember()
 }
}
function sample(){
 const titles=['Objects for everyday living','Our story','Furniture collection','Chairs','Tables','Studio journal','Inside our workshop','Visit our showroom']
 const descriptions=['A collection of furniture and objects made from natural materials.','Meet designers behind Studio.','Explore handcrafted furniture for every room.','Seating in oak, ash and walnut.','Dining tables and desks made to order.','Notes on materials, craft and design.','See how each piece takes shape.','Opening hours and directions.']
 const rows=['','about','products','products/chairs','products/tables','journal','journal/studio-tour','contact'].map(p=>['https://studio.example/'+p,''])
 rows.forEach(([url],i)=>cards.set(url,{title:titles[i],description:descriptions[i],site:'Studio',source:i===2?'X / Twitter':'Open Graph',demo:1+i%3}))
 feature(rows[0][0]);finish(rows,false)
}
