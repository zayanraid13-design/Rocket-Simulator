#!/usr/bin/env python3
"""Optional FastAPI parity server for Rocket Simulator. The static site is the product."""
import argparse
import os
import socket
import sys
from pathlib import Path
from urllib.parse import unquote
from offline_server import read_headers

ROOT = Path(__file__).resolve().parent
HOST = "127.0.0.1"
MIME = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript",
    ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml",
    ".png": "image/png", ".ico": "image/x-icon", ".wasm": "application/wasm",
    ".txt": "text/plain; charset=utf-8",
}


def is_blocked_rel(rel):
    raw = rel
    for _ in range(3):
        decoded = unquote(raw).replace("\\", "/")
        if decoded == raw:
            break
        raw = decoded
    if "\x00" in raw:
        return True
    return any(part.startswith(".") for part in raw.split("/"))


def _probe_socket():
    probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    if os.name == "nt":
        exclusive = getattr(socket, "SO_EXCLUSIVEADDRUSE", None)
        if exclusive is not None:
            probe.setsockopt(socket.SOL_SOCKET, exclusive, 1)
    else:
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    return probe


def find_free_port(start=8000, host=HOST, tries=20):
    if start == 0:
        with _probe_socket() as probe:
            probe.bind((host, 0))
            return probe.getsockname()[1]
    upper = min(start + tries, 65536)
    for port in range(start, upper):
        with _probe_socket() as probe:
            try:
                probe.bind((host, port))
            except OSError:
                continue
            return port
    with _probe_socket() as probe:
        probe.bind((host, 0))
        return probe.getsockname()[1]


def create_app():
    from fastapi import FastAPI, HTTPException
    from fastapi.responses import FileResponse

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    schema_file = ROOT / "schema" / "parameters.json"
    not_found = ROOT / "404.html"
    locked = read_headers(ROOT)
    root = ROOT.resolve()

    @app.middleware("http")
    async def security_headers(request, call_next):
        response = await call_next(request)
        for name, value in locked.items():
            response.headers[name] = value
        return response

    def missing():
        if not_found.is_file():
            return FileResponse(not_found, status_code=404, media_type="text/html; charset=utf-8")
        raise HTTPException(status_code=404)

    @app.get("/api/health")
    def health():
        return {"status": "ok", "schema_version": 1, "abi_version": 1}

    @app.get("/api/schema")
    def schema():
        if not schema_file.is_file():
            raise HTTPException(status_code=404, detail="schema missing")
        return FileResponse(schema_file, media_type="application/json")

    @app.get("/{path:path}")
    def static_file(path: str):
        rel = path or "index.html"
        if is_blocked_rel(rel):
            return missing()
        target = (ROOT / rel).resolve()
        if target != root and root not in target.parents:
            return missing()
        if target.is_dir():
            target = target / "index.html"
        if not target.is_file() and target.suffix == "":
            candidate = target.with_suffix(".html")
            if candidate.is_file():
                target = candidate
        if not target.is_file():
            return missing()
        media = MIME.get(target.suffix.lower())
        if media:
            return FileResponse(target, media_type=media)
        return FileResponse(target)

    return app


def __getattr__(name):
    if name == "app":
        return create_app()
    raise AttributeError(name)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Optional FastAPI parity server for Rocket Simulator.")
    parser.add_argument("--port", type=int, default=8000, help="First port to try on 127.0.0.1.")
    parser.add_argument("--no-browser", action="store_true", help="Do not open the browser on start.")
    args = parser.parse_args(argv)
    if not 0 <= args.port <= 65535:
        print("Port must be between 0 and 65535.", file=sys.stderr)
        return 2
    try:
        import uvicorn
        app = create_app()
    except Exception:
        print("FastAPI and uvicorn are not installed. Run: pip install fastapi uvicorn", file=sys.stderr)
        return 1
    port = find_free_port(args.port, HOST)
    url = "http://%s:%d/" % (HOST, port)
    print("Rocket Simulator local URL: " + url, flush=True)
    if not args.no_browser and os.environ.get("NO_OPEN", "") != "1":
        try:
            import threading
            import webbrowser

            timer = threading.Timer(0.8, webbrowser.open, args=(url,))
            timer.daemon = True
            timer.start()
        except Exception:
            pass
    try:
        uvicorn.run(app, host=HOST, port=port, log_level="info")
    except KeyboardInterrupt:
        return 0
    except OSError as exc:
        print("Could not start the server: " + str(exc), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
