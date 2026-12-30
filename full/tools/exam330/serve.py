"""Offline Windows front end. Mac receives chat messages only."""
from pathlib import Path
import argparse, json, os, sys, subprocess, urllib.request, urllib.error, webbrowser
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
here=Path(__file__).resolve().parent
root=here.parents[1]
sys.path.insert(0,str(here.parent))
pdf=root/'output/pdf'
local='http://127.0.0.1:19884'
http=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def request(path,data=None):
    return http.open(urllib.request.Request(remote+path,data,{'Content-Type':'application/json'}),timeout=420 if data else 6)
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):super().__init__(*a,directory=str(pdf),**kw)
    def send(self,obj,status=200,typ='application/json'):
        b=obj if isinstance(obj,bytes) else json.dumps(obj,ensure_ascii=False).encode()
        self.send_response(status);self.send_header('Content-Type',typ);self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b)
    def do_GET(self):
        if self.path in ('/ocr','/ocr/'):
            return self.send((here/'scan.html').read_bytes(),typ='text/html;charset=utf-8')
        if self.path=='/ocr.js':return self.send((here/'scan.js').read_bytes(),typ='text/javascript;charset=utf-8')
        if getattr(self.server,'ocr_only',False):return self.send_error(404)
        if self.path=='/health':return self.send(dict(status='ok',model=model))
        if self.path=='/v1/models':return self.send(dict(data=[dict(id=model)]))
        if self.path=='/sim':return self.send((here.parent/'cudasim/panel.html').read_bytes(),typ='text/html;charset=utf-8')
        if self.path=='/':self.path='/exam.html'
        super().do_GET()
    def list_directory(self,path):self.send_error(403)
    def do_POST(self):
        if self.path in ('/ocr/detect','/ocr/warp','/ocr/read'):
            addr=f'127.0.0.1:{self.server.server_port}'
            if self.headers.get('Host')!=addr or self.headers.get('Origin')!='http://'+addr or self.headers.get_content_type()!='image/png':return self.send_error(403)
            from exam330 import scan
            return scan.handle(self,int(self.headers.get('Content-Length','0')))
        if getattr(self.server,'ocr_only',False):return self.send_error(404)
        if self.headers.get('Host')!=f'127.0.0.1:{self.server.server_port}' or self.headers.get('Origin',local)!=local or self.headers.get_content_type()!='application/json':return self.send_error(403)
        n=int(self.headers.get('Content-Length','0'))
        if not 0<n<=524288:return self.send_error(413)
        try:
            data=json.loads(self.rfile.read(n))
            if self.path=='/check':
                from cudacheck import check_cuda
                return self.send(check_cuda(data['source']))
            if self.path=='/simulate':
                from cudasim import simulate
                return self.send(simulate(data))
            if self.path!='/chat':return self.send_error(404)
            think=bool(data.get('think'))
            if not think and 'inkling' in model.lower():data['messages'].append(dict(role='assistant',partial=True,content=' '))
            body=dict(model=model,messages=data['messages'],temperature=0,stream=True,max_tokens=8192,
                      chat_template_kwargs=dict(enable_thinking=think,reasoning_effort='medium' if think else 'none'))
            if data.get('tools'):
                body.update(tools=data['tools'],tool_choice='auto',parallel_tool_calls=False)
            if think:body['stream_options']={'include_usage':True}
            res=request('/v1/chat/completions',json.dumps(body,ensure_ascii=False).encode())
        except urllib.error.HTTPError as ex:return self.send(dict(error=ex.read(900).decode(errors='replace')),502)
        except Exception as ex:return self.send(dict(error=str(ex)),502)
        with res:
            self.send_response(200);self.send_header('Content-Type','text/event-stream');self.end_headers()
            try:
                for line in res:self.wfile.write(line)
            except (ConnectionResetError,BrokenPipeError,ConnectionAbortedError):pass
if __name__=='__main__':
    if '--ocr-only' in sys.argv:
        with ThreadingHTTPServer(('127.0.0.1',19889),Handler) as srv:
            srv.ocr_only=True
            page='http://127.0.0.1:19889/ocr'
            print(page,flush=True)
            if '--batch' not in sys.argv:webbrowser.open(page)
            srv.serve_forever()
        raise SystemExit
    ap=argparse.ArgumentParser()
    ap.add_argument('url');ap.add_argument('name');ap.add_argument('--batch',action='store_true')
    args=ap.parse_args();remote=args.url.rstrip('/')
    with request('/v1/models') as r:ids=[m['id'] for m in json.load(r)['data']]
    matches=[x for x in ids if args.name.lower() in x.lower()]
    if len(matches)!=1:raise SystemExit(f'模型匹配数异常，请指定完整名称 {ids}')
    model=matches[0]
    server=ThreadingHTTPServer(('127.0.0.1',19884),Handler)
    py=Path(sys.executable)
    if not (root/'output/data/slides.json').is_file():
        print('Keyword retrieval',local,model,flush=True)
        if not args.batch:webbrowser.open(local+'/exam.html')
        server.serve_forever()
        raise SystemExit
    with subprocess.Popen([py,'-B',root/'encoder.py','serve'],cwd=root,env=dict(os.environ,PYTHONUTF8='1',OPENVINO_TELEMETRY_OPTOUT='1')) as enc:
        try:
            print(local,model,flush=True)
            if not args.batch:webbrowser.open(local+'/exam.html')
            server.serve_forever()
        finally:enc.terminate()
