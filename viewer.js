(()=>{"use strict";
const el=id=>document.getElementById(id),canvas=el("world"),stage=el("stage"),guide=el("guide");
const coarse=matchMedia("(pointer:coarse)").matches;
const spawn={x:-1.5,y:-6.7,z:1.65,yaw:.22,pitch:.045};
const state={...spawn},keys=new Set(),stick={x:0,y:0};
let mode="preview",draw=null,ready=null,hasWalked=false,opening=0,dirty=true,last=0,frame=0,toastTimer;
let stickPointer=null,lookDrag=null,attempt=0,lockSession=false;
let mouseLook="drag";
let checkoutBounds=null;
const barriers=[
 [-6.75,-.15,-1.2,.20],[1.2,-.15,6.75,.20],[-6.76,-.05,-6.51,6.03],
 [6.51,-.05,6.76,6.03],[-6.75,5.73,6.75,6.04],
 [5.04,-1.08,6.43,-.04],[3,-.83,4.25,-.13],
 [-6.99,-1.72,-5.72,-1.59],[-4.86,-1.72,-3.54,-1.59],[-3.08,-1.72,-1.76,-1.59],
 [-6.43,-1.51,-4.58,-.99],[7.33,-.52,7.60,-.24]
];
function toast(msg,ms=3300){clearTimeout(toastTimer);el("notice").textContent=msg;if(ms)toastTimer=setTimeout(()=>el("notice").textContent="",ms);}
function setMode(next){
 mode=next;document.body.dataset.mode=next;
 const labels={preview:"开始漫游",loading:"载入模型…",walking:"暂停漫游",paused:"继续漫游"};
 el("actionLabel").textContent=labels[next];el("action").disabled=next==="loading";
 el("reset").hidden=!hasWalked;el("actionIcon").setAttribute("d",next==="walking"?"M6 5h4v14H6Zm8 0h4v14h-4Z":"m8 5 11 7-11 7Z");
}
function script(name){return new Promise((resolve,reject)=>{
 const tag=document.createElement("script");tag.src=name;tag.onload=resolve;
 tag.onerror=()=>{tag.remove();reject(Error("无法读取 "+name+"，请将网页文件保存在同一文件夹。"));};document.head.append(tag);
});}
async function prepare(){
 if(!window.createShopRenderer)await script("renderer.js");
 if(!window.ASAHI_MODEL)await script("model.js");
 const model=window.ASAHI_MODEL;
 draw=await window.createShopRenderer(canvas,model);
 barriers.push(...model.meta.shelves);
 checkoutBounds=model.meta.checkout;
 if(checkoutBounds)barriers.push(checkoutBounds);
 window.ASAHI_MODEL=null;
}
function clearInputs(){
 keys.clear();stick.x=stick.y=0;
 if(lookDrag&&canvas.hasPointerCapture(lookDrag.id))canvas.releasePointerCapture(lookDrag.id);
 if(stickPointer!==null&&pad.hasPointerCapture(stickPointer))pad.releasePointerCapture(stickPointer);
 stickPointer=null;lookDrag=null;pad.firstElementChild.style.transform="";
}
function applyMouseLook(){
 const label=mouseLook==="follow"?"跟随鼠标":"按住左键拖动";
 el("lookHint").textContent=label;
 if(lookDrag&&canvas.hasPointerCapture(lookDrag.id))canvas.releasePointerCapture(lookDrag.id);
 lookDrag=null;
 if(mouseLook==="drag"){
   lockSession=false;
   if(document.pointerLockElement===canvas)document.exitPointerLock();
 }else if(canvas.requestPointerLock&&document.pointerLockElement!==canvas){
   // Embedded pages may deny pointer lock. Mouse movement over the canvas still turns the view.
   try{canvas.requestPointerLock()?.catch(()=>{});}catch{}
 }
 return label;
}
function pause(){
 if(mode!=="walking"&&mode!=="loading")return;
 attempt++;clearInputs();setMode(hasWalked?"paused":"preview");
 if(document.pointerLockElement===canvas)document.exitPointerLock();
 toast(hasWalked&&!coarse?"已暂停 · 按空格继续漫游":"");lockSession=false;
}
async function start(){
 if(mode==="walking")return pause();
 const token=++attempt;setMode("loading");
 applyMouseLook();
 try{
   if(!draw){ready??=prepare().catch(e=>{ready=null;throw e;});await ready;}
   if(token!==attempt)return;
   hasWalked=true;setMode("walking");canvas.focus({preventScroll:true});dirty=true;last=0;wake();
   toast(coarse?"左下摇杆移动，拖动画面环视":el("lookHint").textContent+" · Tab 切换 · 空格暂停");
 }catch(e){if(token!==attempt)return;pause();toast(e.message,0);console.error(e);}
}
function collides(x,y){
 const r=.205;
 if(x < -7.64 || x > 7.74 || y < -9.82 || y > 5.68)return true;
 function hit(rect){const dx=x-Math.max(rect[0],Math.min(x,rect[2])),dy=y-Math.max(rect[1],Math.min(y,rect[3]));return dx*dx+dy*dy<r*r;}
 if(barriers.some(hit))return true;
 const d=opening*1.10;
 return hit([-1.18-d,-.144,-.012-d,-.043])||hit([.012+d,-.144,1.18+d,-.043]);
}
function move(dt){
 const near=Math.abs(state.x)<1.48 && Math.abs(state.y+.09)<1.57;
 const next=Math.min(1,Math.max(0,opening+(near?1:-1)*dt*1.95));
 if(opening!==next){opening=next;dirty=true;}
 let f=Number(keys.has("KeyW")||keys.has("ArrowUp"))-Number(keys.has("KeyS")||keys.has("ArrowDown"))-stick.y;
 let side=Number(keys.has("KeyD")||keys.has("ArrowRight"))-Number(keys.has("KeyA")||keys.has("ArrowLeft"))+stick.x;
 const norm=Math.max(1,Math.hypot(f,side));f/=norm;side/=norm;
 const step=dt*(keys.has("ShiftLeft")||keys.has("ShiftRight")?3.55:2.12);
 const sy=Math.sin(state.yaw),cy=Math.cos(state.yaw);
 const dx=(f*sy+side*cy)*step,dy=(f*cy-side*sy)*step;
 const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/.055));
 for(let i=0;i<steps;i++){
   if(dx&&!collides(state.x+dx/steps,state.y)){state.x+=dx/steps;dirty=true;}
   if(dy&&!collides(state.x,state.y+dy/steps)){state.y+=dy/steps;dirty=true;}
 }
 const raised=Math.min(1,Math.max(0,(state.y+2.48)/.34));
 const targetZ=1.65+.173*raised;
 if(Math.abs(targetZ-state.z)>.0004){state.z+=(targetZ-state.z)*Math.min(1,dt*15);dirty=true;}
 const inside=state.y>0&&Math.abs(state.x)<6.62;
 const atCheckout=inside&&checkoutBounds&&state.x>=checkoutBounds[0]-.40&&state.x<=checkoutBounds[2]+.65&&state.y<checkoutBounds[3]+1.04;
 const name=atCheckout?"收银区":inside?"店内卖场":Math.abs(state.x)<1.5&&state.y>-1.65?"商店入口":"店前街区";
 if(el("place").textContent!==name)el("place").textContent=name;
}
function tick(t){
 frame=0;const delta=last?Math.min(.12,(t-last)/1000):0;last=t;
 if(mode==="walking")move(delta);
 if(dirty&&draw&&hasWalked){draw(state,opening);dirty=false;}
 if(mode==="walking")wake();
}
function wake(){if(!frame)frame=requestAnimationFrame(tick);}
function turn(x,y,sensitivity){
 state.yaw+=x*sensitivity;state.pitch=Math.max(-1.40,Math.min(1.40,state.pitch-y*sensitivity));dirty=true;
}
el("action").addEventListener("click",start);
el("reset").onclick=()=>{Object.assign(state,spawn);opening=0;clearInputs();dirty=true;el("place").textContent="店前街区";wake();toast("已回到店外");};
el("help").onclick=()=>{pause();guide.showModal();};
el("close").onclick=()=>guide.close();guide.onclick=e=>{if(e.target===guide)guide.close();};
el("full").onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{toast("当前窗口不支持全屏。");}};
if(!document.fullscreenEnabled)el("full").hidden=true;
document.addEventListener("fullscreenchange",()=>el("full").setAttribute("aria-label",document.fullscreenElement?"退出全屏":"进入全屏"));
document.addEventListener("pointerlockchange",()=>{
 if(document.pointerLockElement===canvas){
   lockSession=mouseLook==="follow"&&(mode==="walking"||mode==="loading");
   if(!lockSession)document.exitPointerLock();
 }
 else if(lockSession){lockSession=false;pause();}
});
document.addEventListener("mousemove",e=>{if(mode==="walking"&&mouseLook==="follow"&&document.pointerLockElement===canvas)turn(e.movementX,e.movementY,.0023);});
canvas.addEventListener("pointerdown",e=>{
 if(mode!=="walking"||document.pointerLockElement===canvas||lookDrag||e.button!==0)return;
 if(e.pointerType==="mouse"&&mouseLook==="follow")return;
 canvas.setPointerCapture(e.pointerId);lookDrag={id:e.pointerId,x:e.clientX,y:e.clientY};
});
canvas.addEventListener("pointermove",e=>{
 if(mode!=="walking"||document.pointerLockElement===canvas)return;
 if(mouseLook==="follow"&&e.pointerType==="mouse"){turn(e.movementX,e.movementY,.0023);return;}
 if(!lookDrag||lookDrag.id!==e.pointerId)return;
 if(e.pointerType==="mouse"&&!(e.buttons&1)){lookDrag=null;return;}
 turn(e.clientX-lookDrag.x,e.clientY-lookDrag.y,e.pointerType==="touch"?.005:.0035);lookDrag.x=e.clientX;lookDrag.y=e.clientY;
});
function endLookDrag(e){
 if(lookDrag?.id===e.pointerId)lookDrag=null;
}
for(const type of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(type,endLookDrag);
const pad=el("joystick");
function steer(e){
 const b=pad.getBoundingClientRect(),x=(e.clientX-b.left-b.width/2)/32,y=(e.clientY-b.top-b.height/2)/32;
 const limit=Math.max(1,Math.hypot(x,y));stick.x=x/limit;stick.y=y/limit;
 pad.firstElementChild.style.transform=`translate(${stick.x*26}px,${stick.y*26}px)`;
}
pad.addEventListener("pointerdown",e=>{if(stickPointer!==null)return;stickPointer=e.pointerId;pad.setPointerCapture(e.pointerId);steer(e);});
pad.addEventListener("pointermove",e=>{if(stickPointer===e.pointerId)steer(e);});
pad.addEventListener("lostpointercapture",()=>{stickPointer=null;stick.x=stick.y=0;pad.firstElementChild.style.transform="";});
const movement=new Set(["KeyW","KeyA","KeyS","KeyD","ArrowUp","ArrowLeft","ArrowDown","ArrowRight","ShiftLeft","ShiftRight"]);
window.addEventListener("keydown",e=>{
 if(guide.open)return;
 if(e.code==="Escape"){pause();return;}
 if(e.code==="Space"&&(mode==="walking"||mode==="paused")&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
   e.preventDefault();
   if(e.repeat)return;
   if(mode==="walking")pause();
   else start();
   return;
 }
 if(mode==="walking"&&e.code==="Tab"&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
   e.preventDefault();
   if(!e.repeat){
     mouseLook=mouseLook==="follow"?"drag":"follow";
     toast(applyMouseLook()+" · Tab 切换");
   }
   return;
 }
 if(mode==="walking"&&movement.has(e.code)){keys.add(e.code);e.preventDefault();}
});
window.addEventListener("keyup",e=>keys.delete(e.code));
window.addEventListener("blur",()=>{if(mode==="walking")pause();});
document.addEventListener("visibilitychange",()=>{if(document.hidden)pause();});
new ResizeObserver(()=>{dirty=true;if(draw&&hasWalked)wake();}).observe(stage);
canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();pause();toast("图形上下文已中断，请刷新页面重新加载模型。",0);});
})();
