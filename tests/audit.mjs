// Build a disposable browser fixture with its own database. No application entry point imports this script.
import {build} from 'vite';
await build({plugins:[{name:'reader-checks',enforce:'pre',transform(src,id){
  if(id.endsWith('/utils/persistence.ts')) return src.replace("'PenkoReaderDB'","'PenkoReaderAuditDB'");
  if(id.endsWith('/index.tsx') && src.includes("if (savedLanguage === 'en')")) {
    return "import {audit} from './tests/storage-checks.mjs';\n"+src.slice(0,src.indexOf('if (savedLanguage'))+
      "audit().then(render).catch(e=>{rootElement.textContent='Audit failed: '+e.message;});";
  }
}}], build:{outDir:'node_modules/.cache/reader-audit'}});
