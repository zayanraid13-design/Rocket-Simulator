#!/usr/bin/env python3
"""Build the deterministic offline ZIP package for Rocket Simulator (stdlib only)."""
import argparse
import hashlib
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ZIP_NAME = "RocketSim-Offline.zip"
CHECKSUM_NAME = "RocketSim-Offline.zip.sha256"
PREFIX = "RocketSim-Offline"
ZIP_DATE = (2026, 12, 22, 0, 0, 0)
SH_NAME = "Start_RocketSim_Offline.sh"

HTML_PAGES = [
    "index.html", "playground.html", "missions.html", "rocketry-guide.html",
    "orbital-guide.html", "questions.html", "download.html", "privacy.html",
    "terms.html", "404.html",
]
ROOT_FILES = [
    "LICENSE", "THIRD_PARTY_NOTICES.md", "README.md", "offline_server.py",
    "Start_RocketSim_Offline.bat", "Start_RocketSim_Offline.sh",
]
REQUIRED = HTML_PAGES + [
    "schema/parameters.json", "static/wasm/rocket_sim_bg.wasm", "static/wasm/rocket_sim.js",
] + ROOT_FILES
EXCLUDED_DIRS = {"rust-engine", "tests", ".git", "graph", "node_modules"}
EXCLUDED_SUFFIXES = (".zip", ".sha256")


def excluded_rel(rel):
    parts = rel.parts
    if parts and (parts[0] in EXCLUDED_DIRS or parts[0].startswith("graphify-out")):
        return True
    if any(part in EXCLUDED_DIRS or part.startswith("graphify-out") for part in parts[:-1]):
        return True
    return rel.name.lower().endswith(EXCLUDED_SUFFIXES)


def collect_files():
    """Return {posix_relative_path: Path} for every allowlisted regular file."""
    entries = {}
    for name in HTML_PAGES:
        path = ROOT / name
        if path.is_file():
            entries[name] = path
    for base in ("static", "schema"):
        directory = ROOT / base
        if not directory.is_dir():
            continue
        for path in sorted(directory.rglob("*")):
            if not path.is_file():
                continue
            rel = path.relative_to(ROOT)
            if excluded_rel(rel):
                continue
            entries[rel.as_posix()] = path
    for name in ROOT_FILES:
        path = ROOT / name
        if path.is_file():
            entries[name] = path
    return entries


def write_zip(entries, zip_path):
    with zipfile.ZipFile(zip_path, mode="w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        for rel in sorted(entries):
            data = entries[rel].read_bytes()
            if rel == SH_NAME and b"\r" in data:
                raise ValueError(SH_NAME + " must use LF-only line endings")
            info = zipfile.ZipInfo(f"{PREFIX}/{rel}", date_time=ZIP_DATE)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.extra = b""
            info.comment = b""
            info.create_system = 3
            info.external_attr = (0o755 << 16) if rel == SH_NAME else (0o644 << 16)
            archive.writestr(info, data)


def build(out_dir):
    missing = [name for name in REQUIRED if not (ROOT / name).is_file()]
    if missing:
        print("Missing required files:", file=sys.stderr)
        for name in missing:
            print("  " + name, file=sys.stderr)
        return 1
    out_dir = out_dir.resolve()
    (out_dir / "static").mkdir(parents=True, exist_ok=True)
    entries = collect_files()
    for name in REQUIRED:
        if name not in entries:
            print("Missing required file from allowlist: " + name, file=sys.stderr)
            return 1
    zip_path = out_dir / ZIP_NAME
    try:
        write_zip(entries, zip_path)
    except (OSError, ValueError, zipfile.BadZipFile) as exc:
        print("Offline build failed: " + str(exc), file=sys.stderr)
        return 1
    try:
        with zipfile.ZipFile(zip_path) as check:
            bad = check.testzip()
        if bad is not None:
            print("Corrupt ZIP entry: " + str(bad), file=sys.stderr)
            return 1
    except (OSError, zipfile.BadZipFile) as exc:
        print("ZIP verification failed: " + str(exc), file=sys.stderr)
        return 1
    digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()
    payload = (digest + "\n").encode("ascii")
    for target in (out_dir / CHECKSUM_NAME, out_dir / "static" / CHECKSUM_NAME):
        target.write_bytes(payload)
    print("Built " + ZIP_NAME + " with " + str(len(entries)) + " files")
    print("SHA-256 " + digest)
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description="Build the Rocket Simulator offline ZIP.")
    parser.add_argument("--out-dir", default=str(ROOT), help="Directory for the ZIP and checksum copies.")
    args = parser.parse_args(argv)
    return build(Path(args.out_dir))


if __name__ == "__main__":
    sys.exit(main())
