const {chromium}=require('playwright')
const fs=require('fs'),http=require('http'),assert=require('assert')
// Check shipped HTML with scripts disabled so DrawnUI cannot mask missing prerendered content.
function checkGuide(text){
 const steps=['How to use SiteCheck','1. Enter your website URL','2. To start from saved URLs','3. Choose Inspect preview','4. Select URLs to include','5. Choose New scan','reopen saved results.']
 let pos=-1
 for(const step of steps){
  pos=text.indexOf(step,pos+1)
  assert(pos>=0,'Missing or misplaced usage instructions: '+step)
 }
}
async function checkSeo(browser,base){
 const page=await browser.newPage({javaScriptEnabled:false})
 try{
  await page.goto(base)
  const site=new URL(process.env.SITECHECK_URL||'https://sitecheck.drawnui.net/').href
  const image=new URL('og.jpg',site).href
  const title='DrawnUI SiteCheck · Sitemaps, Social Previews & Crawler Text'
  const description='Test your site in seconds: check Open Graph and X cards, see page text before JavaScript runs and download XML sitemaps for free in your browser.'
  const alt='DrawnUI SiteCheck showing sitemap results and social card preview'
  async function expectOne(selector,value,attribute){
   const node=page.locator(selector)
   assert.equal(await node.count(),1,selector+' must appear exactly once')
   const actual=attribute?await node.getAttribute(attribute):await node.textContent()
   assert.strictEqual(actual,value,selector+' mismatch: '+actual)
  }
  await expectOne('head title',title)
  await expectOne('h1','Sitemaps & Social Previews')
  await expectOne('head link[rel="canonical"]',site,'href')
  const main=await page.locator('main').textContent()
  checkGuide(main)
  assert(main.includes('Check Open Graph and X cards, see page text before JavaScript runs, and download XML sitemaps.'))
  assert.doesNotMatch(main,/Try demo|XML Sitemap Generator/i)
  const tags={
   description,'og:type':'website','og:site_name':'DrawnUI SiteCheck','og:url':site,
   'og:title':title,'og:description':description,'og:image':image,'og:image:alt':alt,
   'og:image:width':'1200','og:image:height':'630',
   'twitter:card':'summary_large_image','twitter:title':title,'twitter:description':description,
   'twitter:image':image,'twitter:image:alt':alt
  }
  for(const [key,value] of Object.entries(tags)){
   const attr=key.startsWith('og:')?'property':'name'
   await expectOne('head meta['+attr+'="'+key+'"]',value,'content')
  }
  for(const robots of await page.locator('meta[name="robots" i],meta[name="googlebot" i]').evaluateAll(nodes=>nodes.map(n=>n.content))){
   assert.doesNotMatch(robots,/\b(noindex|none)\b/i)
  }
  const jpg=fs.readFileSync('dist/og.jpg')
  assert.equal(jpg.readUInt16BE(0),0xffd8)
  let at=2,size
  while(at<jpg.length){const marker=jpg.readUInt16BE(at);if(marker>=0xffc0&&marker<=0xffc3){size=[jpg.readUInt16BE(at+7),jpg.readUInt16BE(at+5)];break}at+=2+jpg.readUInt16BE(at+2)}
  assert.deepEqual(size,[1200,630])
  const rules=fs.readFileSync('dist/robots.txt','utf8')
  assert(rules.includes('Sitemap: '+new URL('sitemap.xml',site).href))
  assert.doesNotMatch(rules,/^Disallow:[ \t]*\/(?:\*|\$)?[ \t]*$/im)
  const locations=await page.evaluate(xml=>{
   const doc=new DOMParser().parseFromString(xml,'application/xml')
   return Array.from(doc.querySelectorAll('urlset > url > loc'),el=>el.textContent)
  },fs.readFileSync('dist/sitemap.xml','utf8'))
  assert.deepEqual(locations,[site])
  console.log('Prerender, metadata, social cards, robots and sitemap OK')
 }finally{await page.close()}
}


