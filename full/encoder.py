"""Portable E5 CPU backend, identical passage/query code. No external endpoints."""
from pathlib import Path
import hashlib,json,os,sys,time,threading,collections,functools
from http.server import BaseHTTPRequestHandler, HTTPServer
os.environ['OMP_NUM_THREADS']='1'
os.environ['OPENBLAS_NUM_THREADS']='1'
os.environ['TOKENIZERS_PARALLELISM']='false'
import numpy as np
from tokenizers import Tokenizer
import onnxruntime as ort
ROOT=Path(__file__).resolve().parent/'output'
MODEL=ROOT/'models/e5'
DATA=ROOT/'data'
REV='614241f622f53c4eeff9890bdc4f31cfecc418b3'
def digest(f):
 with f.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()
class E5:
 def __init__(self):
  config=ort.SessionOptions()
  config.intra_op_num_threads=4
  config.inter_op_num_threads=1
  config.add_session_config_entry('session.intra_op.allow_spinning','0')
  self.session=ort.InferenceSession(str(MODEL/'model.onnx'),config,providers=['CPUExecutionProvider'])
  self.t=Tokenizer.from_file(str(MODEL/'tokenizer.json'))
  self.t.no_padding()
  self.t.enable_truncation(max_length=512)
  self.pad=self.t.token_to_id('<pad>')
 def embed(self,strings,query=False):
  prefix='query: ' if query else 'passage: '
  ids=[self.t.encode(prefix+s.strip()).ids for s in strings]
  order=sorted(range(len(ids)),key=lambda i:len(ids[i]))
  vectors=np.empty((len(ids),384),dtype=np.float32)
  for a in range(0,len(ids),12):
   ii=order[a:a+12];width=len(ids[ii[-1]])
   tokens=np.full((len(ii),width),self.pad,dtype=np.int64)
   mask=np.zeros_like(tokens)
   for j,k in enumerate(ii):
    tokens[j,:len(ids[k])]=ids[k];mask[j,:len(ids[k])]=1
   x=self.session.run(['last_hidden_state'],dict(input_ids=tokens,attention_mask=mask,token_type_ids=np.zeros_like(tokens)))[0]
   y=(x*mask[:,:,None].astype(np.float32)).sum(axis=1)/mask.sum(1,keepdims=True).astype(np.float32)
   vectors[ii]=y/np.maximum(np.linalg.norm(y,axis=1,keepdims=True),1e-12)
   if len(ids)>200 and a%240==0:print(a,len(ids),flush=True)
  assert np.isfinite(vectors).all()
  return vectors
def build(name,path):
 docs=json.loads(Path(path).read_text(encoding='utf8'))
 target=DATA/(name+'.npy')
 np.save(target,model.embed(docs),allow_pickle=False)
 meta=dict(model='intfloat/multilingual-e5-small',revision=REV,count=len(docs),dim=384,pool='masked mean / L2',tokens=512,corpus_sha256=digest(Path(path)),index_sha256=digest(target),model_sha256=digest(MODEL/'model.onnx'),tokenizer_sha256=digest(MODEL/'tokenizer.json'))
 (DATA/(name+'.json')).write_text(json.dumps(meta,indent=2),encoding='utf8')
 print(meta,flush=True)
def load(name):
 path=DATA/(name+'.npy')
 meta=json.loads(path.with_suffix('.json').read_text(encoding='utf8'))
 assert meta['revision']==REV and digest(path)==meta['index_sha256']
 x=np.load(path,allow_pickle=False)
 assert x.shape==(meta['count'],384)
 return x
@functools.lru_cache(maxsize=24)
def score(q):
 v=model.embed([q],True)[0]
 return {key:np.rint(mat@v*10000).astype(int).tolist() for key,mat in indexes.items()}
class Service(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_POST(self):
  origin='http://127.0.0.1:19884'
  if self.path!='/search' or self.headers.get('Origin')!=origin or self.headers.get('Host')!='127.0.0.1:19885':return self.send_error(403)
  try:
   n=int(self.headers.get('Content-Length','0'))
   if not 0<n<=12000:raise ValueError()
   q=self.rfile.read(n).decode('utf8').strip()
   if not q:raise ValueError()
   obj=score(q[:1800])
  except Exception:return self.send_error(400)
  raw=json.dumps(obj,separators=(',',':')).encode()
  self.send_response(200);self.send_header('Content-Type','application/json')
  self.send_header('Access-Control-Allow-Origin',origin)
  self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(raw)));self.end_headers()
  try:self.wfile.write(raw)
  except OSError:pass
class Local(HTTPServer):
 def get_request(self):
  conn,addr=super().get_request();conn.settimeout(3);return conn,addr
 def handle_error(self,*args):pass
def serve():
 import ctypes
 from ctypes import wintypes
 kernel=ctypes.WinDLL('kernel32')
 kernel.OpenProcess.restype=wintypes.HANDLE
 parent=kernel.OpenProcess(0x100000,False,os.getppid())
 if not parent:raise RuntimeError('Parent process unavailable')
 with Local(('127.0.0.1',19885),Service) as server:
  server.timeout=1
  print('E5 offline search ready at 127.0.0.1:19885',flush=True)
  while kernel.WaitForSingleObject(wintypes.HANDLE(parent),0)==258:server.handle_request()
  print('E5 launcher closed',os.getppid(),flush=True)
if __name__=='__main__':
 model=E5()
 mode=sys.argv[1]
 if mode=='build':build(*sys.argv[2:])
 elif mode=='test':
  rows=json.loads(Path(sys.argv[2]).read_text(encoding='utf8'))
  matrix=load('slides')
  v=model.embed([r['q'] for r in rows],True)
  scores=np.rint(v@matrix.T*10000).astype(int)
  Path(sys.argv[3]).write_text(json.dumps(scores.tolist(),separators=(',',':')),encoding='utf8')
  print(scores.shape)
 else:
  indexes={name:load(name) for name in ('slides','notes','bank','original','books','plus')}
  if (DATA/'cann.json').exists() or (DATA/'cann.npy').exists():
   indexes['cann']=load('cann')
  if (DATA/'inktools.json').is_file() and (DATA/'inktools.npy').is_file():
   indexes['inktools']=load('inktools')
  # <mega3000>
  for extra_bank in ('mega3000', 'reserve3000', 'nvidia13'):
   if (DATA/(extra_bank+'.json')).exists() and (DATA/(extra_bank+'.npy')).exists():
    indexes[extra_bank]=load(extra_bank)
  # </mega3000>
  if mode=='serve':serve()
  elif mode=='check':
   for name in indexes:
    meta=json.loads((DATA/(name+'.json')).read_text(encoding='utf8'))
    assert meta['model_sha256']==digest(MODEL/'model.onnx') and meta['tokenizer_sha256']==digest(MODEL/'tokenizer.json')
    assert np.allclose(np.linalg.norm(indexes[name],axis=1),1,atol=1e-5)
    print('Checked',name,indexes[name].shape,'and E5 SHA-256',flush=True)
   for q in ['核心计算单元的结构','CUDA核心结构？','线程访问的地址很分散，为什么带宽掉了']:
    t=time.monotonic();r=score(q);print('E5 top5 slide indexes',np.argsort(r['slides'])[-5:][::-1],round(time.monotonic()-t,3),'s')
