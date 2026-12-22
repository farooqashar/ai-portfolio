const D=window.WRAPPED,K=D.kinds,INK='#0e1430',MO=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const FULL=['January','February','March','April','May','June','July','August','September','October','November','December'];
const WF=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'],PARTS=['Morning','Midday','Afternoon','Evening','Late'];
const LT=['#f0532d','#7a55e6','#1b9e77','#d99a00','#d23f8c','#55608a'],DK=['#ff7a56','#b39bff','#3fd3a3','#ffd02e','#ff7fc0','#e8edff'];
const deals=D.deals.map(([brand,item,kind,m,value])=>({brand,item,kind,m,value})),priced=deals.filter(d=>d.value>0);
const hr=h=>(h%12||12)+(h%24<12?' AM':' PM'),usd=v=>'$'+(v%1?v.toFixed(2):v.toLocaleString('en-US'));
const calm=!matchMedia('(prefers-reduced-motion: no-preference)').matches;
const pct=x=>Math.round(x*100)+'%';

// headline numbers, all worked out from data.js
const mt=D.months.map(r=>d3.sum(r)),wt=D.week.map(r=>d3.sum(r)),total=d3.sum(priced,d=>d.value),mapped=d3.sum(D.areas,a=>a[1]);
const byBrand=d3.rollups(deals,v=>v.length,d=>d.brand).sort((a,b)=>b[1]-a[1]||d3.ascending(a[0],b[0]));
const V={bigDay:D.bigDay[0],bigDayN:D.bigDay[1].length,stops:D.stops,days:D.days,perDay:(D.stops/D.days).toFixed(1),movies:D.categories.find(c=>c[0]==='Movies')[1],deals:deals.length,worldCup:D.worldCup,techWeek:D.techWeek,messages:D.messages,
 topMonth:FULL[d3.maxIndex(mt)],topMonthN:d3.max(mt),topDay:WF[d3.maxIndex(wt)],topHour:hr(d3.maxIndex(D.hours)),topBrand:D.brands[0][0],topBrandN:D.brands[0][1],
 eatShare:pct(d3.sum(D.months,r=>r[0])/D.stops),manhShare:pct(D.areas[0][1]/mapped),freeShare:pct(D.free/deals.length),total:'$'+Math.round(total),priced:priced.length,pita:Math.round(total/3),
 topDeal:byBrand.filter(b=>b[1]===byBrand[0][1]).map(b=>b[0].replace(' Cafe','')).join(' & ')};
document.querySelectorAll('[data-v]').forEach(e=>{e.textContent=V[e.dataset.v]});

const draws={},picks={};
function chart(name,h,fn){const el=document.querySelector(`[data-c="${name}"]`);
 const go=()=>{el.replaceChildren();const w=el.clientWidth,H=typeof h==='function'?h(w):h;
 const svg=d3.select(el).append('svg').attr('viewBox',`0 0 ${w} ${H}`).attr('height',H).attr('role','img'),tip=d3.select(el).append('div').attr('class','w-tip');
 const show=(sel,txt)=>sel.on('pointerenter pointermove',(e,d)=>{const b=el.getBoundingClientRect();tip.text(txt(d)).style('opacity',1);const t=tip.node();
  tip.style('left',Math.max(0,Math.min(w-t.offsetWidth,e.clientX-b.left+12))+'px').style('top',Math.max(0,e.clientY-b.top-t.offsetHeight-12)+'px')}).on('pointerleave',e=>{if(e.pointerType==='mouse')tip.style('opacity',0)});
 fn({svg,w,H,show})};draws[name]=go;go()}
document.querySelectorAll('.w-leg[data-for]').forEach(box=>box.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 const on=b.getAttribute('aria-pressed')!=='true';box.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b&&on)));picks[box.dataset.for]=on?+b.dataset.g:null;draws[box.dataset.for]()}));

