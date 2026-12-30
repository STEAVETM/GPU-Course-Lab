"""Photo processing stays in the local Windows process."""
import sys,io,threading,json
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'output/runtime/ocr'))
import cv2 as cv
import numpy as np
from PIL import Image
cv.setNumThreads(2)
lock=threading.Lock()
engine=None

def detect(im):
    h,w=im.shape[:2]
    k=min(1,1100/max(w,h))
    gray=cv.cvtColor(cv.resize(im,None,fx=k,fy=k),cv.COLOR_BGR2GRAY)
    gray=cv.GaussianBlur(gray,(5,5),0)
    best=None;area=0
    for mask in [cv.Canny(gray,35,110),cv.threshold(gray,0,255,cv.THRESH_BINARY+cv.THRESH_OTSU)[1]]:
        for contour in cv.findContours(cv.morphologyEx(mask,cv.MORPH_CLOSE,np.ones((5,5),np.uint8)),cv.RETR_LIST,cv.CHAIN_APPROX_SIMPLE)[0]:
            if cv.contourArea(contour)<gray.size*.12:continue
            poly=cv.approxPolyDP(contour,.025*cv.arcLength(contour,True),True)
            a=cv.contourArea(poly)
            if len(poly)!=4 or not cv.isContourConvex(poly) or a<=area or a>gray.size*.985:continue
            pts=poly[:,0].astype('float32')
            if cv.contourArea(poly,oriented=True)<0:pts=pts[::-1]
            pts=np.roll(pts,-int(np.argmin(pts.sum(axis=1))),axis=0)
            best=np.clip(pts/[gray.shape[1]-1,gray.shape[0]-1],0,1).tolist()
            area=a
    return dict(points=best)

def warp(im,coords):
    p=np.array(coords,dtype=np.float32)
    if p.shape!=(4,2) or not np.isfinite(p).all() or p.min()<0 or p.max()>1:raise ValueError('角点超出范围')
    p*=np.array([im.shape[1]-1,im.shape[0]-1])
    if not cv.isContourConvex(p) or cv.contourArea(p,oriented=True)<100:raise ValueError('请按左上、右上、右下、左下顺序放置四个角点')
    a,b,c,d=np.linalg.norm(p-np.roll(p,-1,axis=0),axis=1)
    w,h=round(max(a,c))+1,round(max(b,d))+1
    if min(w,h)<24 or w*h>14000000:raise ValueError('请调整裁剪范围')
    m=cv.getPerspectiveTransform(p,np.float32([[0,0],[w-1,0],[w-1,h-1],[0,h-1]]))
    return cv.warpPerspective(im,m,(w,h),flags=cv.INTER_CUBIC,borderMode=cv.BORDER_REPLICATE)

def recognize(im):
    global engine
    if engine is None:
        from rapidocr_onnxruntime import RapidOCR
        engine=RapidOCR(intra_op_num_threads=3,inter_op_num_threads=1,det_limit_side_len=1536,det_limit_type='max',text_score=.35)
    rows,_=engine(im)
    items=[]
    for box,text,score in rows or []:
        a=np.array(box)
        items.append(dict(text=text,score=round(float(score),3),x=int(a[:,0].min()),y=int(a[:,1].min()),w=int(np.ptp(a[:,0])),h=int(np.ptp(a[:,1]))))
    lines=[]
    for r in sorted(items,key=lambda r:r['y']+r['h']/2):
        if lines:
            prev=lines[-1][0]
            if abs(prev['y']+prev['h']/2-r['y']-r['h']/2)<.48*max(prev['h'],r['h']):
                lines[-1].append(r);continue
        lines.append([r])
    out=[]
    for row in lines:
        row.sort(key=lambda v:v['x'])
        out.append(dict(text='  '.join(v['text'] for v in row),score=min(v['score'] for v in row),boxes=row))
    return dict(lines=out)

def handle(server,n):
    if not 0<n<=24000000:return server.send(dict(error='图片过大，请缩小后重试'),413)
    if not lock.acquire(False):return server.send(dict(error='正在处理上一张图片，请稍后重试'),409)
    try:
        buf=server.rfile.read(n)
        with Image.open(io.BytesIO(buf),formats=['PNG','JPEG']) as image:
            if max(image.size)>5000 or image.width*image.height>14000000:raise ValueError('图片尺寸过大')
            im=cv.cvtColor(np.asarray(image.convert('RGB')),cv.COLOR_RGB2BGR)
        if server.path=='/ocr/detect':result=detect(im)
        elif server.path=='/ocr/warp':
            crop=warp(im,json.loads(server.headers['X-Corners']))
            return server.send(cv.imencode('.png',crop,[cv.IMWRITE_PNG_COMPRESSION,2])[1].tobytes(),typ='image/png')
        else:result=recognize(im)
        return server.send(result)
    except Exception as e:return server.send(dict(error=str(e)[:240]),422)
    finally:lock.release()
