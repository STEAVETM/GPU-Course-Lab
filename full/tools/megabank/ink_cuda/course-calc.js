// Templates with uniquely recognizable input fields. The model selects a function;
// parsing the fields locally saves decode tokens and avoids inventing parameters.
const InkParsed=(()=>{
 const tools={};
 const add=(id,title,doc,parse)=>tools[id]={id,title,doc,parse};
 const ceil=(n,b)=>Math.ceil(n/b);
 const mark=(value,proof,args={})=>({value,proof,args});
 function match(q,id){
   const s=q.normalize('NFKC').replace(/−/g,'-').replace(/(\d)[ \u2009]+(?=\d{3}(?:\D|$))/g,'$1').replace(/\s+/g,'').toLowerCase();
   if(s.length>1800||!Object.hasOwn(tools,id))return;
   const n=r=>{const v=r.exec(s);return v?+v[1]:NaN};
   const z=tools[id].parse(s,n);
   if(!z||/NaN|Infinity|undefined/.test(z.proof)||typeof z.value==='number'&&!Number.isFinite(z.value))return;
   return {...z,title:tools[id].title,id};
 }
 add('vector_grid','向量启动规模与尾束','Vector length block size grid threads boundary warp divergence. 一维最小网格，每线程一个元素。',(s,n)=>{
   if(!/每线程(?:计算|处理)?[一1]个|eachthreadcalculatesoneoutputelement/.test(s))return;
   const len=n(/(?:vectorlengthis|向量长度为?|数组长度为?)(\d+)/),block=n(/(?:blocksizeis|每块|块大小为?)(\d+)/);
   if(!(len>0&&block>0&&block<=1024&&len<=1e9))return;
   const count=ceil(len,block),tail=len-(count-1)*block;
   return mark(count*block,'按最少块和 warp 宽 32，ceil('+len+'/'+block+') = '+count+' 块，启动 '+count*block+' 线程，末块有效 '+tail+' 个，边界分歧 '+Number(tail<block&&tail%32!==0)+' 个 warp。',{len,block});
 });
 add('image_grid','二维网格与分歧','2D picture image block matrix size total warps control divergence border threads. 图像边界控制流分歧与末块线程。',(s,n)=>{
   if(!/howmanywarps|howthreads|多少.*warp|几个warp/.test(s)||!/picture|matrix|图像|像素/.test(s))return;
   const shape=/(?:blocksizeof|2d|块尺寸为?)(\d+)[x×](\d+)/.exec(s),mat=/(\d+)[x×](\d+)matrix/.exec(s);
   const h=mat?+mat[1]:n(/(\d+)pixelsinthey/),w=mat?+mat[2]:n(/(\d+)pixelsinthex/);
   if(!shape||!(h>0&&w>0&&h*w<=1e12))return;
   const [,x,y]=shape.map(Number);
   if(!x||!y||x*y>1024||/row<=|col<=|warp(?:size|width)/.test(s))return;
   const table=typeof InkCalc==='undefined'?require('./compute'):InkCalc;
   const divergence=table.invoke('mixed_warps',{blockX:x,blockY:y,width:w,height:h});
   if(!divergence)return;
   const nx=ceil(w,x),ny=ceil(h,y),v=nx*ny*ceil(x*y,32),last=((h-1)%y+1)*((w-1)%x+1);
   return mark(v,'按 x 最快、一个线程一个像素、warp 宽 32。网格 '+nx+'×'+ny+'，共 '+v+' 个 warp，边界分歧 '+divergence.value+' 个，末块有效 '+last+'，越界 '+(x*y-last)+' 线程。',{x,y,w,h});
 });
 add('resident_limits','占用率与限制资源','SM SIMT core occupancy maximum threads blocks per-thread shared memory and per-block overhead. 共享内存与每块固定开销。',(s,n)=>{
   if(!/occupancy/.test(s)||!/shared?memory/.test(s)||!/blocksizeis\d+/.test(s)||/howmanyregisters/.test(s))return;
   const mem=n(/(\d+)ki?bshared?memoryper/),blocks=n(/maximumnumberofblocksper(?:simtcore|sm)is(\d+)/),threads=n(/maximumnumberofthreadsis(\d+)/),t=n(/blocksizeis(\d+)/);
   const need=/eachthreadneeds(\d*)4-bytedata(inregistersand)?(?:in)?sharedmemory/.exec(s)||/eachthreadneeds(\d*)4-bytedata(inregistersand)?sharedmemory/.exec(s);
   const extra=n(/eachblockneeds(\d+)4-byteelements/);
   if(!need||![mem,blocks,threads,t,extra].every(v=>v>0&&v<=1e7)||t>1024)return;
   const regs=n(/numberof4-byteregistersis(\d+)/),r=(+need[1]||1),m=(r*t+extra)*4;
   const cap={块数:blocks,线程:Math.floor(threads/t),共享内存:Math.floor(mem*1024/m)};
   if(need[2])cap.寄存器=Math.floor(regs/t/r);
   const count=Math.min(...Object.values(cap));
   if(!Number.isFinite(count))return;
   const why=Object.keys(cap).filter(k=>cap[k]===count).join('、');
   return mark(count,'按题设的活跃线程口径、KB=1024 B，忽略未给出的资源和分配粒度。每块共享 '+m+' B，'+Object.entries(cap).map(([k,v])=>k+'上限 '+v+' 块').join('，')+'。受 '+why+' 限制，驻留 '+count+' 块，共用共享内存 '+count*m+' B，线程占用率 '+(100*t*count/threads)+'%。',{mem,blocks,threads,t,extra,r});
 });
 add('conv_point','序列卷积的指定输出','1D convolution array N mask M resulting P index, dot product and flipped mask, 逐点零填充。',(s,n)=>{
   const m=/array\w+=\{([0-9,-]+)\}withmask\w+=\{([0-9,-]+)\}/.exec(s),i=n(/resulting\w+\[(\d+)\]/);
   if(!m||!m.slice(1).every(t=>/^-?\d{1,5}(?:,-?\d{1,5})*$/.test(t)))return;
   const [a,b]=m.slice(1).map(x=>x.split(',').map(Number)),r=(b.length-1)/2;
   if(!Number.isInteger(r)||!(i<a.length)||/stride|dilation/.test(s))return;
   const dot=k=>k.reduce((v,c,j)=>v+c*(a[i+j-r]||0),0),f=dot(b),g=dot([...b].reverse());
   return mark(f+','+g,'按居中、越界补零，位置 '+i+' 不翻转掩码为 '+f+'，数学卷积翻转为 '+g+'。请按题设和课程约定选取。',{i,a,b});
 });
 add('conv_symbol','卷积边界符号式','1D 2D convolution mask size n m halo cells ghost elements multiplications counted or skipped. 一维二维卷积符号计数。',s=>{
   const d=/([12])dconvolutionon(?:anarray[na-z]*|asquarematrix)ofsizen/.exec(s);
   if(!d||!/(?:mask|maskm)ofsizem/.test(s)||/stride|validconvolution|dilation/.test(s))return;
   const two=d[1]==='2',v=two?'n²m²':'nm';
   return mark(v,'设奇数核 m = 2r+1，单位步长，同长输出，n≥m。'+(two?'二维外圈 halo 为 (n+2r)²−n²；计补零乘法 n²m²，跳过时 [nm−r(r+1)]²。':'一维输出 n，左右外部 halo 共 2r。若包含零填充的所有输入均载入一次且每个窗口均读 m 项，平均读取 nm/(n+m−1) 次。计补零乘法 nm，跳过时 nm−r(r+1)。')+'外部补零、内部边缘点和分块重叠区口径须区分。');
 });
 add('conv_tile','卷积输入块与复用','Tiled convolution input tile width mask width square cube average shared memory reuse. 卷积内块输入大小和平均复用。',(s,n)=>{
   if(!/convolution|卷积/.test(s)||/stride|dilation|步长(?!为?1[，,。])/.test(s))return;
   const d=n(/([123])dconvolution/),a=n(/outputtile(?:widthis|isasquarewith|isacubewith)(\d+)/),k=n(/mask(?:widthis|isasquarewith|isacubewith)(\d+)/);
   if(![1,2,3].includes(d)||!(a>0&&a<=1024&&k>0&&k<=1024))return;
   const side=a+k-1,v=side**d,num=a**d*k**d;
   if(!Number.isSafeInteger(num))return;
   return mark(v,'按内部输出、单位步长、无膨胀，输入边长 '+side+'，共 '+v+' 项；平均复用 '+num+'/'+v+' ≈ '+Number((num/v).toPrecision(7))+' 次。',{d,a,k});
 });
 add('peak_bw','显存峰值带宽','HBM DDR memory clock MHz and bit wide interface theoretical peak memory bandwidth. 双倍速率显存带宽。',(s,n)=>{
   if(!/hbm|ddr|双倍/.test(s)||/effectiveclock|有效频率|gddr[56]/.test(s))return;
   const mhz=n(/(\d+)mhz/),bits=n(/(\d+)(?:-bit-wide|bit|位)/);
   if(!(mhz>0&&bits>0&&bits%8===0&&bits*mhz<1e12))return;
   const v=mhz*bits*2/8000;
   return mark(v,'按双沿传输，'+mhz+' MHz × 2 × '+bits+' bit ÷ 8 ÷ 1000 = '+v+' GB/s。',{mhz,bits});
 });
 add('cann_tile','双缓冲切片数','Ascend C blockLength tileLength BUFFER_NUM tileNum 双缓冲切片数。',(s,n)=>{
   if(!/tilenum/.test(s)||!/buffer_num/.test(s))return;
   const a=n(/(?:每块有|块长|blocklength=)(\d+)/),b=n(/(?:每轮处理|每片长|tilelength=)(\d+)/),c=/双缓冲/.test(s)?2:n(/buffer_num[为=](\d+)/);
   if(!(a>0&&b>0&&c>0&&a<=1e9&&a%(b*c)===0))return;
   const v=a/(b*c);
   return mark(v,'按给定整分模板，tileNum = '+a+' / '+b+' / '+c+' = '+v+'，实际处理 '+a/b+' 片。',{a,b,c});
 });
 add('cann_dst','目标缓冲剩余容量','aclrtMemcpy dstMax 指针相对分配首址偏移后的可写字节。',(s,n)=>{
   if(!/dstmax/.test(s)||!/剩余|末尾/.test(s))return;
   const size=n(/(\d+)b/),off=/uint8_t\*/.test(s)?n(/\w+\+(\d+)/):n(/(?:后移|偏移)(\d+)b/);
   if(!(size>0&&size<=1e12&&off<=size))return;
   return mark(size-off,'dstMax 按目标剩余容量填写时，'+size+' − '+off+' = '+(size-off)+' B，与本次复制量分开。',{size,off});
 });
 add('cyclic_tiles','轮流分片的数量和末片','Ascend C blockIdx Triton pid 循环调度，轮流领取 tile 末片分配。',(s,n)=>{
   if(!/轮流|处理片号|常驻program/.test(s))return;
   const total=n(/(\d+)(?:片数据|个(?:输出)?(?:tile|块))/),blocks=n(/(\d+)个(?:逻辑块|块|常驻program)/),i=n(/(?:块号?|编号|pid=)(\d+)(?:总共|最后|的实例|处理)/);
   if(!(total>0&&blocks>0&&i<blocks&&total<=1e9))return;
   const count=Math.max(0,ceil(total-i,blocks)),last=i+(count-1)*blocks;
   return mark(count,'按零起点编号 '+i+' + k×'+blocks+' < '+total+'，共 '+count+' 片'+(count?'，末片编号 '+last:'')+'。',{total,blocks,i});
 });
 add('cann_align','缓冲对齐补齐量','Half float 缓冲区按字节向上对齐，最少补多少个元素。',(s,n)=>{
   if(!/补齐|对齐/.test(s)||!/槽位|增加.*个元素/.test(s))return;
   const count=n(/(\d+)个?(?:half|fp16|float|fp32)/),b=/half|fp16/.test(s)?2:4,align=n(/(\d+)b/);
   if(!(count>0&&count<=1e9&&align>0&&align<=1e6&&align%b===0))return;
   const v=ceil(count*b,align)*align/b-count;
   return mark(v,'按 '+align+' B 对齐，每元素 '+b+' B，补 '+v+' 个元素。',{count,b,align});
 });
 const extend=typeof addCourseMath==='undefined'?require('./extra-calc'):addCourseMath;
 extend(add,mark);
 return {tools,match};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=InkParsed;
