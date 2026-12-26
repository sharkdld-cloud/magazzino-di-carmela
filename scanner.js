(function(root){
function createAutoScanner(opts){
 const decodeFrame=opts.decodeFrame,onCode=opts.onCode,isAcceptable=opts.isAcceptable||(()=>true),onRejected=opts.onRejected||(()=>{});
 const intervalMs=opts.intervalMs||160,rejectedCooldownMs=opts.rejectedCooldownMs||1200;
 const setTimer=opts.setTimeoutFn||setTimeout,clearTimer=opts.clearTimeoutFn||clearTimeout,now=opts.now||Date.now;
 let running=false,found=false,timer=null,generation=0,lastRejected='',lastRejectedAt=0;
 function clearPending(){if(timer!==null){clearTimer(timer);timer=null}}
 function schedule(gen,delay){clearPending();timer=setTimer(()=>{timer=null;tick(gen)},delay)}
 async function tick(gen){
  if(!running||found||gen!==generation)return;
  let code=null;
  try{code=await decodeFrame()}catch(e){code=null}
  if(!running||found||gen!==generation)return;
  const clean=code===null||code===undefined?'':String(code).trim();
  if(clean){
   if(isAcceptable(clean)){
    found=true;running=false;clearPending();
    await onCode(clean);
    return;
   }
   const t=now();
   if(clean!==lastRejected||t-lastRejectedAt>=rejectedCooldownMs){lastRejected=clean;lastRejectedAt=t;onRejected(clean)}
  }
  if(running&&!found&&gen===generation)schedule(gen,intervalMs);
 }
 return {
  start(){if(running)return false;running=true;found=false;lastRejected='';lastRejectedAt=0;const gen=++generation;schedule(gen,0);return true},
  stop(){running=false;generation++;clearPending()},
  isRunning(){return running},
  hasFound(){return found}
 };
}
const api={createAutoScanner};
root.CARMELA_SCANNER=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
