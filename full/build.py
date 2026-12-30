"""Build the full client and optionally regenerate E5 embeddings offline."""
import json, re, subprocess, sys
from pathlib import Path

root = Path(__file__).resolve().parent
out = root / 'output'
pdf = out / 'pdf'
pdf.mkdir(parents=True, exist_ok=True)
(out / 'data').mkdir(exist_ok=True)

def read(path):
    return json.loads(path.read_text('utf8'))

data = {p.stem: read(p) if p.suffix == '.json' else
        [json.loads(line) for line in p.read_text('utf8').splitlines()]
        for p in (root/'corpus').glob('*.json*')}
db = data['DB']
for key in ['bank','original','plus','atlas','books']:
    db[key] = data.pop(key)
for field,count in [('atlas',1422),('original',1000),('bank',195),('plus',252),('books',82)]:
    assert len(db[field]) == count, field
assert len(data['megaRows']) == 3200 and len(data['megaNotes']) == 977
db['p'] = ['\n'.join(r[k] for k in ('topic','summary','detail','tags')) for r in db['atlas']]
pages = out/'pages.json'
if pages.exists():
    db['p'] = read(pages)
    assert len(db['p']) == 1422 and all(isinstance(x,str) for x in db['p'])
manual = root/'tmp/manual-sections.json'
data['nvGuide'] = read(manual) if manual.exists() else [[],[]]
cann = out/'cann.json'
if cann.exists():
    data['CANN']['raw'] = read(cann)
html = (root/'exam.template.html').read_text('utf8')
html = re.sub(r'@@(\w+)@@',lambda m:json.dumps(data[m[1]],ensure_ascii=False).replace('<',r'\u003c'),html)
(pdf/'exam.html').write_text(html,'utf8')
print('Ready:',pdf/'exam.html')
if '--vectors' in sys.argv:
    import encoder
    encoder.model = encoder.E5()
    tools = json.loads(subprocess.check_output(['node','-e',
        "process.stdout.write(JSON.stringify(require('./tools/megabank/ink_cuda/current-tools').corpus))"],cwd=root))
    assert len(tools)==63
    banks = dict(slides=db['p'],notes=db['atlas'],bank=db['bank'],original=db['original'],
                 plus=db['plus'],books=db['books'],mega3000=data['megaRows'],reserve3000=data['megaNotes'],
                 inktools=tools,cann=data['CANN']['cards']+data['CANN']['raw'])
    if manual.exists():
        banks['nvidia13']=read(root/'tmp/manual-text.json')
    for name, rows in banks.items():
        path = out/(name+'-vectors.json')
        texts = [row if isinstance(row,str) else ' '.join(str(v) for v in row.values()) for row in rows]
        path.write_text(json.dumps(texts,ensure_ascii=False),'utf8')
        encoder.build(name,path)
