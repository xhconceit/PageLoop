"""在仓库根目录运行 python3 prototype/serve.py 启动本地原型。"""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class PreviewServer(ThreadingHTTPServer):
    # Chrome 冷启动会并行请求样式表与模块。避免短连接突发时挤满系统的等待队列。
    request_queue_size = 128


class PreviewHandler(SimpleHTTPRequestHandler):
    def send_head(self):
        # 旧静态服务的资源可能仍在缓存有效期内。换一个入口路径，
        # 让浏览器按新路径解析所有相对引用，包括嵌套的 ES 模块。
        path, separator, query = self.path.partition("?")
        if path in ("/", "/index.html", "/preview"):
            self.send_response(302)
            self.send_header("Location", "/preview/" + separator + query)
            self.end_headers()
            return None
        return super().send_head()

    def translate_path(self, path):
        return super().translate_path(path.removeprefix("/preview/"))

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    handler = partial(PreviewHandler, directory=Path(__file__).resolve().parent)
    with PreviewServer(("127.0.0.1", 8000), handler) as server:
        print("PageLoop 原型 http://127.0.0.1:8000/preview/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
