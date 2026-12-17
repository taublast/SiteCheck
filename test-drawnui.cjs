// DrawnUI SEO Pre-render notes on fixture pages: node test-drawnui.cjs (needs playwright).
const {chromium}=require('playwright'),fs=require('fs'),assert=require('assert')
const src=fs.readFileSync(__dirname+'/web/app.js','utf8')
const fn=src.slice(src.indexOf('function drawnChecks'),src.indexOf('function report('))
;(async()=>{
 const browser=await chromium.launch()
 try{
  const page=await browser.newPage()
  const [good,folder,wrongBase,bad]=await page.evaluate(fn=>{
   const drawn=new Map();let drawnFolder
   eval(fn.replace('function drawnChecks','globalThis.check=function'))
   const doc=h=>{const t=document.createElement('template');t.innerHTML=h;return t.content}
   const route=(base,title='pong')=>`<head><base href="${base}"><meta name="generator" content="drawnui prerender"><meta name="dui-route" content="pong"><script type="application/json" id="dui-pages">{"pong":"rust-pong"}</script><title>T</title></head><body><div id="dui-static"><main><h1>${title}</h1></main><nav><a href="./">Home</a><a href="rust-pong/">Pong</a></nav></div></body>`
   const good=check(doc(route('../')),'https://e.com/app/rust-pong/','https://e.com/app/'),folder=drawnFolder
   drawn.clear()
   const wrong=check(doc(route('/','other')),'https://e.com/app/rust-pong/','https://e.com/')
   const bad=check(doc('<head><meta name="generator" content="drawnui prerender"><title>A</title><title>B</title><link rel="canonical" href="https://e.com/app/"></head><body><div id="dui-static"><main></main><nav></nav></div></body>'),'https://e.com/app/x/','https://e.com/app/x/')
   return [good,folder,wrong,bad]
  },fn)
  assert.deepStrictEqual(good,['DrawnUI · main text 4 characters, navigation 8'])
  assert.strictEqual(folder,'https://e.com/app/','app folder comes from the route, not the base')
  assert(wrongBase.some(n=>n.includes('links outside the app folder: https://e.com/, https://e.com/rust-pong/')),wrongBase.join('\n'))
  for(const note of ['duplicate head tags: title ×2','is not this page','no text of its own','without dui-route'])assert(bad.some(n=>n.includes(note)),note+'\n'+bad.join('\n'))
  console.log('DrawnUI pre-render notes OK')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)})
