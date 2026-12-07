/* Planner cloud sync. No private API keys or user data in this file. */
(async function plannerCloud(config){
  "use strict";
  const BASE="planner-cloud-baseline-v1", BACKUP="planner-cloud-first-backup-v1", CATALOG="planner-cloud-catalog";
  const fixed={"planner-custom-habits":[],"planner-habit-overrides":{},"planner-paused-habits":[]};
  const allowed=k=>Object.hasOwn(fixed,k)||/^planner-(v3|week|notes)-\d{4}-\d{2}-\d{2}$/.test(k);
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const canonical=v=>JSON.stringify(v,(_,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
  const equal=(a,b)=>canonical(a)===canonical(b);
  const value=(m,k)=>own(m,k)?m[k]:null;
  const rv=(m,k)=>own(m,k)?m[k].value:null;
  const parse=(k,fallback)=>{let raw=localStorage.getItem(k);return raw===null?fallback:JSON.parse(raw)};
  function snapshot(){
    const out=Object.create(null);
    Object.keys(fixed).forEach(k=>out[k]=parse(k,fixed[k]));
    for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&allowed(k)&&!own(fixed,k))out[k]=parse(k,null);}
    if(!Array.isArray(window.PlannerCloudCatalog))throw Error("Planner catalog unavailable. No data was changed.");
    out[CATALOG]=window.PlannerCloudCatalog;
    return out;
  }
  function plan(local,base,remote){
    const push=[],pull=[],next={...base},conflicts=[];
    const all=new Set([...Object.keys(local),...Object.keys(base),...Object.keys(remote)]);
    for(const k of all){
      const l=value(local,k),b=rv(base,k),r=rv(remote,k);
      if(own(base,k)&&!own(remote,k)){conflicts.push(k);continue}
      if(equal(l,r)){if(own(remote,k))next[k]=remote[k];continue}
      if(equal(r,b)){push.push({key:k,value:l,revision:remote[k]?.revision||0});continue}
      if(equal(l,b)&&k!==CATALOG){pull.push(k);continue}
      conflicts.push(k);
    }
    return {push,pull,next,conflicts};
  }
  const box=document.createElement("div");
  box.id="plannerCloudControl";
  const style=document.createElement("style");
  style.textContent="#plannerCloudControl{margin-top:10px}#plannerCloudControl button,#plannerCloudDialog button{font:inherit;cursor:pointer;touch-action:manipulation}#plannerCloudControl button{background:#1c1c1e;border:1px solid #3a3a3c;border-radius:12px;color:#8ab8ff;font-size:13px;padding:9px 12px;min-height:38px}#plannerCloudDialog{border:1px solid #444;border-radius:22px;background:#1c1c1e;color:#f5f5f7;padding:22px;width:min(90vw,440px);max-height:85vh;overflow:auto;box-sizing:border-box}#plannerCloudDialog::backdrop{background:#000b}#plannerCloudDialog h2{margin:0 0 10px;font-size:22px!important}#plannerCloudDialog p{font-size:14px;line-height:1.5;color:#d1d1d6;overflow-wrap:anywhere}#plannerCloudDialog label{font-size:13px;color:#c7c7cc;display:block;margin-top:12px}#plannerCloudDialog input{width:100%;box-sizing:border-box;background:#2c2c2e;border:1px solid #48484a;color:white;border-radius:10px;padding:12px;font-size:16px;margin-top:5px}#plannerCloudDialog button{margin:8px 0 0;width:100%;min-height:44px;border:1px solid #48484a;background:#2c2c2e;border-radius:12px;color:#f5f5f7;font-size:15px;padding:10px}#plannerCloudDialog button.primaryCloud{background:#2563eb;border-color:#2563eb;color:white}#plannerCloudDialog button:disabled{opacity:.5}#plannerCloudDialog [hidden]{display:none!important}";
  document.head.append(style);
  const trigger=document.createElement("button");trigger.type="button";trigger.textContent="Cloud Sync";
  box.append(trigger);
  const header=document.querySelector("#dateLabel");
  if(!header)return;
  header.after(box);
  const dialog=document.createElement("dialog");dialog.id="plannerCloudDialog";
  dialog.innerHTML='<h2>Planner Cloud Sync</h2><p id="pcMessage" role="status" aria-live="polite">Your Planner stays on this device until you choose to connect.</p><section id="pcLogin"><label for="pcEmail">Your existing Planner email</label><input id="pcEmail" type="email" autocomplete="email" autocapitalize="none"><label for="pcPassword">Password (if you know it)</label><input id="pcPassword" type="password" autocomplete="current-password"><button type="button" id="pcSignIn" class="primaryCloud">Sign in</button><button type="button" id="pcMagic">Email me a sign-in link</button><label for="pcCode">Email code (if your email includes one)</label><input id="pcCode" autocomplete="one-time-code" inputmode="numeric"><button type="button" id="pcVerify">Verify email code</button></section><section id="pcConnected" hidden><button type="button" id="pcImport" class="primaryCloud" hidden>Back up & connect this device</button><button type="button" id="pcSync" class="primaryCloud" hidden>Sync now</button><button type="button" id="pcLogout">Disconnect cloud sync</button></section><button type="button" id="pcClose">Close</button>';
  document.body.append(dialog);
  const $=id=>document.getElementById(id);
  let client=null,user=null,busy=false,initialized=false,blocked=false;
  const message=(txt)=>{$("pcMessage").textContent=txt;};
  const baseline=()=>parse(BASE,null);
  function status(txt){trigger.textContent=txt;}
  function setControls(){
    $("pcLogin").hidden=!!user;$("pcConnected").hidden=!user;
    let linked=false;try{linked=!!user&&baseline()?.owner===user.id;}catch{}
    $("pcImport").hidden=!user||linked;
    $("pcSync").hidden=!linked;
    status(linked?(blocked?"Cloud: check sync":"Cloud connected"):(user?"Cloud: connect":"Cloud Sync"));
  }
  function lock(v){busy=v;dialog.querySelectorAll("button:not(#pcClose)").forEach(b=>b.disabled=v);}
  async function run(fn){
    if(busy)return;lock(true);
    try{await fn()}catch(e){blocked=true;message("Not synced: "+(e?.message||String(e))+". Your local Planner data is still on this device.");setControls()}
    finally{lock(false)}
  }
  function check(result){if(result.error)throw Error(result.error.message);return result.data}
  async function remoteRows(){
    const out=Object.create(null);
    for(let start=0;;start+=500){
      const rows=check(await client.from("planner_sync_state").select("state_key,state_value,revision").eq("owner_id",user.id).order("state_key").range(start,start+499));
      for(const row of rows){if((allowed(row.state_key)||row.state_key===CATALOG)&&Number.isSafeInteger(Number(row.revision)))out[row.state_key]={value:row.state_value,revision:Number(row.revision)};}
      if(rows.length<500)break;
    }
    return out;
  }
  async function push(rows){
    if(!rows.length)return {};
    return check(await client.rpc("planner_sync_push",{changes:rows}));
  }
  function keepBaseline(owner,rows){localStorage.setItem(BASE,JSON.stringify({owner,rows}));}
  function validHabit(t){return Array.isArray(t)&&typeof t[0]==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(t[0])&&t.slice(1,6).every(x=>typeof x==="string"&&!/[<>]/.test(x))}
  function validatePull(k,v){
    if(v===null)return;
    if(k==="planner-custom-habits"){if(!Array.isArray(v)||!v.every(validHabit))throw Error("A cloud habit needs review");return}
    if(k==="planner-habit-overrides"){if(typeof v!=="object"||Array.isArray(v)||!Object.entries(v).every(([id,t])=>validHabit(t)&&id===t[0]))throw Error("A cloud habit edit needs review");return}
    if(k==="planner-paused-habits"){if(!Array.isArray(v)||!v.every(x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(x)))throw Error("A paused habit needs review");return}
    if(typeof v!=="object"||Array.isArray(v))throw Error("A cloud record needs review");
  }
  function safePullNow(){
    return !document.querySelector(".modal.open, #habitReport.active")&&!["INPUT","TEXTAREA","SELECT"].includes(document.activeElement?.tagName);
  }
  async function connectDevice(){
    if(!user)throw Error("Sign in first");
    const previous=baseline();
    if(previous&&previous.owner!==user.id)throw Error("This device was connected to a different account. No automatic account switch is allowed");
    const local=snapshot(),remote=await remoteRows();
    if(Object.keys(remote).length){
      const all=new Set([...Object.keys(local),...Object.keys(remote)]);
      if(![...all].every(k=>equal(value(local,k),rv(remote,k))))throw Error("A cloud copy already exists and is different from this device. Merge review is required; neither copy has been overwritten");
      keepBaseline(user.id,remote);
      blocked=false;setControls();message("This device matches the cloud copy and is connected.");return;
    }
    const dayCount=Object.keys(local).filter(k=>k.startsWith("planner-v3-")).length;
    if(!window.confirm("This will copy "+dayCount+" saved day records, your habits and notes from this device into your private Planner account. It will not delete the original records. Continue?"))return;
    if(!localStorage.getItem(BACKUP))localStorage.setItem(BACKUP,JSON.stringify({at:new Date().toISOString(),state:local}));
    const changes=Object.entries(local).map(([key,value])=>({key,value,revision:0}));
    const revisions=await push(changes);
    const rows={};
    for(const change of changes){const revision=Number(revisions[change.key]);if(!Number.isSafeInteger(revision)||revision<1)throw Error("Cloud verification is incomplete");rows[change.key]={value:change.value,revision};}
    const verified=await remoteRows();
    if(!Object.keys(rows).every(k=>own(verified,k)&&verified[k].revision===rows[k].revision&&equal(verified[k].value,rows[k].value)))throw Error("Cloud verification is incomplete");
    keepBaseline(user.id,rows);
    blocked=false;setControls();message("Connected. Copied and verified "+dayCount+" saved day records. Your local history remains intact.");
  }
  async function sync(){
    if(!user)return;
    const b=baseline();if(!b||b.owner!==user.id)return;
    const remote=await remoteRows(),local=snapshot();
    const p=plan(local,b.rows,remote);
    if(p.conflicts.length){blocked=true;setControls();message("Sync paused: "+p.conflicts.length+" record(s) changed both here and in the cloud. Both versions are preserved. Ask ChatGPT to review the conflict.");return;}
    if(p.pull.length){for(const k of p.pull)validatePull(k,rv(remote,k));}
    const revisions=await push(p.push);
    for(const change of p.push){let revision=Number(revisions[change.key]);if(!Number.isSafeInteger(revision)||revision<1)throw Error("Cloud write not verified");p.next[change.key]={value:change.value,revision};}
    let applied=0;
    if(safePullNow()&&p.pull.length){
      const latest=snapshot();
      for(const k of p.pull){
        if(!equal(value(latest,k),value(local,k)))continue;
        const v=rv(remote,k);
        if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,JSON.stringify(v));
        if(own(remote,k))p.next[k]=remote[k];applied++;
      }
    }
    keepBaseline(user.id,p.next);
    if(applied&&typeof window.PlannerCloudRefresh==="function")window.PlannerCloudRefresh();
    blocked=false;setControls();
    message(p.pull.length>applied?"Your local changes are saved. Cloud changes will appear when you leave the current editing screen.":"Synced at "+new Date().toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})+".");
  }
  async function init(){
    if(initialized)return;
    const {createClient}=await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/+esm");
    client=createClient(config.url,config.key,{auth:{storageKey:"planner-cloud-auth-v1",persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    const result=await client.auth.getSession();
    if(result.error)throw Error(result.error.message);
    user=result.data.session?.user||null;
    initialized=true;
    client.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;setControls()});
    setControls();
    if(user&&baseline()?.owner===user.id)await sync();
    else if(user)message("Signed in. Open this on your usual Planner device, then choose Back up & connect to import your existing history.");
  }
  trigger.addEventListener("click",()=>{if(!dialog.open)dialog.showModal();run(init)});
  $("pcClose").onclick=()=>dialog.close();
  $("pcSignIn").onclick=()=>run(async()=>{await init();const email=$("pcEmail").value.trim(),password=$("pcPassword").value;if(!email||!password)throw Error("Enter your email and password");const data=check(await client.auth.signInWithPassword({email,password}));user=data.user;$("pcPassword").value="";blocked=false;setControls();message("Signed in. Connect this device to copy its existing history, or sync if it is already connected.")});
  $("pcMagic").onclick=()=>run(async()=>{await init();const email=$("pcEmail").value.trim();if(!email)throw Error("Enter your existing Planner email");check(await client.auth.signInWithOtp({email,options:{shouldCreateUser:false,emailRedirectTo:config.redirect}}));message("Check your email. If it includes a code, enter it here. If it opens a sign-in link in a different browser, return to your original Planner before importing anything.")});
  $("pcVerify").onclick=()=>run(async()=>{await init();const email=$("pcEmail").value.trim(),token=$("pcCode").value.trim();if(!email||!token)throw Error("Enter your email and email code");const data=check(await client.auth.verifyOtp({email,token,type:"email"}));user=data.user;setControls();message("Signed in. Connect this device to copy your existing history.")});
  $("pcImport").onclick=()=>run(connectDevice);
  $("pcSync").onclick=()=>run(sync);
  $("pcLogout").onclick=()=>run(async()=>{check(await client.auth.signOut({scope:"local"}));user=null;blocked=false;setControls();message("Disconnected. Your local history and cloud copy are preserved.")});
  let debounce;
  function schedule(){if(!initialized||!user||busy||blocked||document.hidden)return;clearTimeout(debounce);debounce=setTimeout(()=>run(sync),1200)}
  window.PlannerCloudNotify=schedule;
  document.addEventListener("click",e=>{if(!dialog.contains(e.target)&&!box.contains(e.target))schedule()});
  window.addEventListener("focus",schedule);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)schedule()});
  setInterval(()=>{if(initialized&&user&&!busy&&!blocked&&!document.hidden&&baseline()?.owner===user.id)run(sync)},20000);
  // Only load the remote SDK automatically when the device was previously linked
  // or the user is returning from a sign-in link.
  if(localStorage.getItem(BASE)||localStorage.getItem("planner-cloud-auth-v1")||/access_token=|code=/.test(location.hash+" "+location.search))run(init);
})({"url":"https://cuskrbjngfyffmgpdicu.supabase.co","key":"sb_publishable_drg850O15PbD4RCYmgHCiA_s8fc2jNu","redirect":"https://francesdsanders-png.github.io/Planner/"});
