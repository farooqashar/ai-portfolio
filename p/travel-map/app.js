import {FORMATS,THEMES,validateProject,routeDistance,distance,searchCities,sceneAt,playbackDuration,retimeProgress,formatMiles,smootherStep} from "./model.mjs";
const $=id=>document.getElementById(id);
const canvas=$("map-canvas"),ctx=canvas.getContext("2d"),storageKey="travel-map-studio-v1";
const planeShape=new Path2D("M26 0C24-3 16-3 5-3L0-4-9-19Q-11-21-13-18L-7-4-16-3-22-9Q-25-10-24-6L-22 0-24 6Q-25 10-22 9L-16 3-7 4-13 18Q-11 21-9 19L0 4 5 3C16 3 24 3 26 0Z");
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
  state={version:1,preset:key,title:p.title,stops:p.names.map(n=>stopCopy(cities.find(c=>c.name===n))),theme:state?.theme??"midnight",format:state?.format??"wide",view:state?.view??"globe",transport:"plane",duration:20,speed:state?.speed??1,follow:!matchMedia("(prefers-reduced-motion: reduce)").matches,labels:true};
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
  for(const key of ["transport","duration","speed","format"]) $(key).value=state[key];
  for(const key of ["follow","labels"]) $(key).checked=state[key];
  for(const key of ["style","view"])document.querySelectorAll("[data-"+key+"]").forEach(b=>{
    const active=b.dataset[key]===state[key==="style"?"theme":key];b.classList.toggle("active",active);b.setAttribute("aria-pressed",active);
  });
  const [w,h]=FORMATS[state.format];canvas.width=w;canvas.height=h;$("stage").className="stage "+state.format;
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
    if(i>0){const leg=document.createElement("small");leg.className="leg-distance";leg.textContent="+"+formatMiles(distance(state.stops[i-1].coords,s.coords))+" miles";leg.title="Approximate great-circle distance from "+state.stops[i-1].name;name.append(leg);}
    const actions=document.createElement("span");actions.className="stop-actions";
    for(const [symbol,label,fn,disabled] of [
      ["↑","Move "+s.name+" up",()=>{[state.stops[i-1],state.stops[i]]=[state.stops[i],state.stops[i-1]];},i===0],
      ["↓","Move "+s.name+" down",()=>{[state.stops[i+1],state.stops[i]]=[state.stops[i],state.stops[i+1]];},i===state.stops.length-1],
      ["×","Remove "+s.name,()=>state.stops.splice(i,1),false]
    ]){const b=document.createElement("button");b.textContent=symbol;b.setAttribute("aria-label",label);b.title=label;b.disabled=disabled;b.onclick=()=>{fn();changed(true);};actions.append(b);}
    li.append(number,name,actions);list.append(li);
  });
  $("route-stats").textContent=state.stops.length+" stops · ~"+formatMiles(routeDistance(state.stops))+" miles";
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
function play(){if(state.stops.length<2){status("Add at least two stops to animate your journey.");return;}if(progress>=1)progress=0;playing=true;startTime=performance.now()-progress*playbackDuration(state.duration,state.speed)*1000;updateUI();frame=requestAnimationFrame(tick);}
function updateUI(){
  $("play").textContent=playing?"Ⅱ":"▶";$("play").setAttribute("aria-label",playing?"Pause animation":"Play animation");
  $("timeline").value=Math.round(progress*1000);
  const total=playbackDuration(state.duration,state.speed),secs=Math.floor(progress*total);
  $("export-help").textContent="Silent video · "+canvas.width+" × "+canvas.height+" · "+Number(total.toFixed(1))+"s at "+state.speed+"× + ending hold";
  const clock=n=>Math.floor(n/60)+":"+String(Math.floor(n%60)).padStart(2,"0");
  $("time").textContent=clock(secs)+" / "+clock(total);
  const finale=sceneAt(state.stops,progress,state.duration).phase==="finale";
  $("scene-label").textContent=finale?"GLOBE FINALE":"LIVE PREVIEW";
  $("timeline").setAttribute("aria-valuetext",clock(secs)+" of "+clock(total)+(finale?", globe finale":""));
}
function tick(now) {
  if(!playing)return;
  progress=Math.min(1,(now-startTime)/(playbackDuration(state.duration,state.speed)*1000));draw();updateUI();
  if(progress>=1){
    playing=false;updateUI();
    if(recording){
      // captureStream emits canvas updates, not wall-clock stillness. Keep
      // producing the final frame so the downloaded video includes the hold.
      const hold=()=>{if(!recording)return;draw();frame=requestAnimationFrame(hold);};
      frame=requestAnimationFrame(hold);
      recording.timer=setTimeout(()=>finishRecording(false),850/state.speed);
    }
    return;
  }
  frame=requestAnimationFrame(tick);
}
function paintMap(w,h,c,portrait,stops,coords,scene,current,center,view,scale,opacity=1) {
  const seg=scene.segment,overview=scene.overview;
  const projection=view==="globe"
    ?d3.geoOrthographic().rotate([-center[0],-center[1],0]).translate([w*.5,h*(portrait?.53:.54)]).scale(scale).clipAngle(90)
    :d3.geoNaturalEarth1().rotate([-overview[0],0]).fitExtent([[w*.04,h*.24],[w*.96,h*.87]],{type:"Sphere"});
  const path=d3.geoPath(projection,ctx),sphere={type:"Sphere"};
  ctx.save();ctx.globalAlpha=opacity;ctx.beginPath();path(sphere);ctx.fillStyle=c.ocean;ctx.fill();
  ctx.beginPath();path(d3.geoGraticule10());ctx.strokeStyle=c.grid;ctx.lineWidth=.7;ctx.stroke();
  ctx.beginPath();path(world.land);ctx.fillStyle=c.land;ctx.fill();
  ctx.beginPath();path(world.borders);ctx.strokeStyle=c.border;ctx.lineWidth=.6;ctx.stroke();
  if(view==="globe"){
    ctx.save();ctx.beginPath();path(sphere);ctx.clip();
    const x=w*.5,y=h*(portrait?.53:.54),r=projection.scale(),shade=ctx.createRadialGradient(x-r*.35,y-r*.4,r*.1,x,y,r);
    shade.addColorStop(0,"#ffffff09");shade.addColorStop(.7,"#00000000");shade.addColorStop(1,"#00000088");
    ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);ctx.restore();
    ctx.beginPath();path(sphere);ctx.strokeStyle=c.grid;ctx.lineWidth=2;ctx.stroke();
  }
  // D3 clips spherical lines at the horizon and splits dateline crossings.
  for(let i=0;i<stops.length-1;i++){
    const a=coords[i],b=coords[i+1],line={type:"LineString",coordinates:[a,b]};
    ctx.beginPath();path(line);ctx.strokeStyle=c.accent;ctx.globalAlpha=opacity*.2;ctx.lineWidth=1.7;ctx.setLineDash([3,8]);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=opacity;
    if(i<=seg.index && scene.routeProgress>0){
      const end=i<seg.index?1:scene.travel,interpolate=d3.geoInterpolate(a,b);
      const points=Array.from({length:65},(_,j)=>interpolate(j/64*end));
      ctx.beginPath();path({type:"LineString",coordinates:points});ctx.strokeStyle=c.accent;ctx.lineCap="round";
      ctx.globalAlpha=opacity*.13;ctx.lineWidth=11;ctx.stroke();
      ctx.globalAlpha=opacity;ctx.lineWidth=3;ctx.stroke();
      if(i===seg.index && scene.phase==="route" && end>0){
        const tail=Array.from({length:25},(_,j)=>interpolate(Math.max(0,end-.15)+(end-Math.max(0,end-.15))*j/24));
        ctx.beginPath();path({type:"LineString",coordinates:tail});ctx.strokeStyle=c.ink;ctx.globalAlpha=opacity*.75;ctx.lineWidth=2;ctx.stroke();ctx.globalAlpha=opacity;
      }
    }
  }
  const visible=p=>view!=="globe"||d3.geoDistance(p,center)<Math.PI/2-.015;
  // Fade out flat-map labels before revealing globe labels at new positions.
  const labelOpacity=view==="map"?Math.max(0,1-2*scene.reveal):state.view==="map"?Math.max(0,2*scene.reveal-1):1;
  const occupied=[];
  stops.forEach((s,i)=>{
    if(!visible(s.coords))return;
    const reached=i<=seg.index || i===seg.index+1 && scene.travel>=1;
    const [x,y]=projection(s.coords);ctx.beginPath();ctx.arc(x,y,reached?5:3,0,Math.PI*2);ctx.fillStyle=reached?c.accent:c.muted;ctx.fill();ctx.strokeStyle=c.bg;ctx.lineWidth=2;ctx.stroke();
    if(state.labels && labelOpacity>0){
      ctx.save();ctx.globalAlpha=opacity*labelOpacity;
      const size=portrait?17:15;ctx.font="500 "+size+"px system-ui";
      const text=s.name,tw=ctx.measureText(text).width,ly=y-14,lx=Math.min(w-tw-12,Math.max(12,x+8));
      if(!occupied.some(r=>Math.abs(r.x-lx)<(r.w+tw)/2 && Math.abs(r.y-ly)<size+4)){
        ctx.lineWidth=4;ctx.strokeStyle=c.ocean;ctx.strokeText(text,lx,ly);ctx.fillStyle=c.ink;ctx.fillText(text,lx,ly);occupied.push({x:lx,y:ly,w:tw});
      }
      ctx.restore();
    }
  });
  if(stops.length>1 && scene.phase==="route" && visible(current)){
    const interpolate=d3.geoInterpolate(coords[seg.index],coords[seg.index+1]);
    const p=projection(current),before=projection(interpolate(Math.max(0,scene.travel-.005))),ahead=projection(interpolate(Math.min(1,scene.travel+.005)));
    // A symmetric tangent retains the arrival heading instead of snapping east.
    let angle=Math.atan2(ahead[1]-before[1],ahead[0]-before[0]);
    if(seg.index>0 && seg.t<.06){
      const incoming=d3.geoInterpolate(coords[seg.index-1],coords[seg.index]),last=projection(incoming(.995));
      const bearing=Math.atan2(p[1]-last[1],p[0]-last[0]);
      const turn=Math.atan2(Math.sin(angle-bearing),Math.cos(angle-bearing));
      angle=bearing+turn*smootherStep(seg.t/.06);
    }
    ctx.save();ctx.globalAlpha=opacity*(1-scene.reveal);ctx.translate(...p);ctx.fillStyle=c.ink;
    if(state.transport==="plane"){
      ctx.rotate(angle);const lift=1+.12*Math.sin(scene.travel*Math.PI);ctx.scale(lift,lift);
      ctx.shadowColor="#0009";ctx.shadowBlur=9;ctx.shadowOffsetX=3;ctx.shadowOffsetY=5;ctx.fill(planeShape);
      ctx.shadowBlur=0;ctx.shadowOffsetX=0;ctx.shadowOffsetY=0;
      ctx.strokeStyle=c.accent;ctx.lineWidth=1;ctx.stroke(planeShape);
      ctx.fillStyle=c.ocean;ctx.beginPath();ctx.ellipse(16,0,3.5,1.8,0,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle=c.border;ctx.lineWidth=.8;ctx.beginPath();ctx.moveTo(-13,0);ctx.lineTo(10,0);ctx.stroke();
    }else{ctx.font="bold 27px system-ui";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText({car:"▰",train:"▤",walk:"●"}[state.transport],0,0);}
    ctx.restore();
    if(scene.segment.t>.88 && visible(coords[seg.index+1])){
      const arrival=(scene.segment.t-.88)/.12,[x,y]=projection(coords[seg.index+1]);
      ctx.save();ctx.globalAlpha=opacity*(1-scene.reveal)*(1-arrival);ctx.strokeStyle=c.accent;ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(x,y,9+32*smootherStep(arrival),0,Math.PI*2);ctx.stroke();ctx.restore();
      if(state.labels){
        const text="+"+formatMiles(distance(coords[seg.index],coords[seg.index+1]))+" miles";
        ctx.save();ctx.globalAlpha=opacity*(1-scene.reveal)*smootherStep(arrival*3);ctx.font="600 17px system-ui";
        const tw=ctx.measureText(text).width,lx=Math.max(10,Math.min(w-tw-28,x+16)),ly=Math.max(28,Math.min(h-135,y+32));
        ctx.fillStyle=c.bg;ctx.beginPath();ctx.roundRect(lx-9,ly-21,tw+18,31,8);ctx.fill();ctx.fillStyle=c.accent;ctx.fillText(text,lx,ly);ctx.restore();
      }
    }
  }
  ctx.restore();
}
function draw() {
  if(!loaded)return;
  const w=canvas.width,h=canvas.height,c=THEMES[state.theme],portrait=state.format==="portrait";
  ctx.fillStyle=c.bg;ctx.fillRect(0,0,w,h);
  const stops=state.stops,coords=stops.map(s=>s.coords),scene=sceneAt(stops,progress,state.duration),seg=scene.segment;
  const overview=coords.length?d3.geoCentroid({type:"MultiPoint",coordinates:coords}):[20,20];
  if(!overview.every(Number.isFinite)){overview[0]=20;overview[1]=20;}
  scene.overview=overview;
  const current=stops.length>1?d3.geoInterpolate(coords[seg.index],coords[seg.index+1])(scene.travel):coords[0]??overview;
  const followCenter=state.follow?current:overview;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  if(reduced && scene.phase==="finale"){scene.reveal=1;scene.orbit=0;}
  // Orbit about the equator: a polar-biased centroid can hide an entire
  // opposite hemisphere even after a full revolution (e.g. Sydney).
  const center=d3.geoInterpolate(followCenter,[overview[0],0])(scene.reveal);
  center[0]+=360*scene.orbit;
  const flightScale=Math.min(w*.44,h*.50)*(state.follow?1.65:1);
  const globeScale=Math.min(w*.4,h*.33),scale=flightScale+(globeScale-flightScale)*scene.reveal;
  if(state.view==="map" && scene.reveal<1){
    paintMap(w,h,c,portrait,stops,coords,scene,current,overview,"map",scale,1-scene.reveal);
  }
  if(state.view==="globe" || scene.reveal>0){
    paintMap(w,h,c,portrait,stops,coords,scene,current,center,"globe",scale,state.view==="map"?scene.reveal:1);
  }
  const pad=portrait?42:46;ctx.textAlign="left";ctx.textBaseline="alphabetic";
  const finale=scene.phase==="finale";
  ctx.fillStyle=c.accent;ctx.font="600 "+(portrait?14:12)+"px system-ui";ctx.letterSpacing="3px";ctx.fillText(finale?"THE WHOLE JOURNEY":"A JOURNEY IN MOTION",pad,portrait?65:49);ctx.letterSpacing="0px";
  ctx.fillStyle=c.ink;let size=portrait?44:36;ctx.font="600 "+size+"px system-ui";
  const maxWidth=w-pad*2;
  while(ctx.measureText(state.title||"My adventure").width>maxWidth && size>19){size--;ctx.font="600 "+size+"px system-ui";}
  ctx.fillText(state.title||"My adventure",pad,portrait?123:98,maxWidth);
  ctx.fillStyle=c.muted;ctx.font=(portrait?15:12)+"px system-ui";ctx.fillText(stops.length+" STOPS  /  "+formatMiles(routeDistance(stops))+" MILES",pad,portrait?157:127);
  const from=stops[seg.index],to=stops[seg.index+1];
  ctx.fillStyle=c.accent;ctx.font="600 "+(portrait?13:10)+"px system-ui";
  ctx.fillText(finale?"EVERY ROUTE. EVERY MEMORY.":progress===0?"YOUR STORY STARTS HERE":scene.travel>=1?(state.transport==="plane"?"TOUCHDOWN":"ARRIVED"):"ON THE WAY",pad,h-73);
  ctx.fillStyle=c.ink;ctx.font="500 "+(portrait?26:22)+"px system-ui";
  const caption=finale?"What a way to go.":to?from.name+" → "+to.name:from?.name??"Where will you go?";
  let captionSize=portrait?26:22;
  while(ctx.measureText(caption).width>(portrait?w-pad*2:w*.6-pad*2) && captionSize>14){ctx.font="500 "+(--captionSize)+"px system-ui";}
  ctx.fillText(caption,pad,h-37,portrait?w-pad*2:w*.6-pad*2);
  if(to){
    const km=finale?routeDistance(stops):distance(from.coords,to.coords)*scene.travel;
    ctx.textAlign=portrait?"left":"right";const x=portrait?pad:w-pad,y=portrait?h-122:h-39;
    ctx.fillStyle=c.muted;ctx.font="600 11px system-ui";ctx.fillText(finale?"TOTAL DISTANCE":"THIS LEG",x,y-45);
    ctx.fillStyle=c.accent;ctx.font="600 "+(portrait?40:42)+"px system-ui";ctx.fillText((finale?"":"+")+formatMiles(km)+" miles",x,y);ctx.textAlign="left";
  }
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
$("speed").onchange=()=>{
  const resume=playing;pause();state.speed=Number($("speed").value);changed();
  if(resume)play();
};
for(const key of ["transport","duration","follow","labels"])$(key).onchange=()=>{
  pause();const previousDuration=state.duration;
  state[key]=key==="duration"?Number($(key).value):["follow","labels"].includes(key)?$(key).checked:$(key).value;
  if(key==="duration")progress=retimeProgress(progress,previousDuration,state.duration);
  changed();
};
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
