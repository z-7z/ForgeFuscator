(function(){
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const KW=new Set("local function end if then else elseif for in do while repeat until return break continue and or not type export typeof nil true false".split(" "));
const BI=new Set("print warn error assert pairs ipairs tostring tonumber setmetatable getmetatable require game workspace task math string table Vector3 CFrame Instance".split(" "));
const OPTS=[
["compact","Compact Output","Fewer padding regions and one shared symbol decoder.",0],
["compress","Compress Output","LZSS-compresses sealed payloads before encryption; decrypted after the Poly1305 check. Much smaller files, encryption unchanged.",0],
["robloxMode","Roblox Mode","No loadstring/setfenv/getfenv reliance; for restricted hosts.",0],
["antiTamper","Anti Tamper","Authenticated payload and integrity checks.",0],
["runtimeStateChain","Runtime State Chain","Rejects replayed or out-of-order regions.",0],
["lazyRegions","Lazy Bytecode Regions","Splits large payloads into authenticated regions.",0],
["antiDumper","Anti Dumper","Timing guard that wipes all sealed regions on pause or error paths.",0],
["antiConstant","Anti Constant","Masks string constants with per-literal random multi-byte add/xor chains.",0],
["decoys","Decoy Regions","Extra junk regions that look real and punish dumpers; harmless to normal runs.",0],
["bogusFlow","Bogus Flow","Impossible dead branches that bloat decompiler output; harmless to normal runs.",0],
["stringSplit","String Scatter","Split plain string literals into concatenated fragments; no string stays contiguous in bytecode.",0],
["randomVM","Random VM","Recompiles supported scripts into a per-build randomized bytecode VM: shuffled opcodes, masked instruction encoding, random register file and dispatch order.",0],
["nativeExec","Native Exec","Loads the payload via the host loadstring: original Luau speed; encryption unchanged, but weaker anti-dump than the custom VM.",0],
["doubleEncryption","Double Encryption","Independent second ChaCha20-Poly1305 layer on payload chunks with its own HKDF-derived key.",0],
["tripleEncryption","Triple Encryption","Third ChaCha20-Poly1305 layer with its own HKDF-derived key; the payload key exists only as the runtime XOR of two shares. Part of Max protection.",0],
["quadrupleEncryption","Quadruple Encryption","Fourth ChaCha20-Poly1305 layer with its own HKDF-derived key; with Triple enabled the payload key is split across two shares AND payload chunks sit behind four independent AEAD wraps in a per-build random order. Part of Max protection.",0],
["integrityHmac","Integrity HMAC","Sealed integrity chunk that verifies the bootstrap state, envelope order and budget at runtime; a patched artifact aborts before the payload runs.",0],
["antiEnvProbe","Anti Environment Probe","Detects sandbox/probe environments (hooks on loadstring, injected globals) and fails closed. Best-effort.",0],
["antiLogger","Anti Logger","Detects sandbox loggers that wrap environment functions (lost builtin identity, per-call timing overhead, post-boot hook drift); on detection it wipes all chunks and fails silently with decoy tokens. Best-effort.",0],
["dumperGuard","Dumper Guard","Checks the running host player name against a masked blacklist of known fake dumper accounts (names never appear in the artifact); on a match it prints a detection banner, then locks the sandbox in a CPU/memory burn loop until it crashes.",0],
["traceResistant","Trace Resistant","Keeps all runtime state in persistent tables instead of locals, so getlocal-style sandbox loggers see almost nothing per step. Pairs well with Anti Logger.",0],
["coroutineIsolate","Coroutine Isolation","Runs the payload inside a coroutine so main-thread debug hooks (sethook/getlocal loggers) cannot trace its execution. Best-effort.",0],
["controlFlowPartial","Control Flow Partial","Flatten Roblox-style or larger sources too; falls back safely if the flattener rejects the source.",0],
["controlFlow","Control Flow","Source flattening for eligible scripts.",0],
["antiHook","Anti Hook","Best-effort checks for replaced runtime functions.",0],
["sensitiveProfiles","Sensitive Function Profiles","Protects explicit --!protect regions independently.",0],
["vmFieldRenaming","VM Field Renaming","Renames internal VM fields per build.",0],
["encryptedVm","Encrypted VM","Loads the VM from an authenticated encrypted region.",1],
["hybridMode","Hybrid Mode","Uses native adapter regions when available.",1],
["runtimeLease","Runtime Lease","Requires a configured host adapter and signed lease.",1]];;
const SAMPLE=`type User = {\n    name: string,\n    score: number,\n}\n\nlocal function greet<T>(user: User): string\n    return \`Hello {user.name}\`\nend\n\nprint(greet({\n    name = "Odai",\n    score = 100,\n}))\n`;
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
  let S=store.get("luau-ide",null)||{files:[{id:1,name:"main.luau",content:SAMPLE}],open:[1],active:1,next:2,opts:{},fmt:"Single file",build:"",wrap:false,font:13};
let dirty=new Set(),outText="",ta=$("#ta"),hl=$("#hl"),gut=$("#gutter");
const cur=()=>S.files.find(f=>f.id===S.active);
const esc=s=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const sp=(c,t)=>`<span class="${c}">${esc(t)}</span>`;

function highlight(src){
  let out="",i=0,n=src.length,last="",m;
  const ident=/[A-Za-z_][A-Za-z0-9_]*/y,num=/0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(\.\d[\d_]*)?([eE][+-]?\d+)?|\.\d+/y,long=/\[(=*)\[/y;
  while(i<n){
    const ch=src[i];
    if(ch==="-"&&src[i+1]==="-"){
      long.lastIndex=i+2;let e;
      if((m=long.exec(src))){const close="]"+m[1]+"]",j=src.indexOf(close,i+2+m[0].length);e=j<0?n:j+close.length}
      else{e=src.indexOf("\n",i);if(e<0)e=n}
      out+=sp("c",src.slice(i,e));i=e;continue}
    if(ch==="["){long.lastIndex=i;if((m=long.exec(src))){const close="]"+m[1]+"]",j=src.indexOf(close,i+m[0].length),e=j<0?n:j+close.length;out+=sp("s",src.slice(i,e));i=e;last="s";continue}}
    if(ch==='"'||ch==="'"){let j=i+1;while(j<n&&src[j]!==ch&&src[j]!=="\n"){if(src[j]==="\\")j++;j++}j=Math.min(j+1,n);out+=sp("s",src.slice(i,j));i=j;last="s";continue}
    if(ch==="`"){let j=i+1,seg=i;out+="";while(j<n&&src[j]!=="`"){
        if(src[j]==="\\"){j+=2;continue}
        if(src[j]==="{"){out+=sp("s",src.slice(seg,j));let d=1,k=j+1;while(k<n&&d){if(src[k]==="{")d++;else if(src[k]==="}")d--;k++}out+=sp("i",src.slice(j,k));j=seg=k;continue}
        j++}
      j=Math.min(j+1,n);out+=sp("s",src.slice(seg,j));i=j;last="s";continue}
    if(ch==="@"){ident.lastIndex=i+1;if((m=ident.exec(src))){out+=sp("a","@"+m[0]);i+=m[0].length+1;continue}}
    num.lastIndex=i;if(/[\d.]/.test(ch)&&(m=num.exec(src))&&m.index===i){out+=sp("n",m[0]);i+=m[0].length;last="n";continue}
    ident.lastIndex=i;
    if((m=ident.exec(src))){
      const w=m[0],rest=src.slice(i+w.length,i+w.length+40),prev=src.slice(Math.max(0,i-3),i);
      let c="";
      if(KW.has(w)&&last!=="."&&last!==":")c="k";
      else if(last==="function"||/^\s*\(/.test(rest)&&last!=="type")c="f";
      else if(last===":"||last==="::"||last==="->"||last==="type"||last==="<"||/^[A-Z][a-z]+[A-Z]?/.test(w)&&/^\s*[=,>)}]/.test(rest)&&!BI.has(w))c="t";
      else if(BI.has(w))c="p";
      else if(/^\s*=(?!=)/.test(rest)&&/[{,\n]\s*$/.test(src.slice(Math.max(0,i-20),i)))c="p";
      out+=c?sp(c,w):esc(w);i+=w.length;last=KW.has(w)?w:(prev.trim().endsWith(".")?"id":"id");
      if(w==="type"||w==="function")last=w;continue}
    if(/[+\-*\/%^#=~<>:.,;(){}\[\]&|]/.test(ch)){let op=ch;if(src.startsWith("::",i)||src.startsWith("->",i)||src.startsWith("..",i))op=src.slice(i,i+2);
      out+=/[(){}\[\],;]/.test(ch)?esc(op):sp("o",op);i+=op.length;last=op==="."?".":op;continue}
    out+=esc(ch);i++;if(!/\s/.test(ch))last=ch}
  return out}

function render(){
  const v=ta.value;hl.innerHTML=highlight(v)+"\n";
  const cnt=v.split("\n").length;gut.textContent=Array.from({length:cnt},(_,i)=>i+1).join("\n");syncScroll();updatePos()}
function syncScroll(){hl.scrollTop=ta.scrollTop;hl.scrollLeft=ta.scrollLeft;gut.scrollTop=ta.scrollTop}
function updatePos(){const b=ta.value.slice(0,ta.selectionStart).split("\n");$("#pos").textContent=`Ln ${b.length}, Col ${b[b.length-1].length+1}`}

let timer;
function state(t,c){const e=$("#saveState");e.textContent=t;e.className=c}
function persist(now){state("Saving","busy");clearTimeout(timer);timer=setTimeout(()=>{store.set("luau-ide",S);state(dirty.size?"Unsaved":"Saved",dirty.size?"un":"ok")},now?0:500)}

function load(){const f=cur();ta.value=f?f.content:"";ta.disabled=!f;render()}
function drawTabs(){
  $("#tabs").innerHTML=S.open.map(id=>{const f=S.files.find(x=>x.id===id);return f?`<div class="tab${id===S.active?" on":""}" data-id="${id}">${esc(f.name)}${dirty.has(id)?'<i class="dot"></i>':""}<button class="x" data-x="${id}" aria-label="Close">&times;</button></div>`:""}).join("")}
function drawTree(){
  $("#tree").innerHTML=S.files.map(f=>`<li data-id="${f.id}" class="${f.id===S.active?"on":""}">${esc(f.name)}<small>${f.content.split("\n").length}</small></li>`).join("")||'<li>No files. Press + to create one.</li>'}
function draw(){drawTabs();drawTree()}
function openFile(id){if(!S.open.includes(id))S.open.push(id);S.active=id;load();draw();persist()}
function closeFile(id){S.open=S.open.filter(x=>x!==id);if(S.active===id)S.active=S.open[S.open.length-1]??null;load();draw();persist()}
function toast(t){const e=$("#toast");e.textContent=t;e.hidden=false;clearTimeout(e._t);e._t=setTimeout(()=>e.hidden=true,1800)}
function validName(n){return n&&/\.(luau|lua|txt)$/i.test(n)}
function newFile(name,content){
  name=name||prompt("File name (.luau, .lua, .txt)","untitled.luau");if(name===null)return;
  if(!validName(name)){toast("Use .luau, .lua or .txt");return}
  if(S.files.some(f=>f.name===name)){toast("Name already exists");return}
  const f={id:S.next++,name,content:content??""};S.files.push(f);openFile(f.id)}
function download(name,text){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type:"text/plain"}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500)}

function apiOptions(){
  const o=S.opts||{};
  if(S.protection){
    // v3.13.17.1: the checkbox panel stores UI-aliased keys (vmFieldRenaming,
    // encryptedVm, hybridMode) and localStorage can hold stale keys from older
    // UI versions. Sending them raw made the server reject every request with
    // "Request failed" (same class of bug as v3.12.1). Forward only real option
    // names; aliases are mapped, unknown keys are dropped.
    const alias={vmFieldRenaming:"renameVM",encryptedVm:"hideVM",hybridMode:"hybrid"};
    const real=new Set(["antiTamper","antiHook","renameVM","hideVM","hybrid","controlFlow","runtimeStateChain","lazyRegions","sensitiveProfiles","runtimeLease","robloxMode","compact","antiDumper","antiConstant","compress","decoys","bogusFlow","stringSplit","controlFlowPartial","randomVM","doubleEncryption","antiEnvProbe","antiLogger","traceResistant","coroutineIsolate","nativeExec","dumperGuard","tripleEncryption","quadrupleEncryption","integrityHmac"]);
    const explicit={protection:S.protection};
    for(const k of Object.keys(o)){const rk=alias[k]||k;if(real.has(rk))explicit[rk]=o[k]!==undefined?!!o[k]:false;}
    return explicit;
  }
  return {antiTamper:!!o.antiTamper,antiHook:!!o.antiHook,renameVM:!!o.vmFieldRenaming,hideVM:!!o.encryptedVm,hybrid:!!o.hybridMode,controlFlow:!!o.controlFlow,runtimeStateChain:o.runtimeStateChain!==false,lazyRegions:o.lazyRegions!==false,sensitiveProfiles:!!o.sensitiveProfiles,runtimeLease:!!o.runtimeLease,robloxMode:!!o.robloxMode,compact:!!o.compact,antiDumper:!!o.antiDumper,antiConstant:!!o.antiConstant,compress:!!o.compress,decoys:!!o.decoys,bogusFlow:!!o.bogusFlow,stringSplit:!!o.stringSplit,controlFlowPartial:!!o.controlFlowPartial,randomVM:!!o.randomVM,doubleEncryption:!!o.doubleEncryption,antiEnvProbe:!!o.antiEnvProbe,antiLogger:!!o.antiLogger,traceResistant:!!o.traceResistant,coroutineIsolate:!!o.coroutineIsolate,nativeExec:!!o.nativeExec,dumperGuard:!!o.dumperGuard,tripleEncryption:!!o.tripleEncryption,quadrupleEncryption:!!o.quadrupleEncryption,integrityHmac:!!o.integrityHmac};
}
function renderStats(ms){
  let el=document.getElementById("outStats");
  if(!el){el=document.createElement("div");el.id="outStats";el.style.cssText="margin:4px 0 2px;font:12px/1.5 system-ui,sans-serif;color:#9aa0b0;display:flex;gap:14px;flex-wrap:wrap";$("#outText").parentNode.insertBefore(el,$("#outText"))}
  const o=apiOptions();const layers=Object.values(o).filter(v=>v===true).length;
  const kb=(new Blob([outText]).size/1024).toFixed(1);
  el.innerHTML="<span>Size: "+kb+" KB</span><span>Build time: "+Math.round(ms)+" ms</span><span>Layers: "+layers+"</span>";
}

ta.addEventListener("input",()=>{const f=cur();if(!f)return;f.content=ta.value;dirty.add(f.id);render();drawTabs();persist()});
ta.addEventListener("scroll",syncScroll);
["keyup","click"].forEach(e=>ta.addEventListener(e,updatePos));
ta.addEventListener("keydown",e=>{
  if(e.key==="Tab"){e.preventDefault();
    const s=ta.selectionStart,en=ta.selectionEnd,v=ta.value;
    if(e.shiftKey||v.slice(s,en).includes("\n")){
      const a=v.lastIndexOf("\n",s-1)+1,blk=v.slice(a,en).split("\n");
      const nb=blk.map(l=>e.shiftKey?l.replace(/^( {1,4}|\t)/,""):"    "+l).join("\n");
      ta.setSelectionRange(a,en);document.execCommand("insertText",false,nb);ta.setSelectionRange(a,a+nb.length)}
    else document.execCommand("insertText",false,"    ")}
  else if(e.key==="Enter"){const s=ta.selectionStart,ls=ta.value.lastIndexOf("\n",s-1)+1,line=ta.value.slice(ls,s);
    let ind=line.match(/^\s*/)[0];if(/(\bthen|\bdo|\bfunction\b.*\)|\brepeat|\belse|[{(])\s*$/.test(line))ind+="    ";
    e.preventDefault();document.execCommand("insertText",false,"\n"+ind)}});

document.addEventListener("keydown",e=>{
  const mod=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
  if(mod&&k==="s"){e.preventDefault();dirty.clear();persist(true);drawTabs();toast("Saved")}
  else if(mod&&(k==="f"||k==="h")){e.preventDefault();$("#find").hidden=false;$(k==="f"?"#findIn":"#replIn").focus()}
  else if(mod&&k==="g"){e.preventDefault();gotoLine()}
  else if(mod&&k==="k"){e.preventDefault();openPalette()}
  else if(e.key==="Escape"){$("#palette").hidden=true;$("#ctx").hidden=true;$("#find").hidden=true}});

function gotoLine(){const n=parseInt(prompt("Go to line"),10);if(!n)return;const lines=ta.value.split("\n");let p=0;for(let i=0;i<Math.min(n-1,lines.length-1);i++)p+=lines[i].length+1;ta.focus();ta.setSelectionRange(p,p);ta.scrollTop=(n-5)*parseFloat(getComputedStyle(ta).lineHeight);updatePos()}
function findNext(){const q=$("#findIn").value;if(!q)return;let i=ta.value.indexOf(q,ta.selectionEnd);if(i<0)i=ta.value.indexOf(q);if(i<0){toast("No matches");return}ta.focus();ta.setSelectionRange(i,i+q.length)}
$("#findNext").onclick=findNext;$("#findIn").onkeydown=e=>{if(e.key==="Enter")findNext()};
$("#replAll").onclick=()=>{const q=$("#findIn").value;if(!q||!cur())return;const c=ta.value.split(q).length-1;ta.focus();ta.select();document.execCommand("insertText",false,ta.value.split(q).join($("#replIn").value));toast(c+" replaced")};
$("#findClose").onclick=()=>$("#find").hidden=true;

$("#activity").onclick=e=>{const b=e.target.closest("button");if(!b)return;const p=$("#panel"),same=b.classList.contains("on");
  if(same)p.classList.toggle("closed");else{p.classList.remove("closed");$$(".activity button").forEach(x=>x.classList.toggle("on",x===b));$$(".pane").forEach(x=>x.classList.toggle("on",x.dataset.pane===b.dataset.view))}};
$("#tabs").onclick=e=>{const x=e.target.closest("[data-x]");if(x)return closeFile(+x.dataset.x);const t=e.target.closest(".tab");if(t)openFile(+t.dataset.id)};
$("#tree").onclick=e=>{const li=e.target.closest("li[data-id]");if(li){openFile(+li.dataset.id);if(innerWidth<760)$("#panel").classList.add("closed")}};
let ctxId=null;
$("#tree").oncontextmenu=e=>{const li=e.target.closest("li[data-id]");if(!li)return;e.preventDefault();ctxId=+li.dataset.id;const c=$("#ctx");c.hidden=false;c.style.left=Math.min(e.clientX,innerWidth-150)+"px";c.style.top=e.clientY+"px"};
document.addEventListener("click",e=>{if(!e.target.closest("#ctx"))$("#ctx").hidden=true});
$("#ctx").onclick=e=>{const a=e.target.dataset.a,f=S.files.find(x=>x.id===ctxId);$("#ctx").hidden=true;if(!f)return;
  if(a==="rename"){const n=prompt("New name",f.name);if(n&&validName(n)&&!S.files.some(x=>x.name===n)){f.name=n;draw();persist()}else if(n)toast("Invalid or duplicate name")}
  if(a==="dup")newFile(f.name.replace(/(\.\w+)$/,"-copy$1"),f.content);
  if(a==="export")download(f.name,f.content);
  if(a==="del"&&confirm("Delete "+f.name+"?")){S.files=S.files.filter(x=>x!==f);closeFile(f.id);draw()}};
$("#newFile").onclick=()=>newFile();
$("#exportBtn").onclick=()=>{const f=cur();f?download(f.name,f.content):toast("No file open")};
$("#importBtn").onclick=()=>$("#importInput").click();
$("#importInput").onchange=e=>{const f=e.target.files[0];if(!f)return;if(!validName(f.name)){toast("Use .luau, .lua or .txt");return}const r=new FileReader();r.onload=()=>newFile(f.name,String(r.result));r.readAsText(f);e.target.value=""};
$("#globalSearch").oninput=e=>{const q=e.target.value.toLowerCase(),box=$("#searchResults");if(!q){box.innerHTML="";return}
  box.innerHTML=S.files.flatMap(f=>f.content.split("\n").map((l,i)=>l.toLowerCase().includes(q)?`<li data-id="${f.id}">${esc(f.name)}:${i+1}<small>${esc(l.trim().slice(0,24))}</small></li>`:"").filter(Boolean)).join("")||"<li>No results</li>"};
$("#searchResults").onclick=e=>{const li=e.target.closest("li[data-id]");if(li)openFile(+li.dataset.id)};

$("#obfOptions").innerHTML=OPTS.map(([k,l,t,w])=>{const checked=S.opts[k]!==undefined?S.opts[k]:(k==="runtimeStateChain"||k==="lazyRegions");return `<label class="row" title="${t}"><span>${l}${w?"<em>May need a native adapter</em>":""}</span><input type="checkbox" class="sw" data-opt="${k}"${checked?" checked":""}></label>`}).join("");
$("#obfOptions").onchange=e=>{S.opts[e.target.dataset.opt]=e.target.checked;persist()};

const WEB_PRESETS={balanced:{controlFlow:true,antiDumper:true,antiConstant:true,compact:true,compress:true,antiEnvProbe:true},max:{controlFlow:true,controlFlowPartial:true,antiHook:true,antiDumper:true,antiConstant:true,stringSplit:true,sensitiveProfiles:true,decoys:true,bogusFlow:true,compact:true,compress:true,antiLogger:true,traceResistant:true,coroutineIsolate:true,antiEnvProbe:true,randomVM:true,doubleEncryption:true,tripleEncryption:true,quadrupleEncryption:true,dumperGuard:true},roblox:{robloxMode:true,antiDumper:true,antiConstant:true,decoys:true,compact:true,compress:true,antiEnvProbe:true,dumperGuard:true}};
function refreshOptBoxes(){$$("#obfOptions .sw").forEach(el=>{const k=el.dataset.opt;el.checked=S.opts[k]!==undefined?S.opts[k]:(k==="runtimeStateChain"||k==="lazyRegions")})}
const presetRow=document.createElement("div");
presetRow.style.cssText="padding:10px 0 0";
presetRow.innerHTML='<label class="lbl">Protection level</label><select id="protectionSel" style="width:100%;margin:0 0 8px;background:inherit;color:inherit;border:1px solid #3a3f4b;border-radius:6px;padding:6px">'+["","fast","balanced","max","roblox"].map(p=>'<option value="'+p+'">'+(p?(p.charAt(0).toUpperCase()+p.slice(1)):"None (manual options)")+"</option>").join("")+'</select><label class="lbl">Presets</label><div style="display:flex;gap:6px">'+["balanced","max","roblox"].map(p=>'<button data-preset="'+p+'" style="flex:1">'+p.charAt(0).toUpperCase()+p.slice(1)+"</button>").join("")+"</div>";
$("#obfOptions").appendChild(presetRow);
const protSel=presetRow.querySelector("#protectionSel");
protSel.value=S.protection||"";
protSel.onchange=()=>{S.protection=protSel.value||null;if(S.protection)S.opts={};refreshOptBoxes();persist();toast(S.protection?S.protection+" protection level applied":"Protection level cleared")};
presetRow.onclick=e=>{const b=e.target.closest("[data-preset]");if(!b)return;S.protection=null;protSel.value="";S.opts=Object.assign({},S.opts,WEB_PRESETS[b.dataset.preset]);refreshOptBoxes();persist();toast(b.dataset.preset+" preset applied")};
$("#optFormat").value=S.fmt;$("#optFormat").onchange=e=>{S.fmt=e.target.value;persist()};
  $("#optBuild").value=S.build;$("#optBuild").oninput=e=>{S.build=e.target.value;persist()};

async function run(){
  const b=$("#runBtn"),bar=$("#bar"),fill=bar.firstElementChild,f=cur();b.className="primary";
  if(!f||!f.content.trim()){b.textContent="Nothing to obfuscate";b.classList.add("err");setTimeout(()=>{b.textContent="Obfuscate";b.className="primary"},1800);return}
  const t0=performance.now();
  b.disabled=true;bar.classList.add("on");fill.style.width="18%";b.textContent="Connecting...";
  try{
    const response=await fetch("/api/obfuscate",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({source:f.content,options:apiOptions()})});
    fill.style.width="72%";b.textContent="Processing...";
    const data=await response.json().catch(()=>({}));
    if(!response.ok||typeof data.code!=="string")throw new Error(data.error||"Obfuscation request failed.");
    outText=data.code;$("#outText").textContent=outText;fill.style.width="100%";renderStats(performance.now()-t0);b.disabled=false;b.textContent="Done";b.classList.add("ok");toast(data.manifest?"Obfuscated, signed and manifested":data.signature?"Obfuscated and signed":"Obfuscated successfully");
    setTimeout(()=>{b.textContent="Obfuscate";b.className="primary";bar.classList.remove("on");fill.style.width="0"},1600);
  }catch(error){
    b.disabled=false;b.textContent="Failed";b.classList.add("err");bar.classList.remove("on");fill.style.width="0";$("#outText").textContent=error.message||"Obfuscation request failed.";toast(error.message||"Obfuscation failed");
    setTimeout(()=>{b.textContent="Obfuscate";b.className="primary"},2200);
  }
}
$("#runBtn").onclick=run;
$("#outCopy").onclick=()=>outText?navigator.clipboard.writeText(outText).then(()=>toast("Copied")):toast("No output");
$("#outDl").onclick=()=>outText?download((S.build||"output")+".luau",outText):toast("No output");
$("#outClear").onclick=()=>{outText="";$("#outText").textContent="No output yet. Run Obfuscate to see a result."};

function applyPrefs(){$("#editor").classList.toggle("wrap",S.wrap);$("#setWrap").checked=S.wrap;document.documentElement.style.setProperty("--fs",S.font+"px");$("#setFont").value=S.font;render()}
$("#setWrap").onchange=e=>{S.wrap=e.target.checked;applyPrefs();persist()};
$("#setFont").oninput=e=>{S.font=+e.target.value;applyPrefs();persist()};
$("#clearData").onclick=()=>{if(confirm("Delete all files and settings stored in this browser?")){try{localStorage.removeItem("luau-ide")}catch(e){}location.reload()}};

const CMDS=[["New file",()=>newFile()],["Save",()=>{dirty.clear();persist(true);drawTabs()}],["Find",()=>{$("#find").hidden=false;$("#findIn").focus()}],["Go to line",gotoLine],["Toggle word wrap",()=>{S.wrap=!S.wrap;applyPrefs();persist()}],["Run Obfuscate",run],["Export file",()=>$("#exportBtn").click()]];
function openPalette(){$("#palette").hidden=false;$("#palIn").value="";fillPal("");$("#palIn").focus()}
function fillPal(q){$("#palList").innerHTML=CMDS.map((c,i)=>c[0].toLowerCase().includes(q)?`<li data-i="${i}">${c[0]}</li>`:"").join("")}
$("#palIn").oninput=e=>fillPal(e.target.value.toLowerCase());
$("#palIn").onkeydown=e=>{if(e.key==="Enter"){const li=$("#palList li");if(li)li.click()}};
$("#palList").onclick=e=>{const li=e.target.closest("li");if(!li)return;$("#palette").hidden=true;CMDS[li.dataset.i][1]()};
$("#palette").onclick=e=>{if(e.target.id==="palette")e.target.hidden=true};

if(innerWidth<760)$("#panel").classList.add("closed");
if(!S.files.some(f=>f.id===S.active)&&S.files.length)S.active=S.files[0].id;
applyPrefs();load();draw();
})();
