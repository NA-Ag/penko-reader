import test from 'node:test';
import assert from 'node:assert/strict';
import {planRestore,firstOffset,findPassages} from '../utils/readerData.ts';
const book={id:'a',title:'A',content:'A real page.',fileType:'txt',lastRead:10,progress:1,totalTokens:3};

test('backup preview counts conflicts and skipped books without altering existing data',()=>{
  const ids=new Set(['a']);
  const preview=planRestore({app:'penko-reader',books:[book,book,{...book,id:'b'},null],categories:['Essays','Essays',0]},ids);
  assert.equal(preview.conflicts,1);
  assert.equal(preview.skipped,2);
  assert.deepEqual(preview.categories,['Essays']);
  assert.deepEqual([...ids],['a']);
});
test('legacy backups retain bookmarks, text anchors and notes',()=>{
  const bookmarks=[{id:'id',page:2,fraction:.5,label:'text',createdAt:1}];
  const notes=[{id:'n',start:0,end:2,excerpt:'A ',note:'test'}];
  const restored=planRestore([{...book,bookmarks,notes,textOffset:5}],new Set()).books[0];
  assert.deepEqual(restored.bookmarks,bookmarks);
  assert.deepEqual(restored.notes,notes);
  assert.equal(restored.textOffset,5);
});
test('invalid backup structures stop before restore',()=>{
  for (const data of [null,{books:[null]},{app:'other',books:[book]},[{...book,notes:'bad'}]]) assert.throws(()=>planRestore(data,new Set()),/invalid/);
});
test('search treats syntax literally and preserves Unicode offsets',()=>{
  const text='🐧 A[b] 漢字 a[B]';
  const hits=findPassages(text,'a[b]');
  assert.deepEqual(hits.map(h=>text.slice(h.start,h.end)),['A[b]','a[B]']);
  assert.equal(findPassages(text,'漢字')[0].start,text.indexOf('漢'));
  assert.equal(findPassages('x'.repeat(200),'x').length,100);
  assert.deepEqual(findPassages(text,'  '),[]);
});
test('text position remains in the target spread after reflow',()=>{
  const pageAt=(i)=>Math.floor(i/500)+1;
  const offset=firstOffset(6000,pageAt,7);
  assert.equal(offset,3000);
  const phoneAt=(i)=>Math.floor(i/211)+1;
  assert.ok(firstOffset(6000,phoneAt,phoneAt(offset))<=offset);
  assert.ok(firstOffset(6000,phoneAt,phoneAt(offset)+1)>offset);
  assert.equal(firstOffset(0,pageAt,1),0);
});
test('bad annotations are flagged without losing other books in a backup',()=>{
  const entries=[
    {notes:[{id:'n',start:0,end:1,note:{},excerpt:'A'}]},
    {drawings:[{page:1,color:'red',strokeWidth:3,points:[null]}]},
    {bookmarks:[{id:'b',page:1,label:{}}]},
  ];
  const preview=planRestore([book,...entries.map((fields,i)=>({...book,id:String(i),...fields}))],new Set());
  assert.equal(preview.skipped,3);
  assert.deepEqual(preview.books.map(b=>b.id),['a']);
});
import {notebookEntries,notebookText} from '../utils/readerData.ts';
const annotated = [{...book,author:'Ana',notes:[
  {id:'n1',start:0,end:2,excerpt:'海\nSun',note:'East'},
  {id:'n2',start:2,end:5,excerpt:'Sky',note:'Blue',shade:2}
]}, {...book,id:'b',title:'Second',notes:[{id:'n1',start:0,end:3,excerpt:'SUN',note:''}]}];
test('notebook searches across books and combines book and shade filters',()=>{
  assert.equal(notebookEntries(annotated,'sun').length,2);
  assert.equal(notebookEntries(annotated,'ana','a',0).length,1);
  assert.equal(notebookEntries(annotated,'blue','b').length,0);
  assert.equal(notebookEntries(annotated,'','a',2)[0].note.start,2);
});
test('notebook export includes attribution and only matching excerpts',()=>{
  assert.equal(notebookText(notebookEntries(annotated,'east')),'A — Ana\n\n> 海\n> Sun\n\nEast');
});
test('backup keeps valid shades and normalises unknown ones',()=>{
  const source={...annotated[0],notes:annotated[0].notes.map((n,i)=>({...n,shade:i?2:12}))};
  assert.deepEqual(planRestore([source],new Set()).books[0].notes.map(n=>n.shade),[0,2]);
});
import {progressPercent} from '../components/library/bookVisuals.ts';
test('long books only count as finished at the end',()=>{
  for (const [progress,expected] of [[0,0],[1,1],[999,99],[1000,100]]) {
    assert.equal(progressPercent({progress,totalTokens:1000}),expected);
  }
  assert.equal(progressPercent({progress:999,totalTokens:1000,fileType:'pdf'}),99);
  assert.equal(progressPercent({progress:0,totalTokens:1000,rsvpProgress:1000}),100);
});

import {shelves,changeShelves,completeBooks,scrollStops} from '../utils/readerData.ts';
test('legacy assignments participate in bulk changes without losing unrelated shelves',()=>{
  const original={...book,category:'Essays'};
  const both=changeShelves(original,new Map([['Short',true]]));
  assert.deepEqual(shelves(both),['Essays','Short']);
  const renamed=changeShelves(both,new Map(),['Short','Weekend']);
  const after=changeShelves(renamed,new Map([['Essays',false]]));
  assert.equal(after.category,'Weekend');
  assert.equal(original.category,'Essays');
  assert.deepEqual(shelves(changeShelves(after,new Map([['Weekend',false]]))),[]);
});
test('restored memberships are validated and deduplicated',()=>{
  const books=[{...book,category:'Stories',extraCategories:['Stories','New','New']},{...book,id:'b',extraCategories:[{}]}];
  const plan=planRestore(JSON.parse(JSON.stringify({books})),new Set());
  assert.equal(plan.skipped,1);
  assert.deepEqual(shelves(plan.books[0]),['Stories','New']);
});
test('backup fails if content is missing and retains empty text when present',()=>{
  assert.throws(()=>completeBooks([book],[]),/Missing/);
  assert.equal(completeBooks([book],[{id:'a',content:''}])[0].content,'');
});
test('scroll navigation never skips a screen and reaches the exact bottom',()=>{
  for(const [height,viewport] of [[390,844],[845,844],[10800,812],[442220,900]]) {
    const s=scrollStops(height,viewport,70);
    assert.equal(s.top(s.total),s.max);
    for(let page=1;page<=s.total;page++) {
      assert.equal(s.page(Math.round(s.top(page))),page);
      assert.ok(s.top(page+1)-s.top(page)<=viewport-140);
    }
    if(s.max) assert.equal(s.page(s.max-1),s.total-1);
  }
});
test('restore preserves absent and explicit speed reading positions',()=>{
  const restored=planRestore([book,{...book,id:'b',rsvpProgress:2}],new Set()).books;
  assert.equal(Object.hasOwn(restored[0],'rsvpProgress'),false);
  assert.equal(restored[1].rsvpProgress,2);
});
