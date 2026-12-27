import {loadAllBooks,saveBooksWithContent,loadAllMeta,saveMetaMany,loadMeta} from '../utils/persistence';
import {planRestore,changeShelves,shelves} from '../utils/readerData';
import {importFile} from '../utils/importers';
import JSZip from 'jszip';

const assert=(value,message)=>{if(!value)throw Error(message)};
function pdf(){
  const stream='BT /F1 18 Tf 32 440 Td (The Lighthouse) Tj ET';
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 500] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    '<< /Length '+stream.length+' >>\nstream\n'+stream+'\nendstream','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let file='%PDF-1.4\n',xref='xref\n0 6\n0000000000 65535 f \n';
  objects.forEach((item,i)=>{
    xref+=String(file.length).padStart(10,'0')+' 00000 n \n';
    file+=(i+1)+' 0 obj\n'+item+'\nendobj\n';
  });
  return new File([file+xref+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+file.length+'\n%%EOF'],'Lighthouse.pdf');
}
async function epub(){
  const zip=new JSZip();
  zip.file('mimetype','application/epub+zip');
  zip.file('META-INF/container.xml','<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  zip.file('book.opf','<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Ocean</dc:title></metadata><manifest><item id="c" href="c.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c"/></spine></package>');
  zip.file('c.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Ocean</h1><p>Under the waves</p></body></html>');
  return new File([await zip.generateAsync({type:'blob'})],'Ocean.epub');
}

export async function audit(){
  if((await loadAllMeta()).length) {
    assert(sessionStorage.getItem('audit-complete')==='true','Use a fresh preview origin');
    return;
  }
  const story=Array.from({length:160},(_,i)=>'Passage '+(i+1)+'. At dusk the keeper climbed the stairs and lit the lamp. She watched the last ship turn toward the island and disappear into the mist.').join('\n\n');
  const books=Array.from({length:500},(_,i)=>({id:'test-'+i,title:'Story '+(i+1),fileType:'txt',content:i?'A short story.':story,author:'Reader sample',lastRead:1000-i,totalTokens:i?3:4400,progress:i?0:1,category:i<2?'Night':'Stories'}));
  books[0].notes=[{id:'n',start:0,end:9,excerpt:'Passage 1',note:'Start',shade:3}];
  const imported=await Promise.all([pdf(),await epub(),new File(['# Dawn\n\nDaylight'],'Dawn.md'),new File(['<h1>Sky</h1><p>Clouds</p>'],'Sky.html'),new File([story],'Story.txt')].map(file=>importFile(file)));
  assert(imported[0].pageCount===1 && imported[1].text.includes('Under the waves') && imported[2].text.includes('Daylight') && imported[3].text.includes('Clouds') && imported[4].text.includes('Passage 160'),'imports');
  for(const [i,b] of imported.slice(0,4).entries()) Object.assign(books[2+i],{title:b.title,fileType:b.fileType,content:b.text,totalTokens:b.pageCount||3});
  await saveBooksWithContent(books);
  const meta=await loadAllMeta();
  await saveMetaMany(meta.map(b=>({...b,...changeShelves(b,new Map([['Audit',true]]))})));
  const data=JSON.parse(JSON.stringify({app:'penko-reader',version:3,books:await loadAllBooks(),categories:['Empty']}));
  const plan=planRestore(data,new Set(meta.map(b=>b.id)));
  assert(plan.categories[0]==='Empty'&&plan.conflicts===500&&plan.skipped===0,'plan');
  const book=plan.books.find(b=>b.id==='test-0');
  assert(book.content===story && book.notes[0].shade===3 && shelves(book).join()==='Night,Audit','backup');
  let conflict=false;
  try {await saveBooksWithContent([{...book,id:'rollback'},{...book,title:'Conflict'}]);} catch {conflict=true;}
  assert(conflict && !await loadMeta('rollback') && (await loadMeta(book.id)).title==='Story 1','atomic rollback');
  await saveBooksWithContent([{...book,title:'Changed'}],true);
  assert((await loadMeta(book.id)).title==='Changed','replace');
  await saveBooksWithContent(plan.books,true);
  const restored=await loadAllBooks();
  assert(restored.length===data.books.length,'restore count');
  restored.forEach((entry,i)=>{
    const before=data.books[i];
    for(const key of new Set([...Object.keys(before),...Object.keys(entry)])) {
      assert(JSON.stringify(entry[key])===JSON.stringify(before[key]),'round trip '+entry.id+' / '+key);
    }
  });
  sessionStorage.setItem('audit-complete','true');
}
