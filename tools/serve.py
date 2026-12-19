"""Local dev server: like `python3 -m http.server`, but tells the browser
never to cache, so edited ES modules are always fresh.
Usage: python3 tools/serve.py [port]   (default 9143)"""
import http.server, os, sys

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
port = int(sys.argv[1]) if len(sys.argv) > 1 else 9143
http.server.ThreadingHTTPServer(("127.0.0.1", port), NoCache).serve_forever()
