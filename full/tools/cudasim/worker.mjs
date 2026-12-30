import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
const root = new URL('../../tmp/easyinfra/src/lib/cudasim/',import.meta.url);
registerHooks({resolve(name,ctx,next){
  if(ctx.parentURL?.startsWith(root.href) && /^\.\/(lexer|parser|interp|index|types)$/.test(name)) name+='.ts';
  return next(name,ctx);
}});
if(process.argv[2]==='--selftest'){
  await import(new URL('selftest.ts',root));
  process.exit(0);
}
const {compile,run}=await import(new URL('index.ts',root));
const fail=message=>({ok:false,error:{kind:'input',message}});
function simulate({source,grid,block,buffers,scalars}){
  const c=compile(source);
  if(!c.ok) return c;
  const {params,sharedArrays}=c.kernel.info;
  if(Object.values(sharedArrays).reduce((a,b)=>a+b,0)>16384) return fail('共享数组合计上限为 16384 个元素');
  for(const p of params){
    const map=p.isPointer?buffers:scalars;
    if(!Object.hasOwn(map,p.name)) return fail('缺少'+(p.isPointer?'缓冲区 ':'标量 ')+p.name);
    if(p.type.startsWith('int')){
      const v=map[p.name];
      if(!(p.isPointer && typeof v==='number') && ![v].flat().every(x=>Number.isInteger(x)&&x>=-2147483648&&x<=2147483647)) return fail(p.name+' 需要 32 位整数');
    }
  }
  if(params.length!==Object.keys(buffers).length+Object.keys(scalars).length) return fail('参数数量与核函数不符');
  const dim=([x,y=1,z=1])=>({x,y,z});
  const decls=Object.entries(buffers).map(([name,v])=>Array.isArray(v)?{name,length:v.length,init:v}:{name,length:v});
  const threads=[...grid,...block].reduce((a,b)=>a*b);
  const result=run(c.kernel,{grid:dim(grid),block:dim(block)},decls,{scalarArgs:scalars,maxTraceEvents:256,maxStepsPerThread:Math.min(10000,Math.floor(1000000/threads))});
  if (c.kernel._ast.usesAtomicAdd) {
    result.warning='整数原子加按解释器调度顺序串行化，返回更新前的值。该顺序不代表 GPU 时序或稳定排序。轨迹按一次读和一次写记录。';
  }
  return result;
}
try{
  const result=simulate(JSON.parse(readFileSync(0,'utf8')));
  const out=JSON.stringify(result,(k,v)=>{
    if(typeof v==='number'&&!Number.isFinite(v)) throw new Error();
    return v;
  });
  process.stdout.write(out);
}catch{
  process.stdout.write(JSON.stringify(fail('无法解释该输入，请检查嵌套深度和非有限数值')));
}
