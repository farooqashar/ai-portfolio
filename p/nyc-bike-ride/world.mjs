import * as THREE from './three.module.min.js';
import { inRing, project, followCameraDistance } from './ride.mjs';

const palette = ['#c8b89c', '#d7c4a3', '#c59b83', '#a7b0a2', '#dbcfb4', '#b6a68d', '#d5b49c', '#a5b4ae'].map(c => new THREE.Color(c));
const random = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

function flatShape(points, color, y = 0) {
  const shape = new THREE.Shape(points.map(p => new THREE.Vector2(p[0], -p[1])));
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
  mesh.position.y = y;
  return mesh;
}

function strips(segments, widthFn, y, material) {
  const positions = [];
  for (const road of segments) {
    const width = widthFn(road);
    if (!width) continue;
    const points = road[3];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < .1) continue;
      const nx = (b[1] - a[1]) / length * width / 2, nz = -(b[0] - a[0]) / length * width / 2;
      positions.push(a[0]+nx,y,a[1]+nz, b[0]+nx,y,b[1]+nz, b[0]-nx,y,b[1]-nz,
        a[0]+nx,y,a[1]+nz, b[0]-nx,y,b[1]-nz, a[0]-nx,y,a[1]-nz);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

export async function buildWorld(canvas, data, collision) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const gl = renderer.getContext(), debug = gl.getExtension('WEBGL_debug_renderer_info');
  const software = debug && /swiftshader|llvmpipe|software/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL));
  let pixelRatio = software ? .55 : Math.min(devicePixelRatio, 1.4);
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(66, 1, .12, software ? 950 : 1600);
  scene.background = new THREE.Color('#ebd8b9');
  scene.fog = new THREE.FogExp2('#ebd8b9', .0013);
  const ambient = new THREE.HemisphereLight('#fff4d7', '#b3aa92', 2.3);
  const sun = new THREE.DirectionalLight('#ffdfaf', 2.8);
  sun.position.set(-350, 480, 190);
  scene.add(ambient, sun);

  const water = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000), new THREE.MeshLambertMaterial({ color: '#9ab6b0' }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = -.4;
  scene.add(water);
  const land = [[-74.011,40.722],[-74.011,40.738],[-74.001,40.763],[-73.965,40.763],[-73.965,40.722]].map(project);
  scene.add(flatShape(land, '#c7bea6'));
  // Streets, sidewalks and cycle paths are separate shallow layers.
  scene.add(strips(data.roads, r => r[1] + 5, .025, new THREE.MeshLambertMaterial({ color: '#d7ceba', side: THREE.DoubleSide })));
  scene.add(strips(data.roads, r => r[2] === 'cycleway' ? 0 : r[1], .045, new THREE.MeshLambertMaterial({ color: '#83918b', side: THREE.DoubleSide })));
  scene.add(strips(data.roads, r => r[2] === 'cycleway' ? r[1] : 0, .065, new THREE.MeshLambertMaterial({ color: '#8ba58a', side: THREE.DoubleSide })));
  for (const [, ring] of data.parks) scene.add(flatShape(ring, '#a6b686', .03));

  const night = { value: 0 };
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = shader => {
    shader.uniforms.uNight = night;
    shader.vertexShader = 'varying vec3 vCityPosition; varying vec3 vCityNormal;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCityPosition = position; vCityNormal = normal;');
    shader.fragmentShader = 'uniform float uNight; varying vec3 vCityPosition; varying vec3 vCityNormal;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float horizontal = abs(vCityNormal.x) > .5 ? vCityPosition.z : vCityPosition.x;
      vec2 cell = fract(vec2(horizontal / 3.15, vCityPosition.y / 3.6));
      float windows = step(.27,cell.x)*step(cell.x,.72)*step(.29,cell.y)*step(cell.y,.77);
      windows *= 1.-step(.4,abs(vCityNormal.y));
      windows *= step(3.,vCityPosition.y);
      float lit = step(.35,fract(floor(horizontal/3.15)*.123+floor(vCityPosition.y/3.6)*.357));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(.47,.57,.55), windows*.7);
      diffuseColor.rgb *= .84+.16*smoothstep(0.,18.,vCityPosition.y);`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.,.55,.21)*windows*lit*uNight*.7;');
  };
  const chunks = new Map();
  let index = 0;
  for (const [height, ...rings] of data.buildings) {
    const ring = rings[0], key = `${Math.floor(ring[0][0] / 220)},${Math.floor(ring[0][1] / 220)}`;
    if (!chunks.has(key)) chunks.set(key, { p: [], c: [] });
    const buffer = chunks.get(key);
    const color = palette[Math.floor(random(index++) * palette.length)];
    const add = (a,b,c,tint=1) => {
      buffer.p.push(...a,...b,...c);
      for (let i=0;i<3;i++) buffer.c.push(color.r*tint,color.g*tint,color.b*tint);
    };
    for (const outline of rings) {
      for (let j=0;j<outline.length;j++) {
        const a=outline[j], b=outline[(j+1)%outline.length];
        add([a[0],0,a[1]],[b[0],0,b[1]],[b[0],height,b[1]]);
        add([a[0],0,a[1]],[b[0],height,b[1]],[a[0],height,a[1]]);
      }
    }
    const contour = ring.map(p=>new THREE.Vector2(...p));
    const holes = rings.slice(1).map(r=>r.map(p=>new THREE.Vector2(...p)));
    const points = [contour,...holes].flat();
    for (const tri of THREE.ShapeUtils.triangulateShape(contour,holes)) {
      const [a,b,c]=tri.map(i=>points[i]);
      add([a.x,height,a.y],[b.x,height,b.y],[c.x,height,c.y],1.08);
    }
    // Yield regularly so the loading status paints on slower devices.
    if (index % 1800 === 0) await new Promise(resolve=>setTimeout(resolve,0));
  }
  for (const buffer of chunks.values()) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(buffer.p,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(buffer.c,3));
    geo.computeVertexNormals(); geo.computeBoundingSphere();
    scene.add(new THREE.Mesh(geo,material));
  }

  // Crosswalks at the ends of sufficiently long street segments.
  const markings = [];
  for (let i=0;i<data.roads.length;i++) {
    const [,width,kind,points]=data.roads[i];
    if (!['primary','secondary','residential','tertiary'].includes(kind)) continue;
    for (const atEnd of [false,true]) {
      const a=points[atEnd?points.length-1:0], b=points[atEnd?points.length-2:1];
      if (!b) continue;
      const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if (len<45) continue;
      const dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
      for(let s=-width/2+1.8;s<width/2-1;s+=2.3) {
        markings.push({x:a[0]+dx*13-dz*s,z:a[1]+dz*13+dx*s,angle:Math.atan2(dx,dz)});
      }
    }
  }
  const crosswalks = new THREE.InstancedMesh(new THREE.BoxGeometry(.95,.015,3.5),new THREE.MeshLambertMaterial({color:'#e8debf'}),markings.length);
  const dummy = new THREE.Object3D();
  markings.forEach((p,i)=>{dummy.position.set(p.x,.078,p.z);dummy.rotation.set(0,p.angle,0);dummy.scale.set(1,1,1);dummy.updateMatrix();crosswalks.setMatrixAt(i,dummy.matrix);});
  scene.add(crosswalks);

  const trees=[];
  for(const [,ring] of data.parks) {
    const xs=ring.map(p=>p[0]),zs=ring.map(p=>p[1]);
    for(let i=0;i<300;i++) {
      const x=Math.min(...xs)+random(i+ring[0][0])* (Math.max(...xs)-Math.min(...xs));
      const z=Math.min(...zs)+random(i+ring[0][1]+99)* (Math.max(...zs)-Math.min(...zs));
      if(inRing(x,z,ring)&&!collision(x,z))trees.push([x,z,random(i+17)]);
    }
  }
  for(let i=0;i<data.roads.length;i+=5){
    const [,w,kind,points]=data.roads[i];
    if(kind==='pedestrian'||kind==='cycleway')continue;
    const a=points[0],b=points[1]; if(!b)continue;
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length<30)continue;
    const x=(a[0]+b[0])/2+(b[1]-a[1])/length*(w/2+1.7);
    const z=(a[1]+b[1])/2-(b[0]-a[0])/length*(w/2+1.7);
    if(!collision(x,z))trees.push([x,z,random(i)]);
  }
  const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.24,.34,3.8,5),new THREE.MeshLambertMaterial({color:'#88765c'}),trees.length);
  const crowns=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),new THREE.MeshLambertMaterial({color:'#7e9b72',flatShading:true}),trees.length);
  trees.forEach(([x,z,r],i)=>{
    dummy.rotation.set(0,r*6,0);dummy.scale.set(1,1,1);dummy.position.set(x,1.9,z);dummy.updateMatrix();trunks.setMatrixAt(i,dummy.matrix);
    dummy.position.set(x,5+r*1.5,z);dummy.scale.set(2.8+r,3.5+r,2.8+r);dummy.updateMatrix();crowns.setMatrixAt(i,dummy.matrix);
    crowns.setColorAt(i,new THREE.Color().setHSL(.19+r*.08,.18+r*.12,.36+r*.12));
  });
  scene.add(trunks,crowns);

  // A tiny third-person bicycle, also used in the overhead view.
  const bike=new THREE.Group(), frameMat=new THREE.MeshLambertMaterial({color:'#ce5737'}), rubber=new THREE.MeshLambertMaterial({color:'#293d37'});
  for(const z of [-.75,.75]){
    const wheel=new THREE.Mesh(new THREE.TorusGeometry(.38,.045,5,14),rubber);wheel.rotation.y=Math.PI/2;wheel.position.set(0,.41,z);bike.add(wheel);
  }
  function tube(a,b,r,mat){const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),mesh=new THREE.Mesh(new THREE.CylinderGeometry(r,r,start.distanceTo(end),6),mat);mesh.position.copy(start).add(end).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),end.sub(start).normalize());bike.add(mesh);}
  for(const [a,b] of [[[0,.45,-.75],[0,.9,-.3]],[[0,.9,-.3],[0,.8,.4]],[[0,.8,.4],[0,.45,.75]],[[0,.45,.75],[0,.45,0]],[[0,.45,0],[0,.9,-.3]],[[0,.45,0],[0,.8,.4]],[[0,.9,-.3],[0,1.1,-.4]]])tube(a,b,.035,frameMat);
  tube([-.3,1.1,-.4],[.3,1.1,-.4],.03,rubber);
  const seat=new THREE.Mesh(new THREE.BoxGeometry(.25,.09,.35),rubber);seat.position.set(0,.95,.38);bike.add(seat);
  const rider=new THREE.Mesh(new THREE.CapsuleGeometry(.2,.45,3,6),new THREE.MeshLambertMaterial({color:'#e3bd77'}));rider.position.set(0,1.35,.22);rider.rotation.x=-.3;bike.add(rider);
  const head=new THREE.Mesh(new THREE.IcosahedronGeometry(.17,1),new THREE.MeshLambertMaterial({color:'#4d6c62'}));head.position.set(0,1.86,.04);bike.add(head);bike.visible=false;scene.add(bike);

  const target=new THREE.Vector3();
  let frameSamples=0,frameTotal=0;
  function resize(){const {width,height}=canvas.getBoundingClientRect();renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();}
  resize();
  function setNight(isNight){night.value=isNight?1:0;scene.background.set(isNight?'#30495b':'#ebd8b9');scene.fog.color.copy(scene.background);ambient.color.set(isNight?'#aec9e4':'#fff4d7');ambient.groundColor.set(isNight?'#455162':'#b3aa92');ambient.intensity=isNight?1.4:2.3;sun.color.set(isNight?'#a2bad7':'#ffdfaf');sun.intensity=isNight?.7:2.8;}
  function render(ride,mode,time,reducedMotion){
    const sin=Math.sin(ride.angle),cos=Math.cos(ride.angle);
    const bob=reducedMotion?0:Math.sin(time*ride.speed*1.6)*Math.min(.025,ride.speed*.003);
    if(mode===0){camera.position.set(ride.x,1.72+bob,ride.z);target.set(ride.x+sin*60,2.2,ride.z-cos*60);}
    else if(mode===1){const distance=followCameraDistance(ride,collision),scale=distance/7;camera.position.set(ride.x-sin*distance,2.4+1.8*scale,ride.z+cos*distance);target.set(ride.x+sin*9*scale,1.3,ride.z-cos*9*scale);}
    else{camera.position.set(ride.x-90,330,ride.z+230);target.set(ride.x,0,ride.z);}
    camera.up.set(0,1,0);camera.lookAt(target);bike.position.set(ride.x,.04,ride.z);bike.rotation.y=-ride.angle;bike.visible=mode!==0;
    renderer.render(scene,camera);
  }
  // Adapt the 3D buffer only; interface text stays at native screen resolution.
  function sampleFrame(delta) {
    if(delta<=0||delta>.5)return;
    frameTotal+=delta;frameSamples++;
    if(frameSamples<45)return;
    if(frameTotal/frameSamples>.038&&pixelRatio>.4){pixelRatio=Math.max(.4,pixelRatio*.75);renderer.setPixelRatio(pixelRatio);resize();}
    frameSamples=0;frameTotal=0;
  }
  return {resize,setNight,render,sampleFrame,renderer};
}
