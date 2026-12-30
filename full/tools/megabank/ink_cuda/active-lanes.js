// Fixed consecutive slices, lane 0 first. Empty slices alone may be skipped.
const inkLanes=(()=>{
const {tools}=typeof InkParsed==='undefined'?require('./course-calc'):InkParsed;
function projection(width,piece,active,counts=false){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(piece)||width<1||width>1024||piece<1||piece>width)return;
 if(!Array.isArray(active)||!active.every(x=>Number.isSafeInteger(x)&&x>=0))return;
 const size=Math.ceil(width/piece);
 const bins=Array(size).fill(0);
 if(counts){
   if(active.length!==size||active.some((x,i)=>x>Math.min(piece,width-piece*i)))return;
   bins.splice(0,size,...active);
 }else{
   if(new Set(active).size!==active.length||active.some(x=>x>=width))return;
   for(const i of active)bins[Math.floor(i/piece)]++;
 }
 const live=[],empty=[];
 bins.forEach((n,i)=>(n?live:empty).push(i));
 return {value:live.length,args:{width,piece,bins,live,empty},proof:'共 '+width+' 个 lane，片号 = floor(lane / '+piece+')。各片活跃数 ['+bins.join(',')+']，非空片号 ['+live.join(',')+']。只跳过空片 ['+empty.join(',')+']，一拍执行一片，共 '+live.length+' 拍。'};
}
function parse(s){
 if(!/几拍|多少拍|多少个?周期|几个周期/.test(s)||!/(?:跳过|略过|跳掉|跳开)(?:全)?空|仅执行非空|只执行非空/.test(s))return;
 if(/不可|不允许|不准|禁止|不得|不支持|不能|不(?:跳过|略过)|不可以|无法|不跳|重组|合并|压缩|重排|置换|交错|并行执行|不少于|至多|最多|至少|不活跃|非活跃|从[一1]开始|从[一1]编号|起始编号为1|排除|[+-]\d|\d\.\d/.test(s))return;
 if(/每(?:拍|周期)(?:可|能|同时|处理|执行|发射|非空|送入)*(?:[两二三四五六七八九十]|[02-9]|\d{2})/.test(s))return;
 if(!/每(?:拍|周期)(?:可|能|处理|执行|发射|非空|送入|仅|只)*(?:一|1)(?:个)?(?:非空)?(?:片|组|子组|分片)|一拍一片|分[一二三四五六七八九十\d]+拍送入/.test(s))return;
 if(!/连续|固定|相邻|分片|片宽/.test(s))return;
 const unique=re=>{
   const vals=new Set(Array.from(s.matchAll(re),m=>Number(m[1]??m[2])));
   if(vals.size===1)return vals.values().next().value;
 };
 const w=unique(/(?<![\d按])(?<!每片)(?<!片宽)(?<!每组)(?<!每片含)(?<!每片有)(\d+)个?(?:线程的?(?:逻辑束|执行组|线程束|warp)|路warp|lane(?:的?(?:逻辑束|执行组|线程束|warp))?)|(?<=束宽|组宽)(\d+)(?!\d)/g);
 const p=unique(/(?:按|每片|片宽|每组|每个子组|送入|分成)[为是=含有]*(\d+)(?:个)?(?:线程|路|lane|[,.。])/g);
 if(!w||!p||w>1024||p>w)return;
 const matches=Array.from(s.matchAll(/((?:子组|分片|各片|每片)的?活跃(?:数|线程数)|(?:活跃|活动)的?(?:lane|线程编号|线程号)(?:列表|编号)?|(?:活跃|活动)(?:lane)?(?:掩码|mask))(?:依次)?(?:为|是|:|=)/g));
 if(matches.length!==1)return;
 const m=matches[0],kind=m[1];
 const listed=s.slice(m.index+m[0].length).split(/[。;?]|,(?=若|需|执行|要|允许|硬件|可跳|问|求|每拍|每周期|一拍|仅执行)/)[0].replace(/^\[([^\]]+)\]$/,'$1');
 if(/掩码|mask/.test(kind)){
   if(!/最低位(?:对应|为|是)lane0|lane0(?:对应|为|是)最低位/.test(s)||!/^0(?:b[01]+|x[0-9a-f]+)$/.test(listed))return;
   const mask=BigInt(listed);
   if(mask>>BigInt(w))return;
   return projection(w,p,Array.from({length:w},(_,i)=>i).filter(i=>mask>>BigInt(i)&1n));
 }
 if(!/^\d+(?:[,、和]\d+)*$/.test(listed))return;
 return projection(w,p,listed.split(/[,、和]/).map(Number),/活跃(?:线程)?数/.test(kind));
}
tools.active_slices={id:'active_slices',title:'固定分片跳空拍数',doc:'warp 线程束按连续固定宽度分片，每拍执行一片，跳过全空片。活跃 lane 编号、各片活跃数或最低位对应 lane 0 的掩码。非空片数即执行周期。',parse};
return {projection};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=inkLanes;
