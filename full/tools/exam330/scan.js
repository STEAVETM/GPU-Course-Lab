'use strict';
const $=id=>document.getElementById(id),preview=$('preview'),video=$('video'),txt=$('text');
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
let original,base,pixels,hist,points,stream,busy=false,drag=-1,curveDrag=null;
const notice=(s,bad=false)=>{ $('notice').textContent=s;$('notice').className=bad?'bad':'' };
function state(){
 for(const b of document.querySelectorAll('#review button'))b.disabled=busy; $('live').hidden=!stream;video.hidden=!stream;preview.hidden=!base||!!stream;$('empty').hidden=!!base||!!stream;
 $('apply').hidden=!points;$('crop').textContent=points?'取消裁剪':'拖动四角';
 for(const b of document.querySelectorAll('#actions button,#tone input,#tone button,#read,#image'))b.disabled=busy||!base||!!stream;
 for(const id of ['start','load','cam','snap','stop','clear','append'])$(id).disabled=busy;
 $('start').disabled=busy||!!stream;txt.readOnly=busy;
}
async function task(f){
 if(busy)return;busy=true;state();
 try{await f()}catch(e){notice(e.message||String(e),true)}finally{busy=false;state()}
}
let camEpoch=0;
function closeCam(){camEpoch++;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;state()}
window.addEventListener('pagehide',closeCam);
async function openCam(id){
 closeCam();
 try{
  const epoch=camEpoch,capture=await navigator.mediaDevices.getUserMedia({video:{...(id?{deviceId:{exact:id}}:{facingMode:{ideal:'user'}}),width:{ideal:3840},height:{ideal:2160}},audio:false});
  if(epoch!==camEpoch){capture.getTracks().forEach(t=>t.stop());return}
  stream=capture;video.srcObject=stream;state();await video.play();
  const cams=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
  if(epoch!==camEpoch)return;
  $('cam').replaceChildren(...cams.map((d,i)=>new Option(d.label||'摄像头 '+(i+1),d.deviceId)));
  $('cam').value=stream.getVideoTracks()[0].getSettings().deviceId;
  $('resolution').textContent=video.videoWidth+' × '+video.videoHeight;
  notice('请保持纸张平稳。若字是反的，拍摄后点击镜像。')
 }catch(e){closeCam();throw Error('摄像头不可用，请在浏览器和 Windows 隐私设置中允许摄像头，或选择图片。'+e.name)}
}
$('start').onclick=()=>task(()=>openCam());$('cam').onchange=()=>task(()=>openCam($('cam').value));$('stop').onclick=()=>{closeCam();notice('摄像头已关闭')};
const blob=c=>new Promise((resolve,reject)=>c.toBlob(x=>x?resolve(x):reject(Error('无法读取画面')),'image/png'));
async function send(action,c,extra={}){
 const r=await fetch('/ocr/'+action,{method:'POST',headers:{'Content-Type':'image/png',...extra},body:await blob(c)});
 if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'本机处理失败，请检查 OCR 组件');
 return action==='warp'?createImageBitmap(await r.blob()):r.json()
}
function setBase(c){
 base=c;points=null;
 pixels=c.getContext('2d').getImageData(0,0,c.width,c.height);
 hist=new Uint32Array(256);
 for(let i=0,a=pixels.data;i<a.length;i+=4)hist[(77*a[i]+150*a[i+1]+29*a[i+2])>>8]++;
 render()
}
function transform(type){
 const {width:w,height:h}=base,mirror=type==='mirror',c=canvas(mirror?w:h,mirror?h:w),ctx=c.getContext('2d');
 ctx.translate(c.width/2,c.height/2);if(mirror)ctx.scale(-1,1);else ctx.rotate(type==='left'?-Math.PI/2:Math.PI/2);
 ctx.drawImage(base,-w/2,-h/2);setBase(c);state();notice('已变换，请核对文字方向。')
}
for(const id of ['left','right','mirror'])$(id).onclick=()=>transform(id);
function capture(source,w,h){
 if(!w||!h)throw Error('画面尚未就绪');
 const k=Math.min(1,3500/Math.max(w,h));
 const c=canvas(Math.round(w*k),Math.round(h*k)),ctx=c.getContext('2d');
 ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(source,0,0,c.width,c.height);
 closeCam();original=c;resetTone();setBase(c);notice('已载入画面。可自动找边或拖动四角。已有文本不会随换图清空。')
}
$('snap').onclick=()=>task(()=>capture(video,video.videoWidth,video.videoHeight));
const fileLoad=f=>task(async()=>{if(!f||!f.type.startsWith('image/'))throw Error('请选择图片');const img=await createImageBitmap(f);capture(img,img.width,img.height);img.close()});
$('load').onclick=()=>$('file').click();$('file').onchange=e=>{if(e.target.files[0])fileLoad(e.target.files[0]);e.target.value=''};
window.ondragover=e=>e.preventDefault();window.ondrop=e=>{e.preventDefault();fileLoad(e.dataTransfer.files[0])};
window.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();fileLoad(e.clipboardData.files[0])}};
$('reset').onclick=()=>{resetTone();setBase(original);state();notice('已恢复原图')};
$('zoom').onclick=()=>$('stage').requestFullscreen();
const curve=$('curve'),pad=11;
let knots=[[0,0],[255,255]];
function resetTone(){$('coord').textContent='';knots=[[0,0],[255,255]];$('gray').checked=false}
// Shape-preserving cubic interpolation. Linear x(t) lets the LUT use the same Bezier segments.
function segments(){
 const slopes=knots.slice(1).map(([x,y],i)=>(y-knots[i][1])/(x-knots[i][0]));
 const tangents=knots.map((_,i)=>{
  if(!i)return slopes[0];
  if(i===slopes.length)return slopes[i-1];
  const a=slopes[i-1],b=slopes[i];
  return a*b<=0?0:2*a*b/(a+b)
 });
 return slopes.map((_,i)=>{
  const [x,y]=knots[i],[u,v]=knots[i+1],dx=(u-x)/3;
  return [x,y,x+dx,y+dx*tangents[i],u-dx,v-dx*tangents[i+1],u,v]
 })
}
function drawCurve(){
 const ratio=window.devicePixelRatio||1,w=curve.clientWidth,h=curve.clientHeight;
 curve.width=Math.round(w*ratio);curve.height=Math.round(h*ratio);
 const ctx=curve.getContext('2d'),X=x=>pad+x*(w-2*pad)/255,Y=y=>h-pad-y*(h-2*pad)/255;
 ctx.scale(ratio,ratio);
 ctx.fillStyle='#d7e3ee';
 for(let i=0;i<=4;i++){ctx.fillRect(X(i*255/4),pad,1,h-2*pad);ctx.fillRect(pad,Y(i*255/4),w-2*pad,1)}
 if(hist){
  const max=Math.log1p(Math.max(...hist));
  ctx.fillStyle='#8db1ca';
  for(let i=0;i<256;i++)ctx.fillRect(X(i),Y(0),Math.ceil((w-2*pad)/255),-(h-2*pad)*Math.log1p(hist[i])/max)
 }
 ctx.strokeStyle='#007863';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(X(0),Y(knots[0][1]));
 const lut=new Uint8ClampedArray(256);
 lut.fill(knots[0][1]);lut.fill(knots.at(-1)[1],knots.at(-1)[0]);
 for(const [x,y,a,b,c,d,u,v] of segments()){
  ctx.lineTo(X(x),Y(y));ctx.bezierCurveTo(X(a),Y(b),X(c),Y(d),X(u),Y(v));
  for(let i=x;i<=u;i++){
   const t=(i-x)/(u-x),r=1-t;
   lut[i]=r*r*r*y+3*r*r*t*b+3*r*t*t*d+t*t*t*v
  }
 }
 ctx.lineTo(X(255),Y(knots.at(-1)[1]));ctx.stroke();
 for(const [x,y] of knots){ctx.beginPath();ctx.arc(X(x),Y(y),5,0,Math.PI*2);ctx.fillStyle='white';ctx.fill();ctx.stroke()}
 $('count').textContent=knots.length+' / 8 点';
 return lut
}
new ResizeObserver(drawCurve).observe(curve);
let processed;
function render(){
 if(!base)return;
 const lut=drawCurve();
 const a=pixels.data,im=new ImageData(base.width,base.height),z=im.data,gray=$('gray').checked;
 for(let i=0;i<a.length;i+=4){
  if(gray)z[i]=z[i+1]=z[i+2]=lut[(77*a[i]+150*a[i+1]+29*a[i+2])>>8];
  else{z[i]=lut[a[i]];z[i+1]=lut[a[i+1]];z[i+2]=lut[a[i+2]]}
  z[i+3]=255
 }
 processed=canvas(base.width,base.height);processed.getContext('2d').putImageData(im,0,0);draw()
}
$('gray').oninput=render;
$('clearTone').onclick=()=>{resetTone();render()};
$('contrast').onclick=()=>{
 const limit=base.width*base.height*.015;let b=0,w=255,t=0;
 while(b<254&&(t+=hist[b])<limit)b++;t=0;while(w>0&&(t+=hist[w])<limit)w--;
 if(w-b<8)return notice('亮度范围过窄，请手动调节或重新拍摄',true);
 $('coord').textContent='';knots=[[b,0],[w,255]];render()
};
function locationIn(e){
 const r=e.currentTarget.getBoundingClientRect(),clamp=v=>Math.min(1,Math.max(0,v));
 return [clamp((e.clientX-r.left)/r.width),clamp((e.clientY-r.top)/r.height)]
}
function pick(e){
 const r=curve.getBoundingClientRect(),clamp=n=>Math.max(0,Math.min(255,Math.round(n)));
 const x=clamp(255*(e.clientX-r.left-pad)/(r.width-2*pad)),y=clamp(255*(r.bottom-e.clientY-pad)/(r.height-2*pad));
 const dist=knots.map(([a,b])=>Math.hypot((x-a)*(r.width-2*pad)/255,(y-b)*(r.height-2*pad)/255));
 const near=Math.min(...dist);
 return {x,y,index:near<=(e.pointerType==='touch'?19:12)?dist.indexOf(near):-1}
}
function coordinates(x,y){$('coord').textContent='输入 '+x+' → 输出 '+y}
curve.onpointerdown=e=>{
 if(!base||stream||busy||!e.isPrimary||e.button!==0)return;
 let {x,y,index}=pick(e);
 if(index<0){
  if(knots.length>=8){$('coord').textContent='已达上限，双击删点';return}
  if(knots.some(p=>p[0]===x)){$('coord').textContent='请错开已有点的横坐标';return}
  knots.push([x,y]);knots.sort((a,b)=>a[0]-b[0]);index=knots.findIndex(p=>p[0]===x);render()
 }
 curveDrag=index;coordinates(...knots[index]);curve.setPointerCapture(e.pointerId)
};
curve.onpointermove=e=>{
 if(curveDrag===null||busy||stream||!e.isPrimary)return;
 const {x,y}=pick(e),i=curveDrag;
 knots[i]=[Math.max(i?knots[i-1][0]+1:0,Math.min(i+1<knots.length?knots[i+1][0]-1:255,x)),y];
 coordinates(...knots[i]);render()
};
curve.onlostpointercapture=()=>curveDrag=null;
curve.ondblclick=e=>{
 if(!base||busy||stream)return;
 const {index}=pick(e);if(index<0)return;
 if(knots.length<=2){$('coord').textContent='至少保留 2 个点';return}
 knots.splice(index,1);$('coord').textContent='';render()
};
function draw(){
 const {width:w,height:h}=base;preview.width=w;preview.height=h;
 const ctx=preview.getContext('2d');ctx.drawImage(processed,0,0,w,h);
 if(!points)return;
 const radius=Math.max(w,h)*.018;
 ctx.beginPath();points.forEach(([x,y])=>ctx.lineTo(x*w,y*h));ctx.closePath();ctx.strokeStyle='#00fcd4';ctx.lineWidth=radius/5;ctx.stroke();
 ctx.rect(0,0,w,h);ctx.fillStyle='#00152980';ctx.fill('evenodd');
 for(const [x,y] of points){ctx.beginPath();ctx.arc(x*w,y*h,radius,0,2*Math.PI);ctx.fillStyle='white';ctx.fill();ctx.stroke()}
}
const edges=()=>[[0,0],[1,0],[1,1],[0,1]];
$('auto').onclick=()=>task(async()=>{const r=await send('detect',base);points=r.points||edges();draw();notice((r.points?'已检测纸张。':'未找到清晰纸边。')+'拖动角点后点校正裁剪。')});
$('crop').onclick=()=>{points=points?null:edges();draw();state();notice(points?'拖动四角选择试卷或单道题，然后校正裁剪。':'已取消裁剪')};
preview.onpointerdown=e=>{
 if(!points||busy)return;
 const [x,y]=locationIn(e),dist=points.map(([a,b])=>Math.hypot((x-a)*base.width,(y-b)*base.height));
 drag=dist.indexOf(Math.min(...dist));preview.setPointerCapture(e.pointerId)
};
preview.onpointermove=e=>{if(drag>=0&&points&&!busy){points[drag]=locationIn(e);draw()}};
preview.onlostpointercapture=()=>drag=-1;
async function apply(){
 if(!points)return;
 const img=await send('warp',base,{'X-Corners':JSON.stringify(points)}),c=canvas(img.width,img.height);
 c.getContext('2d').drawImage(img,0,0);img.close();setBase(c);notice('校正裁剪完成，原图可恢复。')
}
$('apply').onclick=()=>task(apply);
let issues=[],cursor=0,low=[],undo=null,expanded=false,previous='',ignored=new Set();
function stats(){
 const value=txt.value;
 $('stats').textContent=value.length+' 字符';
 previous=value;issues=low.slice();
 let start=0;
 for(const line of value.split('\n')){
  const code=/cuda|thread|warp|[;{}=]|\b(if|for|while|int|float|double|return)\b/i.test(line);
  for(const m of line.matchAll(/\b_?(?:syncthreads|syncwarp|threadfence|activemask)\b(?=\s*[(（])|[（）：；，＜＞＝＋＊／％［］｛｝]/g)){
   const word=m[0],a=start+m.index;
   if(word.length===1&&!code||ignored.has(a))continue;
   issues.push({a,word,alt:word.length===1?word.normalize('NFKC'):'__'+word.replace(/^_/,'')})
  }
  start+=line.length+1
 }
 issues.sort((a,b)=>a.a-b.a);renderReview(false)
}
function renderReview(locate){
 const n=issues.length;
 cursor=Math.min(cursor,Math.max(0,n-1));
 $('review').hidden=!n&&!undo;$('undoFix').hidden=!undo;
 $('reviewToggle').hidden=!n;$('reviewToggle').textContent=expanded?'收起':'展开校对';
 $('reviewToggle').setAttribute('aria-expanded',String(expanded&&!!n));
 $('reviewCount').textContent='校对建议 '+n+' · 符号 '+(n-low.length)+' · 低置信行 '+low.length;
 $('detail').hidden=!expanded||!n;
 if($('detail').hidden)return;
 const x=issues[cursor],count=issues.filter(i=>i.alt&&i.word===x.word).length;
 $('finding').textContent=(cursor+1)+' / '+n+'　'+(x.alt?x.word+' → '+x.alt:'请对照原图 · '+x.word);
 $('applyFix').hidden=!x.alt;$('batchFix').hidden=count<2;$('batchFix').textContent='替换同类 '+count+' 处';
 if(locate){
  txt.focus();txt.setSelectionRange(x.a,x.a+x.word.length);
  const mirror=document.createElement('div'),style=getComputedStyle(txt);
  Object.assign(mirror.style,{position:'fixed',visibility:'hidden',whiteSpace:'pre-wrap',overflowWrap:'break-word',font:style.font,lineHeight:style.lineHeight,width:txt.clientWidth+'px',padding:style.padding,boxSizing:'border-box'});
  mirror.textContent=txt.value.slice(0,x.a)+'|';document.body.append(mirror);
  txt.scrollTop=mirror.offsetHeight-txt.clientHeight/2;mirror.remove()
 }
}
function shift(a,b,delta){
 low=low.filter(i=>i.a+i.word.length<=a||i.a>=b).map(i=>i.a>=b?{...i,a:i.a+delta}:i);
 ignored=new Set([...ignored].filter(k=>k<a||k>=b).map(k=>k>=b?k+delta:k))
}
txt.oninput=()=>{
 const v=txt.value,d=v.length-previous.length;
 let a=0,b=previous.length;
 while(a<v.length&&v[a]===previous[a])a++;
 while(b>a&&b+d>a&&previous[b-1]===v[b+d-1])b--;
 shift(a,b,d);undo=null;stats()
};
$('reviewToggle').onclick=()=>{expanded=!expanded;renderReview(true)};
$('prevFix').onclick=()=>{cursor=(cursor+issues.length-1)%issues.length;renderReview(true)};
$('nextFix').onclick=()=>{cursor=(cursor+1)%issues.length;renderReview(true)};
$('skipFix').onclick=()=>{
 const x=issues[cursor];if(x.alt)ignored.add(x.a);else low=low.filter(i=>i!==x);
 stats();renderReview(true)
};
function fix(batch){
 const x=issues[cursor],items=batch?issues.filter(i=>i.alt&&i.word===x.word):[x];
 if(batch&&!confirm('将 '+items.length+' 处 '+x.word+' 替换为 '+x.alt+'？'))return;
 undo={value:txt.value,low,ignored,cursor};
 let v=txt.value;
 for(const {a,word,alt} of items.reverse()){
  v=v.slice(0,a)+alt+v.slice(a+word.length);shift(a,a+word.length,alt.length-word.length)
 }
 txt.value=v;stats();renderReview(true)
}
$('applyFix').onclick=()=>fix(false);$('batchFix').onclick=()=>fix(true);
$('undoFix').onclick=()=>{txt.value=undo.value;({low,ignored,cursor}=undo);undo=null;stats();renderReview(true)};
$('read').onclick=()=>task(async()=>{
 if(txt.value&&!$('append').checked&&!confirm('替换目前的校对文本？取消后可勾选追加。'))return;
 await apply();notice('正在本机识别…首次运行需要加载模型。');
 const {lines}=await send('read',processed);
 if(!lines.length)return notice('未识别到文字，已保留原文。请检查镜像、亮度和清晰度。',true);
 const prefix=$('append').checked&&txt.value?txt.value+'\n\n':'';
 txt.value=prefix+lines.map(l=>l.text).join('\n');
 if(!prefix){low=[];ignored.clear();cursor=0;expanded=false}
 undo=null;let start=prefix.length;
 for(const line of lines){
  if(line.score<.9&&line.text)low.push({a:start,word:line.text});
  start+=line.text.length+1
 }
 stats();
 notice('已识别 '+lines.length+' 行，'+lines.filter(l=>l.score<.9).length+' 行置信度较低。请校对后复制或保存。')
});
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(txt.value);notice('文本已复制')}catch{txt.select();notice('请按 Ctrl+C 复制选中的文字')}};
function download(data,name){const a=document.createElement('a');a.href=URL.createObjectURL(data);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
$('save').onclick=()=>download(new Blob(['\ufeff',txt.value],{type:'text/plain;charset=utf-8'}),'试卷文字.txt');
$('image').onclick=()=>task(async()=>{await apply();download(await blob(processed),'试卷校正.png')});
$('clear').onclick=()=>{if(!txt.value||confirm('清空已经编辑的文本？')){txt.value='';low=[];ignored.clear();undo=null;expanded=false;stats()}};
state();
