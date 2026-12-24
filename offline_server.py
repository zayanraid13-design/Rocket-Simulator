#!/usr/bin/env python3
"""Local loopback server for Rocket Simulator. Stdlib only."""
import argparse, os, socket, sys, webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit
ROOT = Path(__file__).resolve().parent
MIME = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript",
    ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml",
    ".png": "image/png", ".ico": "image/x-icon", ".wasm": "application/wasm",
    ".txt": "text/plain; charset=utf-8",
}
DEFAULTS = {
    "Content-Security-Policy": (
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; "
        "object-src 'none'; base-uri 'self'; form-action 'self'"
    ),
    "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}
def read_headers(root):
    headers = {}
    try:
        lines = (root / "_headers").read_text(encoding="utf-8").splitlines()
    except OSError:
        lines = []
    for raw in lines:
        if raw.startswith((" ", "\t")) and ":" in raw:
            name, value = raw.strip().split(":", 1)
            headers[name.strip()] = value.strip()
    for name, value in DEFAULTS.items():
        headers.setdefault(name, value)
    headers["Cache-Control"] = "no-store"
    return headers
def is_blocked_path(path):
    raw = path
    for _ in range(3):
        decoded = unquote(raw).replace("\\", "/")
        if decoded == raw:
            break
        raw = decoded
    if "\x00" in raw:
        return True
    return any(part.startswith(".") for part in raw.split("/"))
class Server(ThreadingHTTPServer):
    allow_reuse_address = os.name != "nt"
    daemon_threads = True
class Server6(Server):
    address_family = socket.AF_INET6
class Handler(SimpleHTTPRequestHandler):
    security_headers = {}
    def guess_type(self, path):
        return MIME.get(os.path.splitext(path)[1].lower()) or super().guess_type(path)
    def resolve_path(self):
        raw = unquote(urlsplit(self.path).path)
        if is_blocked_path(raw):
            return None
        if raw in ("", "/"):
            return "/index.html"
        root = ROOT.resolve()
        rel = raw.lstrip("/")
        candidate = (root / rel).resolve()
        if candidate != root and root not in candidate.parents:
            return None
        if candidate.is_dir():
            return raw.rstrip("/") + "/index.html"
        if candidate.suffix == "" and (root / (rel.rstrip("/") + ".html")).is_file():
            return raw.rstrip("/") + ".html"
        return raw
    def send_head(self):
        resolved = self.resolve_path()
        if resolved is None:
            self.send_error(404)
            return None
        self.path = resolved
        return super().send_head()
    def send_error(self, code, message=None, explain=None):
        page = ROOT / "404.html"
        if code == 404 and page.is_file() and not getattr(self, "_in404", False):
            self._in404 = True
            try:
                body = page.read_bytes()
                self.send_response(404)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                if self.command != "HEAD":
                    self.wfile.write(body)
                return
            except OSError:
                pass
            finally:
                self._in404 = False
        super().send_error(code, message, explain)
    def end_headers(self):
        for name, value in self.security_headers.items():
            self.send_header(name, value)
        super().end_headers()
    def log_message(self, fmt, *args):
        return
def main(argv=None):
    parser = argparse.ArgumentParser(description="Local loopback server for Rocket Simulator.")
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args(argv)
    bind = "127.0.0.1" if args.bind == "localhost" else args.bind
    if bind not in ("127.0.0.1", "::1"):
        print("Refusing to bind to a non-loopback address. Use 127.0.0.1 or ::1.", file=sys.stderr)
        return 2
    if not 0 <= args.port <= 65535:
        print("Port must be between 0 and 65535.", file=sys.stderr)
        return 2
    Handler.security_headers = read_headers(ROOT)
    server_cls = Server6 if ":" in bind else Server
    try:
        server = server_cls((bind, args.port), partial(Handler, directory=str(ROOT)))
    except OSError as exc:
        print("Could not bind %s:%s: %s" % (bind, args.port, exc), file=sys.stderr)
        return 1
    host = "[%s]" % bind if ":" in bind else bind
    home = "http://%s:%d/index.html" % (host, server.server_address[1])
    print("Rocket Simulator home: " + home, flush=True)
    print("Keep this window open. Press Ctrl+C to stop the server.", flush=True)
    if not args.no_browser:
        try:
            webbrowser.open(home)
        except Exception:
            pass
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.", flush=True)
    finally:
        server.server_close()
    return 0
if __name__ == "__main__":
    sys.exit(main())
