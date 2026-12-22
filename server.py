#!/usr/bin/env python3
"""
Local test server for Matts Files.
Serves the app over HTTP and fakes the webOS `luna` service API
so the UI can be exercised in a desktop browser.

Run: python3 server.py   →  http://localhost:8090
"""

import http.server
import socketserver
import os
import json
import subprocess
import sys
import threading

PORT = 8090
APP_DIR = os.path.dirname(os.path.abspath(__file__))
SERVICE_DIR = os.path.join(APP_DIR, 'service')

# Minimal fake service commands (run locally, NOT on the TV)
def fake_download(params):
    url = params.get('url')
    name = params.get('name') or (url.split('/')[-1] if url else 'download.ipk')
    dest = os.path.join('/tmp', 'mattsfiles_test')
    os.makedirs(dest, exist_ok=True)
    dest = os.path.join(dest, name)
    try:
        out = subprocess.run(
            ['curl', '-L', '-sS', '-o', dest, url],
            capture_output=True, text=True, timeout=60
        )
        ok = os.path.exists(dest)
        size = os.path.getsize(dest) if ok else 0
        return {'ok': ok, 'path': dest if ok else None, 'size': size,
                'output': out.stderr or out.stdout}
    except Exception as e:
        return {'ok': False, 'error': str(e)}

def fake_install(params):
    path = params.get('path')
    return {'ok': True, 'code': 0, 'output': f'(test) would install {path}'}

def fake_list(params):
    dir = params.get('path') or '/tmp'
    try:
        entries = []
        for name in os.listdir(dir):
            full = os.path.join(dir, name)
            entries.append({'name': name, 'dir': os.path.isdir(full),
                            'path': full})
        return {'ok': True, 'path': dir, 'entries': entries}
    except Exception as e:
        return {'ok': False, 'error': str(e)}

FAKE = {'download': fake_download, 'install': fake_install, 'list': fake_list}

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=APP_DIR, **kw)

    def log_message(self, fmt, *args):
        pass  # quiet

    # POST /service/<method>  → fake service call (browser testing)
    def do_POST(self):
        if self.path.startswith('/service/'):
            method = self.path.split('/')[-1]
            length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(length).decode('utf-8') if length else '{}'
            try:
                params = json.loads(body)
            except Exception:
                params = {}
            handler = FAKE.get(method)
            if handler:
                result = handler(params)
            else:
                result = {'ok': False, 'error': f'no fake for {method}'}
            data = json.dumps(result).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        self.send_error(404)

    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()

if __name__ == '__main__':
    # Inject a tiny `luna` shim into the served app.js so the desktop
    # browser talks to our fake service instead of the real webOS one.
    os.chdir(APP_DIR)
    print(f'Matts Files test server → http://localhost:{PORT}')
    with socketserver.TCPServer(('0.0.0.0', PORT), Handler) as httpd:
        httpd.allow_reuse_address = True
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
