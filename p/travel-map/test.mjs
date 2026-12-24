import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {SPEEDS,validateProject,distance,routeDistance,segmentAt,searchCities,sceneAt,playbackDuration,retimeProgress,formatMiles,smootherStep} from "./model.mjs";
const sample={version:1,title:"A journey",stops:[{name:"New York",country:"United States",coords:[-74.006,40.7128]},{name:"London",country:"United Kingdom",coords:[-.1276,51.5072]}],theme:"midnight",format:"wide",transport:"plane",duration:20,speed:1,view:"globe",follow:true,labels:true,preset:"blank"};
test("journey files round-trip without retaining untrusted extra properties",()=>{
  const clean=validateProject({...sample,script:"bad",stops:sample.stops.map(s=>({...s,html:"bad"}))});
  assert.deepEqual(clean,sample);assert.notEqual(clean.stops[0],sample.stops[0]);
});
test("invalid imported settings and coordinates cannot enter the renderer",()=>{
  for(const patch of [{version:2},{theme:"__proto__"},{format:"banana"},{duration:0},{transport:"rocket"},{follow:"true"},{stops:[{name:"Broken",country:"Test",coords:[Infinity,0]}]},{stops:[{name:"Outside Earth",country:"Test",coords:[181,0]}]},{stops:Array(61).fill(sample.stops[0])}])assert.throws(()=>validateProject({...sample,...patch}));
});
test("old journeys default to normal speed and only supported speeds survive import",()=>{
  const {speed,...legacy}=sample;
  assert.deepEqual(validateProject(legacy),sample);
  for(const speed of SPEEDS){
    const journey={...sample,speed};
    assert.deepEqual(validateProject(JSON.parse(JSON.stringify(journey))),journey);
  }
  for(const speed of [null,0,-1,Infinity,NaN,"2",.5,5])assert.throws(()=>validateProject({...sample,speed}));
});
test("speed compresses the route and finale equally without losing their scene positions",()=>{
  assert.equal(playbackDuration(20,2),14);
  assert.equal(playbackDuration(10,4),4.5);
  for(const duration of [10,20,30,60])for(const speed of SPEEDS){
    const total=playbackDuration(duration,speed);
    const midpoint=sceneAt(sample.stops,(duration/2/speed)/total,duration);
    assert.equal(midpoint.phase,"route");
    assert.ok(Math.abs(midpoint.routeProgress-.5)<1e-12);
    const finale=sceneAt(sample.stops,((duration+4)/speed)/total,duration);
    assert.equal(finale.phase,"finale");
    const normal=sceneAt(sample.stops,(duration+4)/playbackDuration(duration),duration);
    assert.ok(Math.abs(finale.orbit-normal.orbit)<1e-12);
  }
});
test("great-circle distance takes the short path over the dateline",()=>{
  assert.ok(Math.abs(distance([179,0],[-179,0])-222.39)<1);assert.equal(distance([0,0],[0,0]),0);
  assert.ok(routeDistance(sample.stops)>5500 && routeDistance(sample.stops)<5650);
});
test("animation endpoints and empty routes stay within valid segments",()=>{
  assert.deepEqual(segmentAt([],0),{index:0,t:0});assert.deepEqual(segmentAt(sample.stops,0),{index:0,t:0});
  assert.deepEqual(segmentAt(sample.stops,1),{index:0,t:1});assert.deepEqual(segmentAt([...sample.stops,sample.stops[0]],1),{index:1,t:1});
});
test("a 10-second route arrives before the globe finale and completes one orbit",()=>{
  assert.equal(playbackDuration(10),18);
  const arrival=sceneAt(sample.stops,10/18,10);
  assert.equal(arrival.phase,"finale");
  assert.equal(arrival.travel,1);
  assert.equal(arrival.reveal,0);
  assert.equal(arrival.orbit,0);
  const revealed=sceneAt(sample.stops,11.5/18,10);
  assert.equal(revealed.reveal,1);
  assert.equal(revealed.orbit,0);
  const ended=sceneAt(sample.stops,1,10);
  assert.equal(ended.routeProgress,1);
  assert.equal(ended.reveal,1);
  assert.equal(ended.orbit,1);
  assert.deepEqual(ended.segment,{index:0,t:1});
});
test("scrubbing is deterministic, settles each arrival, and keeps empty routes safe",()=>{
  const stops=[...sample.stops,sample.stops[0]];
  const landed=sceneAt(stops,9/28,20);
  assert.equal(landed.segment.index,0);
  assert.equal(landed.travel,1);
  const next=sceneAt(stops,10/28,20);
  assert.equal(next.segment.index,1);
  assert.equal(next.travel,0);
  const points=[0,.01,.2,.4,.6,.8,.99,1].map(smootherStep);
  assert.ok(points.every((t,i)=>t>=0 && t<=1 && (!i || t>=points[i-1])));
  for(const duration of [10,20,30,60]){
    for(const route of [[],[sample.stops[0]],stops]){
      for(const progress of [-1,0,.2,.5,.8,1,2]){
        const scene=sceneAt(route,progress,duration);
        assert.ok(Number.isFinite(scene.travel));
        assert.ok(scene.travel>=0 && scene.travel<=1);
        assert.ok(scene.segment.index>=0 && scene.segment.index<=Math.max(0,route.length-2));
      }
    }
  }
});
test("mile labels round great-circle distances consistently, including identical stops",()=>{
  assert.equal(formatMiles(0),"0");
  assert.equal(formatMiles(1.609344*660),"660");
  assert.equal(formatMiles(1.609344*12345),"12,345");
  const total=routeDistance([...sample.stops,sample.stops[0]]);
  assert.equal(formatMiles(total),formatMiles(2*distance(...sample.stops.map(s=>s.coords))));
});
test("duration changes preserve route position and finale time rather than jumping scenes",()=>{
  const finale=retimeProgress(12/18,10,20);
  assert.equal(finale,22/28);
  assert.equal(sceneAt(sample.stops,finale,20).phase,"finale");
  assert.equal(sceneAt(sample.stops,finale,20).orbit,sceneAt(sample.stops,12/18,10).orbit);
  const flight=retimeProgress(51/68,60,10);
  assert.equal(sceneAt(sample.stops,flight,10).phase,"route");
  assert.ok(Math.abs(sceneAt(sample.stops,flight,10).routeProgress-.85)<1e-10);
  for(const from of [10,20,30,60])for(const to of [10,20,30,60]){
    assert.equal(retimeProgress(0,from,to),0);
    assert.equal(retimeProgress(1,from,to),1);
  }
});
test("offline places are valid and every preset stop is searchable",()=>{
  const cities=JSON.parse(readFileSync(new URL("./cities.json",import.meta.url)));
  const expected=["Tunis","La Marsa","Sidi Bou Said","Carthage","Sousse","Cairo","Giza","Madinah","Makkah","Jeddah","Muharraq","Manama","Mexico City","Oaxaca","New York","London","Istanbul","Dubai","Singapore","Tokyo","Honolulu","San Francisco"];
  assert.equal(new Set(cities.map(c=>c.name)).size,cities.length);
  for(const city of cities)assert.doesNotThrow(()=>validateProject({...sample,stops:[city]}));
  for(const name of expected)assert.ok(cities.some(c=>c.name===name),name);
});
test("city names and airport codes outrank country substring matches",()=>{
  const cities=JSON.parse(readFileSync(new URL("./cities.json",import.meta.url)));
  assert.equal(searchCities(cities,"Tunis")[0].name,"Tunis");
  assert.equal(searchCities(cities,"Tunis Tunisia")[0].name,"Tunis");
  assert.equal(searchCities(cities,"Tunis, Tunisia")[0].name,"Tunis");
  assert.equal(searchCities(cities,"New York")[0].name,"New York");
  assert.equal(searchCities(cities,"JFK")[0].name,"New York");
  assert.equal(searchCities(cities,"LAS, United States")[0].name,"Las Vegas");
  assert.equal(searchCities(cities,"JFK United States")[0].name,"New York");
  assert.equal(searchCities(cities,"bogota")[0].name,"Bogotá");
  assert.deepEqual(searchCities(cities,""),[]);
  assert.deepEqual(searchCities(cities,"unknown city"),[]);
});
