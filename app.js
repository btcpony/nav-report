'use strict';
const $ = selector => document.querySelector(selector);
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
const day=86400000;
const time=stamp=>Date.parse(stamp.replace(' ','T')+(live?'+08:00':'Z'));
const money=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const coin=new Intl.NumberFormat('en-US',{minimumFractionDigits:4,maximumFractionDigits:8});
const amounts={USDT:10000,ETH:1,BTC:1};
let unit='USDT';
const format=n=>live?n.toFixed(4):(unit==='USDT'?money:coin).format(n);
const pct=n=>(n>0?'+':'')+(n*100).toFixed(2)+'%';
const strategies=[...$('#strategies').children];
let live=false,strategy=strategies[0],days=Infinity;
let points,positions,peakIndex,last,selected=-1;

const accounts=[
  {id:'01',data:typeof series==='undefined'?[]:series},
  {id:'02'},{id:'03'},{id:'04'},{id:'05'},{id:'06'}
];
let account=accounts[0].data?.length?accounts[0]:null;

function showAccounts(){
  const ready=accounts.filter(a=>a.data?.length);
  const nav=$('#accounts');
  nav.hidden=!live||ready.length<2;
  nav.replaceChildren();
  if(ready.length<2)return;
  for(const a of ready){
    const button=document.createElement('button');
    button.textContent='K49-'+a.id;
    button.setAttribute('aria-pressed',a===account);
    button.onclick=()=>{
      account=a;
      for(const b of nav.children)b.setAttribute('aria-pressed',b===button);
      refresh();
    };
    nav.append(button);
  }
}

async function loadAccount(a){
  const response=await fetch('https://btcpony.github.io/nav-report-'+a.id+'/nav.js',
    {signal:AbortSignal.timeout(10000)});
  if(!response.ok)return;
  const text=(await response.text()).trim();
  const prefix='const series = ';
  if(!text.startsWith(prefix)||!text.endsWith(';'))return;
  const rows=JSON.parse(text.slice(prefix.length,-1));
  if(!Array.isArray(rows)||!rows.length||!rows.every((row,i)=>
    Array.isArray(row)&&row.length===2&&typeof row[0]==='string'&&
    /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(row[0])&&Number.isFinite(Date.parse(row[0].replace(' ','T')+'+08:00'))&&
    (!i||row[0]>rows[i-1][0])&&Number.isFinite(row[1])&&row[1]>0))return;
  a.data=rows;
  if(!account){
    account=a;
    $('#live').disabled=false;
    if(!hasHistory)switchView(true);
  }
  showAccounts();
}

function historical(){
  const principal=amounts[unit];
  const {start,until,nav}=historyNAV[strategy.value][$('#year').value];
  const origin=start+' 00:00', first=time(origin);
  return [[origin,principal],...nav.map((v,i)=>{
    const close=new Date(first+(i+1)*day).toISOString().slice(0,16).replace('T',' ');
    return [i===nav.length-1?until:close,principal*v];
  })];
}

function sharpe(){
  // Use one observation per complete daily interval.
  const closes=new Map();
  for(const [stamp,value] of points)closes.set(stamp.slice(0,10),[stamp,value]);
  const rows=[...closes.values()],returns=[];
  for(let i=1;i<rows.length;i++){
    if(time(rows[i][0])-time(rows[i-1][0])===day)returns.push(rows[i][1]/rows[i-1][1]-1);
  }
  if(returns.length<2)return '—';
  const mean=returns.reduce((a,b)=>a+b,0)/returns.length;
  const variance=returns.reduce((a,b)=>a+(b-mean)**2,0)/(returns.length-1);
  return variance>0?(mean*Math.sqrt(365/variance)).toFixed(2):'—';
}