let first=true;
chart('dots',w=>w<560?400:440,({svg,w,H,show})=>{
 const B=H-34,cw=w/12,per=w<560?3:6,s=Math.min(cw*.86/per,(B-26)/Math.ceil(d3.max(mt)/per)),P=picks.dots,pts=[];
 D.months.forEach((r,m)=>{let i=0;r.forEach((n,g)=>{for(let k=0;k<n;k++,i++)pts.push({m,g,n,x:m*cw+(cw-per*s)/2+(i%per+.5)*s,y:B-(Math.floor(i/per)+.5)*s})})});
 svg.attr('aria-label','Dots for every planned stop, stacked by month');
 const c=svg.append('g').selectAll('circle').data(pts).join('circle').attr('cx',d=>d.x).attr('r',s*.42).attr('fill',d=>DK[d.g]).attr('fill-opacity',d=>P==null||P===d.g?1:.13);
 if(first&&!calm)c.attr('cy',d=>d.y-H-60).transition().ease(d3.easeBounceOut).delay(d=>d.m*70+(B-d.y)*1.6).duration(900).attr('cy',d=>d.y);else c.attr('cy',d=>d.y);first=false;
 show(c,d=>`${FULL[d.m]}\n${K[d.g]}: ${d.n} stops`);
 mt.forEach((n,m)=>{svg.append('text').attr('x',(m+.5)*cw).attr('y',H-8).attr('text-anchor','middle').text(w<560?MO[m][0]:MO[m]).style('fill','#b9c4ef');
  svg.append('text').attr('class','w-dsp').attr('x',(m+.5)*cw).attr('y',B-Math.ceil(n/per)*s-8).attr('text-anchor','middle').style('font-size',w<560?'16px':'20px').text(P==null?n:D.months[m][P])});
});

chart('ridge',w=>w<560?588:568,({svg,w,H,show})=>{
 const rh=88,x=d3.scalePoint(d3.range(12),[w<560?6:150,w-10]);svg.attr('aria-label','Stops per month for each kind');
 K.forEach((k,g)=>{const y0=26+(g+1)*rh-14,d=D.months.map(r=>r[g]),y=d3.scaleLinear([0,37],[0,rh*.86]);
  svg.append('path').attr('d',d3.area().x((_,i)=>x(i)).y0(y0).y1(v=>y0-y(v))(d)).attr('fill',LT[g]).attr('opacity',.25);
  svg.append('path').attr('d',d3.line().x((_,i)=>x(i)).y(v=>y0-y(v))(d)).attr('fill','none').attr('stroke',LT[g]).attr('stroke-width',2.5);
  svg.append('text').attr('x',w<560?6:0).attr('y',w<560?y0+15:y0-4).style('font-weight',650).style('font-size','14px').text(k);
  show(svg.append('g').selectAll('circle').data(d).join('circle').attr('cx',(_,i)=>x(i)).attr('cy',v=>y0-y(v)).attr('r',5).attr('fill',LT[g]).each(function(v,i){this.i=i}),function(v){return `${k}: ${v}`});
  const mi=d3.maxIndex(d);svg.append('text').attr('x',x(mi)).attr('y',y0-y(d[mi])-10).attr('text-anchor',mi===0?'start':'middle').style('font-weight',650).text(d[mi])});
 MO.forEach((m,i)=>svg.append('text').attr('x',x(i)).attr('y',H-4).attr('text-anchor','middle').text(w<560?m[0]:m));
});

