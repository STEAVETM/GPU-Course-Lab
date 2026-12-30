import sys,json,re,html
from pathlib import Path
sys.path.insert(0,'tmp/manual-lib')
from bs4 import BeautifulSoup
d=Path('tmp/manual');o=Path('output/pdf')
rows=[];emb=[];refs=[]
for line in Path('tmp/manual-fetch.log').read_text().splitlines():
 link=line.split()[0];blas=link=='cublas.html';name='cuBLAS' if blas else 'CUDA Programming Guide'
 url='https://docs.nvidia.com/cuda/'+('cublas/index.html' if blas else 'cuda-programming-guide/'+link)
 soup=BeautifulSoup((d/link.split('/')[-1]).read_text('utf8'),'html.parser')
 for tag in soup.select('script,style,.headerlink,nav'):tag.decompose()
 for tag in soup.select('img[alt]'):tag.replace_with(tag['alt'])
 for sec in soup.select('section[id]'):
  head=sec.find(re.compile('^h[1-6]$'))
  if not head:continue
  title=' '.join(head.get_text().split())
  lines=[]
  for e in sec.select('p,pre,tr,dt,li,div.math'):
   if e.find_parent('section')!=sec or e.find_parent(['tr','pre','li','dt']):continue
   t=' | '.join(td.get_text().strip() for td in e.find_all(['th','td'])) if e.name=='tr' else e.get_text().strip()
   if e.name!='pre':t=' '.join(t.split())
   if t:lines.append(t)
  if not lines:continue
  text='\n'.join(lines)
  anchor=sec['id']; key=len(rows)
  rows.append([name,title,anchor,text,url+'#'+anchor])
  for i in range(0,len(text),850):
   block=text[i:i+1000]
   if len(block)<40 and i:break
   emb.append(title+' '+block[:620]);refs.append([key,i])
print(len(rows),len(emb))
Path('tmp/manual-text.json').write_text(json.dumps(emb,ensure_ascii=False),'utf8')
Path('tmp/manual-sections.json').write_text(json.dumps([rows,refs],ensure_ascii=False),'utf8')
