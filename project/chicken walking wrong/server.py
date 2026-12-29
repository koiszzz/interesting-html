import functools
import http.server
import mimetypes
import os
import socket
import threading
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))

# Ensure correct MIME types on Windows (registry sometimes maps .js to text/plain)
for ext, mime in [
    (".js", "text/javascript; charset=utf-8"),
    (".mjs", "text/javascript; charset=utf-8"),
    (".webp", "image/webp"),
    (".svg", "image/svg+xml"),
    (".json", "application/json; charset=utf-8"),
    (".webmanifest", "application/manifest+json; charset=utf-8"),
    (".bin", "application/octet-stream"),
    (".wav", "audio/wav"),
    (".jpg", "image/jpeg"),
    (".jpeg", "image/jpeg"),
    (".png", "image/png"),
]:
    mimetypes.add_type(mime, ext)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        if args and str(args[1]).startswith(("4", "5")):
            super().log_message(format, *args)

    def do_GET(self):
        if self.path == "/board":
            self.send_response(404)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"error":"offline"}')
            return
        if self.path == "/how-to-play":
            self.path = "/how-to-play.html"
        elif self.path == "/credits":
            self.path = "/credits.html"
        super().do_GET()

    def do_POST(self):
        self.send_response(404)
        self.end_headers()


def find_free_port(start=8765, tries=20):
    for port in range(start, start + tries):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def main():
    import sys

    no_open = os.environ.get("NO_OPEN") == "1" or "--no-open" in sys.argv
    port = int(os.environ.get("PORT", "0"))
    for i, a in enumerate(sys.argv):
        if a == "--port" and i + 1 < len(sys.argv):
            port = int(sys.argv[i + 1])
    port = port or find_free_port()
    handler = functools.partial(QuietHandler, directory=ROOT)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    url = f"http://127.0.0.1:{port}/"
    print(f"Wrong Way Chicken local server running at: {url}", flush=True)
    print("Press Ctrl+C to stop.", flush=True)
    if not no_open:
        threading.Timer(0.4, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
