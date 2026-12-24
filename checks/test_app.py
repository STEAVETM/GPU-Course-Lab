from pathlib import Path
from tempfile import TemporaryDirectory
import json
import unittest
from app.core import Session,Library,Mock,Tools

class RecordModel:
    def generate(self,prompt):
        self.received=prompt
        return 'ok'

class Harness(unittest.TestCase):
    def test_fresh_database(self):
        with TemporaryDirectory() as tmp:
            lib=Library(Path(tmp)/'empty.sqlite')
            try:
                model=RecordModel()
                s=Session(model,lib,Tools())
                result=s.ask('线程块')
                self.assertEqual(result['count'],0)
                self.assertEqual(model.received,'请解答下列问题。\n问题\n线程块')
                self.assertEqual(result['reply'],'ok')
                self.assertTrue(Session(Mock(),lib,Tools()).ask('例题')['reply'])
                for file in Path('testsuites').glob('*/paper.jsonl'):
                    for line in file.read_text(encoding='utf8').splitlines():
                        r=json.loads(line)
                        text='\n'.join([r['question'],*r['options']]).strip()
                        self.assertEqual(s.ask(text)['prompt'],'请解答下列问题。\n问题\n'+text)
            finally:
                lib.db.close()

class Web(unittest.TestCase):
    def test_home_and_question(self):
        import threading
        from urllib.request import Request,build_opener,ProxyHandler
        from urllib.error import HTTPError
        from app.__main__ import Handler,HTTPServer
        with TemporaryDirectory() as tmp, HTTPServer(('127.0.0.1',0), Handler) as server:
            def serve():
                lib=Library(Path(tmp)/'app.sqlite')
                server.session=Session(Mock(),lib,Tools())
                try:
                    server.serve_forever(poll_interval=.02)
                finally:
                    lib.db.close()
            thread=threading.Thread(target=serve,daemon=True)
            thread.start()
            try:
                client=build_opener(ProxyHandler({}))
                home=f'http://127.0.0.1:{server.server_port}/'
                self.assertIn('GPU COURSE LAB',client.open(home,timeout=5).read().decode())
                def ask(body):
                    req=Request(home+'ask',json.dumps(body).encode(),{'Content-Type':'application/json'})
                    return json.load(client.open(req,timeout=5))
                r=ask(dict(question='什么是共享内存？'))
                self.assertEqual(r['count'],0)
                self.assertIn('模拟后端',r['reply'])
                with self.assertRaises(HTTPError) as err:
                    ask(dict(question='问题',answer='答案'))
                self.assertEqual(err.exception.code,400)
                with self.assertRaises(HTTPError) as err:
                    client.open(home+'testsuites/hard/paper.jsonl',timeout=5)
                self.assertEqual(err.exception.code,404)
            finally:
                server.shutdown()
                thread.join(3)
