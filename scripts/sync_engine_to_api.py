"""Copy the design engine (backend/engine, services, models) into the accounts
API's own copy (apps/design_engine), which the Co-designer uses to check inputs
and, when DESIGN_ENGINE_URL is "local", to run designs.

    python scripts/sync_engine_to_api.py <path to struct-design-hub-api> [--check] [--source DIR]

Imports are rewritten to apps.design_engine.*; line endings of an existing file
are kept. --check lists what would change and writes nothing. Run it after every
change in backend/, then run the API's tests.
"""
import argparse
import re
import sys
from pathlib import Path

PARTS = ("engine", "services", "models")
PKG = "apps.design_engine"


def rewrite(text, engine_modules):
    text = re.sub(r"^(\s*(?:from|import)\s+)(engine|services|models)(?=[.\s])", rf"\1{PKG}.\2", text, flags=re.M)
    # bare imports of a sibling engine module ("from two_way_slab_engine import ...")
    bare = "|".join(map(re.escape, sorted(engine_modules, key=len, reverse=True)))
    text = re.sub(rf"^(\s*from\s+)({bare})(?=\s+import)", rf"\1{PKG}.engine.\2", text, flags=re.M)
    return re.sub(rf"^(\s*)import\s+({bare})[ \t]*$", rf"\1from {PKG}.engine import \2", text, flags=re.M)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("api", type=Path)
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--source", type=Path, default=Path(__file__).resolve().parents[1] / "backend")
    a = ap.parse_args()
    target = a.api / "apps" / "design_engine"
    if not (target / "dispatcher.py").is_file():
        sys.exit(f"No apps/design_engine in {a.api}")
    modules = {p.stem for p in (a.source / "engine").glob("*.py")} - {"__init__"}
    changed = 0
    for part in PARTS:
        for src in [*sorted((a.source / part).glob("*.py")), *sorted((a.source / part).glob("*.json"))]:
            text = src.read_bytes().decode("utf-8").replace("\r\n", "\n")
            if src.suffix == ".py":
                text = rewrite(text, modules)
            dst = target / part / src.name
            old = dst.read_bytes().decode("utf-8") if dst.exists() else None
            if old is not None and old.replace("\r\n", "\n") == text:
                continue
            changed += 1
            print(("new      " if old is None else "changed  ") + f"{part}/{src.name}")
            if not a.check:
                crlf = old is not None and "\r\n" in old
                dst.write_bytes((text.replace("\n", "\r\n") if crlf else text).encode("utf-8"))
    print(f"{changed} file(s) {'would change' if a.check else 'written'}")


if __name__ == "__main__":
    main()
