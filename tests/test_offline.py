#!/usr/bin/env python3
"""Deterministic offline ZIP and loopback server checks for Rocket Simulator Slice 4C."""
import hashlib
import json
import os
import queue
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PY = shutil.which("py") or shutil.which("python") or sys.executable
ENV = {**os.environ, "PYTHONUTF8": "1"}
ZIP_NAME = "RocketSim-Offline.zip"
CHECKSUM = "RocketSim-Offline.zip.sha256"
PREFIX = "RocketSim-Offline/"
ZIP_DATE = (2026, 12, 22, 0, 0, 0)
REQUIRED = {
    "index.html", "playground.html", "missions.html", "rocketry-guide.html",
    "orbital-guide.html", "questions.html", "download.html", "privacy.html",
    "terms.html", "404.html", "schema/parameters.json", "static/wasm/rocket_sim_bg.wasm",
    "static/wasm/rocket_sim.js", "static/js/locales/en.js", "static/js/locales/ur.js",
    "offline_server.py", "Start_RocketSim_Offline.bat", "Start_RocketSim_Offline.sh",
    "LICENSE", "THIRD_PARTY_NOTICES.md", "README.md",
}
RESULTS = []


def record(ok, name, detail):
    status = "PASS" if ok else "FAIL"
    RESULTS.append(status)
    print(f"{status} {name} {detail}", flush=True)


def build(out_dir):
    return subprocess.run(
        [PY, "build_offline.py", "--out-dir", str(out_dir)], cwd=str(ROOT), env=ENV,
        capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=180,
    )


def check_build(tmp):
    out1 = Path(tmp) / "a"
    out2 = Path(tmp) / "b"
    p1 = build(out1)
    p2 = build(out2)
    if p1.returncode != 0 or p2.returncode != 0:
        record(False, "zip.build", f"rc1={p1.returncode} rc2={p2.returncode} err={(p1.stderr or p2.stderr)[-200:]}")
        return
    z1 = out1 / ZIP_NAME
    z2 = out2 / ZIP_NAME
    if not z1.is_file() or not z2.is_file():
        record(False, "zip.files", "zip missing")
        return
    b1, b2 = z1.read_bytes(), z2.read_bytes()
    h1 = hashlib.sha256(b1).hexdigest()
    record(b1 == b2 and h1 == hashlib.sha256(b2).hexdigest(), "zip.reproducible", f"sha256={h1[:16]}... bytes={len(b1)}")
    c1 = out1 / CHECKSUM
    c2 = out1 / "static" / CHECKSUM
    c3 = out2 / CHECKSUM
    c4 = out2 / "static" / CHECKSUM
    texts = [p.read_text(encoding="utf-8") if p.is_file() else None for p in (c1, c2, c3, c4)]
    want = h1 + "\n"
    ok_c = all(t == want for t in texts) and re.fullmatch(r"[0-9a-f]{64}\n", want) is not None
    record(ok_c, "zip.checksums", f"dual_equal={len(set(texts)) == 1 and texts[0] == want}")
    with zipfile.ZipFile(z1) as zf:
        infos = zf.infolist()
        rels = []
        bad = []
        for info in infos:
            rel = info.filename
            if info.is_dir() or not rel.startswith(PREFIX):
                bad.append("entry:" + rel)
                continue
            r = rel[len(PREFIX):]
            rels.append(r)
            if info.date_time != ZIP_DATE:
                bad.append("date:" + r)
            if info.compress_type != zipfile.ZIP_DEFLATED:
                bad.append("method:" + r)
            if info.extra != b"" or info.comment != b"":
                bad.append("meta:" + r)
            if info.create_system != 3:
                bad.append("system:" + r)
            want_attr = (0o755 << 16) if r == "Start_RocketSim_Offline.sh" else (0o644 << 16)
            if info.external_attr != want_attr:
                bad.append("mode:" + r)
            segs = r.split("/")
            if r.endswith((".zip", ".sha256")) or any(s in {"rust-engine", "tests", ".git", "graph"} or s.startswith("graphify-out") for s in segs):
                bad.append("allow:" + r)
        record(not bad, "zip.entries", f"count={len(rels)} issues={bad[:6] or 'none'}")
        record(rels == sorted(rels), "zip.sorted", f"sorted={rels == sorted(rels)}")
        missing = sorted(REQUIRED - set(rels))
        record(not missing, "zip.required", f"missing={missing or 'none'}")
        sh = zf.read(PREFIX + "Start_RocketSim_Offline.sh") if "Start_RocketSim_Offline.sh" in rels else b""
        record(bool(sh) and b"\r" not in sh and b"\n" in sh, "zip.sh-lf", f"bytes={len(sh)} cr={b'\r' in sh}")


def fetch(url):
    try:
        with urllib.request.urlopen(url, timeout=10) as resp:
            return resp.status, resp.headers.get("Content-Type", ""), resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.headers.get("Content-Type", "") if exc.headers else "", exc.read() if exc.fp else b""


def check_server():
    try:
        proc = subprocess.Popen(
            [PY, "offline_server.py", "--no-browser"], cwd=str(ROOT), env=ENV,
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace",
        )
    except Exception as exc:  # noqa: BLE001
        record(False, "server.start", str(exc))
        return
    lines = queue.Queue()

    def pump():
        for line in proc.stdout:
            lines.put(line)

    threading.Thread(target=pump, daemon=True).start()
    base = None
    deadline = time.time() + 20
    try:
        while time.time() < deadline and base is None:
            try:
                line = lines.get(timeout=0.5)
            except queue.Empty:
                if proc.poll() is not None:
                    break
                continue
            m = re.search(r"http://127\.0\.0\.1:(\d+)/index\.html", line)
            if m:
                base = f"http://127.0.0.1:{m.group(1)}"
        if not base:
            record(False, "server.start", "no home URL printed")
            return
        status, ctype, body = fetch(base + "/static/wasm/rocket_sim_bg.wasm")
        record(status == 200 and "application/wasm" in ctype and len(body) > 1000, "server.wasm", f"status={status} type={ctype}")
        status, ctype, body = fetch(base + "/playground")
        record(status == 200 and "text/html" in ctype and b"Playground" in body, "server.extensionless", f"status={status} type={ctype}")
        status, ctype, body = fetch(base + "/nonexistent/deep/path")
        record(status == 404 and "text/html" in ctype, "server.404", f"status={status} type={ctype}")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:  # noqa: BLE001
            proc.kill()


def main():
    with tempfile.TemporaryDirectory(prefix="rs-offline-") as tmp:
        try:
            check_build(tmp)
        except Exception as exc:  # noqa: BLE001
            record(False, "zip.exception", str(exc)[:200])
        try:
            check_server()
        except Exception as exc:  # noqa: BLE001
            record(False, "server.exception", str(exc)[:200])
    fails = RESULTS.count("FAIL")
    print(f"SUMMARY pass={RESULTS.count('PASS')} fail={fails} blocked=0", flush=True)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
