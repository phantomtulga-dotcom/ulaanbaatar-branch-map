import http.server, json, os, time

ROOT = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_POST(self):
        if self.path not in ('/api/defaults', '/api/backup'):
            self.send_error(404)
            return
        body = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        try:
            json.loads(body)
        except ValueError:
            self.send_error(400)
            return
        if self.path == '/api/backup':
            d = os.path.join(ROOT, 'backups')
            os.makedirs(d, exist_ok=True)
            for n in ('zones-latest.geojson', time.strftime('zones-%Y%m%d-%H%M%S.geojson')):
                with open(os.path.join(d, n), 'wb') as f:
                    f.write(body)
        else:
            with open(os.path.join(ROOT, 'data', 'default-zones.geojson'), 'wb') as f:
                f.write(body)
        self.send_response(204)
        self.end_headers()


if __name__ == '__main__':
    http.server.ThreadingHTTPServer(('127.0.0.1', int(os.environ.get('PORT', 8080))), Handler).serve_forever()
