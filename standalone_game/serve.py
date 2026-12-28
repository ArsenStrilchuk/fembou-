#!/usr/bin/env python3
"""Simple LAN/HTTP server for UwU Cyber Clash (redirects / directly to /standalone_game/)."""

import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class GameHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        if self.path in ("/", "", "/index.html"):
            self.send_response(302)
            self.send_header("Location", "/standalone_game/index.html")
            self.end_headers()
            return
        super().do_GET()


def main():
    parser = argparse.ArgumentParser(description="Serve UwU Cyber Clash Standalone Game")
    parser.add_argument("--port", type=int, default=8080)
    args = parser.parse_args()
    srv = ThreadingHTTPServer(("0.0.0.0", args.port), GameHandler)
    print(f"UwU Cyber Clash server running at http://0.0.0.0:{args.port}/")
    print(f"Open in browser: http://localhost:{args.port}/")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        srv.shutdown()


if __name__ == "__main__":
    main()

