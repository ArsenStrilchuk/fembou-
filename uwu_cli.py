#!/usr/bin/env python3
"""UwU Engine v16.0 CLI & AI SDK — Create games, push scenes, and hot-eval UwUScript/JS live."""

import argparse
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

DEFAULT_URL = "http://127.0.0.1:17707"


def request_json(url: str, method: str = "GET", payload: dict | None = None) -> dict:
    data = None if payload is None else json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={"Content-Type": "application/json; charset=utf-8"},
    )
    with urllib.request.urlopen(req, timeout=5) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main():
    parser = argparse.ArgumentParser(description="UwU Engine v16.0 AI CLI")
    parser.add_argument("--url", default=DEFAULT_URL, help="Bridge URL (default: http://127.0.0.1:17707)")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("health", help="Check if UwU Engine Bridge is running")
    sub.add_parser("projects", help="List available game projects")

    p_eval = sub.add_parser("eval", help="Hot-execute a .uwuscript/.js file or inline code in the running engine")
    p_eval.add_argument("source", help="Path to script file or inline code string")

    p_load = sub.add_parser("load", help="Switch active project in the running engine")
    p_load.add_argument("name", help="Project folder name in games/")

    p_create = sub.add_parser("create", help="Create or update a game project and load it live")
    p_create.add_argument("name", help="Project name")
    p_create.add_argument("--script", required=True, help="Path to main.uwuscript or .js file")
    p_create.add_argument("--scene", help="Optional path to scene.uwuscene JSON")

    args = parser.parse_args()

    try:
        if args.cmd == "health":
            print(json.dumps(request_json(f"{args.url}/api/health"), indent=2, ensure_ascii=False))
        elif args.cmd == "projects":
            print(json.dumps(request_json(f"{args.url}/api/projects"), indent=2, ensure_ascii=False))
        elif args.cmd == "eval":
            p = Path(args.source)
            code = p.read_text("utf-8") if p.is_file() else args.source
            fname = p.name if p.is_file() else "ai_inline.uwuscript"
            res = request_json(f"{args.url}/api/eval", "POST", {"code": code, "filename": fname})
            print(json.dumps(res, indent=2, ensure_ascii=False))
        elif args.cmd == "load":
            res = request_json(f"{args.url}/api/project/load", "POST", {"name": args.name})
            print(json.dumps(res, indent=2, ensure_ascii=False))
        elif args.cmd == "create":
            script_text = Path(args.script).read_text("utf-8")
            payload = {"files": {"main.uwuscript": script_text}, "reload": True}
            if args.scene:
                payload["scene"] = json.loads(Path(args.scene).read_text("utf-8"))
            res = request_json(f"{args.url}/api/project/{args.name}", "POST", payload)
            print(json.dumps(res, indent=2, ensure_ascii=False))
    except urllib.error.URLError as exc:
        print(f"Error connecting to UwU Engine Bridge at {args.url}: {exc}", file=sys.stderr)
        print("Start the desktop app first: python3 src/desktop/app.py", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

