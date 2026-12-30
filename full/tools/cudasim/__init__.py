"""Bounded local EasyInfra interpreter adapter. Input is data only."""
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import threading

_HOME = Path(__file__).resolve().parent
_ENGINE = _HOME.parents[1] / 'tmp/easyinfra/src/lib/cudasim'
_SLOTS = threading.BoundedSemaphore(2)
_TIMEOUT = 4

def _error(message, kind='input'):
    return {'ok':False,'error':{'kind':kind,'message':message}}

def _number(x):
    return type(x) in (int,float) and -1e35 <= x <= 1e35

def _validate(p):
    if type(p) is not dict or set(p)-{'source','grid','block','scalars','buffers'}:
        return '仅接受 source、grid、block、scalars 和 buffers 字段'
    src = p.get('source')
    if type(src) is not str or not src.strip() or len(src)>12000 or '\0' in src:
        return '请提供非空 CUDA 核函数，最多 12000 个字符'
    if re.search(r'\b(__proto__|constructor|prototype)\b',src):
        return '源码含保留名称'
    for key in ('grid','block'):
        dim=p.get(key)
        if type(dim) is not list or not 1<=len(dim)<=3 or any(type(n) is not int or not 1<=n<=4096 for n in dim):
            return 'grid 和 block 均需提供 1 至 3 维正整数数组，每维最多 4096'
    if math.prod(p['block'])>1024 or math.prod(p['grid']+p['block'])>4096:
        return '每块最多 1024 线程，总计最多 4096 线程'
    s,b=p.get('scalars',{}),p.get('buffers',{})
    if type(s) is not dict or type(b) is not dict or len(s)+len(b)>32 or s.keys() & b.keys():
        return '标量和缓冲区须用不同名的 JSON 对象表示，参数总数不超过 32'
    for k in (*s,*b):
        if type(k) is not str or not re.fullmatch(r'[A-Za-z_]\w{0,63}',k,re.ASCII) or k in ('__proto__','constructor','prototype'):
            return '参数名称无效'
    if not all(map(_number,s.values())):
        return '标量必须是绝对值不超过 1e35 的有限数字'
    total=0
    for v in b.values():
        size=len(v) if type(v) is list else v
        if type(size) is not int or not 1<=size<=16384-total:
            return '缓冲区需为正整数长度或非空数字数组，合计最多 16384 项'
        if type(v) is list and not all(map(_number,v)):
            return '数组元素必须是绝对值不超过 1e35 的有限数字'
        total+=size

def _command():
    node=shutil.which('node')
    if not node or not (_ENGINE/'index.ts').is_file():
        raise FileNotFoundError()
    return [node,'--permission',f'--allow-fs-read={_HOME}',f'--allow-fs-read={_ENGINE}',
            '--disable-proto=throw','--disallow-code-generation-from-strings',
            '--max-old-space-size=96','--max-semi-space-size=4',str(_HOME/'worker.mjs')]

def simulate(payload:dict)->dict:
    """Return an EasyInfra outcome or a structured validation/timeout error."""
    problem=_validate(payload)
    if problem:
        return _error(problem)
    data=json.dumps({'scalars':{},'buffers':{},**payload},allow_nan=False).encode()
    if len(data)>512*1024:
        return _error('请求编码后超过 512 KiB')
    if not _SLOTS.acquire(blocking=False):
        return _error('模拟器忙，请稍后重试','busy')
    try:
        result=subprocess.run(_command(),input=data,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,
            timeout=_TIMEOUT,cwd=_HOME,env={k:os.environ[k] for k in ('SystemRoot','WINDIR','PATH') if k in os.environ},
            creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        if result.returncode or len(result.stdout)>1024*1024:
            return _error('解释器异常终止，请检查 Node 24、依赖和资源上限','engine')
        return json.loads(result.stdout)
    except subprocess.TimeoutExpired:
        return _error('模拟超过 4 秒，已终止','timeout')
    except (OSError,ValueError):
        return _error('请确认本地已安装 Node 24 且 tmp/easyinfra 下的解释器可用','engine')
    finally:
        _SLOTS.release()
