const {chromium}=require('playwright')
const fs=require('fs'),http=require('http'),assert=require('assert')
const hits=[],times=[]
const server=http.createServer((req,res)=>{
 const u=req.url
 const path='dist'+(u==='/'?'/index.html':u)
 if(/^\/[\w.-]+$/.test(path.slice(4))&&fs.existsSync(path)){res.setHeader('Content-Type',({wasm:'application/wasm',js:'text/javascript',html:'text/html',css:'text/css',svg:'image/svg+xml'})[path.split('.').pop()]);return res.end(fs.readFileSync(path))}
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
 const page=await browser.newPage({viewport:{width:1280,height:820}})
 page.setDefaultTimeout(8000)
 page.on('pageerror',e=>console.log('ERROR',e.message));page.on('console',e=>console.log(e.text().slice(0,200)))
 const base='http://127.0.0.1:'+server.address().port
 const offline=await browser.newPage()
 offline.on('console',m=>console.log(m.text().slice(0,250)));offline.on('pageerror',e=>console.log(e.message))
 await offline.goto(require('url').pathToFileURL(require('path').resolve('Maplet.html')).href)
 await offline.focus('#url')
 assert(await offline.locator('#url').evaluate(el=>el.value==='' && el.selectionStart===0 && getComputedStyle(el).borderRadius==='0px'))
 await offline.keyboard.type('https://gyp.test/')
 assert(await offline.locator('#url').evaluate(el=>el.clientHeight===el.parentElement.clientHeight && el.scrollHeight<=el.clientHeight))
 await offline.click('#demo',{timeout:5000});await offline.screenshot({path:'cards.png'});await offline.click('#preview',{timeout:5000})
 assert((await offline.textContent('pre')).includes('studio.example'))
 await offline.close();console.log('Offline OK')
 await page.goto(base)
 await page.waitForTimeout(900)
 await page.screenshot({path:'s.png'})
 await page.setViewportSize({width:390,height:844});await page.waitForTimeout(200);await page.screenshot({path:'m.png'})
 const click=id=>page.click('#'+id)
 await click('demo');await click('preview');assert((await page.textContent('pre')).includes('studio.example'));await click('closeBtn');await click('restart')
 await click('importTab');await page.fill('#urls','https://test.example/a?one=1&two=2\nhttps://test.example/a?one=1&two=2#p\nhttps://test.example/b');await click('go')
 assert((await page.textContent('#count')).startsWith('2 of 2'))
 await page.click('#list .entry:last-child label');await click('preview')
 const xml=await page.textContent('pre');assert(xml.includes('&amp;')&&!xml.includes('example/b'))
 await click('closeBtn');const download=page.waitForEvent('download');await click('download');assert.equal(fs.readFileSync(await (await download).path(),'utf8'),xml)
 await click('restart');await page.fill('#urls',xml);await click('go');await click('restart')
 await click('crawlTab');await click('settings');await page.selectOption('#delay','1000');await page.fill('#url',base+'/test');await click('go')
 await page.waitForSelector('#feature img')
 assert(await page.isVisible('#progress'))
 assert.equal(await page.textContent('#feature strong'),'OG first & foremost')
 await page.waitForSelector('#result:visible')
 assert.equal(await page.textContent('#list .entry:last-child strong'),'Secondary card')
 await page.screenshot({path:'cards-mobile.png',fullPage:true})
 await click('socialOn');assert.equal(await page.locator('#list .social').count(),0)
 await click('socialOn');await page.click('#list .entry:last-child .social');assert((await page.textContent('#content')).includes('Fallback text'));await click('closeBtn')
 console.log(hits,times.map(t=>t-times[0]),await page.textContent('#note'));assert.deepEqual(hits,['/robots.txt','/test','/abc','/404','/noindex']);assert(times.slice(1).every((t,i)=>t-times[i]>=980));assert((await page.textContent('#count')).startsWith('2 of 2'))
 await click('restart');await click('historyBtn');await page.click('#content button:first-child');await click('restart');await click('go');await click('stop');await page.waitForSelector('#start:visible')
 await click('importTab');await page.fill('#urls',base+'/test\n'+base+'/abc\n'+base+'/private');await click('go')
 await click('inspect');await page.waitForSelector('#checks:text("3 checked")');assert.equal(await page.locator('#list .social').count(),3)
 assert(!hits.includes('/private'));assert.equal(await page.textContent('#feature strong'),'OG first & foremost')
 await click('restart');await click('historyBtn');await page.click('#content button:first-child')
 assert.equal(await page.textContent('#list .entry:nth-child(2) strong'),'Secondary card')
 console.log('OK')
 }catch(e){console.error(e);process.exitCode=1}finally{await browser?.close();server.close()}
})






