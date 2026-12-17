const {chromium}=require('playwright')
const fs=require('fs'),http=require('http'),assert=require('assert')
const hits=[],times=[]
const server=http.createServer((req,res)=>{
 const u=req.url
 const path='dist'+(u==='/'?'/index.html':u)
 if(/^\/[\w.-]+$/.test(path.slice(4))&&!['/robots.txt','/sitemap.xml'].includes(u)&&fs.existsSync(path)){res.setHeader('Content-Type',({wasm:'application/wasm',js:'text/javascript',html:'text/html',css:'text/css',svg:'image/svg+xml',png:'image/png',txt:'text/plain'})[path.split('.').pop()]);return res.end(fs.readFileSync(path))}
 if(u==='/photo.svg'){res.setHeader('Content-Type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="160"><rect width="300" height="160" fill="teal"/></svg>')}
 hits.push(u);times.push(Date.now())
 res.setHeader('Content-Type','text/html')
 if(u==='/robots.txt')return res.end('User-agent: *\nDisallow: /private')
 if(u==='/test')return res.end('<title>Wrong title</title><meta property="og:title" content="OG first &amp; foremost"><meta property="og:description" content="Hello friends"><meta property="og:image" content="photo.svg"><a href="/abc">A</a><a href="/abc#x">dup</a><a href="/private">X</a><a href="/404">bad</a><a href="/noindex">noindex</a>')
 if(u==='/abc')return res.end('<meta name="twitter:title" content="Secondary card"><meta name="description" content="Fallback text">')
 if(u==='/noindex')return res.end('<meta name="robots" content="noindex">')
 res.statusCode=404;res.end('missing')
})
server.listen(0,'127.0.0.1',async()=>{
 let browser
 try{
 browser=await chromium.launch({channel:'chrome',headless:true})
 const base='http://127.0.0.1:'+server.address().port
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
 await control('Try demo').focus()
 await page.keyboard.press('Enter')
 await see('8 of 8 URLs selected','heading')
 await tap('Preview')
 await see('sitemap.xml','heading')
 await page.keyboard.press('Escape')
 await see('Start over')
 console.log('Standalone keyboard demo OK')
 await page.goto(base)
 await see('XML Sitemap Generator','heading')
 for(const [width,height] of [[320,640],[390,844],[844,390],[768,1024],[1200,880]]){
 await page.setViewportSize({width,height})
 await page.waitForTimeout(1120)
 for(const [name,role] of [['Website URL','textbox'],['Generate sitemap','button'],['Import URLs','button']]){
 const box=await control(name,role).boundingBox()
 assert(box&&box.x>=0&&box.x+box.width<=width+1&&box.height>=40,name+' at '+width)
 }
 }
 const h=await control('XML Sitemap Generator','heading').boundingBox()
 await page.mouse.dblclick(h.x+h.width/2,h.y+h.height/2)
 await page.keyboard.press('Control+c')
 await page.waitForFunction(async()=>/Sitemap/i.test(await navigator.clipboard.readText()))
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
 const download=page.waitForEvent('download')
 await tap('Download XML')
 const xml=fs.readFileSync(await (await download).path(),'utf8')
 assert(xml.includes('&amp;')&&!xml.includes('example/b'))
 await tap('Start over')
 await see('URLs or sitemap XML','textbox')
 await page.locator('#file').setInputFiles({name:'sitemap.xml',mimeType:'application/xml',buffer:Buffer.from(xml)})
 await page.waitForTimeout(1100)
 await tap('Generate sitemap');await see('1 of 1 URLs selected','heading')
 await tap('Start over');await see('Import URLs')
 await tap('Crawl website')
 await type('Website URL',base+'/test')
 await tap('Generate sitemap')
 await see('Stop crawl')
 await page.getByText('OG first & foremost',{exact:true}).first().waitFor()
 assert(await control('Stop crawl').count())
 await see('2 of 2 URLs selected','heading')
 assert.deepEqual(hits,['/robots.txt','/test','/abc','/404','/noindex'])
 assert(times.slice(1).every((t,i)=>t-times[i]>=1950))
 await tap('Social previews','checkbox')
 await page.waitForFunction(()=>!document.body.innerText.includes('Secondary card'))
 await tap('Social previews','checkbox')
 await page.getByText('Secondary card',{exact:true}).first().waitFor()
 await tap('Start over');await see('Website URL','textbox')
 await tap('History');await tap('Open sitemap')
 await see('2 of 2 URLs selected','heading')
 await tap('Start over');await see('Website URL','textbox')
 await tap('Generate sitemap');await tap('Stop crawl');await see('Website URL','textbox')
 await tap('Import URLs');await see('URLs or sitemap XML','textbox')
 await page.locator('#file').setInputFiles({name:'urls.txt',mimeType:'text/plain',buffer:Buffer.from(base+'/test\n'+base+'/abc\n'+base+'/private')})
 await page.waitForTimeout(1200);await tap('Generate sitemap');await tap('Check social previews')
 await page.getByText('Checks complete',{exact:true}).first().waitFor()
 assert(!hits.includes('/private'))
 assert.deepEqual(errors,[])
 console.log('All browser checks passed')
 }catch(e){
 console.error(e)
 const page=browser?.contexts()[0]?.pages()[0]
 if(page){console.log((await page.locator('body').ariaSnapshot()).slice(0,1200));await page.screenshot({path:'failure.png'})}
 process.exitCode=1
 }finally{await browser?.close();server.close()}
})
