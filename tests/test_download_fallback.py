import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import server


class _FakeResponse:
    def __init__(self, body: bytes, content_type: str = "application/json"):
        self._stream = io.BytesIO(body)
        self.headers = {"Content-Type": content_type}

    def read(self, n=-1):
        return self._stream.read(n)

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class TestDownloadFallback(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.orig_downloads = server.DOWNLOADS_DIR
        self.orig_cobalt_url = server.COBALT_API_URL
        self.orig_cobalt_key = server.COBALT_API_KEY
        self.orig_cookies = server.YTDLP_COOKIES_FILE
        server.DOWNLOADS_DIR = Path(self.tmp.name)

    def tearDown(self):
        server.DOWNLOADS_DIR = self.orig_downloads
        server.COBALT_API_URL = self.orig_cobalt_url
        server.COBALT_API_KEY = self.orig_cobalt_key
        server.YTDLP_COOKIES_FILE = self.orig_cookies
        self.tmp.cleanup()

    def test_cobalt_disabled_returns_none(self):
        server.COBALT_API_URL = ""
        self.assertIsNone(server._cobalt_server_fallback("https://www.instagram.com/reel/abc/", "video"))

    def test_cobalt_tunnel_downloads_media(self):
        server.COBALT_API_URL = "http://127.0.0.1:9000"
        cobalt_json = json.dumps({
            "status": "tunnel",
            "url": "http://127.0.0.1:9000/tunnel?id=123",
            "filename": "insta_reel.mp4",
        }).encode("utf-8")
        media_bytes = b"\x00\x00\x00\x18ftypmp42"

        with mock.patch("urllib.request.urlopen", side_effect=[
            _FakeResponse(cobalt_json, "application/json"),
            _FakeResponse(media_bytes, "video/mp4"),
        ]):
            res = server._cobalt_server_fallback("https://www.instagram.com/reel/abc/", "video")

        self.assertEqual(res["status"], "success")
        self.assertEqual(res["filename"], "insta_reel.mp4")
        saved = Path(res["path"])
        self.assertTrue(saved.is_file())
        self.assertEqual(saved.read_bytes(), media_bytes)

    def test_cobalt_rejects_error_status(self):
        server.COBALT_API_URL = "http://127.0.0.1:9000"
        err_json = json.dumps({"status": "error", "error": {"code": "error.api.link.unsupported"}}).encode("utf-8")
        with mock.patch("urllib.request.urlopen", return_value=_FakeResponse(err_json)):
            with self.assertRaises(RuntimeError):
                server._cobalt_server_fallback("https://www.tiktok.com/@u/video/1", "video")

    def test_cobalt_rejects_html_payload(self):
        server.COBALT_API_URL = "http://127.0.0.1:9000"
        cobalt_json = json.dumps({
            "status": "tunnel",
            "url": "http://127.0.0.1:9000/tunnel?id=html",
            "filename": "fake.mp4",
        }).encode("utf-8")
        with mock.patch("urllib.request.urlopen", side_effect=[
            _FakeResponse(cobalt_json, "application/json"),
            _FakeResponse(b"<html>login</html>", "text/html; charset=utf-8"),
        ]):
            with self.assertRaises(RuntimeError):
                server._cobalt_server_fallback("https://www.instagram.com/reel/abc/", "video")

    def test_cobalt_rejects_private_redirect_ssrf(self):
        server.COBALT_API_URL = "https://cobalt.example.com"
        cobalt_json = json.dumps({
            "status": "redirect",
            "url": "http://169.254.169.254/latest/meta-data/",
            "filename": "secret.mp4",
        }).encode("utf-8")
        with mock.patch("urllib.request.urlopen", return_value=_FakeResponse(cobalt_json)):
            with self.assertRaises(RuntimeError):
                server._cobalt_server_fallback("https://www.tiktok.com/@u/video/1", "video")

    def test_resolve_ytdlp_cookies(self):
        cookie_file = Path(self.tmp.name) / "cookies.txt"
        cookie_file.write_text("# Netscape HTTP Cookie File\n", encoding="utf-8")
        server.YTDLP_COOKIES_FILE = str(cookie_file)
        self.assertEqual(server._resolve_ytdlp_cookies(), cookie_file)


if __name__ == "__main__":
    unittest.main()
