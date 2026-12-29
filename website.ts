import fs from 'node:fs'
import path from 'node:path'
import type {Plugin} from 'vite'

/** What search engines, link previews and slow connections see before the app starts. The words are in website.json. */
const site=JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname,'website.json'),'utf8')) as {name:string;url:string;code:string;title:string;description:string;category:string;intro:string;points:string[]}
const safe=(text:string)=>text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')
// The introduction only appears when the app takes a moment to load.
export const introStyle='.intro{max-width:34rem;margin:18vh auto 0;padding:0 1.5rem;font:1rem/1.6 system-ui,sans-serif;color:#64748b;animation:intro .3s 1s both}.intro h1{font-size:1.6rem;margin:0 0 .5rem}.intro ul{padding-left:1.2rem;margin:1rem 0;list-style:disc}@keyframes intro{from{opacity:0}}'

export function website(html:string,style=true){
 const {name,url,title,description}=site
 const facts={'@context':'https://schema.org','@graph':[
  {'@type':'WebSite',name,url},
  {'@type':'WebApplication',name,url,description,applicationCategory:site.category,operatingSystem:'Any',isAccessibleForFree:true,offers:{'@type':'Offer',price:'0',priceCurrency:'USD'},license:'https://www.gnu.org/licenses/gpl-3.0.html',sameAs:site.code,publisher:{'@type':'Organization',name:'Penko Software',url:'https://penkosoftware.org/'}}
 ]}
 const head=[
  `<meta name="description" content="${safe(description)}">`,
  `<link rel="canonical" href="${url}">`,
  '<link rel="icon" href="./favicon.ico" sizes="16x16 32x32 48x48">',
  '<link rel="icon" type="image/png" href="./favicon-192.png" sizes="192x192">',
  ...html.includes('rel="apple-touch-icon"')?[]:['<link rel="apple-touch-icon" href="./apple-touch-icon.png">'],
  ...['og:type|website','og:site_name|'+name,'og:url|'+url,'og:title|'+title,'og:description|'+description,'og:image|'+url+'social.jpg','og:image:width|1200','og:image:height|630'].map(tag=>{const [property,content]=tag.split(/\|(.*)/s);return `<meta property="${property}" content="${safe(content)}">`}),
  '<meta name="twitter:card" content="summary_large_image">',
  '<script type="application/ld+json">'+JSON.stringify(facts).replace(/</g,'\\u003c')+'</script>',
  ...style?['<style>'+introStyle+'</style>']:[]
 ].join('\n')
 const intro=`<div class="intro" lang="en"><h1>${safe(name)}</h1><p>${safe(site.intro)}</p><ul>${site.points.map(point=>'<li>'+safe(point)+'</li>').join('')}</ul><p>Free and open source, by <a href="https://penkosoftware.org/">Penko Software</a>. No account, ads or tracking.</p></div>`
 return html
  .replace(/<title>[^<]*<\/title>/,()=>'<title>'+safe(title)+'</title>')
  // Single-file pages allow only embedded pictures; the website also has its own icons.
  .replace('img-src data:',"img-src 'self' data:")
  .replace('</head>',()=>head+'\n</head>')
  .replace('<div id="root"></div>',()=>'<div id="root">'+intro+'</div>')
}
/** For the apps whose page starts from index.html. */
export const websitePlugin=():Plugin=>({name:'penko-website',transformIndexHtml:{order:'pre',handler:html=>website(html)}})