chart('radial',w=>Math.min(w,460),({svg,w,H,show})=>{
 const n=D.hours.map((n,h)=>({h,n})),R=H/2-26,r=d3.scaleRadial([0,d3.max(D.hours)],[H*.13,R]),a=d3.scaleLinear([0,24],[0,2*Math.PI]),g=svg.attr('aria-label','Stops by hour of the day').append('g').attr('transform',`translate(${w/2},${H/2})`);
 g.append('circle').attr('r',R).attr('fill','#f3f6fd');
 show(g.selectAll('path').data(n).join('path').attr('fill',d=>d.h<6||d.h>=20?'#0f1a4a':d.h<12?'#e0a800':'#f0532d').attr('d',d3.arc().innerRadius(H*.13).outerRadius(d=>r(d.n)).startAngle(d=>a(d.h)).endAngle(d=>a(d.h+1)).padAngle(.03).padRadius(H*.13)),d=>`${hr(d.h)} to ${hr(d.h+1)}\n${d.n} stops`);
 [0,3,6,9,12,15,18,21].forEach(h=>g.append('text').attr('x',Math.sin(a(h))*(R+14)).attr('y',-Math.cos(a(h))*(R+13)+4).attr('text-anchor',h%12===0?'middle':h<12?'start':'end').attr('dx',h%12===0?0:h<12?-6:6).text(h===0?'Midnight':h===12?'Noon':hr(h)));
});
chart('week',400,({svg,w,H,show})=>{
 const x=d3.scaleBand(d3.range(7),[72,w]).padding(.07),y=d3.scaleBand(d3.range(5),[24,H]).padding(.07),c=D.week.flatMap((r,d)=>r.map((n,p)=>({d,p,n}))),mx=d3.max(c,q=>q.n),col=d3.scaleSqrt([0,mx],['#e9eefb','#0f1a4a']).interpolate(d3.interpolateLab);
 svg.attr('aria-label','Stops by weekday and part of the day');
 show(svg.selectAll('rect').data(c).join('rect').attr('x',q=>x(q.d)).attr('y',q=>y(q.p)).attr('width',x.bandwidth()).attr('height',y.bandwidth()).attr('rx',3).attr('fill',q=>col(q.n)),q=>`${WF[q.d]}, ${PARTS[q.p].toLowerCase()}\n${q.n} stops`);
 svg.selectAll('.n').data(c).join('text').attr('x',q=>x(q.d)+x.bandwidth()/2).attr('y',q=>y(q.p)+y.bandwidth()/2+6).attr('text-anchor','middle').attr('class','w-dsp').style('font-size','18px').style('pointer-events','none').style('fill',q=>q.n>mx*.22?'#fff':INK).text(q=>q.n);
 WF.forEach((t,i)=>svg.append('text').attr('x',x(i)+x.bandwidth()/2).attr('y',14).attr('text-anchor','middle').text(t.slice(0,3)));
 PARTS.forEach((t,i)=>svg.append('text').attr('x',0).attr('y',y(i)+y.bandwidth()/2+4).text(t));
});

chart('brands',w=>Math.min(w,500),({svg,w,H,show})=>{
 const n=D.brands.map(([k,n])=>({k,n}));
 const c=['#0f1a4a','#f0532d','#7a55e6','#14795b','#1a6fa6','#b52f74'];
 const root=d3.pack().size([w,H]).padding(4)(d3.hierarchy({children:n}).sum(d=>d.n).sort((a,b)=>b.value-a.value));
 svg.attr('aria-label','Bubbles of the most planned places');
 const g=svg.selectAll('g').data(root.leaves()).join('g').attr('transform',d=>`translate(${d.x},${d.y})`);
 g.append('circle').attr('r',d=>d.r).attr('fill',(d,i)=>c[i%6]);
 g.each(function(d){const words=d.data.k.split(' '),lines=words.length>2?[words.slice(0,2).join(' '),words.slice(2).join(' ')]:words;
  let fs=Math.min(d.r*.52,30);const t=d3.select(this).append('text').attr('class','w-dsp').attr('text-anchor','middle').style('fill','#fff').style('pointer-events','none');
  lines.forEach((l,i)=>t.append('tspan').attr('x',0).attr('dy',i?'0.95em':0).text(l));t.append('tspan').attr('x',0).attr('dy','1em').text(d.data.n);
  t.style('font-size',fs+'px');const m=Math.max(...t.selectAll('tspan').nodes().map(e=>e.getComputedTextLength()));if(m>d.r*1.65)fs*=d.r*1.65/m;
  t.style('font-size',fs+'px').attr('y',-fs*.95*(lines.length)/2+fs*.35);if(fs<9.5)t.remove()});
 show(g,d=>`${d.data.k}\n${d.data.n} plans`);
});

