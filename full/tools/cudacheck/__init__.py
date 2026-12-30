"""Windows x64 offline CUDA checker. No linking, loading a kernel or executing sample code."""
import ctypes as ct
import functools
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import threading

ROOT = Path(__file__).resolve().parent
RTC = ROOT / 'nvrtc' / 'nvrtc64_120_0.dll'
MAX_BYTES = 32768
_GATE = threading.BoundedSemaphore(1)
_HEADERS = {'cuda.h', 'cuda_runtime.h', 'cuda_runtime_api.h', 'device_launch_parameters.h',
            'stdio.h', 'stdlib.h', 'math.h', 'stdint.h', 'stddef.h', 'assert.h',
            'iostream', 'vector', 'algorithm', 'cstdio', 'cstdlib', 'cmath', 'cstring',
            'limits', 'cuda_fp16.h', 'cuda_bf16.h', 'cooperative_groups.h'}
_INCLUDE = re.compile(r'\s*#\s*include\s*<([a-z0-9_.]+)>\s*(?://[^#]*)?')
_OTHER = re.compile(r'\s*#\s*(?:pragma\s+unroll(?:\s+\d+)?|define\s+[A-Za-z_]\w*\s+[-+0-9.xXa-fA-FuUlL()*/ ]+)\s*(?://[^#]*)?')


@functools.lru_cache(maxsize=1)
def _nvcc():
    if os.name != 'nt':
        return None
    tool = ROOT / '.local/cuda/bin/nvcc.exe'
    if not tool.is_file():
        tool = shutil.which('nvcc.exe')
    if not tool:
        return None
    cl = shutil.which('cl.exe')
    if not cl:
        vs = Path(os.environ.get('ProgramFiles(x86)', '')) / 'Microsoft Visual Studio/Installer/vswhere.exe'
        if vs.is_file():
            try:
                path = subprocess.check_output([str(vs), '-latest', '-products', '*', '-requires',
                    'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath',
                    '-utf8'], timeout=3, creationflags=subprocess.CREATE_NO_WINDOW).decode().strip()
                if path:
                    cl = max(Path(path).glob('VC/Tools/MSVC/*/bin/Hostx64/x64/cl.exe'), default=None)
            except (OSError, subprocess.SubprocessError, UnicodeError):
                pass
    if cl:
        return str(tool), str(Path(cl).parent)


def compiler_name():
    if _nvcc():
        return 'nvcc'
    if os.name == 'nt' and RTC.is_file() and (RTC.parent / 'nvrtc-builtins64_126.dll').is_file():
        return 'NVRTC'
    return ''


def available():
    return bool(compiler_name())


def _validate(source, compiler):
    if not isinstance(source, str) or not source.strip():
        raise ValueError('需要非空 CUDA 源码。')
    if len(source) > MAX_BYTES or len(source.encode()) > MAX_BYTES:
        raise ValueError('源码超过 32 KiB。')
    source = source.replace('\r\n', '\n').replace('\r', '\n')
    if re.search(r'[\x00-\x08\x0b-\x1f\x7f]|%:|\?\?|\\[ \t]*\n|__has_|_Pragma|__pragma|\bimport\b', source, re.I):
        raise ValueError('不支持续行、替代预处理符号或文件探测。')
    lines = source.split('\n')
    for i, line in enumerate(lines):
        if '#' not in line:
            continue
        inc = _INCLUDE.fullmatch(line)
        if inc and inc[1] in _HEADERS:
            if compiler == 'NVRTC':
                if inc[1] not in {'cuda.h', 'cuda_runtime.h', 'cuda_runtime_api.h', 'device_launch_parameters.h', 'math.h', 'stdio.h'}:
                    raise ValueError('NVRTC 仅支持自包含设备代码，请去掉外部头文件。')
                lines[i] = ''  # NVRTC predeclares built-in device functions and types.
        elif not _OTHER.fullmatch(line):
            raise ValueError(f'第 {i+1} 行预处理指令受限。仅允许标准白名单头、数值宏及 pragma unroll。')
    return '\n'.join(lines)


def _limit_job():
    # A private non-inherited handle ensures killing this worker also ends its children.
    k = ct.WinDLL('kernel32', use_last_error=True)
    k.CreateJobObjectW.restype = ct.c_void_p
    job = ct.c_void_p(k.CreateJobObjectW(None, None))
    class Basic(ct.Structure):
        _fields_ = [('times', ct.c_longlong * 2), ('flags', ct.c_uint32),
                    ('working_sets', ct.c_size_t * 2), ('count', ct.c_uint32),
                    ('affinity', ct.c_size_t), ('priority', ct.c_uint32), ('schedule', ct.c_uint32)]
    class Extended(ct.Structure):
        _fields_ = [('basic', Basic), ('io', ct.c_uint64 * 6), ('process_memory', ct.c_size_t),
                    ('job_memory', ct.c_size_t), ('peak', ct.c_size_t * 2)]
    limits = Extended()
    limits.basic.flags = 0x2000 | 0x200  # kill on close, job committed memory limit
    limits.job_memory = 1024 ** 3
    if not job or not k.SetInformationJobObject(job, 9, ct.byref(limits), ct.sizeof(limits)) or not k.AssignProcessToJobObject(job, ct.c_void_p(-1)):
        raise ct.WinError(ct.get_last_error())