function refresh(){
  const data=live?account.data:historical();
  last=data.at(-1)[0];
  const cut=time(last)-days*day;
  points=data.filter(([stamp])=>time(stamp)>=cut);
  selected=-1;
  peakIndex=0;
  let worst=0;
  points.forEach(([,v],i)=>{
    if(v>points[peakIndex][1])peakIndex=i;
    worst=Math.min(worst,v/points[peakIndex][1]-1);
  });
  const [first,base]=points[0],end=points.at(-1)[1],rate=end/base-1;
  $('#unit').textContent=live?'最新单位净值':'期末权益 · '+unit;
  $('#latest').textContent=format(end);
  $('#return').textContent=pct(rate);
  $('#return').classList.toggle('down',rate<0);
  $('#worst').textContent=pct(worst);
  const metric=$('#sharpe');
  if(live){
    const [stamp,high]=data.reduce((best,row)=>row[1]>best[1]?row:best);
    const drawdown=(end-high)/high;
    metric.textContent=pct(drawdown);
    metric.classList.toggle('down',drawdown<0);
    const now=Date.now();
    const elapsed=start=>Math.max(0,Math.floor((now-time(start))/day))+'天';
    $('#allHigh').textContent=format(high);
    $('#runtime').textContent=elapsed(data[0][0]);
    $('#sinceHigh').textContent=elapsed(stamp);
  }else{
    metric.textContent=sharpe();
    metric.classList.remove('down');
    $('#start').textContent=format(base);
    $('#peak').textContent=format(points[peakIndex][1]);
    $('#end').textContent=format(end);
  }
  $('#title').textContent=live?'实盘净值':strategy.textContent+(unit==='USDT'?' · 资金走势':' · 币本位权益');
  $('#period').textContent=first.slice(0,10)+' — '+last+(live?'':' UTC');
  if(!live)$('#note').textContent='静态回测按日采样，末日包含截至时点估值。'+
    '收益与回撤按所选区间计算，夏普比率按完整日收益年化。';
  for(const b of $('#ranges').children)b.setAttribute('aria-pressed',Number(b.value)===days);
  chart();
}

function switchView(isLive){
  live=isLive;
  days=Infinity;
  $('#filters').hidden=live;
  showAccounts();
  $('#liveStats').hidden=!live;
  $('#backStats').hidden=$('aside').hidden=live;
  $('#metric').textContent=live?'当前回撤':'夏普比率';
  $('#back').setAttribute('aria-pressed',!live);
  $('#live').setAttribute('aria-pressed',live);
  $('#ranges').replaceChildren();
  for(const [label,n] of (live?[['24小时',1],['7日',7],['30日',30]]:[['近30日',30],['近半年',183]]).concat([['全部',Infinity]])){
    const b=document.createElement('button');
    b.textContent=label;
    b.value=n;
    b.onclick=()=>{days=n;refresh()};
    $('#ranges').append(b);
  }
  refresh();
}
function choose(button){
  strategy=button;
  unit=({eth:'ETH',btc:'BTC'})[button.value] || 'USDT';
  $('#currency').textContent=unit;
  $('#amount').min=unit==='USDT'?'0.01':'0.00000001';
  $('#amount').value=amounts[unit];
  for(const b of strategies)b.setAttribute('aria-pressed',b===strategy);
  const year=$('#year'),previous=year.value;
  year.replaceChildren(...Object.keys(historyNAV[strategy.value]).map(y=>new Option(y,y)));
  if(previous in historyNAV[strategy.value])year.value=previous;
  switchView(false);
}
$('#back').onclick=()=>switchView(false);
$('#live').onclick=()=>switchView(true);
for(const b of strategies)b.onclick=()=>choose(b);
$('#filters').onsubmit=e=>{e.preventDefault();switchView(false)};
$('#year').onchange=()=>switchView(false);
$('#amount').oninput=e=>{
  if(e.target.validity.valid){
    amounts[unit]=e.target.valueAsNumber;
    refresh();
  }
};

