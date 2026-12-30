// Pure local GPU calculation tools. No evaluation of code or user-supplied formula strings.
const InkCalc=(()=>{
 const table={};
 const add=(id,title,fields,run)=>table[id]={id,title,fields,run};
 function invoke(id,args){
   const tool=Object.hasOwn(table,id)&&table[id];
   if(!tool||!args||typeof args!=='object'||Object.keys(args).length!==tool.fields.length||
      tool.fields.some(k=>!Object.hasOwn(args,k)||!Number.isSafeInteger(args[k])||Math.abs(args[k])>1e9))return null;
   const z=tool.run(...tool.fields.map(k=>args[k]));
   if(!z||typeof z[0]==='number'&&!Number.isSafeInteger(z[0]))return null;
   return {id,title:tool.title,args,value:z[0],proof:z[1]};
 }
 const positive=(...a)=>a.every(x=>x>0);
 add('pitch_bytes','末行无填充的矩阵字节数',['rows','columns','stride','bytes'],(h,w,s,b)=>{
   if(!positive(h,w,s,b)||s<w||![1,2,4,8].includes(b))return;
   const v=((h-1)*s+w)*b;
   return [v,'末行只保留有效列，(('+h+'−1)×'+s+'+'+w+')×'+b+' = '+v+' B'];
 });
 add('register_limit','每线程寄存器上限',['registers','threads','quantum','blocks'],(r,t,q,n)=>{
   if(!positive(r,t,q,n)||q*n>r)return;
   const block=Math.floor(r/n/q)*q,v=Math.floor(block/t);
   if(v<1)return;
   return [v,'每块配额向下对齐为 '+block+'，floor('+block+'/'+t+') = '+v+'，加一后将超过配额'];
 });
 add('bank_padding','共享内存最少填充列数',['pitch','lanes','banks','maximum','even'],(p,l,n,m,e)=>{
   if(!positive(p,l,n,m)||l>1024||n>1024||![0,1].includes(e))return;
   for(let d=0;d<=2*n;d++){
    if(e&&(p+d)%2)continue;
    const a=new Uint16Array(n);let peak=0;
    for(let i=0;i<l;i++)peak=Math.max(peak,++a[i*(p+d)%n]);
    if(peak<=m)return [d,'逐一检查符合行宽条件的填充量，按 lane×行宽 mod '+n+' 计各 bank 请求数。最小 p = '+d+'，行宽 '+(p+d)+'，峰值 '+peak];
   }
 });
 add('fp_subnormal','浮点非规格化值',['bits','sign','fraction'],(b,s,f)=>{
   const mant={16:10,32:23,64:52}[b],bias={16:15,32:127,64:1023}[b];
   if(!mant||![0,1].includes(s)||f<1||f>=2**mant)return;
   const v=(s?'-':'')+f+'×2^'+(1-bias-mant);
   return [v,'指数域全零且尾数非零，不加隐含 1，按 (−1)^符号 × 尾数字段整数 × 2^(1−偏置−尾数位数) 得 '+v];
 });
 add('softmax_merge','分段 Softmax 分母',['m1','sum1','m2','sum2'],(x,u,y,v)=>{
   if(!positive(u,v))return;
   const m=Math.max(x,y),part=(s,d)=>d?s+'e^'+d:String(s),value=part(u,x-m)+'+'+part(v,y-m);
   return [value,'统一到最大值 '+m+'，每段的原和分别乘 exp(段最大值−'+m+')。分母为 '+value];
 });
 // Arguments refer to the original dimensions; the tool handles all rounding.
 const ceil=(a,b)=>Math.ceil(a/b);
 const triple=(a,b,c)=>[a,b,c].join(',');
 add('thread_xyz','块内编号反解坐标',['dx','dy','dz','tid'],(x,y,z,t)=>{
   if(!positive(x,y,z)||t<0||t>=x*y*z||x*y*z>1024)return;
   const v=triple(t%x,Math.floor(t/x)%y,Math.floor(t/x/y));
   return [v,'按 x 最快，依次取模和整除，(x,y,z) = ('+v+')'];
 });
 add('column_bytes','列主序字节偏移',['lda','row','column','bytes'],(s,i,j,b)=>{
   if(!positive(s,b)||i<0||j<0||i>=s||![1,2,4,8].includes(b))return;
   const v=(s*j+i)*b;
   return [v,'零起始，(列×lda + 行)×元素字节 = ('+j+'×'+s+'+'+i+')×'+b+' = '+v+' B'];
 });
 add('view_index','二维视图下标',['base','rowStride','colStride','i','j'],(a,r,c,i,j)=>{
   if(Math.min(a,r,c,i,j)<0)return;
   const v=a+r*i+c*j;
   return [v,'基址偏移 + 行号×行步长 + 列号×列步长 = '+a+'+'+i+'×'+r+'+'+j+'×'+c+' = '+v+' 个元素'];
 });
 add('transpose','紧密转置后的下标',['rows','cols','index'],(m,n,i)=>{
   if(!positive(m,n)||i<0||i>=m*n)return;
   const v=i%n*m+Math.floor(i/n);
   return [v,'原行列为 ('+Math.floor(i/n)+','+i%n+')，转置后行长 '+m+'，新下标 '+v];
 });
 add('warp_rows','一个 warp 跨几行',['dx','dy','warp'],(x,y,w)=>{
   if(!positive(x,y)||w<0||w*32>=x*y||x*y>1024)return;
   const a=Math.floor(w*32/x),b=Math.floor((Math.min(x*y,(w+1)*32)-1)/x);
   return [b-a+1,'按每 warp 32 个线程、x 最快，首尾线程分别在第 '+a+'、'+b+' 行，覆盖 '+(b-a+1)+' 行'];
 });
 add('mixed_warps','边界分歧 warp 数',['blockX','blockY','width','height'],(x,y,w,h)=>{
   if(!positive(x,y,w,h)||x*y>1024||w*h>Number.MAX_SAFE_INTEGER)return;
   // Count edge shapes only. Do not enumerate a grid controlled by user input.
   const mixed=(a,b)=>{
     let v=0;
     for(let i=0;i<x*y;i+=32){
       let n=0,l=Math.min(32,x*y-i);
       for(let j=i;j<i+l;j++)n+=Number(j%x<a&&Math.floor(j/x)<b);
       if(n&&n<l)v++;
     }
     return v;
   };
   const r=w%x,b=h%y;
   const right=Math.floor(h/y)*mixed(r,y),bottom=Math.floor(w/x)*mixed(x,b),corner=mixed(r,b);
   return [right+bottom+corner,'x 最快，每 32 线程分组，仅统计真、假同时出现者。右边 '+right+'，下边 '+bottom+'，角块 '+corner+'，共 '+(right+bottom+corner)+' 个'];
 });
 add('warp_waste','空槽总数',['blocks','threads','warpSize'],(n,t,w)=>{
   if(!positive(n,t,w))return;
   const d=ceil(t,w)*w-t;
   return [d*n,'每块浪费 '+d+' 个槽，'+n+' 块共 '+(d*n)+' 个'];
 });
 add('idle_blocks','由空槽反推块数',['threads','emptyLanes'],(t,l)=>{
   const d=ceil(t,32)*32-t;
   if(!positive(t,l,d)||l%d)return;
   return [l/d,'按 warp 宽 32，每块空 '+d+' 个槽，'+l+' / '+d+' = '+l/d+' 块'];
 });
 add('reg_blocks','寄存器限制的驻留块数',['registers','threads','perThread'],(r,t,p)=>{
   if(!positive(r,t,p))return;
   const v=Math.floor(r/t/p);
   return [v,'忽略粒度和其他资源，每块用 '+t*p+' 个寄存器，floor('+r+'/'+t*p+') = '+v+' 块'];
 });
 add('smem_limit','共享内存每块申请上限',['total','reserved','quantum','blocks'],(s,r,q,n)=>{
   if(!positive(s,q,n)||r<0||r>=s)return;
   const v=Math.floor((s-r)/n/q)*q;
   return [v,'所有量使用 KiB，向下取整每块可用的分配单位。floor(('+s+'−'+r+')/('+n+'×'+q+'))×'+q+' = '+v+' KiB'];
 });
 add('wave_tail','末波执行块数',['sm','resident','blocks'],(s,b,n)=>{
   if(!positive(s,b,n))return;
   const v=(n-1)%(s*b)+1;
   return [v,'一波容量 '+s*b+' 块，末波 '+v+' 块。整除时末波满载'];
 });
 add('sectors','跨步访问涉及的扇区数',['firstLane','lastLane','stride','bytes','offset','sector'],(a,b,d,e,o,s)=>{
   if(a<0||a>b||b>=32||o<0||o>=s||!positive(d,e,s)||e>8)return;
   const set=new Set();
   for(let i=a;i<=b;i++)for(let j=0;j<e;j++)set.add(Math.floor((o+i*d*e+j)/s));
   return [set.size,'按每个活跃 lane 访问的所有字节整除 '+s+'，去重后共 '+set.size+' 个扇区'];
 });
 add('bank_reads','同字广播后的读轮数',['lanes','banks','stride','period'],(l,n,d,p)=>{
   if(!positive(l,n,d,p)||Math.max(l,n)>1024)return;
   const g=Array.from({length:n},()=>new Set());
   for(let i=0;i<l;i++){const word=d*(i%p);g[word%n].add(word)}
   const v=Math.max(...g.map(x=>x.size));
   return [v,'常量偏移只置换 bank，按同字广播去重，最忙 bank 有 '+v+' 个不同字，每轮一字时共 '+v+' 轮'];
 });
 add('pages','连续缓冲触及页数',['pageBytes','offset','bytes'],(p,o,n)=>{
   if(!positive(p,n)||o<0||o>=p)return;
   const v=ceil(o+n,p);
   return [v,'半开区间从页内偏移开始，ceil(('+o+'+'+n+')/'+p+') = '+v+' 页'];
 });
 add('gemm_flops','矩阵乘浮点运算量',['M','K','N'],(m,k,n)=>{
   if(!positive(m,k,n))return;
   const v=2*m*k*n;
   return [v,'每个输出做 K 次 FMA，每次 2 FLOP，2×'+m+'×'+k+'×'+n+' = '+v+' FLOP'];
 });
 add('gemm_load','矩阵乘两输入块元素总数',['M','N','K'],(m,n,k)=>{
   if(!positive(m,n,k))return;
   const v=(m+n)*k;
   return [v,'两个输入块各读一次，MK + KN = ('+m+'+'+n+')×'+k+' = '+v+' 个元素'];
 });
 add('gemm_io','矩阵乘总读写字节',['M','N','K','bytes'],(m,n,k,b)=>{
   if(!positive(m,n,k,b))return;
   const v=((m+n)*k+m*n)*b;
   return [v,'A、B 各读一次，C 从零累加后写一次。总计 (MK + KN + MN) × '+b+' = '+v+' B'+(v%1024?'':' = '+v/1024+' KiB')];
 });
 add('conv_inputs','二维卷积不同输入数',['outH','outW','kernelH','kernelW','stride'],(h,w,r,c,s)=>{
   if(!positive(h,w,r,c,s))return;
   const a=r+(h-1)*Math.min(s,r),b=c+(w-1)*Math.min(s,c);
   return [a*b,'内部输出、无膨胀时每轴新增 min(步长,核宽) 个位置。共 '+a+'×'+b+' = '+a*b+' 个不同输入'];
 });
 add('conv_border','居中卷积的越界与有效次数',['length','kernel'],(l,k)=>{
   if(!positive(l,k)||!(k%2))return;
   const r=(k-1)/2,t=Math.min(l-1,r),valid=(2*t+1)*l-t*(t+1),miss=k*l-valid;
   if(!Number.isSafeInteger(k*l))return;
   return [valid+','+miss,'同长输出，单位步长。按非零位移 d，每侧有 max(长度−d,0) 个有效位置。有效乘法 '+valid+' 次，越界 '+miss+' 次'];
 });
 add('partial_sums','分组归约部分和个数',['length','group'],(n,g)=>{
   if(!positive(n,g))return;
   const v=ceil(n,g);
   return [v,'每组输出一个部分和，ceil('+n+'/'+g+') = '+v+' 个。两轮加法数依次为 '+(n-v)+' 和 '+(v-1)];
 });
 add('atomic_saved','块内归约节省的原子操作',['blocks','threads'],(b,t)=>{
   if(!positive(b,t))return;
   const v=b*(t-1);
   return [v,'每线程一次改为每块一次，减少 '+b+'×('+t+'−1) = '+v+' 次'];
 });
 add('roof_ratio','Roofline 优化倍数',['peakTF','bandwidthGB','before','after'],(f,b,x,y)=>{
   if(!positive(f,b,x,y))return;
   const a=Math.min(f*1000,x*b),c=Math.min(f*1000,y*b);
   if(!Number.isSafeInteger(a)||!Number.isSafeInteger(c))return;
   return [c+'/'+a,'取 min(峰值,强度×带宽)，上界由 '+a+' 变为 '+c+' GFLOP/s，约为 '+Number((c/a).toPrecision(7))+' 倍'];
 });
 add('ulp','同一指数区间的浮点间距',['precision','left','right'],(p,x,y)=>{
   if(!positive(p,x,y)||p>64||y!==2*x||!Number.isInteger(Math.log2(x)))return;
   const v='2^'+(Math.log2(x)-p+1);
   return [v,'有效精度含隐含位，间距为左端点 × 2^(1−精度) = '+v+' = '+x*2**(1-p)];
 });
 add('copy_saved','重复传输节省的时间',['sizeMB','copies','rateGB'],(n,t,b)=>{
   if(!positive(n,t,b)||!Number.isSafeInteger(n*(t-1)))return;
   const v=Number((n*(t-1)/b).toPrecision(9));
   return [v+' ms','十进制单位，少拷贝 '+(t-1)+' 次，节省 '+n+'×'+(t-1)+'/'+b+' ≈ '+v+' ms'];
 });
 add('pipeline','两级流水总时间',['stageA','stageB','batches'],(a,b,n)=>{
   if(!positive(a,b,n))return;
   const v=a+b+(n-1)*Math.max(a,b);
   return [v,'首批耗时 '+(a+b)+' ms，以后每批增加 '+Math.max(a,b)+' ms，共 '+v+' ms'];
 });
 add('r2c','一维 R2C 紧密谱容量',['batch','length'],(b,n)=>{
   if(!positive(b,n))return;
   const v=b*(Math.floor(n/2)+1);
   return [v,'每条实序列保留 floor(N/2)+1 个非冗余频点，'+b+'×'+(Math.floor(n/2)+1)+' = '+v+' 个复数'];
 });
 add('ndrange','一维 OpenCL 全局编号',['offset','groupSize','groupId','localId'],(a,n,g,l)=>{
   if(Math.min(a,g,l)<0||n<=l)return;
   const v=a+n*g+l;
   return [v,'全局偏移 + 组号×组大小 + 局部号 = '+a+'+'+g+'×'+n+'+'+l+' = '+v];
 });
 add('pad_power','每行补至二次幂的总增量',['rows','width'],(n,w)=>{
   if(!positive(n,w))return;
   const p=2**Math.ceil(Math.log2(w)),v=n*(p-w);
   return [v,'每行补至 '+p+'，共补 '+n+'×('+p+'−'+w+') = '+v+' 个位置'];
 });
 add('tile_count','向上取整的分片数',['length','tile'],(n,t)=>{
   if(!positive(n,t))return;
   const v=ceil(n,t);
   return [v,'按给出的每片有效元素上限取整，共 '+v+' 片，末片有效 '+((n-1)%t+1)+' 个元素'];
 });
 return {table,invoke};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=InkCalc;
