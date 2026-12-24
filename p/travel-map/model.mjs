export const FORMATS = {wide:[1280,720],portrait:[720,1280],square:[960,960]};
export const SPEEDS = [1,1.5,2,3,4];
export const THEMES = {
  midnight:{bg:"#0c1421",ocean:"#142d43",land:"#314e5d",border:"#526a73",grid:"#254152",ink:"#eff8f3",muted:"#91acb9",accent:"#c1f58a"},
  paper:{bg:"#eee8d9",ocean:"#e0dfcf",land:"#acbba3",border:"#81977c",grid:"#c5cebb",ink:"#253b35",muted:"#60746b",accent:"#c34d2d"},
  sunset:{bg:"#261b25",ocean:"#44303a",land:"#97644f",border:"#c08a6b",grid:"#5b3b43",ink:"#fff0df",muted:"#c8a99e",accent:"#ffd78a"}
};
export function validateProject(p) {
  if (!p || p.version!==1 || typeof p.title!=="string" || p.title.length>65 || !Array.isArray(p.stops) || p.stops.length>60) throw new Error("Not a valid journey file (up to 60 stops).");
  const speed=p.speed===undefined?1:p.speed;
  for(const s of p.stops) if(!s || typeof s.name!=="string" || !s.name.trim() || s.name.length>50 || typeof s.country!=="string" || s.country.length>60 || !Array.isArray(s.coords) || s.coords.length!==2 || !s.coords.every(Number.isFinite) || Math.abs(s.coords[0])>180 || Math.abs(s.coords[1])>85) throw new Error("A stop has an invalid name or coordinates.");
  if (!Object.hasOwn(THEMES,p.theme) || !Object.hasOwn(FORMATS,p.format) || !["plane","car","train","walk"].includes(p.transport) || ![10,20,30,60].includes(p.duration) || !SPEEDS.includes(speed) || !["globe","map"].includes(p.view) || typeof p.follow!=="boolean" || typeof p.labels!=="boolean") throw new Error("Journey settings are invalid.");
  return {version:1,title:p.title,stops:p.stops.map(s=>({name:s.name,country:s.country,coords:[...s.coords]})),theme:p.theme,format:p.format,transport:p.transport,duration:p.duration,speed,view:p.view,follow:p.follow,labels:p.labels,preset:["mena","mexico","world","blank"].includes(p.preset)?p.preset:"blank"};
}
export function distance(a,b) {
  const r=Math.PI/180, lat=(b[1]-a[1])*r,lon=(b[0]-a[0])*r;
  return 6371*2*Math.asin(Math.sqrt(Math.min(1,Math.sin(lat/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(lon/2)**2)));
}
export function routeDistance(stops) {return stops.slice(1).reduce((n,s,i)=>n+distance(stops[i].coords,s.coords),0);}
export const FINALE_SECONDS=8;
export const playbackDuration=(duration,speed=1)=>(duration+FINALE_SECONDS)/speed;
// Preserve the selected route moment or finale elapsed time when retiming.
export function retimeProgress(progress,previousDuration,nextDuration){
  const elapsed=clamp(progress)*playbackDuration(previousDuration);
  const next=elapsed<previousDuration?elapsed/previousDuration*nextDuration:nextDuration+elapsed-previousDuration;
  return clamp(next/playbackDuration(nextDuration));
}
export const formatMiles=km=>Math.round(km/1.609344).toLocaleString("en-US");
const clamp=t=>Math.max(0,Math.min(1,t));
// Quintic easing has continuous velocity and acceleration at both ends.
export function smootherStep(t){t=clamp(t);return t*t*t*(t*(t*6-15)+10);}
export function sceneAt(stops,progress,duration){
  const elapsed=clamp(progress)*playbackDuration(duration);
  const routeProgress=Math.min(1,elapsed/duration),segment=segmentAt(stops,routeProgress);
  const finaleTime=Math.max(0,elapsed-duration);
  return {
    phase:elapsed>=duration?"finale":"route",routeProgress,segment,
    travel:smootherStep((segment.t-.06)/.82),
    reveal:smootherStep(finaleTime/1.5),
    orbit:smootherStep((finaleTime-1.5)/(FINALE_SECONDS-1.5))
  };
}
export function segmentAt(stops,progress) {
  const n=stops.length-1;
  if(n<1) return {index:0,t:0};
  const scaled=Math.max(0,Math.min(1,progress))*n;
  return {index:Math.min(n-1,Math.floor(scaled)),t:scaled>=n?1:scaled%1};
}
const normalize=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
export function searchCities(cities,query) {
  const q=normalize(query);if(!q)return [];
  const score=c=>{
    const name=normalize(c.name),aliases=normalize(c.alias??"").split(/\s+/);
    if(name===q)return 0;
    if(normalize(c.name+" "+c.country)===q.replace(/,/g," ").replace(/\s+/g," ").trim())return .5;
    if(aliases.includes(q))return 1;
    if(name.startsWith(q))return 2;
    if(name.includes(q))return 3;
    const haystack=normalize(c.name+" "+c.country+" "+(c.alias??""));
    const terms=q.replace(/,/g," ").split(/\s+/).filter(Boolean),words=haystack.split(/\s+/);
    if(terms.every(term=>words.includes(term)))return 3.5;
    if(terms.every(term=>haystack.includes(term)))return 4;
    return 5;
  };
  return cities.map(c=>({c,rank:score(c)})).filter(x=>x.rank<5).sort((a,b)=>a.rank-b.rank||a.c.name.localeCompare(b.c.name)).slice(0,7).map(x=>x.c);
}
