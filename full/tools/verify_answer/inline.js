// Arithmetic has no access to JS names, code, model endpoints, files or the DOM.
const GPUInline=(()=>{
 // Limit just the first requested expression. The continuation returns to normal text generation.
 const grammar=[
  'root ::= (expr "=" | "?]]")',
  'expr ::= atom (op atom)*',
  'op ::= [-+/*^]',
  'atom ::= ("-"? (num | "(" expr ")" | ("floor" | "ceil" | "abs") "(" expr ")" | ("max" | "min") "(" expr "," expr ")"))',
  'num ::= [0-9]+ ("." [0-9]+)?'
 ].join('\n');
 const instruction='使用本机计算器。条件缺失、矛盾先澄清。将题干数字直接代入，例 [[calc:12*3=36]]。写到等号由系统填入结果和 ]]，然后说明公式、单位和结论。条件不全时算式仅写 ?]] 然后追问。算式仅用数字、小数点、括号、+ - * / ^ 和 ceil floor min max abs，不写变量、千分位、单位或代码。每个算式只写一次，最多四步。不能把心算的中间值当作输入。';
 function guidance(q){
  const hints=[];
  if(/warp|线程束/i.test(q))hints.push('一般线程束在每块内分别向上取整。若明确允许任意重组，先汇总可合并的活跃线程再向上取整。');
  if(/元素|线程块|网格|block/i.test(q))hints.push('区分每线程工作量与每块线程数。二维分块按各维分别向上取整再相乘。');
  if(/带宽|每秒|速率|传输率/.test(q))hints.push('速率等于总量除以秒数。十进制 MB 为 1000000 字节，MiB 为 1048576 字节。');
  if(/加速比|amdahl/i.test(q))hints.push('固定工作量下，加速比为原总耗时除以新总耗时。新耗时占比等于未加速比例加上可加速比例除以局部加速倍数。');
  if(/字节|内存|bytes/i.test(q))hints.push('分清字节与元素。各数组的元素数乘每元素字节数，再按份数求和，避免重复换算。');
  return hints.join('')
 }
 function value(expr){
  const bad=(m='算式格式不支持')=>{throw Error(m)};
  if(!expr||expr.length>160)bad('算式为空或过长');
  const s=expr.replace(/[×·]/g,'*').replace(/÷/g,'/').replace(/[−–]/g,'-');
  const t=s.match(/\d+(?:\.\d+)?|[A-Za-z]+|[^ \t]/g)||[];
  if(t.length>96)bad('算式过长');
  const gcd=(a,b)=>{while(b)[a,b]=[b,a%b];return a<0n?-a:a};
  function rat(p,q=1n){
   if(!q)bad('除数为零');
   if(q<0n){p=-p;q=-q}
   if([p,q].some(x=>x.toString(2).length>256))bad('数值过大');
   const g=gcd(p,q);return [p/g,q/g]
  }
  let i=0;
  const take=x=>x===t[i]&&++i, need=x=>take(x)||bad();
  function factor(depth){
   if(depth>16)bad('括号或运算嵌套过深');
   if(take('-')){let [a,b]=factor(depth+1);return [-a,b]}
   if(take('+'))return factor(depth+1);
   const h=t[i++];let v;
   if(/^\d/.test(h)){
    if(h.length>30)bad('数字过长');
    v=rat(BigInt(h.replace('.','')),10n**BigInt((h.split('.')[1]||'').length))
   }else if(h==='('){v=sum(depth+1);need(')')}
   else if(/^(?:min|max|abs|ceil|floor)$/.test(h)){
    need('(');let [p,q]=sum(depth+1);
    if(h==='min'||h==='max'){
     need(',');let [r,u]=sum(depth+1);
     v=((p*u<r*q)===(h==='min'))?[p,q]:[r,u]
    }else if(h==='abs')v=[p<0n?-p:p,q];
    else v=rat(p/q+(p%q?(p>0n&&h==='ceil'?1n:p<0n&&h==='floor'?-1n:0n):0n));
    need(')')
   }else bad();
   if(take('^')){
    const [p,q]=v,[n,d]=factor(depth+1);
    if(d!==1n||n<0n||n>64n||(!p&&!n))bad('指数仅支持 0 到 64 的整数，排除 0 的 0 次方');
    v=rat(p**n,q**n)
   }
   return v
  }
  function term(depth){
   let [p,q]=factor(depth);
   while(t[i]==='*'||t[i]==='/'){
    const op=t[i++],[r,u]=factor(depth);
    [p,q]=op==='*'?rat(p*r,q*u):rat(p*u,q*r)
   }
   return [p,q]
  }
  function sum(depth){
   let [p,q]=term(depth);
   while(t[i]==='+'||t[i]==='-'){
    const op=t[i++],[r,u]=term(depth);
    [p,q]=rat(p*u+(op==='+'?r:-r)*q,q*u)
   }
   return [p,q]
  }
  const [p,q]=sum(0);if(i!==t.length)bad();
  if(q===1n)return String(p);
  for(let n=1,k=10n;n<=12;n++,k*=10n)if(!(k%q)){
   const str=((p<0n?-p:p)*(k/q)).toString().padStart(n+1,'0');
   return (p<0n?'-':'')+str.slice(0,-n)+'.'+str.slice(-n)
  }
  return p+'/'+q+' ≈ '+(Number(p)/Number(q)).toPrecision(12)
 }
 // Scan the current continuation only. Never inspect instructions, retrieval, history or previous results.
 function detect(s,final=false){
  const fenced=s.split(/(?:\x60{3}|~~~)/),tag=/\[\[calc[:：]/ig;
  let pos=0;
  for(let k=0;k<fenced.length;k++){
   const part=fenced[k];tag.lastIndex=0;
   if(!(k%2)){
    for(const m of part.matchAll(tag)){
     if((part.slice(0,m.index).match(/\x60/g)||[]).length%2)continue;
     const raw=part.slice(m.index+m[0].length),end=raw.search(/[=＝\n\]]/);
     if(end<0&&!final&&raw.length<=160)return {wait:pos+m.index};
     if(/^\s*[?？]\s*\]/.test(raw))continue;
     if(end<0||!/[=＝\]]/.test(raw[end])||raw[end+1]==='=')throw Error('算式标记不完整或格式错误，未代入。');
     const expr=raw.slice(0,end).trim();
     return {start:pos+m.index,expr,result:value(expr)}
    }
   }
   pos+=part.length+3
  }
  return null
 }
 function mode(q,c,setting){
  if(setting==='off')return false;
  if(setting==='on')return true;
  return !c&&q.length<=420&&!/代码|编程|解释|为什么|[{}]|\x60{3}|(?:__global__|if|for)\s*\(/.test(q)&&
   (q.match(/\d+(?:\.\d+)?/g)||[]).length>=2&&/计算|求|多少|几(?:个|条|路|次|秒|步|倍)|算一?下|how many|算出|等于|算算|[0-9)]\s*[-+×*÷/]\s*\d/i.test(q)
 }
 async function generate(messages,signal,paint,options){
  const {trace,lora,guard,question=''}=options;
  const post=async(path,body)=>{
   const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
   if(!r.ok)throw Error('本机续写服务 '+r.status+'。可在「验算」中关闭算式续写。');
   return r
  };
  const prime=(question.match(/\d+(?:\.\d+)?/g)||[]).length>=2&&/多少|几个|几块|几条|几路|几次|几倍|求|计算|算下|算算|算一下|至少开|加速比|最少|how many|[0-9)]\s*[-+×*÷/]\s*\d/i.test(question)&&!/为什么|解释|是否|哪些|不正确|不属于|歧义|错误的|说法|分析原因|条件不|不确定|没给|未知|忘了|左右|假如改|\x60{3}|[{}]/.test(question);
  const promptMessages=messages.map((m,i)=>i===0?{...m,content:m.content+'\n'+instruction}:i===messages.length-1?{...m,content:m.content+'\n【本机验算提示】'+guidance(question)+'请按题干列式，用原始数字和运算符。仅在需要向上取整时用 ceil。得到本机数值后用一两句话给出结论和所选字母。'}:m);
  const {prompt}=await (await post('/apply-template',{messages:promptMessages,add_generation_prompt:true})).json();
  if(typeof prompt!=='string'||!prompt.trim())throw Error('本机服务未返回对话模板。');
  let prefix='',visible='',remaining=1300;
  while(remaining>0){
   signal.throwIfAborted();
   const opening=prime&&!prefix?'[[calc:':'';
   const response=await post('/completion',{prompt:prompt+prefix+opening,grammar:opening?grammar:undefined,stream:true,n_predict:opening?Math.min(remaining,160):remaining,cache_prompt:true,temperature:0,top_p:.9,lora,stop:['<|im_end|>','<|im_start|>','<|endoftext|>']});
   const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
   const initial=remaining;let tail='',s=opening,finished=false,stop='',inserted=false;
   try{
    while(!finished){
     const {value:chunk,done}=await reader.read();signal.throwIfAborted();
     const lines=(tail+(chunk||'')).split('\n');tail=done?'':lines.pop();
     for(const line of lines){
      if(!line.startsWith('data:'))continue;
      const json=line.slice(5).trim();if(!json||json==='[DONE]')continue;
      const x=JSON.parse(json);if(x.error)throw Error(x.error.message);
      if(x.content)s+=x.content;remaining-=Math.max(x.content?1:0,x.tokens?.length||0)
      if(Number.isInteger(x.tokens_predicted))remaining=Math.min(remaining,initial-x.tokens_predicted);
      if(x.stop){finished=true;stop=x.stop_type==='limit'||x.stopped_limit?'length':'stop'}
      if(s.length>15000)throw Error('输出过长，已停止。');
      if(opening&&s.startsWith('[[calc:?]]')){
       prefix=s;inserted=true;break
      }
      const marker=detect(s,finished);
      const display=t=>t.replace(/\[\[calc[:：]\s*[?？]\s*\]\]/gi,'');
      if(marker?.expr){
       if(trace.length>=4){paint(visible+s.slice(0,marker.start));throw Error('已完成 4 次验算，本轮已停止。')}
       const {start,expr,result}=marker,lead=s.slice(0,start);
       trace.push({expr,result});prefix+=lead+'[[calc:'+expr+'='+result+']]';
       visible+=display(lead)+expr+' = '+result;paint(visible);
       inserted=true;break
      }
      if(guard?.(s)){paint(visible+s);return 'loop'}
      if(s)paint(visible+display(s.slice(0,marker?.wait??s.length)));
      if(finished)break
     }
     if(inserted||done)break
    }
   }finally{await reader.cancel().catch(()=>{})}
   if(inserted)continue;
   if(!visible&&/^\[\[calc[:：]\s*[?？]\s*\]\]\s*$/.test(s))paint('请补充计算所需的条件、单位和目标量。');
   if(finished&&!visible&&!s&&prefix==='[[calc:?]]'){paint('请补充计算所需的条件、单位和目标量。');return 'stop'}
   if(!finished||(!visible&&!s))throw Error('续写流中断。');
   return stop
  }
  return 'length'
 }
 function audit(trace,answer,choice){
  const warnings=[];
  if(!choice&&/(?:选项|答案[是为:：]*|选择)\s*\**[A-H]\b/.test(answer))warnings.push('题目未识别到选项，忽略模型自行添加的选项字母。');
  if(trace.length===1&&!choice){
   const result=trace[0].result;
   const final=answer.trim().replace(/\*/g,'').replace(/【[^】]+】/g,'').split(/\n|结论[：:]|答案[：:]/).filter(t=>t.trim()).at(-1)||'';
   const nums=[...final.replace(/(\d),(?=\d{3}\b)/g,'$1').matchAll(/-?\d+(?:\.\d+)?/g)];
   if(nums.length===1&&/^-?\d+(?:\.\d+)?$/.test(result)){
    const shown=nums[0][0],places=shown.split('.')[1]?.length||0;
    if(Math.abs(Number(shown)-Number(result))>0.50001*10**(-places))warnings.push('末句数值与回填值不同，请核对单位、后续步骤和小数点。')
   }
  }
  return warnings.join(' ')
 }
 return {value,detect,mode,generate,audit};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=GPUInline;
