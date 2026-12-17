import importlib.util
import json
import pathlib
import socket
import tempfile
import threading
import unittest
from unittest.mock import patch

ROOT = pathlib.Path(__file__).resolve().parents[1]
def load(name, path):
    spec = importlib.util.spec_from_file_location(name, ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module
api = load('admin_api', 'backend/monitor_admin.py')
collector = load('collector', 'scripts/docker-storage-v3.py')

class ManagementTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        api.HISTORY = []
        api.STATE = pathlib.Path(self.tmp.name) / 'history.json'
        self.sock = str(pathlib.Path(self.tmp.name) / 'sock')
        self.server = api.Server(self.sock, api.Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
    def tearDown(self):
        self.server.shutdown(); self.server.server_close(); self.thread.join(); self.tmp.cleanup()
    def req(self, method, path, headers=None):
        with socket.socket(socket.AF_UNIX) as s:
            s.connect(self.sock)
            request = f'{method} {path} HTTP/1.0\r\nHost: localhost\r\n'
            for k,v in (headers or {}).items(): request += f'{k}: {v}\r\n'
            s.sendall((request+'\r\n').encode())
            with s.makefile('rb') as f: response=f.read()
        return int(response.split(b' ')[1]), json.loads(response.split(b'\r\n\r\n',1)[1])
    def test_auth_and_origin(self):
        self.assertEqual(self.req('GET','/monitor-admin/status')[0],403)
        self.assertEqual(self.req('POST','/monitor-admin/apply',{'X-HNT-Admin':'admin'})[0],403)
        self.assertEqual(self.req('POST','/monitor-admin/apply',{'X-HNT-Admin':'admin','Origin':'https://evil.example','X-HNT-Action':'1'})[0],403)
        self.assertEqual(self.req('GET','/monitor-admin/status',{'X-HNT-Admin':'admin'})[0],200)
    def test_fixed_modes_and_concurrent(self):
        h={'X-HNT-Admin':'admin','Origin':api.ORIGIN,'X-HNT-Action':'1'}
        self.assertEqual(self.req('POST','/monitor-admin/apply?cmd=prune',h)[0],404)
        with patch.object(api,'execute',lambda job: None):
            self.assertEqual(self.req('POST','/monitor-admin/check',h)[0],202)
            self.assertEqual(api.HISTORY[0]['mode'],'--check')
            self.assertEqual(self.req('POST','/monitor-admin/apply',h)[0],409)
    def test_skip_not_success(self):
        job={'id':'fake','user':'admin','mode':'--apply','status':'running'}
        def fake_run(args,**kw):
            self.assertEqual(args,['/usr/bin/sudo','-n',api.CLEANUP,'--apply'])
            kw['stdout'].write(b'SKIP: active build\n')
            return type('R',(),{'returncode':0})()
        with patch.object(api.subprocess,'run',fake_run): api.execute(job)
        self.assertEqual(job['status'],'skipped')
    def test_storage_total(self):
        row={'Type':'Images','TotalCount':'30','Active':'17','Size':'47.54GB','Reclaimable':'8.61GB (18%)'}
        with patch.object(collector,'run',side_effect=[json.dumps(row),'tomorrow','']):
            data=collector.collect()
        self.assertTrue(data['collection_ok'])
        self.assertEqual(data['rows'][0]['Total'],'30')

if __name__=='__main__': unittest.main()
