import re,subprocess,concurrent.futures as cf
from pathlib import Path
d=Path('tmp/manual')
links=sorted(set(re.findall('href="(0[1-5]-[a-z-]+/[a-z0-9-]+.html)"',(d/'index.html').read_text('utf8'))))
def fetch(link):
 path=d/link.split('/')[-1]
 url='https://docs.nvidia.com/cuda/'+('cublas/index.html' if link=='cublas.html' else 'cuda-programming-guide/'+link)
 if not path.exists() or path.stat().st_size<5000:
  subprocess.run(['curl.exe','--retry','2','-fsSL','--max-time','80',url,'-o',str(path)],check=True)
 print(link,path.stat().st_size,flush=True)
with cf.ThreadPoolExecutor(4) as ex:list(ex.map(fetch,['cublas.html']+links))
