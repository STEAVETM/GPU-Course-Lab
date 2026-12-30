// Language-independent invariants and explicit English/Chinese cues. Bound any
// enumeration by hardware dimensions, never by a question's unbounded grid size.
function addCourseMath(add,mark){
 const ceil=(a,b)=>Math.ceil(a/b);
 const ok=(...args)=>args.every(v=>Number.isSafeInteger(v)&&v>0&&v<=1e7);
 add('reduction_round','归约指定轮的分歧','Simple interleaved and improved sequential reduction, warp divergence iteration. 交错和折半归约第几轮发生分歧。',(s,n)=>{
   if(!/reduction|归约/.test(s)||!/divergence|分歧|分化/.test(s))return;
   const t=n(/(?:blocksizeis|每块|块大小为?)(\d+)/),w=n(/(?:warpsizeis|束宽为?|warp大小为?)(\d+)/),r=n(/(?:duringthe|第)(\d+)(?:th|st|nd|rd|轮)/);
   if(!ok(t,w,r)||w===1||t>1024||r>Math.log2(t)||t%w||![t,w].every(x=>Number.isInteger(Math.log2(x))))return;
   const d=2**r,group=Math.min(t/d,t/w),tail=Number((t/d)%w!==0);
   return mark(group+','+tail,'第一轮编号为 1。第 '+r+' 轮有效线程 '+t/d+'，交错模式每 '+d+' 个线程取一个，分歧 '+(w===1?0:group)+' 束；折半连续模式仅末段可能分歧，共 '+tail+' 束。',{t,w,r});
 });
 add('sm_capacity','线程与块数上限','SM maximum resident threads and thread blocks compare configurations. 给定线程槽和块数上限，分块大小与并发度。',(s,n)=>{
   if(!/takeupto|residentblocksper|线程槽/.test(s)||/square|sharedmemory/.test(s))return;
   const z=s.replace(/(\d),(?=\d{3}threads)/g,'$1');
   const m=/(?:takeupto|residentthreadspermultiprocessor:)(\d+)/.exec(z),b=n(/(?:upto|residentblockspermultiprocessor:)(\d+)(?:threadblocks|maximum)/);
   if(!m||!ok(b,+m[1]))return;
   const cap=+m[1],limit=n(/threadsperblock:(\d+)/);
   const sizes=[64,128,256,512,1024].filter(v=>v<=(limit||1024)&&v<=cap);
   return mark(cap,'仅考虑给出的上限。块宽 t 可驻留 min('+b+', floor('+cap+'/t)) 块'+(limit?'，t≤'+limit:'')+'。若允许这些块宽，对应活跃线程数为 '+sizes.map(t=>t+'→'+Math.min(b,Math.floor(cap/t))*t).join('、')+'。',{cap,b});
 });
 add('square_blocks','最大方块覆盖','Square thread blocks per pixel, compute grid dimensions. 图像用最大正方形线程块覆盖。',(s,n)=>{
   const m=/imageofsize(\d+)[x×](\d+)pixels/.exec(s),t=n(/threadsperblock:(\d+)/);
   if(!m||!ok(+m[1],+m[2],t)||t>1024||!/square/.test(s))return;
   const a=Math.floor(Math.sqrt(t)),r=ceil(+m[1],a),c=ceil(+m[2],a);
   return mark(r*c,'块边长 floor(√'+t+') = '+a+'。若尺寸是高×宽，则 grid(x,y)=('+c+','+r+')；宽×高则交换。共 '+r*c+' 块。');
 });
 add('per_block','每块共享变量份数','Shared memory variable versions lifetime of a grid. 共享变量实例总数。',(s,n)=>{
   if(!/sharedmemoryvariable/.test(s)||!/lifetime/.test(s))return;
   const b=n(/(\d+)threadblocks/);
   if(ok(b))return mark(b,'共享变量每个线程块有一个独立实例。整个网格累计 '+b+' 份，同时驻留量另算。');
 });
 add('roof_bound','算术强度与瓶颈','Peak FLOPS memory bandwidth operational intensity FP access. FLOP/B 与机器平衡点。',(s,n)=>{
   const k=n(/(\d+)floating-pointoperations/),m=/and(\d+)(\d{2})-bitwordfloatmemoryaccesses/.exec(s),
     peak=n(/peakflops:(\d+)tflops/),bw=n(/bandwidth:(\d+)gb\/s/);
   if(!m||!ok(k,+m[1],peak,bw)||![16,32,64].includes(+m[2])||/\d\.\d/.test(s))return;
   const bytes=+m[1]*+m[2]/8,ai=k/bytes,ridge=peak*1000/bw;
   return mark(ai,'强度 '+k+'/'+bytes+' ≈ '+ai.toPrecision(5)+' FLOP/B，转折点 '+ridge.toPrecision(5)+' FLOP/B，'+(ai<ridge?'带宽受限':ai>ridge?'计算受限':'恰在转折点')+'。');
 });
 add('tile_bursts','整块矩阵读突发数','Matrix multiplication single precision DRAM bursts per tile. 读取矩阵分块需要的突发数。',s=>{
   const t=/(?:tilesizeis|threadblockis)(\d+)[x×](\d+)/.exec(s),m=/drambu(?:r)?stsizeof(\d+)bytes/.exec(s);
   if(!m||!t||!ok(+t[1],+t[2],+m[1])||!/single-precision/.test(s))return;
   const v=+t[1]*ceil(+t[2]*4,+m[1]);
   return mark(v,'假定各行首地址按突发长度对齐且行间不共享突发，一行 ceil('+t[2]+'×4/'+m[1]+') 次，整块 '+v+' 次。单个元素或单个 k 步不能直接套用整块次数。');
 });
 add('tile_reuse','方块矩阵的输入复用','Tiled matrix multiplication bandwidth reduction global memory requests tiles of size T x T. 矩阵乘分块复用公式。',s=>{
   if(!/matrixmultiplication|inputmatrices/.test(s)||!/reductionofmemorybandwidth|howmanytimesiseachelement|approximatetimesacceleration/.test(s))return;
   const m=/(\d+)[x×](\d+)tile/.exec(s),a=/(\d+)circles?persharedmemoryaccessand(\d+)circles?perglobalmemoryaccess/.exec(s);
   if(m&&m[1]!==m[2])return;
   return mark('N/T','理想整分方阵，不计缓存和输出。边长 T 的块中每个输入可复用 T 次，单元素跨块全局读取 N/T 次，输入流量降为原来的 1/T。'+(m?'此处 T='+m[1]+'。':'')+(a?'若把搬入与 T 次共享读取都计入，时间比近似 '+a[2]+'T/('+a[2]+'+'+a[1]+'T)。':''));
 });
 add('simd_loop','循环迭代与束利用率','SIMD utilization one iteration per thread, active lanes and divergence. 公共路径条件分支、尾束与利用率。',(s,n)=>{
   if(!/eachthreadexecutesasingleiteration/.test(s)||!/warpin.*consistsof/.test(s))return;
   const len=n(/for\(i=0;i<(\d+);i\+\+\)/),w=n(/consistsof(\d+)threads/);
   if(!ok(len,w)||w>128)return;
   const g=ceil(len,w),tail=(len-1)%w+1;
   let proof='按文字所述每线程一次迭代，'+len+' 个有效线程，启动 '+g+' 束，末束 '+tail+' 个有效。若按代码重新初始化循环索引，结论会改变。';
   if(/utilizationofthisprogram|utilization\?/.test(s))proof+='利用率为有效 lane 指令数除以发射槽总数。分支工作量还取决于数据与是否能重组，不能直接用活跃线程比例。';
   return mark(g,proof);
 });
 add('local_tile','片上矩阵容量','Local memory software cache tile input integer array per thread block bytes. 线程块和输入数组的共享容量。',(s,n)=>{
   if(!/local_memory\[bx\*by\]/.test(s)||!/what(?:isthesize|isthemaximum|arethepossiblesizes)/.test(s))return;
   const x=n(/intbx=(\d+)/),y=n(/intby=(\d+)/),r=n(/introws=(\d+)/),c=n(/intcols=(\d+)/),b=n(/sizeofintegeris(\d+)bytes/),mem=n(/(\d+)mblocalmemory/);
   if(!ok(x,y,r,c,b,mem)||x*y>1024||r*c*b>1e14||b>16)return;
   const v=b*x*y;
   return mark(v,'按整数元素、MB=2^20 B，输入数组 '+r*c*b+' B，每块整数 tile 为 '+v+' B，只按容量最多 '+Math.floor(mem*1048576/v)+' 块。若源码声明指针数组则须用指针大小；若分批驻留则可复用空间。');
 });
 add('nested_mask','嵌套分支活跃掩码','SIMT stack nested if index less than N, active mask divergence. 嵌套谓词和掩码。',(s,n)=>{
   if(!/if\(index<n\).*if\(index!=\d+\)/.test(s)||!/activemask|leadto(divergence)/.test(s))return;
   const w=n(/increasesto(\d+)/)||n(/warpsizeof(\d+)/),limit=n(/intn=(\d+)/),x=n(/if\(index!=(\d+)\)/);
   if(!ok(w,limit)||w>64||!Number.isInteger(x))return;
   const mask=f=>Array.from({length:w},(_,i)=>+f(w-1-i)).join('');
   const first=mask(i=>i<limit),second=mask(i=>i<limit&&i!==x),other=mask(i=>i<limit&&i===x);
   const div=Number(first.includes('0')&&first.includes('1'))+Number(second.includes('1')&&other.includes('1'));
   return mark(div,'首束，右端是 lane 0。外层判断本身 '+mask(()=>true)+'，外层真 '+first+'，内层真 '+second+'，内层假 '+other+'。两处判断合计 '+div+' 次分歧。');
 });
 add('r2c_length','实输入频谱长度','Real FFT cuFFT R2C number of nonredundant complex elements N. 实输入非冗余频谱和原地填充。',(s,n)=>{
   if(!/r2c|1dfft/.test(s)||!/complexelements|复数|实数槽/.test(s))return;
   if(/nrealelements/.test(s))return mark('floor(N/2)+1','一维实输入保留直流到最高非冗余频点，共 floor(N/2)+1 个复数。');
   const length=n(/长度(?:为|均为)?(\d+)/),count=n(/(\d+)个长度/);
   if(!ok(length)||!(/每批|每条|原地/.test(s)||ok(count)))return;
   const v=Math.floor(length/2)+1;
   return mark(v,'每条需 '+v+' 个复数，原地布局每条至少 '+2*v+' 个实数槽。'+(count?'总计 '+count*v+' 个复数。':''));
 });
 add('halo_stride','一维输入点与覆盖区间','卷积一维半径、内部连续输出、步长大于核时不同元素与跨度。',(s,n)=>{
   if(!/一维|1d/.test(s)||!/内部输出/.test(s)||!/输入/.test(s)||/膨胀率(?!为?1[，,。])/.test(s))return;
   const r=n(/半径为?(\d+)/),k=n(/核长为?(\d+)/)||2*r+1,len=n(/(\d+)个(?:连续)?内部输出/),d=n(/步长为?(\d+)/);
   if(!ok(k,len,d))return;
   const v=k+(len-1)*Math.min(d,k);
   return mark(v,'每个后续窗口新增 min(步长,核宽) 个点，实际不同输入 '+v+'，连续包围区间长 '+(k+(len-1)*d)+'。');
 });
 add('exp_bias','规格数指数换算','指数域偏置阶码单精度，求实际指数，无符号移码。',(s,n)=>{
   if(!/实际指数|真实指数|无偏指数/.test(s)||/非规格|次正规|全零|全一/.test(s))return;
   const e=n(/(?:指数域|指数字段|阶码)(?:无符号值)?(?:为|是|=)?(\d+)/),b=n(/偏置(?:为|是|=)?(\d+)/);
   if(!ok(e,b)||e>=2*b+1)return;
   return mark(e-b,'规格化数实际指数 = 存储指数 − 偏置 = '+e+'−'+b+' = '+(e-b)+'。');
 });
 add('cache_parts','区间覆盖与扇区读写','字节区间、连续访问、扇区覆盖范围和未写字节。',(s,n)=>{
   const b=n(/(\d+)b(?:扇区|对齐块)/);
   if(!ok(b)||b>65536)return;
   if(/保留原值/.test(s)){
     const ranges=[...s.matchAll(/\[(\d+),(\d+)\)/g)];
     if(!ranges.length)return;
     const marked=new Uint8Array(b);
     for(const [,a,z] of ranges){if(+a>=+z||+z>b)return;marked.fill(1,+a,+z)}
     const v=b-marked.reduce((a,x)=>a+x,0);
     return mark(v,'将半开区间取并集，覆盖 '+(b-v)+' B，剩余 '+v+' B 需保留原值。');
   }
   const range=/字节(\d+)(?:到|至)(\d+)/.exec(s),off=n(/基址(\d+)b处/),size=n(/共(\d+)b/);
   if(range&&/两端均含/.test(s)&&+range[2]>=+range[1]){
     const v=Math.floor(+range[2]/b)-Math.floor(+range[1]/b)+1;
     return mark(v,'首尾字节所在扇区编号之差加一，共 '+v+' 个扇区。');
   }
   if(Number.isInteger(off)&&ok(size)&&/连续/.test(s)){
     const count=ceil(off%b+size,b);
     return mark(count*b,'起点块内偏移 '+off%b+' B，触及 '+count+' 块，共传输 '+count*b+' B。');
   }
 });
 add('reg_banks','多端口寄存器仲裁','寄存器编号取模分 bank，多读口，并行收齐源操作数最少周期。',(s,n)=>{
   if(!/寄存器/.test(s)||!/读|收集/.test(s)||/广播|旁路|跨束/.test(s))return;
   const b=n(/(?:模|编号对)(\d+)/),p=/两个读端口/.test(s)?2:/每周期读取一个字|单读口/.test(s)?1:n(/(\d+)个读端口/);
   const list=[...s.matchAll(/r(\d+)/g)].map(m=>+m[1]);
   if(!ok(b,p)||!list.length||b>128||new Set(list).size!==list.length)return;
   const loads=Array(b).fill(0);
   for(const i of list)loads[i%b]++;
   const v=ceil(Math.max(...loads),p);
   return mark(v,'按寄存器号模 '+b+' 分组，最忙 bank 收到 '+Math.max(...loads)+' 个请求，每拍可读 '+p+' 个，至少 '+v+' 拍。');
 });
 add('strided_loop','等差循环末项','for 循环 i+=stride 网格步长，末次索引和迭代次数。',s=>{
   const m=/for\((?:int)?(\w+)=(\d+);\1<(\d+);\1\+=(\d+)\)/.exec(s);
   if(!m||!/最后|几次|多少次/.test(s))return;
   const [i,end,d]=m.slice(2).map(Number);
   if(!ok(end,d)||i>=end)return;
   const count=ceil(end-i,d),v=i+(count-1)*d;
   return mark(v,'界限不含，循环 '+count+' 次，最后下标 '+v+'，下一项已越界。');
 });
 add('simt_paths','双分支有效槽位','warp 两路串行发射公共指令，分支 SIMD 利用率，有效槽位。',s=>{
   if(!/有效槽位|利用率/.test(s))return;
   const m=/(\d+)条公共指令.*?(\d+)个lane执行(\d+)条.*?(\d+)个(?:lane)?执行(\d+)条.*?占(\d+)个槽位/.exec(s);
   if(!m)return;
   const [c,a,x,b,y,w]=m.slice(1).map(Number);
   if(!ok(c,a,x,b,y,w)||a+b!==w||w>128)return;
   const num=c*w+a*x+b*y,den=(c+x+y)*w;
   return mark(num/den,'有效槽位 '+num+'，发射槽位 '+den+'，利用率 '+num+'/'+den+' = '+(num*100/den)+'%。');
 });
}
if(typeof module!=='undefined'&&module.exports)module.exports=addCourseMath;
