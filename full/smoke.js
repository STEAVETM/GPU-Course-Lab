const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',args:['--disable-gpu']});
 try {
 const page=await browser.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let payload;
 await page.route('**/*',route=>{
 const path=new URL(route.request().url()).pathname;
 if(path==='/exam.html')return route.fulfill({contentType:'text/html;charset=utf-8',body:fs.readFileSync('output/pdf/exam.html')});
 if(path==='/health'||path==='/v1/models')return route.fulfill({json:{status:'ok',model:'inkling',data:[{id:'inkling'}]}});
 if(path==='/chat'){
 payload=route.request().postDataJSON();
 return route.fulfill({contentType:'text/event-stream',body:'data: {"choices":[{"delta":{"content":"SmokeOK"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'});
 }
 return route.abort();
 });
 await page.goto('http://127.0.0.1:19884/exam.html');
 await page.fill('#question','请解释 CUDA 的共享内存 bank conflict');
 await page.click('#go',{timeout:5000});
 await page.waitForTimeout(1800);
 console.log(errors,payload?.messages?.length);
 assert.deepEqual(errors,[]);assert(payload.messages.length>=2);
 assert((await page.innerText('body')).includes('SmokeOK'));
 console.log('PASS');
 }finally{await browser.close()}
})()