function bars(svg,w,data,o){const L=o.left,rh=o.rh,x=d3.scaleLinear([0,o.max||d3.max(data,d=>d.n)],[0,w-L-44]);
 data.forEach((d,i)=>{const y=i*rh;svg.append('text').attr('x',0).attr('y',y+rh/2+4).style('font-size','14px').text(d.k);
 svg.append('rect').attr('x',L).attr('y',y+rh*.16).attr('width',Math.max(2,x(d.n))).attr('height',rh*.68).attr('rx',2).attr('fill',o.fill(d));
 svg.append('text').attr('x',L+x(d.n)+7).attr('y',y+rh/2+5).style('font-weight',650).style('font-size','14px').text(o.fmt?o.fmt(d):d.n)})}
chart('kinds',D.categories.length*38,({svg,w})=>{svg.attr('aria-label','Stops by kind');bars(svg,w,D.categories.map(([k,n,g])=>({k,n,g})),{left:142,rh:38,fill:d=>LT[K.indexOf(d.g)]})});

chart('map',w=>w<620?500:520,({svg,w,H,show})=>{
 const at={'Bronx':[.50,.14],'Manhattan':[.33,.45],'Queens':[.64,.44],'Brooklyn':[.55,.82],'Staten Island':[.14,.86],'Beyond the city':[.87,.66]};
 const n=D.areas.map(([k,n])=>({k,n})),mx=d3.max(n,d=>d.n),r=d3.scaleSqrt([0,mx],[0,Math.min(w*.2,H*.27)]);
 const col={'Manhattan':'#f0532d','Queens':'#7a55e6','Beyond the city':'#1c86c9','Brooklyn':'#1b9e77','Bronx':'#b88300','Staten Island':'#d23f8c'};
 svg.attr('aria-label','Schematic map of stops by area');
 const g=svg.selectAll('g').data(n).join('g').attr('transform',d=>`translate(${at[d.k][0]*w},${at[d.k][1]*H})`);
 g.append('circle').attr('r',d=>Math.max(3,r(d.n))).attr('fill',d=>col[d.k]||'#55608a');
 g.each(function(d){const R=Math.max(3,r(d.n)),s=d3.select(this),big=R>38;
  s.append('text').attr('class','w-dsp').attr('text-anchor','middle').attr('y',big?R*.12:-R-9).style('font-size',(big?Math.min(R*.62,64):22)+'px').style('fill',big?'#fff':INK).text(d.n);
  s.append('text').attr('text-anchor','middle').attr('y',big?R*.12+(R>100?34:R>60?27:22):R+20).style('fill',big&&R>50?'#fff':big?'#fff':INK).style('font-size',big&&R<50?'11.5px':'13.5px').text(d.k)});
 show(g,d=>`${d.k}\n${d.n} stops`);
});