const hits=[],times=[]
const server=http.createServer((req,res)=>{
 const u=req.url
 const path='dist'+(u==='/'?'/index.html':u)
 if(/^\/[\w.-]+$/.test(path.slice(4))&&!['/robots.txt','/sitemap.xml'].includes(u)&&fs.existsSync(path)){res.setHeader('Content-Type',({wasm:'application/wasm',js:'text/javascript',html:'text/html',css:'text/css',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',txt:'text/plain',ico:'image/x-icon',webmanifest:'application/manifest+json'})[path.split('.').pop()]);return res.end(fs.readFileSync(path))}
 if(u.startsWith('/version.json?')){res.setHeader('Content-Type','application/json');return res.end(fs.readFileSync('dist/version.json'))}
 if(u==='/photo.svg'){res.setHeader('Content-Type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="160"><rect width="300" height="160" fill="teal"/></svg>')}
 hits.push(u);times.push(Date.now())
 res.setHeader('Content-Type','text/html')
 if(u==='/robots.txt')return res.end('User-agent: *\nDisallow: /private')
 if(u==='/test')return res.end('<title>Wrong title</title><meta property="og:title" content="OG first &amp; foremost"><meta property="og:description" content="Hello friends"><meta property="og:image" content="photo.svg"><!--fixture--><h1>Page <em>one</em></h1><p>Good &amp; <b>useful</b>.</p><script>throw Error("unsafe")</script><style>hidden</style><span hidden>secret</span><span style="display:none">secret</span><a href="/abc">A</a><a href="/abc#x">dup</a><a href="/private">X</a><a href="/404">bad</a><a href="/noindex">noindex</a>')
 if(u==='/abc')return res.end('<meta name="twitter:title" content="Secondary card"><meta name="description" content="Fallback text"><canvas></canvas><script>console.log(1)</script>')
 if(u==='/noindex')return res.end('<meta name="robots" content="noindex"><p>Excluded body</p>')
 res.statusCode=404;res.end('missing')
})
server.listen(0,'127.0.0.1',async()=>{
 let browser
 try{
 browser=await chromium.launch({channel:'chrome',headless:true})
 const base='http://127.0.0.1:'+server.address().port
 await checkSeo(browser,base)
 const page=await browser.newPage({viewport:{width:1200,height:880},permissions:['clipboard-read','clipboard-write']})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(9000)
 const control=(name,role='button')=>page.getByRole(role,{name,exact:true}).first()
 const see=async(name,role)=>control(name,role).waitFor()
 async function tap(name,role){
  const target=control(name,role)
  await target.waitFor()
  const r=await target.boundingBox()
  assert(r.x>=-1&&r.x+r.width<=page.viewportSize().width+1,name+' clipped')
  await page.mouse.click(r.x+r.width/2,r.y+r.height/2)
 }
 async function type(name,value){
  await tap(name,'textbox')
  await page.waitForFunction(()=>document.activeElement.tagName==='TEXTAREA')
  await page.keyboard.insertText(value);await page.waitForTimeout(150)
 }
 await page.goto(require('url').pathToFileURL(require('path').resolve('SiteCheck.html')).href)
 assert.match(await page.title(),/^DrawnUI SiteCheck/);await see('Website URL','textbox')
 async function activate(name){
  await control(name).focus()
  await page.keyboard.press('Enter')
 }
 await page.waitForTimeout(1200);await activate('How it works')
 await see('Back')
 await see('How to use SiteCheck','heading')
 await page.keyboard.press('Escape')
 await see('Scan website')
 await page.route('https://sitecheck.drawnui.net/**',route=>route.abort())
 await page.goto(base)
 await see('Sitemaps & Social Previews','heading')
 for(const [width,height] of [[320,640],[390,844],[844,390],[768,1024],[1200,880]]){
 await page.setViewportSize({width,height})
 await page.waitForTimeout(1120)
 for(const [name,role] of [['Website URL','textbox'],['Scan website','button'],['Import URLs','button']]){
 const box=await control(name,role).boundingBox()
 assert(box&&box.x>=0&&box.x+box.width<=width+1&&box.height>=40,name+' at '+width)
 }
 }
 const h=await control('Sitemaps & Social Previews','heading').boundingBox()
 await page.mouse.dblclick(h.x+h.width/2,h.y+h.height/2)
 await page.keyboard.press('Control+c')
 await page.waitForFunction(async()=>/Sitemap|Social/i.test(await navigator.clipboard.readText()))
 console.log('Selectable heading OK')
 await tap('Import URLs')
 await type('URLs or sitemap XML','https://test.example/a?one=1&two=2\nhttps://test.example/a?one=1&two=2#p\nhttps://test.example/b')
 await tap('Generate sitemap')
 await see('2 of 2 URLs selected','heading')
 const row=await control('https://test.example/b','checkbox').boundingBox()
 await page.mouse.dblclick(row.x+116,row.y+row.height/2)
 await page.keyboard.press('Control+c')
 await page.waitForFunction(async()=>/test|example/i.test(await navigator.clipboard.readText()))
 console.log('Selectable URL OK')
 await tap('https://test.example/b','checkbox')
 await see('1 of 2 URLs selected','heading')
 // Exercise retained controls when filter matches same set, then replace and restore rows.
 await type('Filter URLs','test.example')
 await see('1 of 2 URLs selected','heading')
 await page.keyboard.insertText('/b')
 await control('https://test.example/a?one=1&two=2','checkbox').waitFor({state:'detached'})
 await see('https://test.example/b','checkbox')
 await page.keyboard.press('Control+a')
 await page.keyboard.press('Backspace')
 await see('https://test.example/a?one=1&two=2','checkbox')
 await see('1 of 2 URLs selected','heading')
 const download=page.waitForEvent('download')
 await tap('Download XML')
 const xml=fs.readFileSync(await (await download).path(),'utf8')
 assert(xml.includes('&amp;')&&!xml.includes('example/b'))
 await tap('New scan');await tap('Import URLs')
 await see('URLs or sitemap XML','textbox')
 await page.locator('#file').setInputFiles({name:'sitemap.xml',mimeType:'application/xml',buffer:Buffer.from(xml)})
 await page.waitForTimeout(1100)
 await tap('Generate sitemap');await see('1 of 1 URLs selected','heading')
 await tap('New scan');await see('Import URLs')
 await see('Website URL','textbox')
 await type('Website URL',base+'/test')
 await tap('Scan website')
 await see('Stop crawl')
 await page.getByText('OG first & foremost',{exact:true}).first().waitFor()
 assert(await control('Stop crawl').count())
 // Results fill in while the crawl runs; wait for its end.
 await control('Stop crawl').waitFor({state:'detached',timeout:60000})
 await see('2 of 2 URLs selected','heading')
 assert.deepEqual(hits,['/robots.txt','/test','/abc','/404','/noindex'])
 await activate('Crawler text for '+base+'/test')
 await see('Copy text')
 await tap('Copy text')
 await page.waitForFunction(async()=> (await navigator.clipboard.readText()).includes('Good & useful.'))
 const body=await page.evaluate(()=>navigator.clipboard.readText())
 assert(body.replaceAll('\r','').startsWith('Page one\nGood & useful.'))
 assert(!/secret|unsafe|hidden|Wrong title/.test(body))
 assert(!JSON.stringify(await page.evaluate(()=>localStorage)).includes('Good & useful.'))
 await tap('Back')
 await activate('Excluded pages (1)')
 await page.getByText('Robots · noindex',{exact:true}).first().waitFor()
 await tap('Back')
 await activate('Crawler text for '+base+'/abc')
 await page.getByText(/No readable body text/).first().waitFor()
 await tap('Back')
 await see('New scan')
 assert.equal(hits.length,5)
 assert(times.slice(1).every((t,i)=>t-times[i]>=1950))
 await tap('Social previews','checkbox')
 await page.waitForFunction(()=>!document.body.innerText.includes('Secondary card'))
 await tap('Social previews','checkbox')
 await page.getByText('Secondary card',{exact:true}).first().waitFor()
 await tap('New scan');await see('Website URL','textbox')
 await tap('History');await tap('Open sitemap')
 await see('2 of 2 URLs selected','heading')
 await activate('Crawler text for '+base+'/test')
 await tap('Fetch page');await see('Copy text');await tap('Back')
 await tap('New scan');await see('Website URL','textbox')
 await type('Website URL',base+'/test');await tap('Scan website');await tap('Stop crawl');await see('Website URL','textbox')
 await tap('Import URLs');await see('URLs or sitemap XML','textbox')
 await page.locator('#file').setInputFiles({name:'urls.txt',mimeType:'text/plain',buffer:Buffer.from(base+'/test\n'+base+'/abc\n'+base+'/private')})
 await page.waitForTimeout(1200);await tap('Generate sitemap');await tap('Check pages')
 await page.getByText('Checks complete',{exact:true}).first().waitFor()
 assert(!hits.includes('/private'))
 await tap('New scan')
 await type('Website URL',base+'/noindex')
 await tap('Scan website')
 await tap('Excluded pages (1)')
 await page.getByText('Excluded body',{exact:true}).first().waitFor()
 await tap('Back')
 await tap('New scan')
 await type('Website URL',base+'/')
 await tap('Scan website')
 await activate('Excluded pages (1)')
 await tap('Copy text')
 await page.waitForFunction(async()=> (await navigator.clipboard.readText()).includes('Sitemaps & Social Previews'))
 checkGuide(await page.evaluate(()=>navigator.clipboard.readText()))
 await page.mouse.move(620,620)
 await page.mouse.wheel(0,1400)
 await page.waitForTimeout(1200)
 checkGuide(await page.locator('body').ariaSnapshot())
 assert.deepEqual(errors,[])
 console.log('All browser checks passed')
 }catch(e){
 console.error(e)
 const page=browser?.contexts()[0]?.pages()[0]
 if(page){console.log((await page.locator('body').ariaSnapshot()).slice(0,1200));await page.screenshot({path:'failure.png'})}
 process.exitCode=1
 }finally{await browser?.close();server.close()}
})
