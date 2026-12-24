"""Dev/preview server for the downhill game with bulletproof cache-busting.

Every request to / redirects to /game-<token>.html where <token> changes
whenever dist/index.html changes (size + mtime), so browsers/proxies can
never serve a stale build from cache. The document itself is also sent
with Cache-Control: no-store.

Run:  python3 serve.py     (port 4173)
"""
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
GAME_FILE = os.path.join(ROOT, "dist", "index.html")
PORT = 4173


def token() -> str:
    st = os.stat(GAME_FILE)
    return f"{st.st_size:x}-{st.st_mtime_ns:x}"


def no_cache(h: BaseHTTPRequestHandler):
    h.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
    h.send_header("Pragma", "no-cache")
    h.send_header("Expires", "0")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):  # quiet
        pass

    def _handle(self, head_only=False):
        path = self.path.split("?", 1)[0]
        try:
            tok = token()
        except FileNotFoundError:
            self.send_response(404)
            no_cache(self)
            self.end_headers()
            return
        if path in ("/", "/index.html", ""):
            self.send_response(302)
            no_cache(self)
            self.send_header("Location", f"/game-{tok}.html")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if path == f"/game-{tok}.html" or (path.startswith("/game-") and path.endswith(".html")):
            with open(GAME_FILE, "rb") as f:
                data = f.read()
            self.send_response(200)
            no_cache(self)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            if not head_only:
                self.wfile.write(data)
            return
        self.send_response(404)
        no_cache(self)
        self.end_headers()

    def do_GET(self):
        self._handle(False)

    def do_HEAD(self):
        self._handle(True)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
