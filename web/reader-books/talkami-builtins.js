// Draw a lightweight local placeholder on the real 3D shelf. Only opening it downloads the source PDF.
import { importFiles } from './library.js';
import { PDFDocument } from '../vendor/pdf-lib/pdf-lib.esm.min.js';
import * as store from './store.js';
const catalogUrl=new URL('../books/catalog.json',import.meta.url);
const valid=b=>b&&typeof b.id==='string'&&typeof b.title==='string'&&/^[a-z0-9][a-z0-9_-]*\.pdf$/i.test(b.file);
const seenKey='talkami-folio-builtin-imported-v1';
const seenBooks=()=>{try{return new Set(JSON.parse(localStorage.getItem(seenKey)||'[]'))}catch{return new Set()}};
function remember(seen){try{localStorage.setItem(seenKey,JSON.stringify([...seen]))}catch{}}
export async function installTalkamiBooks(app,manual=false){
 return app.queueImport(1,async()=>{
  const response=await fetch(catalogUrl,{cache:'no-cache'});if(!response.ok)throw Error('Catalog unavailable');
  const {books}=await response.json();if(!Array.isArray(books))throw Error('Invalid catalog');
  const existing=await store.listBooks(),seen=seenBooks();let changed=false;
  for(const b of books.filter(valid)){
   const old=existing.find(m=>m.talkamiBuiltin===b.id);if(old){if(old.talkamiPending&&old.talkamiPending.file!==b.file){old.talkamiPending={file:b.file,title:b.title};await store.putBook(old)}continue}
   if(!manual&&seen.has(b.id))continue;
   const pdf=await PDFDocument.create();pdf.setTitle(b.title);pdf.setSubject(b.id);pdf.addPage([420,630]);
   const file=new File([await pdf.save()],b.id+'.pdf',{type:'application/pdf'});
   const result=await importFiles([file],existing);const m=result.added[0];if(!m)continue;
   m.title=b.title;m.talkamiBuiltin=b.id;m.talkamiPending={file:b.file,title:b.title};m.look={...m.look,coverMode:'stamp'};
   await store.putBook(m);existing.push(m);seen.add(b.id);changed=true;
  }
  remember(seen);
  if(existing.some(m=>m.talkamiBuiltin)&&app.group==='none'){app.group='talkami';changed=true}
  if(changed){if(app.reader.isOpen)app.libraryDirty=true;else await app.loadLibrary()}
  if(manual&&!books.length)app.ui.toast('No built-in books available',2600);
 });
}
const busy=new Set();
export async function openTalkamiBook(app,meta,at){
 if(!meta.talkamiPending||busy.has(meta.id))return;
 const book=meta.talkamiPending;if(!valid({id:meta.talkamiBuiltin,...book}))return;
 busy.add(meta.id);
 try{
  app.ui.toast('Downloading book…',60000);
  const res=await fetch(new URL(book.file,catalogUrl));if(!res.ok)throw Error('HTTP '+res.status);
  const file=new File([await res.blob()],book.file,{type:'application/pdf'});
  const existing=await store.listBooks();
  const result=await importFiles([file],existing.filter(m=>m.id!==meta.id));
  const m=result.added[0]||result.known[0]?.meta;if(!m)throw Error('Import failed');
  if(result.added.length){m.title=book.title;m.talkamiBuiltin=meta.talkamiBuiltin;await store.putBook(m)}
  // Never overwrite an existing personal copy or its marks.
  await store.deleteBook(meta.id);if(app.reader.isOpen){app.libraryDirty=true;app.ui.hideToast()}else{await app.loadLibrary(m.id);app.ui.hideToast();app.openBookById(m.id,at)}
 }catch(e){console.warn(e);app.ui.toast('Download failed; tap book to retry',4500)}
 finally{busy.delete(meta.id)}
}
