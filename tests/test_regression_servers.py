#!/usr/bin/env python3
"""v1.1.1 regression: loopback servers block dotfiles and send locked headers."""
import http.client
import os
import queue
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PY = shutil.which("py") or shutil.which("python") or sys.executable
ENV = {**os.environ, "PYTHONUTF8": "1", "NO_OPEN": "1"}
RESULTS = []


def record(ok, name, detail):
    RESULTS.append("PASS" if ok else "FAIL")
    print(("PASS" if ok else "FAIL"), name, detail, flush=True)


def fetch(host, port, path):
    conn = http.client.HTTPConnection(host, port, timeout=10)
    try:
        conn.request("GET", path)
        resp = conn.getresponse()
        return resp.status, {k.lower(): v for k, v in resp.getheaders()}, resp.read()
    finally:
        conn.close()


def start(cmd, pattern):
    proc = subprocess.Popen(cmd, cwd=str(ROOT), env=ENV, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    lines = queue.Queue()

    def pump():
        for line in proc.stdout:
            lines.put(line)

    threading.Thread(target=pump, daemon=True).start()
    deadline = time.time() + 20
    port = None
    while time.time() < deadline and port is None:
        try:
            line = lines.get(timeout=0.4)
        except queue.Empty:
            if proc.poll() is not None:
                break
            continue
        m = re.search(pattern, line)
        if m:
            port = int(m.group(1))
    return proc, port


def stop(proc):
    if proc is None or proc.poll() is not None:
        return
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
    else:
        proc.terminate()
    try:
        proc.wait(timeout=5)
    except Exception:
        proc.kill()


def check_headers(status, headers, label):
    want = {
        "content-security-policy": "default-src 'self'",
        "x-frame-options": "DENY",
        "x-content-type-options": "nosniff",
        "referrer-policy": "strict-origin-when-cross-origin",
        "permissions-policy": "camera=(), microphone=(), geolocation=()",
        "cache-control": "no-store",
    }
    missing = []
    for name, prefix in want.items():
        value = headers.get(name, "")
        if not value or not value.startswith(prefix):
            missing.append(name + "=" + value[:20])
    record(status == 200 and not missing, label, "status=%s missing=%s" % (status, missing or "none"))


def test_offline_v4():
    proc, port = start([PY, "offline_server.py", "--port", "0", "--no-browser"],
                       r"http://127\.0\.0\.1:(\d+)/index\.html")
    try:
        if not port:
            record(False, "offline.start", "no home URL")
            return
        status, headers, body = fetch("127.0.0.1", port, "/")
        check_headers(status, headers, "offline.headers")
        record(status == 200 and b"Rocket Simulator" in body, "offline.index", "status=%s" % status)
        bad = []
        paths = ("/.git/config", "/.git/HEAD", "/%2e%67it/config", "/%252e%2567it/config",
                 "/%2egit/config", "/static/%2e%2e/.git/config", "/..%2f.git/config",
                 "/.env", "/static/../.git/config")
        for path in paths:
            st, _, bd = fetch("127.0.0.1", port, path)
            if st != 404 or b"repositoryformatversion" in bd or b"[core]" in bd:
                bad.append(path + ":" + str(st))
        record(not bad, "offline.dotfiles", "issues=%s" % (bad or "none"))
        st, headers, _ = fetch("127.0.0.1", port, "/static/wasm/rocket_sim_bg.wasm")
        record(st == 200 and "application/wasm" in headers.get("content-type", ""),
               "offline.wasm", "status=%s type=%s" % (st, headers.get("content-type", "")))
        st, headers, _ = fetch("127.0.0.1", port, "/playground")
        record(st == 200 and "text/html" in headers.get("content-type", ""),
               "offline.extensionless", "status=%s" % st)
        st, _, bd = fetch("127.0.0.1", port, "/nonexistent/deep/path")
        record(st == 404 and b"<html" in bd.lower(), "offline.404", "status=%s" % st)
    finally:
        stop(proc)


def test_offline_v6():
    probe = socket.socket(socket.AF_INET6, socket.SOCK_STREAM)
    try:
        probe.bind(("::1", 0))
    except OSError as exc:
        print("SKIP offline.ipv6 os_supports=false err=%s" % exc, flush=True)
        return
    finally:
        probe.close()
    proc, port = start([PY, "offline_server.py", "--bind", "::1", "--port", "0", "--no-browser"],
                       r"http://\[::1\]:(\d+)/index\.html")
    try:
        if not port:
            record(False, "offline.ipv6.start", "no IPv6 home URL")
            return
        st, headers, _ = fetch("::1", port, "/")
        record(st == 200 and "DENY" in headers.get("x-frame-options", ""), "offline.ipv6",
               "status=%s" % st)
    finally:
        stop(proc)


def test_reject_non_loopback():
    p = subprocess.run([PY, "offline_server.py", "--bind", "0.0.0.0", "--port", "0",
                        "--no-browser"], cwd=str(ROOT), env=ENV, capture_output=True,
                       text=True, timeout=10)
    record(p.returncode == 2, "offline.reject", "rc=%s" % p.returncode)


def test_web_app():
    sys.path.insert(0, str(ROOT))
    try:
        from fastapi.testclient import TestClient
        import web_app
    except Exception as exc:
        record(False, "web.import", str(exc)[:80])
        return
    try:
        client = TestClient(web_app.create_app())
        r = client.get("/")
        check_headers(r.status_code, {k.lower(): v for k, v in r.headers.items()}, "web.headers")
        bad = []
        paths = ("/.git/config", "/.git/HEAD", "/%2e%67it/config", "/static/%2e%2e/.git/config",
                 "/..%2f.git/config", "/.env", "/.git%5cconfig")
        for path in paths:
            resp = client.get(path)
            if resp.status_code != 404 or b"repositoryformatversion" in resp.content:
                bad.append(path + ":" + str(resp.status_code))
        record(not bad, "web.dotfiles", "issues=%s" % (bad or "none"))
        health = client.get("/api/health")
        data = health.json() if health.status_code == 200 else {}
        record(health.status_code == 200 and data.get("status") == "ok", "web.health",
               "status=%s" % health.status_code)
        resp = client.get("/static/wasm/rocket_sim_bg.wasm")
        record(resp.status_code == 200 and "application/wasm" in resp.headers.get("content-type", ""),
               "web.wasm", "status=%s" % resp.status_code)
        resp = client.get("/playground")
        record(resp.status_code == 200 and "text/html" in resp.headers.get("content-type", ""),
               "web.extensionless", "status=%s" % resp.status_code)
    except Exception as exc:
        record(False, "web.run", str(exc)[:120])


def main():
    test_offline_v4()
    test_offline_v6()
    test_reject_non_loopback()
    test_web_app()
    fails = RESULTS.count("FAIL")
    print("SUMMARY pass=%d fail=%d blocked=0" % (RESULTS.count("PASS"), fails), flush=True)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
