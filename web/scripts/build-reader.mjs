// Install the authorized Folio release into the site's generated static assets.
// Upstream is pinned; no runtime dependency on the original website.
import { createRequire } from 'node:module';
const {buildSync}=createRequire('/tmp/talkami-build-tools/package.json')('esbuild');
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const pin = '0225c886afb2362fe3107d01c3c8d606fd5c18b2';
const source = 'https://codeload.github.com/proclus381/folio/tar.gz/' + pin;
const expected = '6299f533a64f1aae0f0bde5051d3c470e6e7fbe492b1143122436ed7911edb8c';
const target = join(root, 'learning-static/reader');
const input = join(root, 'reader-books');
const tmp = mkdtempSync(join(root, '.talkami-folio-'));
function replaceOnce(s, from, to, label) {
  if (s.split(from).length !== 2) throw new Error('Folio integration anchor changed: ' + label);
  return s.replace(from, to);
}
function edit(file, fn) {
  const p = join(staging, file);
  writeFileSync(p, fn(readFileSync(p, 'utf8')));
}
const staging = join(tmp, 'reader');
try {
  mkdirSync(staging);
  const archive = join(tmp, 'folio.tar.gz');
  // Optional local archive is useful for reproducible tests, and gets the same integrity check.
  if (process.env.FOLIO_ARCHIVE) cpSync(resolve(process.env.FOLIO_ARCHIVE), archive);
  else execFileSync('curl', ['--fail', '--location', '--retry', '2', '--connect-timeout', '10', '--max-time', '90', '--silent', '--show-error', '--output', archive, source], { stdio: 'inherit' });
  const hash = createHash('sha256').update(readFileSync(archive)).digest('hex');
  if (hash !== expected) throw new Error('Folio archive integrity check failed; expected pinned archive ' + pin);
  execFileSync('tar', ['-xzf', archive, '-C', staging, '--strip-components=1']);
  // Preserve upstream assets and third-party license texts. Only this generated subtree is published.
  for (const name of ['index.html','manifest.webmanifest','sw.js','js/main.js','vendor/pdfjs/pdf.min.mjs','vendor/three/three.module.min.js','assets/paper/wove.webp']) {
    if (!existsSync(join(staging, name))) throw new Error('Missing Folio asset: ' + name);
  }
  const catalog = readFileSync(join(input, 'catalog.json'), 'utf8');
  const books = JSON.parse(catalog).books;
  if (!Array.isArray(books) || new Set(books.map(b=>b.id)).size !== books.length) throw new Error('Invalid public book catalog');
  mkdirSync(join(staging, 'books'));
  writeFileSync(join(staging, 'books/catalog.json'), catalog);
  for (const book of books) {
    if (!book.id || !book.title || !/^[a-z0-9][a-z0-9_-]*\.pdf$/i.test(book.file)) throw new Error('Invalid public book entry');
    const bytes = readFileSync(join(input, book.file));
    if (bytes.subarray(0,5).toString() !== '%PDF-') throw new Error('Not a PDF: ' + book.file);
    writeFileSync(join(staging, 'books', book.file), bytes);
  }
  cpSync(join(input, 'talkami-builtins.js'), join(staging, 'js/talkami-builtins.js'));
  for (const n of ['talkami-upgrade.js','reader-i18n.js','page-sound.js']) cpSync(join(input,n),join(staging,'js',n));
  cpSync(join(root,'learning-static/libretts.js'),join(staging,'js/libretts.js'));
  cpSync(join(root,'learning-static/shuotts-worker.js'),join(staging,'js/shuotts-worker.js'));
  const patchVersion = createHash('sha256').update(pin).update(readFileSync(join(input,'simple.html'))).update(readFileSync(fileURLToPath(import.meta.url))).update(catalog).update(readFileSync(join(input, 'talkami-builtins.js')));
  for (const n of ['talkami-upgrade.js','reader-i18n.js','page-sound.js']) patchVersion.update(readFileSync(join(input,n)));
  patchVersion.update(readFileSync(join(root,'learning-static/libretts.js')));
  patchVersion.update(readFileSync(join(root,'learning-static/shuotts-worker.js')));
  for (const book of books) patchVersion.update(readFileSync(join(input, book.file)));
  const version = patchVersion.digest('hex').slice(0,12);
  edit('index.html', s => {
    s = replaceOnce(s, '<title>Folio</title>', '<title>Talkami · Folio 3D Reader</title>', 'title');
    s = replaceOnce(s, '<link rel="stylesheet" href="css/app.css">', '<link rel="stylesheet" href="css/app.css"><style>#talkami-home{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;font-size:25px;line-height:1;color:inherit}body[data-mode="reading"] #talkami-home{display:none}</style>', 'style');
    s = replaceOnce(s, '<div class="cap">\n    <button type="button" class="ib r" id="rb-close"', '<div class="cap">\n    <a href="../#me" class="ib s" id="talkami-home" aria-label="Back to Talkami" title="Back to Talkami">‹</a>\n    <button type="button" class="ib r" id="rb-close"', 'return');
    s = replaceOnce(s, '<button type="button" role="menuitem" id="add-files">', '<button type="button" role="menuitem" id="add-talkami"><span data-i="book"></span>Talkami Books</button>\n  <button type="button" role="menuitem" id="add-files">', 'book menu');
    s=s.replace('accept="application/pdf,.pdf"','accept=".pdf,.txt,.jpg,.jpeg,.png,.webp,application/pdf,text/plain,image/jpeg,image/png,image/webp"').replaceAll('Add PDFs','Add books').replace('>PDFs</button>','>PDF / TXT / images</button>');
    s=s.replace('<div class="tray-more">','<div class="tray-more"><button type="button" class="ib" id="talkami-read" title="Read aloud" aria-label="Read aloud">♫</button>');
    s=s.replace('</head>', `<style>.talkami-option{gap:12px;margin:8px 0}.talkami-option select{max-width:62%;min-width:100px;font:inherit;color:inherit;background:var(--panel,transparent);border:1px solid var(--line,#a9aaa2);border-radius:6px;padding:6px}.talkami-option+button,#talkami-settings>.btn{margin:6px 5px 6px 0}#talkami-settings h3{margin-top:16px}</style></head>`);
    return s;
  });
  edit('js/library.js',s=>s.replace("import { fromFor }", "import { convertFile } from './talkami-upgrade.js';\nimport { fromFor }").replace('const file = list[i];','let file = list[i]; try { file=await convertFile(file); } catch(e) { console.warn(e); failed.push(file.name); continue; }').replace('      if (fromFor(meta) > 1)', "      if(file.talkamiSource){meta.talkamiSource=file.talkamiSource;meta.cut=1;if(file.talkamiTextPages)meta.talkamiTextPages=file.talkamiTextPages;}\n      if (fromFor(meta) > 1)"));
  edit('js/reader.js',s=>s.replace("import * as THREE from 'three';","import * as THREE from 'three';\nimport { openTalkamiBook } from './talkami-builtins.js';").replace('async open(entry, { at = null } = {}) {','async open(entry, { at = null } = {}) {if(entry.meta.talkamiPending){void openTalkamiBook(this.app,entry.meta,at);return;}'));
  edit('js/arrange.js',s=>s.replace("import { readTo }","import { localize } from './talkami-upgrade.js';\nimport { readTo }").replace("export const GROUPS = [","export const GROUPS = [\n  {key:'talkami',label:'Talkami library',title:'TALKAMI'},").replace("  if (group === 'shelves') {", "  if(group==='talkami'){const builtin=sort(metas.filter(m=>m.talkamiBuiltin)),personal=sort(metas.filter(m=>!m.talkamiBuiltin));const sections=[];if(builtin.length)sections.push({label:localize('内置教材','အသင့်ပါ စာအုပ်များ','Built-in books'),from:0,to:builtin.length});if(personal.length)sections.push({label:localize('我的书籍','ကိုယ်ပိုင် စာအုပ်များ','My books'),from:builtin.length,to:builtin.length+personal.length});return {mode:'row',rows:[{key:'all',label:'',metas:[...builtin,...personal],sections}]};}\n  if (group === 'shelves') {"));
  edit('js/gestures.js',s=>s.replace("if (this.phase !== 'reading') return;","if (this.phase !== 'reading') {this.pointers.delete(e.pointerId);return;}").replace("} else if (this.flights.length) {\n          g.mode", "} else {\n          g.mode").replace("        } else g.mode = 'none';\n      } else g.mode = 'none';","        }\n      } else g.mode = 'none';"));
  edit('js/leaves.js' ,s=>s.replace('export function fromFor(meta) {','export function fromFor(meta) {if(meta.customCover)return fromOf(meta);'));
  edit('js/store.js',s=>s+'\nexport async function putCustomCover(m,blob){const next={...m,customCover:true,look:{...m.look,coverMode:"image"}};await tx(["books","covers"],"readwrite",t=>{t.objectStore("books").put(next);t.objectStore("covers").put({id:m.id,blob})});Object.assign(m,next)}\n');
  edit('js/ui-panel.js',s=>s.replace('import { ICON, nameIt }',"import { mountSettings } from './talkami-upgrade.js';\nimport { ICON, nameIt }").replace('<div data-pane="app">','<div data-pane="app"><section id="talkami-settings"></section>').replace("    this.mountPaperEditor(body.querySelector('#pe-lib')","    mountSettings(body.querySelector('#talkami-settings'));\n    this.mountPaperEditor(body.querySelector('#pe-lib')"));
  edit('js/main.js', s => {
    s = replaceOnce(s, "import { importFiles, exportAnnotated, folderShelves, filesFromDrop } from './library.js';", "import { importFiles, exportAnnotated, folderShelves, filesFromDrop } from './library.js';\nimport { installTalkamiBooks } from './talkami-builtins.js';\nimport { mountUpgrade, removeRetired, setDictionary } from './talkami-upgrade.js';\nimport { dictionary } from './reader-i18n.js';", 'import');
    s = replaceOnce(s, '    this.bindInput();\n    await this.loadLibrary();', "    this.bindInput();\n    document.getElementById('add-talkami').addEventListener('click', () => { this.ui.closePopovers(); void installTalkamiBooks(this, true); });\n    await removeRetired();\n    await this.loadLibrary();", 'menu binding');
    s = replaceOnce(s, '    setTimeout(() => this.reader.warm(), 1500);', '    void installTalkamiBooks(this);\n    setTimeout(() => this.reader.warm(), 1500);', 'initial library');
    s = replaceOnce(s, '.then((regs) => regs.forEach((r) => r.unregister()))', ".then((regs) => regs.filter(r => r.scope === new URL('./', location.href).href).forEach((r) => r.unregister()))", 'isolated dev cleanup');
    s=s.replace("    window.addEventListener('pointercancel', (e) => this.onPointerUp(e));", "    window.addEventListener('pointercancel', (e) => this.onPointerUp(e));\n    c.addEventListener('lostpointercapture', e=>{if(this.reader.pointers.has(e.pointerId)||this.shelfPointer?.id===e.pointerId||this.lens?.id===e.pointerId)this.onPointerUp({pointerId:e.pointerId,type:'pointercancel',timeStamp:performance.now()});});\n    const cancelTouches=()=>{for(const id of [...this.reader.pointers.keys()])this.reader.pointerUp({pointerId:id,type:'pointercancel',timeStamp:performance.now()});this.lens=null;};\n    window.addEventListener('blur',cancelTouches);document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelTouches()});");
    s=s.replace('async judge(meta, doc) {','async judge(meta, doc) {if(meta.customCover)return;');
    return s;
  });
  edit("js/book3d.js",s=>replaceOnce(s,"const ov = 0.36; // board overhang beyond the leaves\n  const bt = 0.2; // board thickness\n  const jb = 0.3; // half the joint gap between boards at the spine\n  const tp = clamp(0.55 + pages * 0.0082 * calRel, 0.7, 5.6); // text block thickness\n  const leaves = leavesOf(pages, from);","const leaves = leavesOf(pages, from);\n  // Centimetres: 164 \u00b5m per physical leaf for the default book paper.\n  const tp = clamp(leaves * 0.0164 * calRel, 0.075, 5.6);\n  const ov = clamp(0.23 + tp * 0.045, 0.23, 0.36);\n  const bt = clamp(0.12 + tp * 0.04, 0.12, 0.20);\n  const jb = clamp(0.20 + tp * 0.045, 0.20, 0.30);",'V4 js/book3d.js'));
  edit("js/book3d.js",s=>replaceOnce(s,"const rd = clamp(0.11 * tp + 0.1, 0.1, 0.5);","const rd = clamp(0.095 * tp, 0.006, 0.5);",'V4 js/book3d.js'));
  edit("js/book3d.js",s=>replaceOnce(s,"const BLOCK_NL = 10;","const BLOCK_NL = 16;",'V4 js/book3d.js'));
  edit("js/book3d.js",s=>replaceOnce(s,"f * tp - 0.09 * q","f * tp - Math.min(0.09, tp * 0.10) * q",'V4 js/book3d.js'));
  edit("js/book3d.js",s=>replaceOnce(s,"const sag = 0.28 * o;","const sag = Math.min(0.28, 0.06 + tp * 0.12) * o;",'V4 js/book3d.js'));
  edit("js/openbook.js",s=>replaceOnce(s,"const LL = [0, 2, 4, 7, 10, 12, NLAY];","const LL = [0, 1, 3, 5, 7, 9, 11, 13, NLAY];",'V4 js/openbook.js'));
  edit("js/bookmats.js",s=>replaceOnce(s,"1.6 * (folioNoise(vec2(vEdge.x * 0.21, vEdge.y * 0.05)) - 0.5)","0.12 * (folioNoise(vec2(vEdge.x * 0.21, vEdge.y * 0.05)) - 0.5)",'V4 js/bookmats.js'));
  edit("js/bookmats.js",s=>replaceOnce(s,"float l = texture2D(map, uv).r / 0.74;","float l = texture2D(map, uv).r / 0.74;\n  // One fine seam per leaf, derivative-filtered at distance to prevent moire.\n  float lineCoord = vEdge.y + 0.12 * (folioNoise(vec2(vEdge.x * 0.42, vEdge.y * 0.12)) - 0.5);\n  float aa = max(0.035, fwidth(lineCoord));\n  float seam = (1.0 - smoothstep(0.035, 0.18 + min(0.25, aa), abs(fract(lineCoord + 0.5) - 0.5))) * (1.0 - smoothstep(0.35, 0.9, aa));\n  l = mix(1.0, l, 0.38) * (1.0 - 0.14 * seam);",'V4 js/bookmats.js'));
  edit("js/bookmats.js",s=>replaceOnce(s,"open * 0.45 * smoothstep","open * 0.18 * smoothstep",'V4 js/bookmats.js'));
  edit("js/reader-fit.js",s=>replaceOnce(s,"const top = FULL.top;\n    const bottom = H - FULL.bottom;\n    const availH = Math.max(100, bottom - top);\n    const availW = Math.max(100, W - 2 * FULL.side);","const portrait = W < 600 && H > W;\n    const top = portrait ? 32 : FULL.top;\n    const bottom = H - (portrait ? 22 : FULL.bottom);\n    const availH = Math.max(100, bottom - top);\n    const availW = Math.max(100, W - 2 * (portrait ? 16 : FULL.side));",'V4 js/reader-fit.js'));
  edit("js/main.js",s=>replaceOnce(s,"mountUpgrade, removeRetired, setDictionary","mountUpgrade, removeRetired, setDictionary, renderRatio",'V4 js/main.js'));
  edit('js/main.js',s=>s.replaceAll('Math.min(window.devicePixelRatio || 1, 2)','renderRatio()'));
  // V5 keeps the shelf model and the user's original book metadata intact.
  function patch(file,anchor,value){
    edit('js/'+file,s=>replaceOnce(s,anchor,value,'V5 '+file+' '+anchor.slice(0,30)));
  }
  edit('js/reader.js',s=>`import { bookStyle } from './talkami-upgrade.js';
import { bookDims as readingDims } from './book3d.js';
`+s);
  patch('reader.js','const d = (this.d = entry.d);',`const style = bookStyle(), base = entry.d;
    const target = Math.min(5.6, Math.max(base.tp * style.factor + (style.factor-1)*0.34, style.factor>1.5?0.28:0.075));
    const d = this.d = readingDims(base.pages,base.aspect,target/(0.0164*base.leaves),base.from);
    Object.assign(d,{style,calRel:base.calRel});`);
  patch('reader-view.js','const W = app.width - 2 * ROOM.side;', 'const W = app.width - 2 * Math.max(ROOM.side,app.width*0.042);');
  patch('reader-view.js','const x = (side ? 0.5 : -0.5) * d.Wp;', 'const x = (side ? 0.5 : -0.5) * (d.Wp + this.reach + d.ov);');
  patch('reader-view.js','w: d.Wp * scale * k','w: (d.Wp + this.reach + d.ov) * scale * k');
  patch('bookmats.js','vec3 c = color * past * l * e * mix(1.0, 0.085, dusk);',
    'vec3 c = color * past * l * (e + vec3(0.17,0.15,0.12) * (1.0 - smoothstep(0.12,0.85,full))) * mix(1.0, 0.085, dusk);');
  patch('reader-fit.js','lerp(READ_PITCH, -5 * DEG, smoothstep(1.02, 1.7, z))',
    'lerp(READ_PITCH, -(5 + 17 * d.style.tilt) * DEG, smoothstep(1.02, 1.7, z))');
  patch('openbook.js','this.table.mesh.visible = open > 0.6;',`this.table.mesh.visible = open > 0.6;
    const bare = open >= 1 && this.d.style.binding === 'bare';
    this.boards.mesh.visible = this.bands.mesh.visible = !bare;
    this.mats.table.uniforms.extraShade.value = this.d.style.shade;`);
  patch('openbook.js','const { Hp, Wp, ov, bt, jb } = this.d;',`const { Hp, Wp, jb } = this.d;
    const soft = this.d.style.binding !== 'hard' ? smoothstep(0.65,1,this.open) : 0;
    const ov = this.d.ov*(1-soft*0.94), bt = this.d.bt*(1-soft*0.62);`);
  patch('bookmats.js','uniform vec4 lies;', 'uniform float extraShade;\nuniform vec4 lies;');
  patch('bookmats.js','lies: { value: new THREE.Vector4(-16, 16, 11.5, 2) },','extraShade: { value: 0 }, lies: { value: new THREE.Vector4(-16, 16, 11.5, 2) },');
  patch('bookmats.js','float veil = 1.0 - m;',`float contact = shadeOf(vP.xy,vec2(0.025,-0.045),0.23);
  float falloff = shadeOf(vP.xy,vec2(0.12,-0.28),0.94);
  float veil = 1.0 - m*(1.0-extraShade*(0.42*contact+0.32*falloff));`);
  patch('bookmats.js','mix(1.0, l, 0.38) * (1.0 - 0.14 * seam)','mix(1.0, l, 0.58) * (1.0 - 0.23 * seam)');
  // Select compatible upstream backports, keeping pinned archive and Talkami's bespoke geometry/settings.
  // a265b649 (2026-12-27): CPU-side thumbnail canvas avoids a large GPU readback.
  patch('thumbs.js',"const x = small.getContext('2d');","const x = small.getContext('2d', { willReadFrequently: true });");
  // d973579 (2026-12-27): restored view chrome and median of seven margin samples.
  patch('reader.js',"this.home();\n    if (this.sTarget !== this.s) this.jump(this.sTarget);","this.home();\n    this.updateBar(); // backport: refresh one-page / spread status after restoring view\n    if (this.sTarget !== this.s) this.jump(this.sTarget);");
  patch('pdfdoc.js',"const deep = Math.max(3, Math.round((across ? W : H) * 0.012));","const DEPTHS = 7;\n  const looks = document.createElement('canvas');\n  looks.width = across ? DEPTHS : n;\n  looks.height = across ? n : DEPTHS;\n  const lx = looks.getContext('2d', { willReadFrequently: true });\n  lx.imageSmoothingQuality = 'high';\n  const deep = Math.min(Math.max(1, Math.floor(size / 2)), Math.max(DEPTHS, Math.round((across ? W : H) * 0.035)));");
  patch('pdfdoc.js',"x.drawImage(cut, 0, 0, c.width, c.height);\n    cut.width = cut.height = 1;\n    // where something dark lies along the edge (a scanner's shadow, a rule, letters) the lighter paper beside it goes on\n    const im = x.getImageData(0, 0, c.width, c.height);","lx.drawImage(cut, 0, 0, looks.width, looks.height);\n    cut.width = cut.height = 1;\n    const seen = lx.getImageData(0, 0, looks.width, looks.height).data;\n    const im = x.createImageData(c.width, c.height);\n    for (let i = 0; i < n; i++) {\n      const spots = Array.from({ length: DEPTHS }, (_, k) => 4 * (across ? i * DEPTHS + k : k * n + i)).sort((a, b) => seen[a] + seen[a + 1] + seen[a + 2] - seen[b] - seen[b + 1] - seen[b + 2]);\n      for (let k = 0; k < 4; k++) im.data[i * 4 + k] = seen[spots[DEPTHS >> 1] + k];\n    }");
  edit('js/reader-view.js',s=>"import { turnSound } from './talkami-upgrade.js';\n"+s);
  patch('reader-view.js','  turning(fl) {','  turning(fl) { if(this.phase==="reading")turnSound();');
  patch('reader-view.js','look(side, dir = 0, head = false) {','look(side, dir = 0, head = false) { if(dir && side!==this.side && this.phase==="reading")turnSound();');
  edit('sw.js', s => {
    s = s.replace(/const VERSION = '[^']+';/, "const VERSION = '" + version + "';");
    s = replaceOnce(s, "const CACHE = 'folio-' + VERSION;", "const CACHE = 'talkami-folio-' + VERSION;\nconst SCOPE = new URL(self.registration.scope);", 'cache name');
    s = replaceOnce(s, "k.startsWith('folio-')", "k.startsWith('talkami-folio-')", 'cache cleanup');
    s = replaceOnce(s, "self.addEventListener('install',", "FILES.push('js/talkami-builtins.js','books/catalog.json','vendor/pdf-lib/pdf-lib.esm.min.js');\n\nself.addEventListener('install',", 'precache');
    s = replaceOnce(s, "if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;", "const url = new URL(req.url);\n  if (req.method !== 'GET' || url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname) || req.headers.has('range')) return;", 'scope');
    s = replaceOnce(s, "caches.match(req, { ignoreSearch: true })", "caches.open(CACHE).then(c => c.match(req, { ignoreSearch: true }))", 'cache lookup');
    s = replaceOnce(s, "caches.match('./')", "caches.open(CACHE).then(c => c.match(new URL('./', SCOPE)))", 'offline fallback');
    s=s.replace("  e.respondWith(\n    caches.open(CACHE)", "  if(req.mode==='navigate'){e.respondWith(fetch(req).catch(()=>caches.open(CACHE).then(c=>c.match(new URL('./',SCOPE)))));return;}\n  e.respondWith(\n    caches.open(CACHE)");
    return s;
  });

  // Keep module-relative URLs under js/. Avoid import maps and .mjs MIME requirements.
  edit('js/pdfdoc.js', s=>s.replace('pdf.worker.min.mjs','pdf.worker.min.js'));
  const support = "if(!Promise.withResolvers)Promise.withResolvers=function(){let resolve,reject;const promise=new this((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};";
  writeFileSync(join(staging,'vendor/pdfjs/pdf.worker.min.js'), support+'\n'+readFileSync(join(staging,'vendor/pdfjs/pdf.worker.min.mjs'),'utf8'));
  edit('js/main.js', s=>s.replace(/app\.init\(\)\.catch[\s\S]*?\n\}\);/, 
    "app.init().then(async()=>{setDictionary(dictionary);mountUpgrade(app);await app.imports;window.readerReady();}).catch(e=>window.readerFail(e.message));"));
  buildSync({entryPoints:[join(staging,'js/main.js')],bundle:true,format:'esm',target:'chrome95',minify:true,
    alias:{three:join(staging,'vendor/three/three.module.min.js')},banner:{js:support},outfile:join(staging,'js/talkami.bundle.js')});
  cpSync(join(staging,"js/talkami.bundle.js"),join(staging,"js/talkami."+version+".bundle.js"));
  edit('index.html', s=>s.replace(/<script type="importmap">.*?<\/script>/,'').replace('<script type="module" src="js/main.js"></script>',`
<style>
#startup{position:fixed;inset:0;z-index:9999;background:#ebe9e1;color:#203c33;display:grid;place-items:center;text-align:center;font:16px/1.6 system-ui;padding:16px;overflow:auto;touch-action:pan-y;user-select:text}
#startup[hidden]{display:none}#startup section{max-width:340px}#startup strong{display:block;font-size:23px}#startup p{font-size:14px;overflow-wrap:anywhere}
#startup a,#startup button{display:inline-block;background:#204c41;color:white;border-radius:12px;padding:11px 16px;margin:5px;font:15px system-ui;text-decoration:none}
#startup .other{background:transparent;color:#204c41;text-decoration:underline}
</style>
<div id="startup"><section><strong>Talkami 实用中文</strong><p id="status3d">正在打开 3D 书架…</p>
<a href="simple.html">PDF / TXT · 2D</a><br><a class="other" href="../#me">返回学习</a>
<div id="recovery" hidden><button onclick="location.reload()">重试 3D</button><button hidden id="showShelf" onclick="document.getElementById('startup').hidden=true">查看书架</button></div></section></div>
<script>
(function(){
 var box=document.getElementById('startup'),status=document.getElementById('status3d');
 var lang='my';try{var settings=JSON.parse(localStorage.getItem('talkami-reader-settings-v2')||'{}'),site=JSON.parse(localStorage.getItem('talkami-independent:prefs:v1')||'{}');lang=settings.language&&settings.language!=='auto'?settings.language:site.lang||'my'}catch(e){}
 function tr(zh,my,en){return ({zh:zh,my:my,en:en})[lang]||en}
 box.querySelector('strong').textContent='Talkami · Folio';status.textContent=tr('正在打开 3D 书架…','3D စာအုပ်စင် ဖွင့်နေပါတယ်…','Opening 3D bookshelf…');box.querySelector('.other').textContent=tr('返回学习','သင်ယူရန် ပြန်သွားမယ်','Back to study');document.querySelector('#recovery button').textContent=tr('重试 3D','3D ပြန်စမ်းရန်','Retry 3D');document.getElementById('showShelf').textContent=tr('查看书架','စာအုပ်စင် ကြည့်ရန်','Show shelf');
 var timer=setTimeout(function(){window.readerFail(tr('3D 加载较慢，可以先阅读文字版。','3D ဖွင့်တာ ကြာနေပါတယ်။ ပုံမှန်စာဖတ်စက် သုံးနိုင်ပါတယ်။','3D is taking longer. Try the basic reader.'))},12000);
 window.readerFail=function(reason){clearTimeout(timer);document.getElementById('showShelf').hidden=!(window.folio && window.folio.shelf && window.folio.ui);status.textContent='3D · '+String(reason||tr('启动失败','ဖွင့်မရပါ','Startup failed')).slice(0,160);document.getElementById('recovery').hidden=false};
 window.readerReady=function(){clearTimeout(timer);box.hidden=true};
 window.addEventListener('error',function(e){if(!box.hidden && e.message)window.readerFail(e.message)});
 document.getElementById('stage').addEventListener('webglcontextlost',function(){box.hidden=false;window.readerFail(tr('设备暂时无法显示 3D','3D မပြနိုင်သေးပါ','3D unavailable'))});
})();
</script>
<script src="js/libretts.js"></script><script type="module" src="js/talkami.${version}.bundle.js" onerror="readerFail('阅读组件加载失败，请检查网络')"></script>`));
  cpSync(join(input,'simple.html'),join(staging,'simple.html'));
  edit('sw.js', s=>s.replace("FILES.push('js/talkami-builtins.js'", "for(let i=FILES.length-1;i>=0;i--) if(/^(js\\/|vendor\\/three\\/|vendor\\/pdfjs\\/pdf\\.)/.test(FILES[i])) FILES.splice(i,1);\nFILES.push('simple.html','js/libretts.js','js/shuotts-worker.js','js/talkami.bundle.js','js/talkami."+version+".bundle.js','vendor/pdfjs/pdf.worker.min.js'").replace(",'vendor/pdf-lib/pdf-lib.esm.min.js'",''));
  writeFileSync(join(staging, 'UPSTREAM.txt'), 'Folio by proclus381 — https://github.com/proclus381/folio\nPinned commit: ' + pin + '\nSelective backports: a265b649 (thumbnail readback), d973579 (page margin and restored reading chrome).\nCompared against 791256d493a0b40a3f3dea04e787083a612f6a06; coupled painter/zoom/desktop changes deferred.\nIntegrated with Talkami with authorization stated by the site owner.\nThird-party license notices are retained in fonts/ and vendor/.\n');
  mkdirSync(join(root, 'learning-static'), {recursive:true});
  rmSync(target, { recursive: true, force: true });
  cpSync(staging, target, { recursive: true });
  console.log('Folio reader ready: src/reader/; ' + books.length + ' public built-in book(s); cache ' + version);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
