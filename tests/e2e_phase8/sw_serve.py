import http.server, os
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a,directory='/tmp/sw/site',**k)
    def translate_path(s,p):
        p=p.split('?')[0]
        if p=='/': p='/index.html'
        elif '.' not in os.path.basename(p): p=p+'.html'
        return super().translate_path(p)
    def log_message(*a): pass
http.server.ThreadingHTTPServer(('127.0.0.1',8077),H).serve_forever()
