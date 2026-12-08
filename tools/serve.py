#!/usr/bin/env python3
"""체험판 로컬 서버.

실행:  python3 tools/serve.py            →  이 컴퓨터에서만  http://localhost:5173
       python3 tools/serve.py 5173 --lan →  같은 와이파이의 휴대폰에서도 접속 가능
"""
import functools
import http.server
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
PORT = int(ARGS[0]) if ARGS else 5173
LAN = "--lan" in sys.argv


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        # 고친 파일이 바로 보이도록 캐시를 끈다
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


Handler.extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                          ".js": "text/javascript", ".json": "application/json"}

if __name__ == "__main__":
    handler = functools.partial(Handler, directory=ROOT)
    with http.server.ThreadingHTTPServer(("0.0.0.0" if LAN else "127.0.0.1", PORT), handler) as httpd:
        print(f"창동 거리 메타버스 체험판: http://localhost:{PORT}", flush=True)
        if LAN:
            print("같은 와이파이의 휴대폰에서는 http://<이 컴퓨터의 IP 주소>:%d 로 접속하세요" % PORT, flush=True)
        httpd.serve_forever()