function chart(){
  const theme=getComputedStyle(document.documentElement);
  const color=name=>theme.getPropertyValue('--'+name).trim();
  const gold=color('gold'),ice=color('ice'),text=color('text');
  const {ctx:c,w,h}=surface('#chart');
  const left=live?55:Math.min(w/3,Math.max(55,format(points[peakIndex][1]).length*7+6)),right=w-10,top=12,bottom=h-34;
  const values=points.map(p=>p[1]);
  let low=Math.min(...values), high=Math.max(...values);
  const raw=(high-low)/5 || high*0.01;
  const scale=10**Math.floor(Math.log10(raw));
  const step=[1,2,2.5,5,10].find(n=>n*scale>=raw)*scale;
  low=Math.floor(low/step)*step;
  high=Math.max(low+step*2,Math.ceil(high/step)*step);

  const first=time(points[0][0]),span=time(last)-first;
  const y=v=>top+(high-v)/(high-low)*(bottom-top);
  positions=points.map(([stamp,v])=>[span?left+(right-left)*(time(stamp)-first)/span:right,y(v)]);
  c.font='12px Arial';c.fillStyle=color('dim');c.strokeStyle=color('grid');
  c.setLineDash([4,4]);
  function line(x,y,x2,y2){
    c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();
  }
  for(let n=0;n<=Math.round((high-low)/step);n++){
    const v=low+n*step;
    c.fillText(format(v),0,y(v)+4,left-5);
    line(left,y(v),right,y(v));
  }
  const ticks=Math.min(Math.floor((right-left)/75),7,points.length-1);
  for(let i=0;i<=ticks;i++){
    const idx=Math.round((points.length-1)*i/(ticks||1));
    const s=points[idx][0];
    c.textAlign=i===ticks?'right':i?'center':'left';
    c.fillText(span>31536000000?s.slice(0,7):span<=86400000?s.slice(11):s.slice(5,10),positions[idx][0],h-6);
  }
  if(low<points[0][1] && high>points[0][1]){
    c.strokeStyle=color('baseline');
    line(left,y(points[0][1]),right,y(points[0][1]));
  }
  c.setLineDash([]);
  const fill=c.createLinearGradient(0,top,0,bottom);
  fill.addColorStop(0,gold+'40');fill.addColorStop(1,gold+'03');
  c.beginPath();
  for(const p of positions)c.lineTo(...p);
  c.lineJoin='round';c.lineWidth=2.7;c.strokeStyle=gold;c.stroke();
  c.lineTo(right,bottom);c.lineTo(left,bottom);c.fillStyle=fill;c.fill();
  const [x,cy]=positions.at(selected);
  tip.hidden=selected<0;
  if(selected>=0){
    c.setLineDash([4,3]);c.lineWidth=1;c.strokeStyle=ice;line(x,top,x,bottom);
    tip.innerText=points[selected][0]+'\n'+(live?'净值  ':'权益  ')+format(values[selected])+(live?'':' '+unit);
    tip.style.left=Math.max(0,x+155>w?x-148:x+12)+'px';
    tip.style.top=Math.max(0,cy-75)+'px';
  }
  c.setLineDash([]);
  const [sx,sy]=positions[0], [px,py]=positions[peakIndex];
  c.beginPath();c.arc(sx,sy,5,0,Math.PI*2);
  c.fillStyle=text;c.fill();c.lineWidth=2;c.strokeStyle=color('baseline');c.stroke();
  c.save();
  c.translate(px,py);c.rotate(Math.PI/4);
  c.fillStyle=gold;c.fillRect(-5,-5,10,10);
  c.strokeStyle=text;c.strokeRect(-5,-5,10,10);
  c.restore();
  const [lx,ly]=positions.at(-1);
  if(selected>=0){
    c.beginPath();c.arc(x,cy,5,0,Math.PI*2);
    c.fillStyle=ice;c.fill();c.strokeStyle=text;c.stroke();
  }
  for(const [r,fillColor] of [[10,color('ice-bg')],[6,text],[4,ice]]){
    c.beginPath();c.arc(lx,ly,r,0,Math.PI*2);c.fillStyle=fillColor;c.fill();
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
const hasHistory=typeof historyNAV!=='undefined' && historyNAV.a;
const hasLive=Boolean(account);
$('#live').disabled=!hasLive;
$('#back').disabled=!hasHistory;
if(hasHistory)choose(strategy);
else if(hasLive)switchView(true);
else $('#note').textContent='数据暂不可用，请稍后刷新。';
new ResizeObserver(()=>{if(points)chart()}).observe(plot);
Promise.allSettled(accounts.slice(1).map(loadAccount));