def _rtc(source):
    with os.add_dll_directory(str(RTC.parent)):
        builtins = ct.CDLL(str(RTC.parent / 'nvrtc-builtins64_126.dll'))
        lib = ct.CDLL(str(RTC))
        program = ct.c_void_p()
        code = lib.nvrtcCreateProgram(ct.byref(program), source.encode(), b'sample.cu', 0, None, None)
        if code:
            raise RuntimeError(f'nvrtcCreateProgram {code}')
        try:
            opts = (ct.c_char_p * 2)(b'--std=c++17', b'--gpu-architecture=compute_80')
            code = lib.nvrtcCompileProgram(program, len(opts), opts)
            size = ct.c_size_t()
            if lib.nvrtcGetProgramLogSize(program, ct.byref(size)) or size.value > 2**22:
                raise RuntimeError('NVRTC log unavailable or too large')
            log = ct.create_string_buffer(size.value)
            if lib.nvrtcGetProgramLog(program, log):
                raise RuntimeError('NVRTC log unavailable')
            status = {0:'ok', 6:'error'}.get(code, 'internal_error')
            return status, log.value.decode('utf8', 'replace') or (f'NVRTC {code}' if code else '')
        finally:
            lib.nvrtcDestroyProgram(ct.byref(program))


def _compile(source, compiler):
    _limit_job()
    if compiler == 'NVRTC':
        return _rtc(source)
    nvcc, cldir = _nvcc()
    Path('sample.cu').write_text(source, encoding='utf-8-sig')
    command = [nvcc, '-ccbin', cldir, '-std=c++17', '-arch=sm_80', '-Xcompiler=/utf-8',
               '-c', 'sample.cu', '-o', 'sample.obj']
    proc = subprocess.run(command, input=b'', capture_output=True)
    code = proc.returncode
    data = proc.stderr[:16384] + proc.stdout[:16384]
    try:
        msg = data.decode('utf8')
    except UnicodeError:
        msg = data.decode('mbcs', 'replace')
    msg = re.sub(r'(?m)^(?:sample\.cu|tmpxft_\w+-\d+_sample\.cudafe\d+\.cpp)\s*$', '', msg).strip()
    if code and (not msg or 'nvcc fatal' in msg or 'died with status' in msg):
        return 'internal_error', msg or f'nvcc exit {code}'
    return ('error' if code else 'ok'), msg


def check_cuda(source: str, timeout: float = 15):
    compiler = compiler_name()
    def result(status, msg):
        return dict(ok=status == 'ok', status=status, compiler=compiler, diagnostics=msg.strip()[:4096])
    try:
        source = _validate(source, compiler)
    except ValueError as exc:
        return result('rejected', str(exc))
    if not compiler:
        return result('unavailable', '未找到 CUDA 编译器。')
    if not _GATE.acquire(timeout=1):
        return result('timeout', '编译器正忙。')
    try:
        with tempfile.TemporaryDirectory(prefix='cuda_', ignore_cleanup_errors=True) as tmp:
            env = {k:v for k,v in os.environ.items() if k.upper() not in
                   {'CL','_CL_','NVCC_PREPEND_FLAGS','NVCC_APPEND_FLAGS','LINK','_LINK_'}}
            env.update(TEMP=tmp, TMP=tmp)
            p = subprocess.run([sys.executable, '-I', '-B', str(Path(__file__).resolve()), compiler],
                               cwd=tmp, env=env, input=source.encode(), capture_output=True,
                               timeout=max(0.05, min(float(timeout), 30)), creationflags=subprocess.CREATE_NO_WINDOW)
            if p.returncode:
                return result('internal_error', f'编译进程退出 {p.returncode}')
            return result(*json.loads(p.stdout))
    except subprocess.TimeoutExpired:
        return result('timeout', '编译超时。')
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        return result('internal_error', str(exc))
    finally:
        _GATE.release()


if __name__ == '__main__':
    try:
        mode = sys.argv[1]
        source = _validate(sys.stdin.buffer.read(MAX_BYTES+1).decode(), mode)
        status, msg = _compile(source, mode)
    except Exception as exc:
        status, msg = 'internal_error', str(exc)
    print(json.dumps([status, msg[:4096]], ensure_ascii=True))
