/* Small, one-shot animation layer. Effects run only on user activation. */
(()=>{
 const canvas=document.createElement('canvas');
 canvas.id='activity-fx';canvas.setAttribute('aria-hidden','true');
 document.body.append(canvas);
 const ctx=canvas.getContext('2d');
 if(!ctx)return;
 const mq=window.matchMedia('(prefers-reduced-motion: reduce)');
 const reduced={get matches(){return mq.matches||document.documentElement.dataset.theme==='calm'}};
 let bursts=[],frame=0,width=0,height=0,pixelRatio=1;
 const rand=(a,b)=>a+Math.random()*(b-a);
 const clamp=(x,min=0,max=1)=>Math.max(min,Math.min(max,x));
 const ease=t=>1-Math.pow(1-clamp(t),3);
 const tau=Math.PI*2;
 function resize(){
   pixelRatio=Math.min(window.devicePixelRatio||1,2);
   width=window.innerWidth;height=window.innerHeight;
   canvas.width=Math.round(width*pixelRatio);canvas.height=Math.round(height*pixelRatio);
   ctx.setTransform(pixelRatio,0,0,pixelRatio,0,0);
 }
 resize();
 window.addEventListener('resize',resize);
 function ellipse(x,y,rx,ry,color,rotation=0,stroke=null,lineWidth=2){
   ctx.beginPath();ctx.ellipse(x,y,Math.max(.5,rx),Math.max(.5,ry),rotation,0,tau);
   ctx.fillStyle=color;ctx.fill();
   if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=lineWidth;ctx.stroke()}
 }
 function line(x,y,x2,y2,color,w){
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.strokeStyle=color;ctx.lineWidth=w;ctx.lineCap='round';ctx.stroke()
 }
 function burst(type,x,y){
   if(reduced.matches)return;
   let b={type,x,y,start:performance.now(),duration:type==='paint'?820:type==='water'?1020:type==='rainbow'?1550:1050};
   if(type==='paint'){
     b.lobes=Array.from({length:12},(_,i)=>({a:tau*i/12+rand(-.16,.16),r:rand(30,60),w:rand(7,18)}));
     b.particles=Array.from({length:27},()=>({a:rand(0,tau),r:rand(35,116),size:rand(2.8,9),stretch:rand(1.1,2.3),color:Math.random()<.25?'#a979ed':'#7634b7',delay:rand(0,.12)}));
   }else if(type==='water'){
     // Each squirt picks a new angle within the upward semicircle.
     b.angle=rand(-Math.PI+0.18,-0.18);
     b.dx=Math.cos(b.angle);b.dy=Math.sin(b.angle);
     b.particles=Array.from({length:39},()=>{
       const angle=clamp(b.angle+rand(-.20,.20),-Math.PI+.035,-.035);
       const speed=rand(125,265);
       return {delay:rand(0,.29),vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,size:rand(2.1,6),color:Math.random()<.32?'#b4f2ff':'#42b9ec'}
     });
   }else if(type==='rainbow'){
     const colors=['#ef516f','#f68a38','#fbd34c','#91ce45','#3cbce8','#7b61d9','#ed78b2'];
     const spread=Math.min(width*.82,1050),lift=Math.min(height*.47,365);
     b.jets=colors.map((color,i)=>({color,x:(width-spread)/2+spread*(i/6),vx:(i-3)*rand(13,30),lift:lift*rand(.66,1),w:rand(20,37),delay:rand(0,.09)}));
     b.particles=b.jets.flatMap(j=>Array.from({length:19},()=>({
       x:j.x+rand(-11,11),color:j.color,delay:j.delay+rand(0,.18),
       vx:j.vx+rand(-150,150),vy:-Math.sqrt(2*1150*j.lift)*rand(.57,1.04),
       size:rand(3,13),stretch:rand(1,2)
     })));
   }else{
     b.particles=Array.from({length:11},(_,i)=>({a:tau*i/11+rand(-.25,.25),r:rand(25,70),size:rand(13,26),wiggle:rand(-.8,.8),shade:Math.random()<.4?'#e3dfd9':'#fffdf6'}));
     b.stars=Array.from({length:5},(_,i)=>({a:tau*i/5+rand(-.2,.2),r:rand(63,99),size:rand(5,10)}));
   }
   bursts.push(b);if(bursts.length>12)bursts.shift();
   if(!frame)frame=requestAnimationFrame(draw);
 }
 function paint(b,t){
   let k=ease(t/.25),f=1-ease((t-.59)/.41);
   ctx.globalAlpha=f;
   ctx.save();ctx.translate(b.x,b.y);ctx.scale(k,k);
   // A glossy, broad, irregular paint blot with connected splash tendrils.
   ctx.beginPath();
   const points=[];
   for(let i=0;i<b.lobes.length;i++){
     const l=b.lobes[i],prev=b.lobes[(i+b.lobes.length-1)%b.lobes.length];
     points.push([Math.cos(l.a-.18)*23,Math.sin(l.a-.18)*23]);
     points.push([Math.cos(l.a)*l.r,Math.sin(l.a)*l.r]);
     points.push([Math.cos(l.a+.17)*24,Math.sin(l.a+.17)*24]);
   }
   for(let i=0;i<points.length;i++){
     const p=points[i],q=points[(i+1)%points.length];
     if(i===0)ctx.moveTo((p[0]+points[points.length-1][0])/2,(p[1]+points[points.length-1][1])/2);
     ctx.quadraticCurveTo(p[0],p[1],(p[0]+q[0])/2,(p[1]+q[1])/2)
   }
   ctx.closePath();ctx.fillStyle='#8538ca';ctx.fill();
   ellipse(-9,-10,13,5,'#bb91fb',-.45);
   ellipse(7,11,8,3,'#9e5be2',.3);
   ctx.restore();
   for(const p of b.particles){
     let u=clamp((t-p.delay)/.42),d=ease(u)*p.r;
     if(t<p.delay)continue;
     ctx.globalAlpha=f;
     ellipse(b.x+Math.cos(p.a)*d,b.y+Math.sin(p.a)*d,p.size*(.7+.3*u)*p.stretch,p.size*(.7+.3*u),p.color,p.a);
   }
 }
 function water(b,t){
   const time=t*b.duration/1000;
   // A little jet that breaks up into shiny droplets along a ballistic arc.
   if(t<.39){
     let q=ease(t/.17),alpha=1-clamp((t-.18)/.21);
     ctx.globalAlpha=alpha;
     ctx.beginPath();ctx.moveTo(b.x,b.y);
     ctx.quadraticCurveTo(b.x+b.dx*61*q,b.y+b.dy*61*q,b.x+b.dx*128*q,b.y+b.dy*128*q+8*q*q);
     ctx.strokeStyle='#29aee6';ctx.lineWidth=10*(1-.5*q);ctx.lineCap='round';ctx.stroke();
     ctx.globalAlpha=alpha*.85;ctx.strokeStyle='#cef8ff';ctx.lineWidth=3;ctx.stroke();
   }
   for(const p of b.particles){
     let u=time-p.delay;if(u<0||u>.7)continue;
     let px=b.x+p.vx*u,py=b.y+p.vy*u+260*u*u;
     let vx=p.vx,vy=p.vy+520*u,a=Math.atan2(vy,vx),f=1-clamp((u-.49)/.21);
     ctx.globalAlpha=f*.92;
     ellipse(px,py,p.size*(1.3+Math.min(1,Math.abs(vy)/170)),p.size*.75,p.color,a);
     ctx.globalAlpha=f*.86;ellipse(px-p.size*.3,py-p.size*.4,p.size*.34,p.size*.22,'#fff',a);
   }
 }
 function star(x,y,r,rotation,fill){
   ctx.save();ctx.translate(x,y);ctx.rotate(rotation);ctx.beginPath();
   for(let i=0;i<10;i++){
     let a=i*Math.PI/5-Math.PI/2,rr=i%2?r*.45:r;
     i?ctx.lineTo(Math.cos(a)*rr,Math.sin(a)*rr):ctx.moveTo(Math.cos(a)*rr,Math.sin(a)*rr)
   }
   ctx.closePath();ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle='#463a31';ctx.lineWidth=1.6;ctx.stroke();ctx.restore()
 }
 function dust(b,t){
   let expand=ease(t/.3),fade=1-ease((t-.57)/.43);
   let compression=1+.07*Math.sin(t*24)*(1-t);
   const puffPos=p=>{
     let d=p.r*expand*(.7+.45*t),a=p.a+p.wiggle*t;
     return [b.x+Math.cos(a)*d,b.y+Math.sin(a)*d-9*t,p.size*(.55+.55*expand)*compression]
   };
   ctx.globalAlpha=fade;
   // Old-school inked construction cloud: silhouette first, blended cream puffs on top.
   for(let i=0;i<b.particles.length;i++){
     let [x,y,r]=puffPos(b.particles[i]);
     ellipse(x,y,r+2.5,r*.82+2.5,'#3e3731');
   }
   ellipse(b.x,b.y-4*t,30*expand+10,23*expand+10,'#3e3731');
   for(let i=0;i<b.particles.length;i++){
     let [x,y,r]=puffPos(b.particles[i]);
     ellipse(x,y,r,r*.82,b.particles[i].shade)
   }
   ellipse(b.x,b.y-4*t,30*expand+7,23*expand+7,'#fffdf6');
   ctx.globalAlpha=fade*.85;
   for(const [j,p] of b.stars.entries()){
     const d=p.r*ease(t/.45),a=p.a;
     star(b.x+Math.cos(a)*d,b.y+Math.sin(a)*d,p.size*expand,a+t*(j%2?2:-2),'#fbd24d');
     const x=b.x+Math.cos(a)*(d+12),y=b.y+Math.sin(a)*(d+12);
     line(x,y,x+Math.cos(a)*10*expand,y+Math.sin(a)*10*expand,'#43372f',2.4)
   }
 }
 function rainbow(b,t){
   const seconds=t*b.duration/1000;
   // Thick paint tongues rise from below the page, then break into a rainbow shower.
   for(const j of b.jets){
     let u=(seconds-j.delay)/.48;
     if(u<0||u>1.4)continue;
     let rise=ease(u),fall=clamp((u-.7)/.7),tipY=height+14-j.lift*rise+fall*fall*j.lift*.3;
     let tipX=j.x+j.vx*rise;
     ctx.globalAlpha=(1-ease(fall))*.94;
     ctx.beginPath();ctx.moveTo(j.x,height+18);
     ctx.quadraticCurveTo(j.x+j.vx*.16, height-j.lift*.29*rise,tipX,tipY);
     ctx.strokeStyle=j.color;ctx.lineWidth=j.w*(.7+.3*rise)*(1-.28*fall);ctx.lineCap='round';ctx.stroke();
     ctx.globalAlpha=(1-ease(fall))*.36;
     ctx.beginPath();ctx.moveTo(j.x-4,height+12);
     ctx.quadraticCurveTo(j.x+j.vx*.16-4,height-j.lift*.29*rise,tipX-4,tipY+5);
     ctx.strokeStyle='#fff9eb';ctx.lineWidth=3;ctx.stroke()
   }
   for(const p of b.particles){
     let u=seconds-p.delay;
     if(u<0||u>1.3)continue;
     const x=p.x+p.vx*u,y=height+9+p.vy*u+575*u*u;
     if(y>height+28)continue;
     ctx.globalAlpha=1-clamp((u-.66)/.64);
     const angle=Math.atan2(p.vy+1150*u,p.vx);
     ellipse(x,y,p.size*p.stretch,p.size*.72,p.color,angle);
     if(p.size>7){ctx.globalAlpha*=.5;ellipse(x-2,y-2,p.size*.36,p.size*.2,'#fff9eb',angle)}
   }
 }
 function draw(now){
   ctx.clearRect(0,0,width,height);
   bursts=bursts.filter(b=>now-b.start<b.duration);
   for(const b of bursts){
     const t=clamp((now-b.start)/b.duration);
     ctx.save();
     if(b.type==='paint')paint(b,t);
     else if(b.type==='water')water(b,t);
     else if(b.type==='rainbow')rainbow(b,t);
     else dust(b,t);
     ctx.restore()
   }
   if(bursts.length&&!reduced.matches)frame=requestAnimationFrame(draw);
   else{bursts=[];frame=0;ctx.clearRect(0,0,width,height)}
 }
 // Easter egg: an actual fast downward scroll must arrive at the bottom.
 // Slow arrivals, anchor jumps, and staying at the bottom never trigger the effect.
 const bottomDistance=()=>Math.max(0,document.documentElement.scrollHeight-window.innerHeight-window.scrollY);
 let previousY=window.scrollY,previousTime=performance.now(),previousDistance=bottomDistance();
 let lastFast=-Infinity,lastGesture=-Infinity,lastRainbow=-Infinity,armed=previousDistance>90;
 let samples=[];
 window.addEventListener('wheel',event=>{
   if(event.deltaY>0)lastGesture=performance.now();
   else if(event.deltaY<0){lastGesture=-Infinity;lastFast=-Infinity;samples=[]}
 },{passive:true});
 window.addEventListener('touchmove',()=>{lastGesture=performance.now()},{passive:true});
 window.addEventListener('scroll',()=>{
   const now=performance.now(),dist=bottomDistance();
   const y=Math.max(0,Math.min(window.scrollY,document.documentElement.scrollHeight-window.innerHeight));
   const dy=y-previousY,elapsed=now-previousTime;
   const dt=clamp(elapsed,12,90);
   if(dist>140)armed=true;
   if(dy<0){lastFast=-Infinity;samples=[]}
   if(dy>0){
     samples.push({time:now,dy});
     samples=samples.filter(s=>now-s.time<=135);
     const recent=samples.reduce((sum,s)=>sum+s.dy,0);
     if((dy>=24&&dy/dt>1.95)||recent>=230)lastFast=now;
     const reachedBottom=dist<=3&&previousDistance>3;
     const recentlyFast=now-lastFast<=135;
     const userDriven=now-lastGesture<=1300;
     if(reachedBottom){
       if(armed&&recentlyFast&&userDriven&&now-lastRainbow>=2400&&!reduced.matches){
         lastRainbow=now;burst('rainbow',width/2,height)
       }
       armed=false
     }
   }
   previousY=y;previousTime=now;previousDistance=dist;
 },{passive:true});
 document.querySelectorAll('[data-effect]').forEach(button=>{
   button.addEventListener('click',event=>{
     const r=button.getBoundingClientRect();
     // Native keyboard-generated clicks have no pointer coordinates.
     const x=event.detail===0?r.left+r.width/2:event.clientX;
     const y=event.detail===0?r.top+Math.min(r.height/2,130):event.clientY;
     burst(button.dataset.effect,x,y)
   })
 });
})();
