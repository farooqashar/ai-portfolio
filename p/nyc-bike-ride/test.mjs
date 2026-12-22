import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRide, stepRide, inRing, onSegment, createCollision, spawnRide, project, unproject, STARTS, followCameraDistance } from './ride.mjs';

test('projection round trips geographic coordinates', () => {
  for (const { point } of Object.values(STARTS)) {
    const result = unproject(...project(point));
    assert.ok(Math.abs(result[0] - point[0]) < 1e-9);
    assert.ok(Math.abs(result[1] - point[1]) < 1e-9);
  }
});

test('solid footprints, courtyards and the map edge are distinguished', () => {
  const square = [[0,0],[20,0],[20,20],[0,20]];
  const courtyard = [[5,5],[15,5],[15,15],[5,15]];
  const collision = createCollision([[15,square,courtyard]], {minX:-100,maxX:100,minZ:-100,maxZ:100});
  assert.equal(inRing(3,3,square), true);
  assert.equal(inRing(30,3,square), false);
  assert.equal(collision(3,3), 'building');
  assert.equal(collision(10,10), false);
  assert.equal(collision(50,50), false);
  assert.equal(collision(101,0), 'edge');
  assert.deepEqual(onSegment(5,4,[0,0],[10,0]), { x:5,z:0,distance:4,angle:Math.PI/2 });
});

test('pedalling is frame-rate independent and braking brings the bike to rest', () => {
  const simulate = fps => {
    const ride=createRide();ride.running=true;
    for(let i=0;i<fps*8;i++)stepRide(ride,{pedal:true},1/fps,()=>false);
    return ride;
  };
  const slow=simulate(15),fast=simulate(120);
  assert.ok(slow.speed > 8 && slow.speed <= 9);
  assert.ok(Math.abs(slow.distance-fast.distance)<.5);
  const distance=slow.distance;
  for(let i=0;i<120;i++)stepRide(slow,{brake:true},1/60,()=>false);
  assert.equal(slow.speed,0);
  assert.ok(slow.distance-distance<4);
});

test('pausing freezes position, distance and elapsed time', () => {
  const ride=createRide();ride.speed=7;
  const before={...ride};
  stepRide(ride,{pedal:true,right:true},.1,()=>false);
  assert.deepEqual(ride,before);
});

test('follow camera retracts before a building even when its desired endpoint is clear', () => {
  const ride=createRide();ride.x=10;ride.z=20;
  assert.equal(followCameraDistance(ride,()=>false),7);
  const collision=(x,z)=>x>=8&&x<=12&&z>=23&&z<=24?'building':false;
  const distance=followCameraDistance(ride,collision);
  assert.ok(distance<3&&distance>2);
  assert.equal(collision(ride.x,ride.z+distance),false);
  ride.angle=Math.PI/2;
  assert.equal(followCameraDistance(ride,collision),7);
  assert.ok(followCameraDistance(ride,(x)=>x<9.8?'building':false)<.2);
});

test('buildings stop movement and steering can turn away while stationary', () => {
  const ride=createRide();ride.running=true;ride.speed=9;
  for(let i=0;i<240;i++)stepRide(ride,{pedal:true},1/60,(_,z)=>z < -3 ? 'building':false);
  assert.ok(ride.z >= -3);
  assert.ok(ride.distance <= 3.001);
  for(let i=0;i<240;i++)stepRide(ride,{pedal:true,right:true},1/60,(_,z)=>z < -3 ? 'building':false);
  assert.ok(ride.z >= -3);
  assert.ok(ride.distance > 4);
});

const data=JSON.parse(fs.readFileSync(new URL('./city.json',import.meta.url)));
const [minX,maxZ]=project([data.bbox[1],data.bbox[0]]),[maxX,minZ]=project([data.bbox[3],data.bbox[2]]);
const collision=createCollision(data.buildings,{minX:minX+35,maxX:maxX-35,minZ:minZ+35,maxZ:maxZ-35});
test('follow camera never forces a minimum offset into a wall beside the stopped rider', () => {
  const ride={x:24.62940600596982,z:139.0766571325799,angle:0};
  assert.equal(collision(ride.x,ride.z),false);
  for(const angle of [4.693146719308283,2.1498360154260645,...Array.from({length:360},(_,i)=>i*Math.PI/180)]) {
    ride.angle=angle;
    const distance=followCameraDistance(ride,collision);
    assert.equal(collision(ride.x-Math.sin(angle)*distance,ride.z+Math.cos(angle)*distance),false);
  }
});
test('all three bundled starting points are on clear streets with room to ride', () => {
  assert.ok(data.buildings.length>10000);
  assert.ok(data.roads.length>1500);
  for(const key of Object.keys(STARTS)) {
    const ride=createRide();spawnRide(ride,key,data.roads,collision);
    assert.equal(collision(ride.x,ride.z),false,`${key} spawn is clear`);
    ride.running=true;
    for(let i=0;i<600;i++)stepRide(ride,{pedal:true},1/60,collision);
    assert.ok(ride.distance>70,`${key} has at least 70m of uninterrupted riding`);
    assert.equal(collision(ride.x,ride.z),false);
    const distance=ride.distance;spawnRide(ride,key,data.roads,collision);
    assert.equal(ride.speed,0);
    assert.equal(ride.distance,distance,'changing starts keeps total ride distance');
  }
});
