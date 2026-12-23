import {FORMATS,THEMES,validateProject,routeDistance,segmentAt,searchCities} from "./model.mjs";
const $=id=>document.getElementById(id);
const canvas=$("map-canvas"),ctx=canvas.getContext("2d"),storageKey="travel-map-studio-v1";
let state,world,cities=[],playing=false,progress=0,frame=0,startTime=0,recording=null,loaded=false;
const presets={
  mena:{title:"Across the Mediterranean",names:["Tunis","La Marsa","Sidi Bou Said","Carthage","Sousse","Cairo","Giza","Madinah","Makkah","Jeddah","Muharraq","Manama"],note:"Ashar’s MENA trip · February 10–22, 2026. Cities from his travel notes; order, transport and connecting paths are illustrative and editable."},
  mexico:{title:"A week in Mexico",names:["Mexico City","Oaxaca"],note:"Ashar’s Mexico trip · March 22–28, 2025. Cities named in his travel notes; order and connecting paths are illustrative and editable."},
  world:{title:"The long way around",names:["New York","London","Istanbul","Dubai","Singapore","Tokyo","Honolulu","San Francisco","New York"],note:"A fictional round-the-world route, ready for your own adventures."},
  blank:{title:"My next adventure",names:[],note:"Start with a city from the offline list, or enter coordinates for anywhere else. Connecting paths are illustrative, not navigation directions."}
};
function status(text){$("status").textContent=text;}
function stopCopy(s){return {name:s.name,country:s.country,coords:[...s.coords]};}
function setPreset(key) {
  const p=presets[key];
  state={version:1,preset:key,title:p.title,stops:p.names.map(n=>stopCopy(cities.find(c=>c.name===n))),theme:state?.theme??"midnight",format:state?.format??"wide",view:state?.view??"globe",transport:"plane",duration:20,follow:!matchMedia("(prefers-reduced-motion: reduce)").matches,labels:true};
  progress=0;pause();sync();save();
}
function save() {
  try{localStorage.setItem(storageKey,JSON.stringify(state));$("save-state").textContent="Saved on this device";}
  catch{$("save-state").textContent="Use Save journey to keep edits";}
}
function changed(reset=false) {
  if(reset){pause();progress=0;}
  save();renderStops();updateUI();draw();
}
function sync() {
  $("trip-title").value=state.title;$("preset").value=state.preset;
  for(const key of ["transport","duration","format"]) $(key).value=state[key];
  for(const key of ["follow","labels"]) $(key).checked=state[key];
  for(const key of ["style","view"])document.querySelectorAll("[data-"+key+"]").forEach(b=>{
    const active=b.dataset[key]===state[key==="style"?"theme":key];b.classList.toggle("active",active);b.setAttribute("aria-pressed",active);
  });
  const [w,h]=FORMATS[state.format];canvas.width=w;canvas.height=h;$("stage").className="stage "+state.format;
  $("export-help").textContent="Silent video · "+w+" × "+h+" · export takes one playback";
  $("source-note").textContent=presets[state.preset].note;
  renderStops();updateUI();draw();
}
function renderStops() {
  const list=$("stops");list.replaceChildren();
  if(!state.stops.length){const li=document.createElement("li");li.className="empty";li.textContent="Every great trip starts somewhere. Add your first stop below.";list.append(li);}
  state.stops.forEach((s,i)=>{
    const li=document.createElement("li");li.className="stop";
    const number=document.createElement("span");number.className="stop-num";number.textContent=i+1;
    const name=document.createElement("span");name.className="stop-name";name.textContent=s.name;
    const country=document.createElement("small");country.textContent=s.country||"Custom place";name.append(country);
    const actions=document.createElement("span");actions.className="stop-actions";
    for(const [symbol,label,fn,disabled] of [
      ["↑","Move "+s.name+" up",()=>{[state.stops[i-1],state.stops[i]]=[state.stops[i],state.stops[i-1]];},i===0],
      ["↓","Move "+s.name+" down",()=>{[state.stops[i+1],state.stops[i]]=[state.stops[i],state.stops[i+1]];},i===state.stops.length-1],
      ["×","Remove "+s.name,()=>state.stops.splice(i,1),false]
    ]){const b=document.createElement("button");b.textContent=symbol;b.setAttribute("aria-label",label);b.title=label;b.disabled=disabled;b.onclick=()=>{fn();changed(true);};actions.append(b);}
    li.append(number,name,actions);list.append(li);
  });
  $("route-stats").textContent=state.stops.length+" stops · ~"+Math.round(routeDistance(state.stops)).toLocaleString()+" km";
}
function addStop(s) {
  if(state.stops.length>=60){status("This journey has reached the 60-stop limit.");return;}
  state.stops.push(stopCopy(s));$("place").value="";hideSuggestions();changed(true);
}
function hideSuggestions(){$("suggestions").hidden=true;$("place").setAttribute("aria-expanded","false");}
function search() {
  const q=$("place").value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  const list=$("suggestions");list.replaceChildren();if(!q){hideSuggestions();return;}
  const found=searchCities(cities,q);
  for(const c of found){const li=document.createElement("li"),b=document.createElement("button");b.type="button";b.textContent=c.name+", "+c.country;b.onclick=()=>addStop(c);li.append(b);list.append(li);}
  if(!found.length){const li=document.createElement("li"),s=document.createElement("span");s.textContent="Not in the offline list. Add it using coordinates below.";li.append(s);list.append(li);}
  list.hidden=false;$("place").setAttribute("aria-expanded","true");
}
function pause(){playing=false;cancelAnimationFrame(frame);updateUI();}
function play(){if(state.stops.length<2){status("Add at least two stops to animate your journey.");return;}if(progress>=1)progress=0;playing=true;startTime=performance.now()-progress*state.duration*1000;updateUI();frame=requestAnimationFrame(tick);}
function updateUI(){
  $("play").textContent=playing?"Ⅱ":"▶";$("play").setAttribute("aria-label",playing?"Pause animation":"Play animation");
  $("timeline").value=Math.round(progress*1000);
  const secs=Math.floor(progress*state.duration);$("time").textContent=Math.floor(secs/60)+":"+String(secs%60).padStart(2,"0")+" / "+Math.floor(state.duration/60)+":"+String(state.duration%60).padStart(2,"0");
}
function tick(now) {
  if(!playing)return;
  progress=Math.min(1,(now-startTime)/(state.duration*1000));draw();updateUI();
  if(progress>=1){
    playing=false;updateUI();
    if(recording){
      // captureStream emits canvas updates, not wall-clock stillness. Keep
      // producing the final frame so the downloaded video includes the hold.
      const hold=()=>{if(!recording)return;draw();frame=requestAnimationFrame(hold);};
      frame=requestAnimationFrame(hold);
      recording.timer=setTimeout(()=>finishRecording(false),850);
    }
    return;
  }
  frame=requestAnimationFrame(tick);
}
function draw() {
  if(!loaded)return;
  const w=canvas.width,h=canvas.height,c=THEMES[state.theme],portrait=state.format==="portrait";
  ctx.fillStyle=c.bg;ctx.fillRect(0,0,w,h);
  const stops=state.stops,coords=stops.map(s=>s.coords),seg=segmentAt(stops,progress);
  const overview=coords.length?d3.geoCentroid({type:"MultiPoint",coordinates:coords}):[20,20];
  if(!overview.every(Number.isFinite)){overview[0]=20;overview[1]=20;}
  const current=stops.length>1?d3.geoInterpolate(coords[seg.index],coords[seg.index+1])(d3.easeCubicInOut(seg.t)):coords[0]??overview;
  // Follow through arrival, including the final hold. Returning to a route
  // centroid can hide a distant destination behind the globe.
  const influence=state.follow?1:0;
  const center=d3.geoInterpolate(overview,current)(influence);
  const projection=state.view==="globe"
    ?d3.geoOrthographic().rotate([-center[0],-center[1],0]).translate([w*.5,h*(portrait?.53:.54)]).scale(Math.min(w*.44,h*.50)*(1+influence*.65)).clipAngle(90)
    :d3.geoNaturalEarth1().rotate([-overview[0],0]).fitExtent([[w*.04,h*.24],[w*.96,h*.87]],{type:"Sphere"});
  const path=d3.geoPath(projection,ctx),sphere={type:"Sphere"};
  ctx.save();ctx.beginPath();path(sphere);ctx.fillStyle=c.ocean;ctx.fill();
  ctx.beginPath();path(d3.geoGraticule10());ctx.strokeStyle=c.grid;ctx.lineWidth=.7;ctx.stroke();
  ctx.beginPath();path(world.land);ctx.fillStyle=c.land;ctx.fill();
  ctx.beginPath();path(world.borders);ctx.strokeStyle=c.border;ctx.lineWidth=.6;ctx.stroke();
  if(state.view==="globe"){
    ctx.save();ctx.beginPath();path(sphere);ctx.clip();
    const x=w*.5,y=h*(portrait?.53:.54),r=projection.scale(),shade=ctx.createRadialGradient(x-r*.35,y-r*.4,r*.1,x,y,r);
    shade.addColorStop(0,"#ffffff09");shade.addColorStop(.7,"#00000000");shade.addColorStop(1,"#00000088");
    ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);ctx.restore();
    ctx.beginPath();path(sphere);ctx.strokeStyle=c.grid;ctx.lineWidth=2;ctx.stroke();
  }
  // D3 clips spherical lines at the horizon and splits dateline crossings.
  for(let i=0;i<stops.length-1;i++){
    const a=coords[i],b=coords[i+1],line={type:"LineString",coordinates:[a,b]};
    ctx.beginPath();path(line);ctx.strokeStyle=c.accent;ctx.globalAlpha=.28;ctx.lineWidth=2;ctx.setLineDash([5,7]);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;
    if(i<=seg.index && progress>0){
      const end=i<seg.index?1:d3.easeCubicInOut(seg.t),interpolate=d3.geoInterpolate(a,b);
      const points=Array.from({length:65},(_,j)=>interpolate(j/64*end));
      ctx.beginPath();path({type:"LineString",coordinates:points});ctx.strokeStyle=c.accent;ctx.lineWidth=3.5;ctx.lineCap="round";ctx.stroke();
    }
  }
  const visible=p=>state.view!=="globe"||d3.geoDistance(p,center)<Math.PI/2-.015;
  const occupied=[];
  stops.forEach((s,i)=>{
    if(!visible(s.coords))return;
    const [x,y]=projection(s.coords);ctx.beginPath();ctx.arc(x,y,i<=seg.index?4.5:3,0,Math.PI*2);ctx.fillStyle=c.accent;ctx.fill();ctx.strokeStyle=c.bg;ctx.lineWidth=2;ctx.stroke();
    if(state.labels){
      const size=portrait?16:13;ctx.font="500 "+size+"px system-ui";
      const text=s.name,tw=ctx.measureText(text).width,ly=y-14,lx=Math.min(w-tw-12,Math.max(12,x+8));
      if(!occupied.some(r=>Math.abs(r.x-lx)<(r.w+tw)/2 && Math.abs(r.y-ly)<size+4)){
        ctx.lineWidth=4;ctx.strokeStyle=c.ocean;ctx.strokeText(text,lx,ly);ctx.fillStyle=c.ink;ctx.fillText(text,lx,ly);occupied.push({x:lx,y:ly,w:tw});
      }
    }
  });
  if(stops.length>1 && visible(current)){
    const p=projection(current),ahead=projection(d3.geoInterpolate(coords[seg.index],coords[seg.index+1])(Math.min(1,d3.easeCubicInOut(seg.t)+.005)));
    const angle=Math.atan2(ahead[1]-p[1],ahead[0]-p[0]);
    ctx.save();ctx.translate(...p);ctx.fillStyle=c.ink;ctx.shadowColor=c.bg;ctx.shadowBlur=8;
    if(state.transport==="plane"){
      ctx.rotate(angle);ctx.beginPath();ctx.moveTo(17,0);ctx.lineTo(-11,-5);ctx.lineTo(-7,0);ctx.lineTo(-11,5);ctx.closePath();ctx.fill();ctx.beginPath();ctx.moveTo(2,0);ctx.lineTo(-8,-14);ctx.lineTo(-12,-14);ctx.lineTo(-5,0);ctx.lineTo(-12,14);ctx.lineTo(-8,14);ctx.closePath();ctx.fill();
    }else{ctx.font="bold 27px system-ui";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText({car:"▰",train:"▤",walk:"●"}[state.transport],0,0);}
    ctx.restore();
  }
  ctx.restore();
  const pad=portrait?42:46;ctx.textAlign="left";ctx.textBaseline="alphabetic";
  ctx.fillStyle=c.accent;ctx.font="600 "+(portrait?14:12)+"px system-ui";ctx.letterSpacing="3px";ctx.fillText("A JOURNEY IN MOTION",pad,portrait?65:49);ctx.letterSpacing="0px";
  ctx.fillStyle=c.ink;let size=portrait?44:36;ctx.font="600 "+size+"px system-ui";
  const maxWidth=w-pad*2;
  while(ctx.measureText(state.title||"My adventure").width>maxWidth && size>19){size--;ctx.font="600 "+size+"px system-ui";}
  ctx.fillText(state.title||"My adventure",pad,portrait?123:98);
  ctx.fillStyle=c.muted;ctx.font=(portrait?15:12)+"px system-ui";ctx.fillText(stops.length+" STOPS  /  "+Math.round(routeDistance(stops)).toLocaleString()+" KM",pad,portrait?157:127);
  const from=stops[seg.index],to=stops[seg.index+1];
  ctx.fillStyle=c.accent;ctx.font="600 "+(portrait?13:10)+"px system-ui";
  ctx.fillText(progress>=1?"THE JOURNEY, REMEMBERED":progress===0?"YOUR STORY STARTS HERE":"ON THE WAY",pad,h-73);
  ctx.fillStyle=c.ink;ctx.font="500 "+(portrait?26:22)+"px system-ui";
  const caption=progress>=1?"What a way to go.":to?from.name+" → "+to.name:from?.name??"Where will you go?";
  let captionSize=portrait?26:22;
  while(ctx.measureText(caption).width>w-pad*2 && captionSize>14){ctx.font="500 "+(--captionSize)+"px system-ui";}
  ctx.fillText(caption,pad,h-37);
  ctx.fillStyle=c.muted;ctx.font="10px system-ui";ctx.textAlign="right";ctx.fillText("TRAVEL MAP STUDIO",w-pad,h-14);ctx.textAlign="left";
}
function download(blob,name) {
  if(!blob){status("Your browser could not create this file.");return;}
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function filename(){return (state.title||"my-journey").replace(/[^a-z0-9]+/gi,"-").replace(/^-|-$/g,"").toLowerCase()||"my-journey";}
function setLocked(lock){
  document.querySelectorAll(".editor input,.editor select,.editor button,.preview-toolbar button,.preview-toolbar select,.playback button,.playback input,#snapshot").forEach(e=>e.disabled=lock);
  document.querySelector(".import-button").style.pointerEvents=lock?"none":"";
  if(!lock)renderStops();
}
function finishRecording(cancelled){
  if(!recording)return;recording.cancelled=cancelled;clearTimeout(recording.timer);pause();
  if(recording.recorder.state!=="inactive")recording.recorder.stop();
}
function exportVideo(){
  if(recording){finishRecording(true);return;}
  if(state.stops.length<2){status("Add at least two stops before exporting.");return;}
  if(!canvas.captureStream || !window.MediaRecorder){status("Video export is not supported in this browser. Try current Chrome, Edge or Safari, or download a still image.");return;}
  pause();const previous=progress;progress=0;draw();let stream;
  try{
    const type=["video/mp4;codecs=avc1.42E01E","video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm","video/mp4"].find(t=>MediaRecorder.isTypeSupported(t));
    if(!type)throw new Error("This browser has no supported video encoder. Try Chrome, Edge or Safari.");
    stream=canvas.captureStream(30);const recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:5000000});
    const job={recorder,stream,chunks:[],cancelled:false,timer:0};recording=job;
    recorder.ondataavailable=e=>{if(e.data.size)job.chunks.push(e.data);};
    recorder.onerror=()=>{job.cancelled=true;status("Video encoding failed. Try a shorter video or another browser.");finishRecording(true);};
    recorder.onstop=()=>{
      stream.getTracks().forEach(t=>t.stop());recording=null;setLocked(false);$("export").textContent="Export video ↗";
      if(!job.cancelled){download(new Blob(job.chunks,{type:recorder.mimeType}),filename()+(recorder.mimeType.includes("mp4")?".mp4":".webm"));status(recorder.mimeType.includes("mp4")?"Your MP4 video is ready to share.":"Your WebM video is ready. Play it in Chrome or convert it to MP4 for social apps.");}
      else{progress=previous;draw();updateUI();status("Export cancelled. Keep this tab visible while exporting.");}
    };
    setLocked(true);$("export").textContent="Cancel export";status("Recording your journey… Keep this tab visible until the download starts.");recorder.start(250);play();
  }catch(e){stream?.getTracks().forEach(t=>t.stop());recording=null;setLocked(false);progress=previous;draw();status(e.message);}
}
document.addEventListener("visibilitychange",()=>{if(document.hidden){if(recording)finishRecording(true);else pause();}});
$("preset").onchange=()=>{setPreset($("preset").value);status("");};
$("trip-title").oninput=()=>{state.title=$("trip-title").value;save();draw();};
$("reverse").onclick=()=>{state.stops.reverse();changed(true);};
$("place").oninput=search;$("place").onkeydown=e=>{
  if(e.key==="Escape")hideSuggestions();
  if(e.key==="ArrowDown"){e.preventDefault();$("suggestions").querySelector("button")?.focus();}
};
$("add-form").onsubmit=e=>{e.preventDefault();$("suggestions").querySelector("button")?.click();};
document.addEventListener("click",e=>{if(!$("add-form").contains(e.target))hideSuggestions();});
$("coordinate-form").onsubmit=e=>{e.preventDefault();const name=$("custom-name").value.trim();if(!name)return;addStop({name,country:"Custom place",coords:[Number($("custom-lon").value),Number($("custom-lat").value)]});e.target.reset();};
for(const key of ["transport","duration","follow","labels"])$(key).onchange=()=>{pause();state[key]=key==="duration"?Number($(key).value):["follow","labels"].includes(key)?$(key).checked:$(key).value;changed();};
for(const key of ["style","view"])document.querySelectorAll("[data-"+key+"]").forEach(b=>b.onclick=()=>{state[key==="style"?"theme":key]=b.dataset[key];save();sync();});
$("format").onchange=()=>{state.format=$("format").value;save();sync();};
$("play").onclick=()=>playing?pause():play();$("restart").onclick=()=>{pause();progress=0;draw();updateUI();};
$("timeline").oninput=()=>{const next=Number($("timeline").value)/1000;pause();progress=next;draw();updateUI();};
$("snapshot").onclick=()=>canvas.toBlob(b=>download(b,filename()+".png"));
$("fullscreen").onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if($("stage").requestFullscreen)await $("stage").requestFullscreen();else status("Fullscreen isn't supported by this browser. Rotate your device for a larger preview.");}catch{status("Fullscreen is unavailable in this view.");}};
$("save-project").onclick=()=>download(new Blob([JSON.stringify(state,null,2)],{type:"application/json"}),filename()+".json");
$("open-project").onclick=()=>$("load-project").click();
$("load-project").onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  try{if(file.size>200000)throw new Error("This file is too large. Choose a saved journey JSON file.");const next=validateProject(JSON.parse(await file.text()));pause();state=next;progress=0;sync();save();status("Journey opened. Your changes are saved in this browser.");}catch(err){status("Couldn't open this journey: "+err.message);}finally{e.target.value="";}
};
$("export").onclick=exportVideo;
async function init(){
  try{
    const [mapResponse,cityResponse]=await Promise.all([fetch("./world.json"),fetch("./cities.json")]);
    if(!mapResponse.ok||!cityResponse.ok)throw new Error("Missing map data");
    const topology=await mapResponse.json();cities=await cityResponse.json();
    world={land:topojson.feature(topology,topology.objects.land),borders:topojson.mesh(topology,topology.objects.countries,(a,b)=>a!==b)};
    loaded=true;$("loading").hidden=true;
    try{const stored=localStorage.getItem(storageKey);if(stored)state=validateProject(JSON.parse(stored));}catch{/* A blocked store or old draft must not prevent opening the editor. */}
    if(state)sync();else setPreset("mena");
  }catch(e){$("loading").textContent="The map couldn't load. Please reload to try again.";status("Couldn't load the local map assets: "+e.message);}
}
init();
