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
