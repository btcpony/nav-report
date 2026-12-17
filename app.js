'use strict';
const $ = selector => document.querySelector(selector);
const time = stamp => Date.parse(stamp.replace(' ','T')+'+08:00');
const [last, price] = series.at(-1);
$('time').textContent=last;
$('#latest').textContent=price.toFixed(4);

function surface(id){
  const canvas=$(id), w=canvas.clientWidth,h=canvas.clientHeight;
  const ratio=window.devicePixelRatio||1;
  canvas.width=w*ratio;
  canvas.height=h*ratio;
  const ctx=canvas.getContext('2d');
  ctx.scale(ratio,ratio);
  return {ctx,w,h};
}
const plot=$('#plot'), tip=$('#tip');
let points, positions, peakIndex, selected=-1, drawdown=false, daysShown=Infinity;
let rate;
const pct = n => (n>0?'+':'')+(100*n).toFixed(2)+'%';
const format = n => drawdown ? pct(n) : n.toFixed(4);
const money = new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
function estimate(){
  const amount=$('#amount').valueAsNumber;
  const valid=amount>=0 && Number.isFinite(amount*(1+rate));
  $('#balance').textContent=valid?money.format(amount*(1+rate)):'—';
  $('#profit').textContent=valid?money.format(amount*rate):'—';
  $('#profit').dataset.direction=$('#return').dataset.direction;
}
$('#amount').oninput=estimate;
$('#nav').onclick=()=>{drawdown=false;range(daysShown)};
$('#dd').onclick=()=>{drawdown=true;range(daysShown)};
function range(days){
  daysShown=days;
  const cut=time(last)-days*86400000;
  const data=series.filter(([stamp])=>time(stamp)>=cut);
  const [first,base]=data[0];
  rate=price/base-1;
  let peak=base;
  const drops=data.map(([stamp,v])=>{
    peak=Math.max(peak,v);
    return [stamp,v/peak-1];
  });
  const worst=drops.reduce((a,b)=>Math.min(a,b[1]),0);
  $('#return').textContent=pct(rate);
  $('#return').dataset.direction=rate<0?'down':rate>0?'up':'flat';
  $('#current').textContent=pct(drops.at(-1)[1]);
  $('#worst').textContent=pct(worst);
  const minutes=Math.round((time(last)-time(first))/60000);
  const duration=minutes<1440?Math.floor(minutes/60)+'小时'+minutes%60+'分':
    Math.floor(minutes/1440)+'天'+Math.floor(minutes%1440/60)+'小时';
  $('#period').textContent=first+' 起 · 已覆盖 '+duration;
  estimate();
  points=drawdown?drops:data;
  selected=-1;
  for(const b of $('#ranges').children)b.setAttribute('aria-pressed',Number(b.value)===days);
  $('#nav').setAttribute('aria-pressed',!drawdown);
  $('#dd').setAttribute('aria-pressed',drawdown);
  peakIndex=points.findIndex(p=>p[1]===(drawdown?worst:peak));
  $('#start').textContent=format(points[0][1]);
  $('#extreme').textContent=drawdown?'最大回撤':'区间最高';
  $('#peak').textContent=format(points[peakIndex][1]);
  $('#end').textContent=format(points.at(-1)[1]);
  chart();
}
for(const [label,days] of [['24小时',1],['7日',7],['30日',30],['全部',Infinity]]){
  const b=document.createElement('button');
  b.textContent=label;b.value=days;b.onclick=()=>range(days);
  $('#ranges').append(b);
}
function chart(){
  const {ctx:c,w,h}=surface('#chart');
  const left=55,right=w-10,top=12,bottom=h-34;
  const values=points.map(p=>p[1]);
  let low=Math.min(...values), high=Math.max(...values);
  const step=Math.max(.0001,Math.ceil((high-low)/5*1000)/1000);
  low=Math.floor(low/step)*step;
  high=Math.max(low+step*2,Math.ceil(high/step)*step);
  if(drawdown){high=0;low=Math.min(low,-step*2)}
  const first=time(points[0][0]),span=time(last)-first;
  const y=v=>top+(high-v)/(high-low)*(bottom-top);
  positions=points.map(([stamp,v])=>[span?left+(right-left)*(time(stamp)-first)/span:right,y(v)]);
  c.font='12px Arial';c.fillStyle='#7888a1';c.strokeStyle='#e2e8f2';
  c.setLineDash([4,4]);
  function line(x,y,x2,y2){
    c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();
  }
  for(let n=0;n<=Math.round((high-low)/step);n++){
    const v=low+n*step;
    c.fillText(format(v),0,y(v)+4);
    line(left,y(v),right,y(v));
  }
  const ticks=Math.min(Math.floor((right-left)/75),7,points.length-1);
  for(let i=0;i<=ticks;i++){
    const idx=Math.round((points.length-1)*i/(ticks||1));
    const s=points[idx][0];
    c.textAlign=i===ticks?'right':i?'center':'left';
    c.fillText(span<86400000?s.slice(11):s.slice(5,10),positions[idx][0],h-6);
  }
  if(!drawdown && low<points[0][1] && high>points[0][1]){
    c.strokeStyle='#9bacbf';
    line(left,y(points[0][1]),right,y(points[0][1]));
  }
  c.setLineDash([]);
  const fill=c.createLinearGradient(0,drawdown?bottom:top,0,drawdown?top:bottom);
  fill.addColorStop(0,'#397cff40');fill.addColorStop(1,'#397cff03');
  c.beginPath();
  for(const p of positions)c.lineTo(...p);
  c.lineJoin='round';c.lineWidth=2.7;c.strokeStyle='#2165f7';c.stroke();
  c.lineTo(right,drawdown?top:bottom);c.lineTo(left,drawdown?top:bottom);c.fillStyle=fill;c.fill();
  const [x,cy]=positions.at(selected);
  tip.hidden=selected<0;
  if(selected>=0){
    c.setLineDash([4,3]);c.lineWidth=1;c.strokeStyle='#91aff7';line(x,top,x,bottom);
    tip.innerText=points[selected][0]+'\n'+(drawdown?'回撤  ':'单位净值  ')+format(values[selected]);
    tip.style.left=Math.max(0,x+155>w?x-148:x+12)+'px';
    tip.style.top=Math.max(0,cy-75)+'px';
  }
  c.setLineDash([]);
  const [sx,sy]=positions[0], [px,py]=positions[peakIndex];
  c.beginPath();c.arc(sx,sy,5,0,Math.PI*2);
  c.fillStyle='white';c.fill();c.lineWidth=2;c.strokeStyle='#64748b';c.stroke();
  c.save();
  c.translate(px,py);c.rotate(Math.PI/4);
  c.fillStyle='#ed9b22';c.fillRect(-5,-5,10,10);
  c.strokeStyle='white';c.strokeRect(-5,-5,10,10);
  c.restore();
  const [lx,ly]=positions.at(-1);
  if(selected>=0){
    c.beginPath();c.arc(x,cy,5,0,Math.PI*2);
    c.fillStyle='#163e92';c.fill();c.strokeStyle='white';c.stroke();
  }
  for(const [r,color] of [[10,'#2165f724'],[6,'white'],[4,'#2165f7']]){
    c.beginPath();c.arc(lx,ly,r,0,Math.PI*2);c.fillStyle=color;c.fill();
  }
}
function inspect(e){
  const x=e.clientX-plot.getBoundingClientRect().left;
  selected=positions.reduce((best,p,i)=>Math.abs(x-p[0])<Math.abs(x-positions[best][0])?i:best,0);
  chart();
}
plot.onpointermove=plot.onpointerdown=inspect;
plot.onpointerleave=plot.onblur=()=>{selected=-1;chart()};
plot.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','Escape'].includes(e.key))return;
  e.preventDefault();
  selected=e.key==='Escape'?-1:selected<0?points.length-1:Math.min(points.length-1,Math.max(0,selected+(e.key==='ArrowLeft'?-1:1)));
  chart();
};
range(Infinity);
new ResizeObserver(()=>{chart()}).observe(plot);
