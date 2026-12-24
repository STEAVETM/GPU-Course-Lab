import argparse
import json
from http.server import HTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from .core import Session, Library, Mock, Tools

class Handler(BaseHTTPRequestHandler):
    def send(self, content, mime='application/json', status=200):
        self.send_response(status)
        self.send_header('Content-Type', mime + '; charset=utf-8')
        self.send_header('Content-Length', str(len(content)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        if self.path != '/':
            return self.send_error(404)
        self.send(Path(__file__).with_name('index.html').read_bytes(), 'text/html')

    def do_POST(self):
        if self.path != '/ask':
            return self.send_error(404)
        if self.headers.get_content_type() != 'application/json':
            return self.send_error(415)
        try:
            size=int(self.headers.get('Content-Length','0'))
            if not 0 < size <= 100000:
                return self.send_error(413)
            payload=json.loads(self.rfile.read(size))
            if not isinstance(payload,dict) or set(payload) != {'question'} or not isinstance(payload['question'],str):
                raise ValueError('仅接受问题文本。')
            result=self.server.session.ask(payload['question'])
            self.send(json.dumps(result,ensure_ascii=False).encode())
        except ValueError:
            self.send('{"error":"请检查问题长度与格式。"}'.encode(),status=400)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8765)
    parser.add_argument('--db',type=Path,default=Path('.local/library.sqlite'))
    parser.add_argument('--ask')
    args=parser.parse_args()
    lib=Library(args.db)
    session=Session(Mock(),lib,Tools())
    try:
        if args.ask:
            print(json.dumps(session.ask(args.ask),ensure_ascii=False,indent=2))
            return
        with HTTPServer(('127.0.0.1',args.port),Handler) as server:
            server.session=session
            print(f'http://127.0.0.1:{server.server_port}/',flush=True)
            server.serve_forever()
    finally:
        lib.db.close()

if __name__=='__main__':
    main()
