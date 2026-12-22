export const FORMATS = {wide:[1280,720],portrait:[720,1280],square:[960,960]};
export const THEMES = {
  midnight:{bg:"#0c1421",ocean:"#142d43",land:"#314e5d",border:"#526a73",grid:"#254152",ink:"#eff8f3",muted:"#91acb9",accent:"#c1f58a"},
  paper:{bg:"#eee8d9",ocean:"#e0dfcf",land:"#acbba3",border:"#81977c",grid:"#c5cebb",ink:"#253b35",muted:"#60746b",accent:"#c34d2d"},
  sunset:{bg:"#261b25",ocean:"#44303a",land:"#97644f",border:"#c08a6b",grid:"#5b3b43",ink:"#fff0df",muted:"#c8a99e",accent:"#ffd78a"}
};
export function validateProject(p) {
  if (!p || p.version!==1 || typeof p.title!=="string" || p.title.length>65 || !Array.isArray(p.stops) || p.stops.length>60) throw new Error("Not a valid journey file (up to 60 stops).");
  for(const s of p.stops) if(!s || typeof s.name!=="string" || !s.name.trim() || s.name.length>50 || typeof s.country!=="string" || s.country.length>60 || !Array.isArray(s.coords) || s.coords.length!==2 || !s.coords.every(Number.isFinite) || Math.abs(s.coords[0])>180 || Math.abs(s.coords[1])>85) throw new Error("A stop has an invalid name or coordinates.");
  if (!Object.hasOwn(THEMES,p.theme) || !Object.hasOwn(FORMATS,p.format) || !["plane","car","train","walk"].includes(p.transport) || ![10,20,30,60].includes(p.duration) || !["globe","map"].includes(p.view) || typeof p.follow!=="boolean" || typeof p.labels!=="boolean") throw new Error("Journey settings are invalid.");
  return {version:1,title:p.title,stops:p.stops.map(s=>({name:s.name,country:s.country,coords:[...s.coords]})),theme:p.theme,format:p.format,transport:p.transport,duration:p.duration,view:p.view,follow:p.follow,labels:p.labels,preset:["mena","mexico","world","blank"].includes(p.preset)?p.preset:"blank"};
}
export function distance(a,b) {
  const r=Math.PI/180, lat=(b[1]-a[1])*r,lon=(b[0]-a[0])*r;
  return 6371*2*Math.asin(Math.sqrt(Math.min(1,Math.sin(lat/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(lon/2)**2)));
}
export function routeDistance(stops) {return stops.slice(1).reduce((n,s,i)=>n+distance(stops[i].coords,s.coords),0);}
export function segmentAt(stops,progress) {
  const n=stops.length-1;
  if(n<1) return {index:0,t:0};
  const scaled=Math.max(0,Math.min(1,progress))*n;
  return {index:Math.min(n-1,Math.floor(scaled)),t:scaled>=n?1:scaled%1};
}
