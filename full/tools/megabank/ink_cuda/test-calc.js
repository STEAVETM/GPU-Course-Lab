'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const t=require('./current-tools'),m=require('./compute'),parsed=require('./course-calc');
const forms=vm.runInNewContext(fs.readFileSync(__dirname+'/tool-samples.js','utf8')+'\ninkSamples');
const invoke=(k,...xs)=>m.invoke(k,Object.fromEntries(m.table[k].fields.map((f,i)=>[f,xs[i]])));
assert.equal(t.keys.length,63);assert.equal(new Set(t.keys).size,t.keys.length);
for(const k of t.keys){
  const a=forms[k];assert(a,k);
  if(m.table[k]){
    assert.equal(a.length,t.fields(k).length,k);assert(invoke(k,...a),k);
  }else{
    assert(parsed.match(a,k),k);
    assert(t.run(a,[k],k+'()'),k);
  }
}
for(const [expr,value] of [['0.1+0.2','0.3'],['2^3^2','512'],['ceil(17/8)*8','24'],['floor(-3/2)','-2'],['max(5,abs(-8))','8'],['3×7÷2','10.5']]){
  assert.equal(t.run('计算',[],'calc('+expr+')').value,value);
}
for(const expr of ['1/0','0^0','4^0.5','process.exit()','eval(1)','2^1000','3foo','2//3','1;alert(1)','1=1','NaN','2n','sqrt(4)','x+y','2 + ','0'.repeat(200)+'*5']){
  assert.equal(t.run('算',[],'calc('+expr+')'),null,expr);
}
const p='矩阵 6 行，每行 17 个 float，行首相距 20 个 float，末行不保留填充，最少分配多少字节？';
const scores=t.keys.map(()=>8100);
const plan=t.plan(p,scores);assert.equal(plan.ids.length,3);
assert(!plan.ids.includes('calc'));
assert.equal(plan.message.split('calc(算式)').length,2);
assert.equal(t.run(p,plan.ids,'pitch_bytes(6,17,20,4)').value,468);
for(const v of ['pitch_bytes(17,6,20,4)','pitch_bytes(6,17,20,6)','pitch_bytes(6,17,22,4)','pitch_bytes(6,17,20,4,4)','skip()','toString(0)','constructor(1)']){
 assert.equal(t.run(p,plan.ids,v),null);
}
assert.equal(t.run(p,[],'pitch_bytes(6,17,20,4)'),null);
assert.equal(t.run(p.replace('20 个 float','20 字节'),plan.ids,'pitch_bytes(6,17,20,4)'),null);
assert.equal(t.plan('解释 warp 与线程块的区别'),null);
assert.equal(t.plan('求 7×8').ids.length,0);
assert.equal(t.plan('卷积的 halo 是什么意思？'),null);
const sortA=t.keys.map(()=>7000),sortB=t.keys.map(()=>7000);
sortA[t.keys.indexOf('bank_padding')]=9000;sortB[t.keys.indexOf('pad_power')]=9000;
assert.notDeepEqual(t.plan(p,sortA).ids,t.plan(p,sortB).ids);
for(const [k,q,a] of [
 ['r2c','将 6 条长度为 63 的实数序列做一维 R2C，需要多少复数？','r2c(6,63)'],
 ['reg_blocks','SM 有 32768 个寄存器，每块 128 线程，每线程使用 40 个寄存器，忽略其他限制，能放几块？','reg_blocks(32768,128,40)'],
 ['exp_bias','一个浮点规格数指数域为 121，偏置 127，实际指数？','exp_bias()'],
 ['bank_reads','16 个 lane 读取共享数组 s[2*(lane%8)]，同字广播，8 个 bank，最多几轮？','bank_reads()']
]){
 const ids=t.plan(q).ids;assert(ids.includes(k));assert(t.run(q,ids,a));
}
let n=0;
for(const x of [4,7,8,16,20,32])for(const y of [2,5,8,16])for(const w of [1,15,16,20,25,33,66])for(const h of [1,6,8,12,19]){
 let count=0;
 for(let r=0;r<h;r+=y)for(let c=0;c<w;c+=x){
   const masks=[];
   for(let i=0;i<x*y;i++){
     const warp=Math.floor(i/32),ok=(r+Math.floor(i/x)<h&&c+i%x<w);
     masks[warp]=(masks[warp]||0)|(ok?1:2);
   }
   count+=masks.filter(u=>u===3).length;
 }
 assert.equal(invoke('mixed_warps',x,y,w,h).value,count);n++;
}
for(let l=1;l<=18;l++)for(let k=1;k<=21;k+=2){
 let hits=0;
 for(let i=0;i<l;i++)for(let j=0;j<k;j++)hits+=Number(i+j>=(k-1)/2&&i+j<l+(k-1)/2);
 assert.equal(invoke('conv_border',l,k).value,hits+','+(l*k-hits));n++;
}
console.log(t.keys.length+' forms, 3+1 retrieval, numeric roles, rejection and '+n+' independent grid and convolution checks passed');
