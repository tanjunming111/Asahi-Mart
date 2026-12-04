(()=>{"use strict";
const geometryVertex=`#version 300 es
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aColor;
layout(location=3) in float aKind;
uniform vec3 eye,forward,right,up;
uniform vec2 projection;
uniform float slide;
out vec3 worldPos,normal;
out vec4 paint; flat out int kind;
void main(){
  worldPos=aPosition/512.+vec3(slide,0,0);
  vec3 v=worldPos-eye;
  float z=dot(v,forward);
  gl_Position=vec4(dot(v,right)*projection.x,dot(v,up)*projection.y,1.0015*z-.08006,z);
  normal=aNormal; paint=aColor; kind=int(aKind+.5);
}`;
const lightSpace=`const vec3 sunDir=vec3(-.42,-.57,.706);
vec3 lightPos(vec3 p){
  vec3 side=normalize(vec3(sunDir.y,-sunDir.x,0));
  vec3 vert=normalize(cross(sunDir,side));
  return vec3(dot(p,side)/24.,dot(p,vert)/22.,-dot(p,normalize(sunDir))/46.);
}`;
const surfaceFragment=`#version 300 es
precision highp float;
in vec3 worldPos,normal; in vec4 paint; flat in int kind;
uniform vec3 eye;uniform sampler2D shadowMap;uniform float shadows;
out vec4 pixel;
${lightSpace}
float shadow(vec3 p,vec3 n){
 if(shadows<.5)return 1.;
 vec3 q=lightPos(p+n*.014)*.5+.5;
 if(any(lessThan(q.xy,vec2(0)))||any(greaterThan(q.xy,vec2(1))))return 1.;
 float lit=0.;
 for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
   float d=texture(shadowMap,q.xy+vec2(x,y)/2048.).r;
   lit+=step(q.z-.00017,d);
 }return lit/9.;
}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){
 vec3 n=normalize(normal);vec3 view=normalize(eye-worldPos);float direct=max(0.,dot(n,sunDir));
 if(kind==4)direct=abs(dot(n,sunDir))*.70+.16;
 float vis=shadow(worldPos,n);
 float inside=smoothstep(-.32,.38,worldPos.y)*(1.-smoothstep(6.4,6.72,abs(worldPos.x)))*(1.-smoothstep(5.75,6.,worldPos.y))*(1.-smoothstep(3.4,3.66,worldPos.z));
 vec3 lampDir=normalize(vec3(-.55,-.69,.91));
 float overhead=max(0.,dot(n,lampDir));
 float bounce=.06*max(0.,-n.z);
 vec3 indoorLight=vec3(.53,.55,.57)+vec3(.57,.52,.44)*overhead+bounce;
 vec3 amb=mix(vec3(.51,.55,.61)+max(n.z,0.)*.10,indoorLight,inside);
 vec3 lin=pow(max(paint.rgb,0.),vec3(2.2))*(amb+vis*direct*vec3(.90,.82,.72));
 if(kind==5)lin=pow(paint.rgb,vec3(2.2))*1.45;
 if(kind==3){float grain=hash(floor(worldPos.xy*100.));lin*=.84+.32*grain;}
 if(kind==6)lin+=vec3(.11)*pow(max(dot(reflect(-sunDir,n),view),0.),26.)*vis;
 if(kind==2){float edge=pow(1.-abs(dot(n,view)),3.);pixel=vec4(mix(vec3(.55,.74,.82),vec3(.84,.92,.98),edge),.085+.24*edge);return;}
 vec3 rgb=pow(max(lin,vec3(0)),vec3(1./2.2));
 pixel=vec4(mix(rgb,vec3(.73,.82,.88),smoothstep(23.,96.,length(worldPos-eye))*.30),paint.a);
}`;
const depthVertex=`#version 300 es
layout(location=0) in vec3 aPosition;uniform float slide;
${lightSpace}
void main(){gl_Position=vec4(lightPos(aPosition/512.+vec3(slide,0,0)),1);}`;
const skyVertex=`#version 300 es
out vec2 uv;void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;gl_Position=vec4(uv,1.,1.);}`;
const skyFrag=`#version 300 es
precision highp float;in vec2 uv;uniform vec3 forward,right,up;uniform vec2 projection;out vec4 pixel;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.54);}
float noise(vec2 p){vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
void main(){vec3 d=normalize(forward+right*uv.x/projection.x+up*uv.y/projection.y);
 float h=max(0.,d.z);vec3 c=mix(vec3(.75,.86,.95),vec3(.32,.62,.93),smoothstep(0.,.6,h));
 vec2 p=d.xy/max(.055,h)*1.4;float f=.55*noise(p)+.28*noise(p*2.07)+.13*noise(p*4.13)+.04*noise(p*8.41);
 c=mix(c,vec3(.97,.98,1),smoothstep(.56,.75,f)*smoothstep(.02,.11,h)*.92);pixel=vec4(c,1);}`;
function program(gl,vs,fs) {
  function compile(type,source){
    const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const p=gl.createProgram();for(const sh of [compile(gl.VERTEX_SHADER,vs),compile(gl.FRAGMENT_SHADER,fs)]){gl.attachShader(p,sh);gl.deleteShader(sh);}
  gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  const loc={};for(const key of ["eye","forward","right","up","projection","slide","shadowMap","shadows"])loc[key]=gl.getUniformLocation(p,key);
  return {p,loc};
}
window.createShopRenderer=async function(canvas,model){
 const gl=canvas.getContext("webgl2",{alpha:false,antialias:true,powerPreference:"high-performance"});
 if(!gl)throw Error("此浏览器未启用 WebGL 2。请使用启用图形加速的 Edge、Chrome、Firefox 或 Safari。");
 if(typeof DecompressionStream==="undefined")throw Error("此浏览器缺少模型解压功能，请升级浏览器后重试。");
 const raw=Uint8Array.from(atob(model.gzip),c=>c.charCodeAt(0));
 const buf=await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
 const {vertices,ranges}=model.meta;
 const vao=gl.createVertexArray();gl.bindVertexArray(vao);
 const vbo=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vbo);gl.bufferData(gl.ARRAY_BUFFER,new Uint8Array(buf,0,vertices*16),gl.STATIC_DRAW);
 for(const [i,size,type,normalized,offset] of [[0,3,gl.SHORT,false,0],[1,3,gl.BYTE,true,6],[2,4,gl.UNSIGNED_BYTE,true,9],[3,1,gl.UNSIGNED_BYTE,false,13]]){
   gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,type,normalized,16,offset);
 }
 const ibo=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint8Array(buf,vertices*16),gl.STATIC_DRAW);
 const surface=program(gl,geometryVertex,surfaceFragment),sky=program(gl,skyVertex,skyFrag);
 const depth=program(gl,depthVertex,"#version 300 es\nprecision highp float;void main(){}");
 const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
 gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,2048,2048);
 for(const [param,val] of [[gl.TEXTURE_MIN_FILTER,gl.NEAREST],[gl.TEXTURE_MAG_FILTER,gl.NEAREST],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,param,val);
 const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,tex,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
 const hasShadows=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
 function batch(p,range,opening){
   gl.uniform1f(p.loc.slide,range.door*opening*1.10);
   gl.drawElements(gl.TRIANGLES,range.count,gl.UNSIGNED_INT,range.offset*4);
 }
 if(hasShadows){
   gl.viewport(0,0,2048,2048);gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);gl.useProgram(depth.p);
   for(const range of ranges)if(!range.glass&&!range.door)batch(depth,range,0);
 }
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
 return function render(state,opening){
   const ratio=Math.min(devicePixelRatio,1.5,Math.sqrt(2200000/Math.max(1,canvas.clientWidth*canvas.clientHeight)));
   const w=Math.max(1,Math.round(canvas.clientWidth*ratio)),h=Math.max(1,Math.round(canvas.clientHeight*ratio));
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
   gl.viewport(0,0,w,h);gl.depthMask(true);gl.clear(gl.DEPTH_BUFFER_BIT);
   const {x,y,z,yaw,pitch}=state;
   const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
   function camera(p){
     gl.useProgram(p.p);gl.uniform3f(p.loc.forward,sy*cp,cy*cp,sp);gl.uniform3f(p.loc.right,cy,-sy,0);
     gl.uniform3f(p.loc.up,-sy*sp,-cy*sp,cp);gl.uniform2f(p.loc.projection,1.52*h/w,1.52);
   }
   gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);camera(sky);gl.drawArrays(gl.TRIANGLES,0,3);
   gl.enable(gl.DEPTH_TEST);camera(surface);gl.uniform3f(surface.loc.eye,x,y,z);
   gl.uniform1i(surface.loc.shadowMap,0);gl.uniform1f(surface.loc.shadows,hasShadows?1:0);
   for(const r of ranges)if(!r.glass)batch(surface,r,opening);
   gl.enable(gl.BLEND);gl.depthMask(false);
   for(const r of ranges)if(r.glass)batch(surface,r,opening);
   gl.disable(gl.BLEND);gl.depthMask(true);
 };
};
})();
