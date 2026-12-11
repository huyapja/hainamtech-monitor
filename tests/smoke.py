"""Browser smoke test against synthetic Netdata responses; no production access."""
import json, time, threading, os
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]/'dashboard'
now=int(time.time())
charts={k:{'id':k,'context':k,'title':k,'units':u,'family':'test','update_every':1,'last_entry':now,'dimensions':{l:{'name':l} for l in labels}} for k,u,labels in [('system.cpu','percentage',['idle','user','system']),('cpu.cpufreq','MHz',[f'cpu{i}' for i in range(32)]),('system.ram','MiB',['free','used','cached']),('system.load','load',['load1','load5','load15'])]}
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw): super().__init__(*a,directory=str(ROOT),**kw)
    def log_message(self,*a): pass
    def do_GET(self):
        u=urlparse(self.path); p=u.path
        if not p.startswith('/monitor-api/') and not p.startswith('/assets/monitor-data/'): return super().do_GET()
        d={}
        if p.endswith('/charts'):d={'charts':charts}
        elif p.endswith('/data'):
            k=parse_qs(u.query).get('chart',[''])[0]; labels=list(charts.get(k,{}).get('dimensions',{'value':{}})); vals=[90,8,2] if k=='system.cpu' else [800+i*10 for i in range(len(labels))];d={'labels':['time']+labels,'data':[[now-20,*vals],[now-10,*vals],[now,*vals]]}
        elif p.endswith('/alarms'):d={'alarms':{}}
        elif p.endswith('/docker.json'):d={'schema_version':1,'collection_ok':True,'generated_at':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'containers':[]}
        elif p.endswith('/security.json'):d={'schema_version':1,'collection_ok':True,'generated_at':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'scan_status':'UNKNOWN','timer_active':True}
        raw=json.dumps(d).encode();self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(raw)
server=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox']);page=browser.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    
    page.goto(f'http://127.0.0.1:{server.server_port}/');page.get_by_role('link',name='CPU & Bộ nhớ').click();page.locator('#an-cards .an-value').first.wait_for();page.wait_for_function("document.querySelector('.an-value').textContent.includes('10')");assert page.locator('#overview').is_hidden();page.locator('.an-card').first.get_by_role('button',name='Xem biểu đồ').click();page.locator('#an-detail canvas').wait_for();page.locator('#an-period').select_option('900');page.locator('#an-detail canvas').wait_for();page.get_by_role('link',name='Metrics Explorer',exact=True).click();page.locator('#v2-list button').first.wait_for();page.locator('#v2-query').fill('cpu.cpufreq');page.locator('#v2-list button').first.click();page.locator('#v2-legend input').first.wait_for();assert page.locator('#v2-legend input:checked').count()==4;page.locator('#v2-legend input').first.uncheck();assert page.locator('#v2-legend input:checked').count()==3;page.get_by_role('link',name='GPU & AI').click();page.locator('#an-cards .an-value').first.wait_for();page.wait_for_function("document.querySelector('.an-value').textContent.includes('Chưa có collector')");assert page.locator('#explorer').is_hidden();page.set_viewport_size({'width':390,'height':844});page.get_by_role('link',name='CPU & Bộ nhớ').click();page.wait_for_function("document.querySelector('.an-value').textContent.includes('10')");assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+2');page.get_by_role('button',name='◐ Giao diện').click();assert not errors,errors;browser.close()
server.shutdown();print('PASS: CPU aggregate, historical chart, period selection, raw dimension toggles, missing collector, navigation, mobile, theme; synthetic API only')