chart('cinemas',230,({svg,w,H,show})=>{
 const C=['AMC','Regal','Alamo Drafthouse','Indie & outdoor'],c=['#ff7a56','#ffd02e','#3fd3a3','#b39bff'],L=w<560?0:128,x=d3.scaleBand(d3.range(12),[L,w]);svg.attr('aria-label','Movies by cinema and month');
 C.forEach((k,i)=>{const y=26+i*48,m=D.movies.filter(q=>q[2]===k),s={};svg.append('line').attr('x1',L).attr('x2',w).attr('y1',y).attr('y2',y).attr('stroke','#33407f');
  svg.append('text').attr('x',0).attr('y',w<560?y-13:y+4).text(k);const st=Math.min(13,x.bandwidth()/7);
  show(svg.append('g').selectAll('circle').data(m).join('circle').attr('cx',q=>x(q[1])+st*.6+(s[q[1]]=(s[q[1]]??-1)+1)*st).attr('cy',y).attr('r',Math.min(6,st*.62)).attr('fill',c[i]).attr('stroke','#0f1a4a'),q=>`${q[0]}\n${FULL[q[1]]}`)});
 MO.forEach((t,i)=>svg.append('text').attr('x',x(i)).attr('y',H-8).text(w<560?t[0]:t).style('fill','#b9c4ef'));
});
const clock=h=>{const m=Math.round(h%1*60),H=Math.floor(h);return (H%12||12)+(m?':'+String(m).padStart(2,'0'):'')+(H<12?' AM':' PM')};
D.bigDay[1].forEach(([h,t,k,a],i)=>{const tr=document.createElement('tr');
 (h===null?['','',k,'']:[clock(h),t,k,a]).forEach((x,j)=>{const td=document.createElement('td');td.textContent=x;
  if(h===null&&j===1){const s=document.createElement('span'),l=document.createElement('span');s.className='w-redact';s.style.setProperty('--n',(6+i*5%7)+'em');l.className='w-sr';l.textContent='Redacted';td.append(s,l)}tr.append(td)});document.getElementById('board').append(tr)});
D.movies.forEach(([t,m,c])=>{const k=document.createElement('div');k.className='w-tk';const b=document.createElement('b'),s=document.createElement('span'),a=document.createElement('span'),z=document.createElement('span');b.textContent=t;a.textContent=MO[m];z.textContent=c.replace(' Drafthouse','');a.style.margin=z.style.margin=0;s.append(a,z);k.append(b,s);document.getElementById('tickets').append(k)});

const DC={'Drinks':'#0f1a4a','Bakery & sweets':'#d3341c','Savory':'#0f7a5a','Not food':'#6d4bd0'},DKs=Object.keys(DC);
byBrand.filter(b=>b[1]>=3).forEach(([k,n])=>{const li=document.createElement('li');[k.toUpperCase(),'x'+n].forEach(t=>{const s=document.createElement('span');s.textContent=t;li.append(s)});document.getElementById('receipt').append(li)});
chart('fine',240,({svg,w})=>{const N={rewards:'Rewards account',time:'Limited time',targeted:'Targeted offer',location:'Certain locations',purchase:'Purchase needed',costume:'Costume'};svg.attr('aria-label','Share of deals with each condition');
 bars(svg,w,Object.keys(N).map(k=>({k:N[k],n:D.terms[k]/deals.length})),{left:134,rh:40,fill:()=>'#0f1a4a',fmt:d=>pct(d.n)})});
chart('waffle',w=>Math.ceil(deals.length/15)*(w/15)+ (w<560?64:40),({svg,w,show})=>{
 const s=w/15,o=[...deals].sort((a,b)=>DKs.indexOf(a.kind)-DKs.indexOf(b.kind)),t=w<560?64:40;svg.attr('aria-label','One square per deal, by type');
 DKs.forEach((k,i)=>{const cx=w<560?(i%2)*w/2:i*w/4,cy=w<560?Math.floor(i/2)*24:0;svg.append('rect').attr('x',cx).attr('y',cy+2).attr('width',12).attr('height',12).attr('rx',2).attr('fill',DC[k]);svg.append('text').attr('x',cx+18).attr('y',cy+13).text(`${k} ${deals.filter(r=>r.kind===k).length}`)});
 show(svg.append('g').selectAll('rect').data(o).join('rect').attr('x',(d,i)=>i%15*s).attr('y',(d,i)=>t+Math.floor(i/15)*s).attr('width',s-3).attr('height',s-3).attr('rx',2).attr('fill',d=>DC[d.kind]),d=>`${d.brand}\n${d.item}`)});

