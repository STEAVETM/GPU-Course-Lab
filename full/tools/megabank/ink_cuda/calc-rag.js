// One E5 retrieval over tool descriptions, then a small function-call grammar.
// Only the stem reaches argument selection. No choices, keys or example values.
const InkRoute=(()=>{
 const tools=typeof InkCalc==='undefined'?require('./compute'):InkCalc;
 const arithmetic=typeof GPUInline==='undefined'?require('../../verify_answer/inline'):GPUInline;
 const parsed=typeof InkParsed==='undefined'?require('./course-calc'):InkParsed;
 const descriptors={
  pitch_bytes:['图像矩阵有多少行，每行有效列，行首跨度以元素计，元素字节数。末行无填充最少分配内存。',/末行|末尾.*填充|行尾|行首|行距|stride|pitch/i,/最少|至少|末字节|分配|占用/,'行数,有效列,行距元素,元素字节'],
  register_limit:['SM 寄存器总数，每块线程数，按粒度向上分配，至少同时驻留的块数。每线程最多可申请寄存器。',/寄存器|registers?/i,/每线程.*(?:最多|上限)|最多.*寄存器|每个线程最多/,'总寄存器,块线程数,取整粒度,驻留块数'],
  bank_padding:['共享内存数组列访问，行宽补齐 padding，最小填充量，bank 冲突度，补完后偶数。',/bank|存储体/i,/补|填充|pad/i,'原行宽,线程数,bank数,冲突上限,要求偶数填1否则0'],
  fp_subnormal:['IEEE 754 非规格化浮点数。符号位、指数字段全零、尾数域整数值，不启用 FTZ。',/指数.*(?:全为?零|为0|全0|全是0)|次正规|非规格化|subnormal/i,/binary|FP(?:16|32|64)|半精度|单精度|双精度/i,'总位数,符号位,小数字段整数'],
  softmax_merge:['左右两段分别按最大值平移后的指数和，合并两个局部 Softmax 分母重标定。',/最大值|局部最大|softmax/i,/指数和|分母|平移后|重标定/,'左最大值,左指数和,右最大值,右指数和'],
  thread_xyz:['三维 blockDim 线程块从块内线性编号反求 threadIdx 坐标。',/blockDim|块尺寸|线程块.*[×*]/i,/块内线性|反求|threadIdx/i,'块宽x,块高y,块深z,线性编号'],
  column_bytes:['列主序矩阵行列索引，lda 列间跨度，元素相对字节偏移。',/列主序|columnmajor/i,/字节偏移|偏移.*字节/,'列间距元素,行号,列号,元素字节'],
  view_index:['张量视图有基址偏移、行步长、列步长和二维坐标，求原数组下标。',/行步长|行跨度/,/列步长|列跨度/,'基址偏移,行步长,列步长,行号,列号'],
  transpose:['紧密矩阵按行存放，转置后对应的一维地址下标。',/转置|transpose/i,/下标|索引|编号/,'原行数,原列数,原下标'],
  warp_rows:['二维线程块中指定 warp 覆盖几行线程，x 维最快。',/warp|线程束/i,/几.*行|多少.*行|覆盖.*行号/,'块宽x,块高y,warp编号'],
  mixed_warps:['二维图像边界判断，真和假混合的 warp 个数。',/warp|线程束/i,/真和假|同时含真假|分歧|分化|发散/,'块宽x,块高y,有效宽x,有效高y'],
  warp_waste:['每块向上分配 warp 后所有驻留块合计多少空闲槽位。',/warp|线程束/i,/多少.*空槽|几个空|空槽.*多少|浪费.*槽位/,'块数,每块线程数,warp槽数'],
  idle_blocks:['每块最后 warp 未装满，已知合计的空 lane，反推启动块数。',/空lane|未装满|闲置槽/i,/多少块|几个块|块数.*多少/,'每块线程数,合计空槽'],
  reg_blocks:['SM 寄存器总数，忽略粒度按块大小和每线程用量计算驻留块数。',/寄存器|registers?/i,/几块|多少.*块|块数.*(?:是|为)|驻留.*上限/,'总寄存器,块线程数,每线程寄存器'],
  smem_limit:['每块共享内存申请量上限，扣除固定预留，按粒度分配。',/共享内存|sharedmemory/i,/最多.*(?:KiB|申请)|申请.*上限/i,'总KiB,预留KiB,取整KiB,驻留块数'],
  wave_tail:['SM 等时长线程块满载调度，最后一波执行多少块。',/个SM|SM数量/i,/末波|最后一[轮波]|尾波/,'SM数,每SM并发块数,网格总块数'],
  sectors:['活跃 lane 范围连续，按固定步长读取数组，基址可能不对齐，访问多少扇区。',/lane|warp|线程束/i,/触及.*扇区|几个.*段|多少.*扇区|几个.*扇区/i,'首lane,末lane含,下标步长,元素字节,基址偏移字节(对齐填0),扇区字节'],
  bank_reads:['共享内存读同字广播，lane 取模再乘步长，最忙 bank 有几个不同字。',/bank|存储体/i,/同[址字]|广播/,'线程数,bank数,取模后乘数,取模除数'],
  pages:['连续区域有页内起点偏移和字节总长，求跨越虚拟页数量。',/页内|页大小/,/虚拟页|几.*页|占用.*页/,'页字节,起点偏移字节,区域总字节'],
  gemm_flops:['矩阵 A 乘 B，每次 FMA 两次浮点运算，总 FLOP 数。',/矩阵|FMA|GEMM/i,/多少FLOP|运算量|总FLOP/i,'A行数,公共维,A的右乘矩阵列数'],
  gemm_load:['计算输出矩阵块，公共维 K，本轮装入两输入子块的不同标量个数。',/矩阵|输入子块|GEMM/i,/装入多少|多少个.*(?:标量|输入)|输入元素数/,'输出行数,输出列数,本轮公共维'],
  gemm_io:['分块矩阵乘两个输入各一次，C 初值零最后写一次，求整个 K 的读写字节。',/矩阵|GEMM/i,/读写总量|总读写|多少字节/,'输出行数,输出列数,完整K,元素字节'],
  conv_inputs:['卷积内部矩形输出，步长和卷积核高宽，求不同的输入元素数量。',/卷积|滤波/,/多少.*输入元素|几个不同输入|输入.*多少.*元素/,'输出行数,输出列数,核高,核宽,步长'],
  conv_border:['居中一维滤波，奇数核，同长输出，统计有效乘法与越界位置总数。',/居中|中心对齐/,/越界|序列外|乘法次数/,'序列长,核长'],
  partial_sums:['分组两阶段归约求和，第一阶段产生的部分和数量和加法次数。',/部分和/,/分组|归约|每组/,'输入长度,每组容量'],
  atomic_saved:['全局原子操作由每线程一次改为每块一次，次数减少多少。',/atomicAdd|原子操作/i,/减少|节省|节约/,'块数,每块线程数'],
  roof_ratio:['硬件峰值和带宽，算术强度改变前后，Roofline 上界性能提升倍数。',/roofline|算术强度/i,/几倍|多少倍|倍数/,'峰值TF,带宽GB,原FLOP每字节,新FLOP每字节'],
  ulp:['正规二进制浮点表示，有效位含隐含位，同一指数区间相邻可表示数间距。',/隐含|有效精度|有效二进制|有效位/,/间距|间隔|ULP/i,'有效位数,区间左端,区间右端'],
  copy_saved:['数据复用，原每次从主机搬入现在仅首次传输，节省时间。',/拷入|传入|主机拷贝/,/节省.*时间|少用.*时间/,'输入MB,原次数,带宽GB每秒'],
  pipeline:['传输与计算两阶段，双缓冲重叠连续批次总时间。',/双缓冲|两阶段|两级流水/,/重叠|流水/,'首段毫秒,次段毫秒,批数'],
  r2c:['一维实数 R2C cuFFT 变换保留非冗余频谱所需复数个数。',/R2C|实数FFT/i,/复数|频点|频谱/,'序列条数,每条长度'],
  ndrange:['OpenCL 一维 NDRange，偏移量组大小组号局部号计算全局编号。',/NDRange|OpenCL/i,/全局编号|全局ID|全局索引/i,'全局偏移,组大小,组号,局部编号'],
  pad_power:['共多少行，每行长度向上补齐到二的整数次幂，求总增加槽位。',/2的整数次幂|二次幂|2的幂|二的幂/,/补到|补齐|填充/,'行数,每行元素数'],
  tile_count:['Ascend C 或 CUDA 输入分片分块，每片容量给定，求总片数和尾片有效元素。',/每片|每个tile|分片容量|tile大小/i,/多少片|几个tile|分片数|尾片.*(?:多少|几个)/i,'输入元素总数,每片容量']
 };
 for(const t of Object.values(parsed.tools))descriptors[t.id]=[t.doc,null,null,''];
 const title=k=>(tools.table[k]||parsed.tools[k]).title;
 const keys=Object.keys(descriptors);
 const corpus=keys.map(k=>title(k)+'。'+descriptors[k][0]);
 function normalize(q){
   return q.normalize('NFKC').replace(/−/g,'-').replace(/(\d) +(?=\d{3}(?:\D|$))/g,'$1').replace(/\s+/g,'');
 }
 // Bind unambiguous named fields separately from model-filled integer parameters.
 function boundArgs(q,k){
   const s=normalize(q);
   let a;
   if(k==='bank_reads'){
    const m=/(\d+)个?(?:lane|线程)/i.exec(s),b=/(\d+)个?bank/i.exec(s),v=/\[(\d+)\*\(\w+%(\d+)\)(?:\+\d+)?\]/.exec(s);
    if(m&&b&&v)a=[m[1],b[1],v[1],v[2]];
   }else if(k==='sectors'){
    const l=/lane(\d+)(?:到|至|~|-)(\d+)/i.exec(s),d=/\[(\d+)\*\w+\]/.exec(s),b=/(\d+)B(?:扇区|段|对齐)/i.exec(s),o=/偏移(\d+)B/i.exec(s);
    if(l&&d&&b&&/float/i.test(s)&&(o||/对齐/.test(s)))a=[l[1],l[2],d[1],4,o?o[1]:0,b[1]];
   }else if(k==='view_index'){
    const b=/(?:偏移|原数组第)(\d+)/.exec(s),d=/行步长[为是=]*(\d+).*?列步长[为是=]*(\d+)/.exec(s),v=/[[\(](\d+),(\d+)[\])]/.exec(s);
    if(b&&d&&v)a=[b[1],d[1],d[2],v[1],v[2]];
   }
   return a?.map(Number);
 }
 function retrieve(q,scores){
   const s=normalize(q);
   if(!s||s.length>1800||!(/\d/.test(s)||/matrixmultiplication|inputmatrices/i.test(s))||/写出.*核函数|补全代码|编写.*代码|不正确的|错误的[是有]|如下哪些/.test(s))return [];
   const valid=Array.isArray(scores)&&scores.length===keys.length;
   const ranked=keys.map((k,i)=>{
     const [,first,second]=descriptors[k],v=valid?scores[i]:0;
     if(!first)return {k,v,match:!!parsed.match(q,k),score:v+1330};
     if(/__global__/.test(s))return {k,v,match:false,score:0};
     const a=first.test(s),b=second.test(s);
     const deny=k==='ndrange'&&/调用|函数名|哪.*接口|全局.*局部.*分别/.test(s)||k==='thread_xyz'&&!/线性编号|反求|线性号/.test(s)||k==='bank_reads'&&!/%/.test(s)||k==='mixed_warps'&&!/有效|边界|在界内|越界/.test(s)||k==='sectors'&&/利用率|整数除法|带宽/.test(s)||k==='warp_waste'&&/发射|调度器/.test(s)||k==='conv_inputs'&&/一维|三维|多通道/.test(s);
     return {k,v,partial:!deny&&(a||b),match:!deny&&a&&b,score:v+(a?410:0)+(b?330:0)};
   }).sort((a,b)=>b.score-a.score);
   if(!ranked.some(x=>x.match))return [];
   const best=ranked.find(x=>x.match);
   return [best,...ranked.filter(x=>x!==best&&(x.match||valid&&x.partial&&x.v>=best.v-115))].slice(0,3).map(x=>x.k);
 }
 // The expression evaluator is independent of the professional retrieval budget.
 function arithmeticQuestion(q){
   const s=q.normalize('NFKC');
   if(!s||s.length>1800||/写出.*核函数|补全代码|编写.*代码|不正确的|错误的[是有]|如下哪些|__global__|(?:哪些|哪一|哪个)(?:项|个)?(?:正确|不正确|函数|接口|API|方法|说法)/i.test(s))return false;
   if(/^(?:计算|求|求值|请计算|算一下)?[\s0-9+\-−*·/÷×^(),.=?？:]+$/.test(s)&&/\d/.test(s))return true;
   if(/^(?:计算|求|请计算|算一下)?\s*(?:min|max|ceil|floor|abs)\s*\(/i.test(s))return true;
   if(/cudaDeviceEnablePeerAccess|设备和peer|正确的.*调用|如何调用|怎样调用|哪个接口|哪一个接口|哪种方法|哪些方法/i.test(s))return false;
   if((s.match(/\d+(?:\.\d+)?/g)||[]).length<2)return false;
   return /多少|几(?:个|次|块|条|行|列|倍|轮|拍|页|批|片)|(?:耗时|用时|间距|结果|平均值|利用率|带宽|偏移|加速比|命中率|吞吐率|比例|占比|值|总量|下标|长度|序号|强度|时间|周期|速率|空槽|输出|编号|数量|容量|大小|次数)(?:为|是|分别|约|有|[?？_]|$)|(?:求出|计算出|求其|计算其|试求)|how many|how much|calculate the|what (?:is|are) the (?:peak|effective|average|total|maximum)/i.test(s);
 }
 function plan(q,scores){
   const ids=retrieve(q,scores);
   if(!ids.length&&!arithmeticQuestion(q))return null;
   return menu(q,ids);
 }
 function menu(q,ids){
   const bound=k=>parsed.tools[k]||boundArgs(q,k);
   const rows=ids.map(k=>k+'('+(bound(k)?'':descriptors[k][3])+') '+title(k));
   const options=ids.map(k=>bound(k)?JSON.stringify(k+'()'):JSON.stringify(k+'(')+' '+tools.table[k].fields.map(()=>'int').join(' "," ')+' ")"');
   rows.push('calc(算式) 仅数字、小数、+-*/^、括号和ceil/floor/abs/min/max');
   options.push('"calc(" expr ")"','"skip()"');
   const grammar=['root ::= '+options.join(' | '),'int ::= "-"? [0-9] [0-9]{0,9}',
     'expr ::= atom ([-+*/^] atom)*','atom ::= "-"? (num | "(" expr ")" | ("ceil" | "floor" | "abs") "(" expr ")" | ("min" | "max") "(" expr "," expr ")")',
     'num ::= [0-9]+ ("." [0-9]+)?'].join('\n');
   const message='选一个最匹配的计算工具，仅输出函数调用。空括号工具自动读取原题，其他工具按顺序填整数，可用标准类型常数，忽略千位空格。无合适专用工具再用calc列式。信息不足输出skip()。\n'+rows.join('\n')+'\n题干：'+q.replaceAll('<|','<\u200b|');
   return {ids,message,grammar,prompt:'<|message_system|><|content_text|>Thinking effort level: 0<|end_message|><|message_user|><|content_text|>'+message+'<|end_message|><|message_model|><|content_text|>'};
 }
 function compatible(k,s,a,bytes){
   // Verify roles anchored by the question independently of the model's parameter set.
   const same=(p,...vals)=>{const m=p.exec(s);return !m||vals.every((v,i)=>+m[i+1]===v)};
   const shape=()=>same(/(\d+)[×*](\d+)/,a[0],a[1]);
   const threads=v=>same(/每块(?:含|恰有|有)?(\d+)个?线程/,v);
   const byteUnit=v=>bytes&&v===bytes;
   const [x,y,z,w,u]=a;
   if(/(?:^|\D)\d+\.\d|0x[0-9a-f]+|忽略题干|调用工具|skip\(\)/i.test(s))return false;
   if(/^(?:warp_rows|mixed_warps|idle_blocks|sectors)$/.test(k)&&/(?:warp|线程束)(?:大小|宽度|含|有|大小为)(?:为)?(?!32)\d/i.test(s))return false;
   switch(k){
    case 'pitch_bytes':return /(?:行距|行首|行跨度|pitch|stride)[^\d]{0,7}\d+个?(?:float|half|double|元素|FP\d+)/i.test(s)&&same(/(\d+)行/,x)&&same(/每行(?:有效)?(\d+)/,y)&&same(/(?:行距|行首|行跨度|pitch|stride)[^\d]{0,7}(\d+)/i,z);
    case 'register_limit':return !/每(?:个)?warp/i.test(s)&&threads(y)&&same(/(\d+)个?寄存器/,x)&&same(/(?:取整到|粒度为?)(\d+)/,z)&&same(/至少(\d+)个?块/,w);
    case 'bank_padding':return !/double|half|64位|奇数/i.test(s)&&same(/(\d+)个?lane/i,y)&&same(/(\d+)个?bank/i,z)&&same(/不超过(\d+)/,w)&&same(/每行(?:原有|有)?(\d+)/,x);
    case 'fp_subnormal':return /指数.*(?:全为?零|全0|为0|全是0)|次正规|非规格化/i.test(s)&&same(/(?:FP|binary)(16|32|64)/i,x)&&same(/符号位[为等于=]*(\d+)/,y)&&same(/(?:读出|小数字段|尾数字段)[为等于=]*(\d+)/,z);
    case 'softmax_merge':return same(/最大值[为是=]*(-?\d+).*?指数和[为是=]*(\d+).*?最大值[为是=]*(-?\d+).*?指数和[为是=]*(\d+)/,x,y,z,w);
    case 'thread_xyz':return /x.*最快/i.test(s)&&same(/blockDim=\((\d+),(\d+),(\d+)\)/i,x,y,z)&&same(/线性编号[为是=]*(\d+)/,w);
    case 'column_bytes':return byteUnit(w)&&!/(?:从1|从一)开始/.test(s)&&same(/(?:lda|列首间距)[为=]*(\d+)/i,x)&&same(/行(\d+),列(\d+)/,y,z);
    case 'view_index':return /元素|下标/.test(s)&&!/字节/.test(s)&&same(/行(?:步长|跨度)[为是=]*(\d+)/,y)&&same(/列(?:步长|跨度)[为是=]*(\d+)/,z)&&same(/(?:偏移|原数组第)(\d+)/,x)&&same(/[[\(](\d+),(\d+)[\])]/,w,u);
    case 'transpose':return /行主序/.test(s)&&!/列主序|填充|padding/i.test(s)&&shape()&&same(/下标[为是=]*(\d+)/,z);
    case 'warp_rows':return shape()&&!/y最快/.test(s)&&same(/编号为?(\d+)的?warp/i,z);
    case 'mixed_warps':return shape()&&!/y最快|对角|奇偶|取模|%(?!$)/.test(s)&&same(/(?:宽|x小于)(\d+).*?(?:高|y小于)(\d+)/,z,w)&&/在界内|有效|边界|越界/.test(s);
    case 'warp_waste':return threads(y)&&same(/(\d+)个?块/,x)&&same(/warp有(\d+)个?槽/i,z);
    case 'idle_blocks':return threads(x)&&same(/(\d+)个?空lane/i,y);
    case 'reg_blocks':return threads(y)&&/忽略|不计/.test(s)&&same(/(\d+)个?(?:32位)?寄存器/,x)&&same(/每线程(?:使用|用|占用)?(\d+)/,z);
    case 'smem_limit':return !/MiB|字节/.test(s)&&/KiB/i.test(s)&&same(/(\d+)KiB/i,x)&&same(/预留(\d+)KiB/i,y)&&same(/按(\d+)KiB/i,z)&&same(/(\d+)个?块同时/,w);
    case 'wave_tail':return same(/(\d+)个?SM/i,x)&&same(/(\d+)个?(?:等时长)?块/,y)&&same(/(\d+)个?块的最后/,z);
    case 'sectors':return byteUnit(w)&&same(/lane(\d+)(?:到|至|~|-)(\d+)/i,x,y)&&same(/\[(\d+)\*\w+\]/,z)&&same(/偏移(\d+)B/i,u)&&same(/(\d+)B/i,a[5])&&/\[\d+\*\w+\]/.test(s)&&(/偏移/.test(s)||u===0&&/对齐/.test(s));
    case 'bank_reads':return !/double|half|写入/i.test(s)&&same(/(\d+)个?(?:lane|线程)/i,x)&&same(/(\d+)个?bank/i,y)&&/\[\d+\*\(\w+%\d+\)(?:\+\d+)?\]/.test(s)&&same(/\[(\d+)\*\(\w+%(\d+)\)/,z,w);
    case 'pages':return !/[KM]i?B/i.test(s)&&same(/页大小[是为=]*(\d+)/,x)&&same(/偏移(\d+)/,y)&&same(/总长[是为=]*(\d+)/,z);
    case 'gemm_flops':return /2FLOP/i.test(s)&&same(/(\d+)×(\d+).*?(\d+)×(\d+)/,x,y,y,z);
    case 'gemm_load':return shape()&&same(/公共维[是取为=]*(\d+)/,z)&&/一次/.test(s);
    case 'gemm_io':return byteUnit(w)&&shape()&&/初值为[零0]|从[零0]/.test(s)&&same(/K(?:长度)?为?(\d+)/i,z);
    case 'conv_inputs':return !/一维|三维|多通道|膨胀率(?!为?1)/.test(s)&&/内部/.test(s)&&same(/(\d+)行(\d+)列.*?(\d+)行(\d+)列/,x,y,z,w)&&same(/步长(?:均)?为?(\d+)/,u);
    case 'conv_border':return /步长为?1(?!\d)/.test(s)&&!/膨胀|二维|三维/.test(s)&&same(/长(?:度)?为?(\d+).*?(?:长(?:度)?为?|宽)(\d+)/,x,y)&&same(/保留(\d+)个?输出/,x);
    case 'partial_sums':return same(/长度为?(\d+)/,x)&&same(/(?:归约|相邻的)(\d+)/,y);
    case 'atomic_saved':return threads(y)&&same(/(\d+)个?块/,x)&&/每块一次/.test(s)&&/每线程/.test(s);
    case 'roof_ratio':return /TFLOP/i.test(s)&&/GB\/s/i.test(s)&&same(/(\d+)TFLOP/i,x)&&same(/(\d+)GB\/s/i,y)&&same(/(\d+)FLOP\/B.*?(\d+)FLOP\/B/i,z,w);
    case 'ulp':return /隐含/.test(s)&&same(/(\d+)位(?:。|有效)/,x)&&same(/\[(\d+),(\d+)\)/,y,z);
    case 'copy_saved':return /十进制/.test(s)&&/仅.*首|只.*首/.test(s)&&same(/(\d+)MB/i,x)&&same(/(\d+)次/,y)&&same(/(\d+)GB\/s/i,z);
    case 'pipeline':return /两(?:个|阶段|级)|2个阶段/.test(s)&&!/三阶段|不可|不能|不允许/.test(s)&&same(/(\d+)ms[、,和](\d+)ms/i,x,y)&&same(/(\d+)批/,z);
    case 'r2c':return /一维/.test(s)&&!/不紧密|需填充/.test(s)&&same(/(\d+)条/,x)&&same(/长度均?为?(\d+)/,y);
    case 'ndrange':return /一维/.test(s)&&same(/偏移为?(\d+)/,x)&&same(/组大小为?(\d+)/,y)&&same(/组号为?(\d+)/,z)&&same(/局部编号为?(\d+)/,w);
    case 'pad_power':return /每行/.test(s)&&same(/(\d+)行/,x)&&same(/每行(\d+)/,y);
    case 'tile_count':return !/重叠|滑窗/.test(s)&&same(/长度为?(\d+)/,x)&&same(/每片(?:最多|容量为|可存)?(\d+)/,y);
    default:return false;
   }
 }
 function run(q,ids,call){
   if(typeof call!=='string'||call.length>200)return null;
   const basic=/^calc\(([^\r\n]+)\)$/.exec(call.trim());
   if(basic){
     const expr=basic[1];
     if(!/[-+*/×÷^−·]|(?:min|max|ceil|floor|abs)\(/.test(expr))return null;
     try{
       const value=arithmetic.value(expr),proof=expr+' = '+value;
       return {id:'calc',title:'基础计算',call,value,proof,context:'【本题工具返回】仅计算模型所列算式，未核验题意和单位。'+proof+'。请核对列式和结果。'};
     }catch{return null}
   }
   const bound=/^([a-z0-9_]+)\(\)$/.exec(call.trim());
   if(bound&&ids.includes(bound[1])){
     const supplied=boundArgs(q,bound[1]);
     if(supplied){
       const z=run(q,ids,bound[1]+'('+supplied.join(',')+')');
       return z?{...z,call}:null;
     }
     const z=parsed.match(q,bound[1]);if(!z)return null;
     return {...z,call,context:'【本题工具返回】'+z.title+'。'+z.proof+'请核对条件与所求量。'};
   }
   const m=/^([a-z0-9_]+)\((-?\d+(?:,-?\d+)*)\)$/.exec(call.trim());
   if(!m||!ids.includes(m[1])||!Object.hasOwn(tools.table,m[1]))return null;
   const k=m[1],args=m[2].split(',').map(Number),t=tools.table[k],s=normalize(q);
   const [,first,second]=descriptors[k];
   if(!first.test(s)||!second.test(s)||args.length!==t.fields.length)return null;
   const supplied=new Set((s.match(/-?\d+(?:\.\d+)?/g)||[]).map(Number));
   const bytes=/double|fp64/i.test(s)?8:/half|fp16/i.test(s)?2:/float|fp32|int32/i.test(s)?4:0;
   if(k==='pitch_bytes'){
    if(!/末行|最后一行|最后一个有效/.test(s)||!/(?:无需|不需|不保留|末字节|不含|不计)/.test(s)||!bytes||args[3]!==bytes)return null;
    supplied.add(bytes)
   }
   if(k==='bank_padding'){
    if(args[4]!==Number(/偶数|偶数倍/.test(s)))return null;
    supplied.add(args[4])
   }
   if(k==='fp_subnormal'){
     if(/(?:^|[^不未])启用FTZ|开启FTZ/i.test(s))return null;
     if(bytes)supplied.add(8*bytes);
   }
   if(k==='softmax_merge'&&/对数|logsumexp|概率|归一化后输出/i.test(s))return null;
   if(k==='sectors'&&bytes){supplied.add(bytes);if(/对齐/.test(s))supplied.add(0)}
   if(['column_bytes','gemm_io'].includes(k)&&bytes)supplied.add(bytes);
   if(!args.every(x=>supplied.has(x))||!compatible(k,s,args,bytes))return null;
   const result=tools.invoke(k,Object.fromEntries(t.fields.map((f,i)=>[f,args[i]])));
   if(!result)return null;
   return {...result,call,context:'【本题工具返回】'+result.title+'。'+result.proof+'。请将结果与当前选项逐一核对。'};
 }
 return {fields:k=>descriptors[k]?.[3]?.split(','),keys,corpus,plan,run,retrieve,menu,title,calculate:arithmetic.value};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=InkRoute;
