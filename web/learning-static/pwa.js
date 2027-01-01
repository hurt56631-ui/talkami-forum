// One install controller per top-level document, shared by the learning iframe.
(()=>{
 if(window.parent!==window||window.TalkamiPWA)return;
 let prompt=null,registration=null,failed=false,requestedReload=false;
 const notify=()=>window.dispatchEvent(new Event('talkami-pwa-change'));
 const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 const state=()=>({installed:installed(),secure:isSecureContext,available:!!prompt,ready:!!registration?.active,waiting:!!registration?.waiting,failed});
 window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();prompt=event;notify()});
 window.addEventListener('appinstalled',()=>{prompt=null;notify()});
 function watch(reg){
  registration=reg;
  reg.installing?.addEventListener("statechange",notify);
  reg.addEventListener('updatefound',()=>{
   reg.installing?.addEventListener('statechange',notify)
  });
  navigator.serviceWorker.ready.then(notify).catch(()=>{});
  notify();
 }
 async function install(){
  if(installed())return 'installed';
  if(!isSecureContext)return 'https';
  if(!prompt)return 'menu';
  const pending=prompt;prompt=null;
  try{await pending.prompt();return (await pending.userChoice).outcome}
  catch{return 'menu'}
  finally{notify()}
 }
 async function update(){
  if(!registration)return 'unavailable';
  try{
   await registration.update();
   if(!registration.waiting)return registration.installing?'downloading':'current';
   // Reload only after an explicitly requested update is activated.
   requestedReload=true;
   registration.waiting.postMessage({type:'TALKAMI_ACTIVATE_UPDATE'});
   return 'updating';
  }catch{return 'failed'}
 }
 window.TalkamiPWA={state,install,update};
 if(!isSecureContext||!('serviceWorker' in navigator)){failed=true;notify();return}
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  notify();
  if(requestedReload)location.reload();
 });
 navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).then(watch).catch(()=>{failed=true;notify()});
 // Check for updates after returning to the app. Never interrupt a conversation.
 let lastCheck=Date.now();
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&registration&&Date.now()-lastCheck>30*60*1000){lastCheck=Date.now();registration.update().catch(()=>{})}
 });
})();