const onSeen=(el,fn)=>{const o=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){o.disconnect();fn()}},{threshold:.25});o.observe(el)};
if(!calm){const el=document.getElementById('total');onSeen(el,()=>{const t0=performance.now(),n=Math.round(total);const step=t=>{const p=Math.min(1,Math.max(0,(t-t0)/1600));el.textContent='$'+Math.round(n*(1-Math.pow(1-p,4)));if(p<1)requestAnimationFrame(step)};requestAnimationFrame(step)})}
const CC={'Drinks':'#6fc3ff','Bakery & sweets':'#ff9d7a','Savory':'#ffd02e','Not food':'#8df0bd'};
let raf=0,rained=false,again=null;
const coins=()=>{const el=document.getElementById('coins'),g={data:priced};cancelAnimationFrame(raf);
 el.replaceChildren();const W=el.clientWidth||600,H=480,dpr=Math.min(2,devicePixelRatio||1),cv=document.createElement('canvas'),tip=document.createElement('div');tip.className='w-tip';
 cv.width=W*dpr;cv.height=H*dpr;cv.style.cssText=`display:block;width:100%;height:${H}px;touch-action:pan-y`;cv.setAttribute('role','img');cv.setAttribute('aria-label','A pile of coins, one per deal, sized by value');el.append(cv,tip);
 const c=cv.getContext('2d'),tot=d3.sum(g.data,d=>+d.value),k=Math.sqrt(W*H*.5/(Math.PI*tot));let B=[],hot=null,frame=0;
 const drop=()=>{const o=d3.shuffle(g.data.slice());B=o.map((d,i)=>{const r=Math.max(7,k*Math.sqrt(+d.value)),x=r+Math.random()*(W-2*r),y=-r-i*17-Math.random()*40;return{d,r,x,y,px:x+(Math.random()-.5)*3,py:y,a:(Math.random()-.5)*.5}});frame=0};
 const step=()=>{for(const b of B){const vx=(b.x-b.px)*.985,vy=(b.y-b.py)*.99;b.px=b.x;b.py=b.y;b.x+=vx;b.y+=vy+.42}
  for(let q=0;q<7;q++){for(let i=0;i<B.length;i++){const p=B[i];for(let j=i+1;j<B.length;j++){const o=B[j],dx=o.x-p.x,dy=o.y-p.y,m=p.r+o.r+1,s=dx*dx+dy*dy;if(s<m*m&&s>0){const l=Math.sqrt(s),f=(m-l)/l,mp=p.r*p.r,mo=o.r*o.r,t=mp+mo;p.x-=dx*f*mo/t;p.y-=dy*f*mo/t;o.x+=dx*f*mp/t;o.y+=dy*f*mp/t}}}
   for(const b of B){b.x=Math.max(b.r,Math.min(W-b.r,b.x));if(b.y>H-b.r-1){b.y=H-b.r-1;b.px+=(b.x-b.px)*.2}}}
  if(frame>330)for(const b of B){b.px+=(b.x-b.px)*.3;b.py+=(b.y-b.py)*.3}frame++};
 const paint=()=>{c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,W,H);c.textAlign='center';c.textBaseline='middle';
  for(const b of B){if(b.y<-b.r)continue;c.save();c.translate(b.x,b.y);c.rotate(b.a+(b.x-W/2)*.0006);c.beginPath();c.arc(0,0,b.r,0,7);c.fillStyle=CC[b.d.kind];c.fill();
   if(b===hot){c.lineWidth=3;c.strokeStyle='#fff';c.stroke()}
   if(b.r>11){c.beginPath();c.arc(0,0,b.r*.84,0,7);c.lineWidth=Math.max(1,b.r*.035);c.strokeStyle='rgba(6,40,30,.45)';c.stroke()}
   c.fillStyle='#06281e';if(b.r>12){const big=b.r>42;let f=b.r*(big?.6:.72);c.font=`800 ${f}px Shoulders, Impact, sans-serif`;const t=usd(+b.d.value),m=c.measureText(t).width;if(m>b.r*1.45){f*=b.r*1.45/m;c.font=`800 ${f}px Shoulders, Impact, sans-serif`}c.fillText(t,0,big?-b.r*.1:b.r*.04);
    if(big){c.font=`600 ${Math.min(16,b.r*.2)}px system-ui, sans-serif`;c.fillText(b.d.brand,0,b.r*.38)}}
   c.restore()}};
 const loop=()=>{step();paint();if(frame<560)raf=requestAnimationFrame(loop)};
 const settle=()=>{drop();for(let i=0;i<560;i++)step();paint()};
 again=()=>{cancelAnimationFrame(raf);hot=null;tip.style.opacity=0;if(calm)settle();else{drop();loop()}};
 if(rained||calm)settle();else onSeen(el,()=>{if(!rained){rained=true;again()}});
 document.fonts?.load?.('800 20px Shoulders').then(()=>frame>=560&&paint());
 const at=e=>{const r=cv.getBoundingClientRect(),x=(e.clientX-r.left)*W/r.width,y=(e.clientY-r.top)*H/r.height;hot=B.find(b=>(b.x-x)**2+(b.y-y)**2<b.r*b.r)||null;if(frame>=560)paint();
  if(!hot){tip.style.opacity=0;return}tip.textContent=`${hot.d.brand}: ${hot.d.item}\n${usd(+hot.d.value)}, ${FULL[hot.d.m]}`;tip.style.opacity=1;tip.style.left=Math.max(0,Math.min(W-tip.offsetWidth,x+12))+'px';tip.style.top=Math.max(0,y-tip.offsetHeight-12)+'px'};
 cv.addEventListener('pointermove',at);cv.addEventListener('pointerdown',at);cv.addEventListener('pointerleave',e=>{if(e.pointerType!=='mouse')return;hot=null;tip.style.opacity=0;if(frame>=560)paint()});
};
coins();
deals.forEach(d=>{const li=document.createElement('li');li.textContent=`${d.brand}: ${d.item}, ${d.value?usd(d.value):'not priced'} (${MO[d.m]})`;document.getElementById('deal-list').append(li)});
document.getElementById('rain').addEventListener('click',()=>{rained=true;again()});
chart('payers',360,({svg,w})=>{svg.attr('aria-label','Deal value by brand');bars(svg,w,d3.rollups(priced,v=>d3.sum(v,r=>r.value),d=>d.brand).map(([k,n])=>({k,n})).sort((a,b)=>b.n-a.n).slice(0,10),{left:148,rh:36,fill:()=>'#8df0bd',fmt:d=>usd(d.n)})});
chart('voices',w=>Math.ceil(D.messages/Math.floor(w/44))*40+10,({svg,w})=>{
 const n=D.messages,per=Math.floor(w/44),pc=['#0f1a4a','#1b9e77','#7a55e6','#f0532d','#d99a00','#d23f8c'];svg.attr('aria-label',n+' message bubbles');
 svg.selectAll('path').data(d3.range(n)).join('path').attr('transform',k=>`translate(${k%per*44},${Math.floor(k/per)*40}) scale(1.45)`).attr('fill',k=>pc[(k*7+Math.floor(k/per))%6])
  .attr('d','M5 0H20a5 5 0 0 1 5 5V11a5 5 0 0 1-5 5H11L5 21V16a5 5 0 0 1-5-5V5a5 5 0 0 1 5-5Z');
});

let last=innerWidth,rt;addEventListener('resize',()=>{if(innerWidth===last)return;last=innerWidth;clearTimeout(rt);rt=setTimeout(()=>{Object.values(draws).forEach(f=>f());coins()},150)});
