// Build the exact stable ShuoTTS release, splitting the >25 MiB model for Cloudflare.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
const pin='3f17b31ce7b3084890bbfc9a1701347661ddfac1', version='v3.1.0';
const target=resolve('learning-static/shuotts',version);
const scratch=mkdtempSync(join(tmpdir(),'talkami-shuo-'));
const sha=b=>createHash('sha256').update(b).digest('hex');
function download(url,path){execFileSync('curl',['--fail','--location','--retry','2','--connect-timeout','15','--max-time','180','--silent','--show-error','--output',path,url],{stdio:'inherit'})}
try {
 const model=join(scratch,'model.bin');
 if(process.env.SHUOTTS_MODEL)cpSync(resolve(process.env.SHUOTTS_MODEL),model);
 else download('https://github.com/green-dalii/shuo-tts/releases/download/'+version+'/shuotts_v3.1.bin',model);
 const bytes=readFileSync(model);
 if(bytes.length!==31392412||sha(bytes)!=='03899e686ebb337793e3832f850baa1e371121f32d32f079e4212ea7ecaf0ef4')throw Error('Pinned ShuoTTS model integrity check failed');
 const archive=join(scratch,'source.tar.gz'),source=join(scratch,'source');
 mkdirSync(source);
 download('https://codeload.github.com/green-dalii/shuo-tts/tar.gz/'+pin,archive);
 execFileSync('tar',['-xzf',archive,'-C',source,'--strip-components=1']);
 const manifest=join(source,'native','Cargo.toml');
 if(!existsSync(manifest))throw Error('ShuoTTS source missing');
 const env={...process.env,RUSTFLAGS:'-C target-feature=+simd128',CARGO_TARGET_DIR:join(scratch,'build')};
 let rustup='rustup',cargo='cargo';
 try{execFileSync(rustup,['--version'],{stdio:'ignore'})}catch(e){
   if(e.code!=='ENOENT')throw e;
   // Cloudflare Workers Builds does not guarantee Rust is installed. Bootstrap the
   // official minimal toolchain in an isolated temporary directory, never the site.
   env.RUSTUP_HOME=join(scratch,'rustup');env.CARGO_HOME=join(scratch,'cargo');
   const installer=join(scratch,'rustup-init.sh');download('https://sh.rustup.rs',installer);
   execFileSync('sh',[installer,'-y','--no-modify-path','--profile','minimal','--default-toolchain','stable','--target','wasm32-unknown-unknown'],{env,stdio:'inherit'});
   rustup=join(env.CARGO_HOME,'bin','rustup');cargo=join(env.CARGO_HOME,'bin','cargo');
 }
 execFileSync(rustup,['target','add','wasm32-unknown-unknown'],{env,stdio:'inherit'});
 execFileSync(cargo,['build','--locked','--manifest-path',manifest,'--target','wasm32-unknown-unknown','--release','-p','shuotts-wasm'],{env,stdio:'inherit'});
 const wasm=readFileSync(join(env.CARGO_TARGET_DIR,'wasm32-unknown-unknown','release','shuotts_wasm.wasm'));
 const module=new WebAssembly.Module(wasm);
 if(WebAssembly.Module.imports(module).length||!WebAssembly.Module.exports(module).some(x=>x.name==='shuotts_synth_pcm'))throw Error('Unexpected ShuoTTS WASM ABI');
 mkdirSync(target,{recursive:true});
 writeFileSync(join(target,'shuotts.wasm'),wasm);
 writeFileSync(join(target,'model.part0'),bytes.subarray(0,16*1024*1024));
 writeFileSync(join(target,'model.part1'),bytes.subarray(16*1024*1024));
 for(const name of ['LICENSE','NOTICE','THIRD_PARTY_LICENSES.md'])cpSync(join(source,name),join(target,name));
 cpSync(resolve('licenses/shuotts-vocos-MIT.txt'),join(target,'Vocos-MIT.txt'));
 const metadata=JSON.parse(execFileSync(cargo,['metadata','--locked','--format-version','1','--manifest-path',manifest,'--filter-platform','wasm32-unknown-unknown'],{encoding:'utf8',env,maxBuffer:16*1024*1024}));
 // Preserve available license/notice texts for transitive compiled dependencies.
 const licenseDir=join(target,'licenses');mkdirSync(licenseDir,{recursive:true});
 for(const p of metadata.packages.filter(x=>x.source)){
   const dir=resolve(p.manifest_path,'..');
   for(const f of readdirSync(dir).filter(n=>/^(LICENSE|COPYING|NOTICE)([._-]|$)/i.test(n))){
     const dest=join(licenseDir,p.name+'-'+p.version+'-'+f);
     if(!existsSync(dest))cpSync(join(dir,f),dest,{recursive:true});
   }
 }
 console.log('ShuoTTS '+version+': WASM '+wasm.length+' bytes, model '+bytes.length+' bytes, model SHA256 verified; WASM SHA256 '+sha(wasm));
} finally {rmSync(scratch,{recursive:true,force:true})}
