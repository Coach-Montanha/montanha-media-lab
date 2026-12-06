"""
Montanha Media — Testes de segurança P0 (fix/seguranca-servidor-p0).

Cobre as correções do PR de segurança do servidor:
1. /stream e /download só servem arquivos dentro de DOWNLOADS/uploads/exports.
2. Arquivos estáticos sem traversal para fora de public/.
3. /api/delete-media só apaga dentro dos diretórios de mídia.
4. IDs de projeto sanitizados (rejeita ../, / e vazio) e symlinks recusados.
5. Bind padrão 127.0.0.1, CORS restrito (sem "*"), token p/ rotas mutantes,
   bloqueio cross-site (CSRF) e cookie HttpOnly para o front local.
6. /api/import-cloud-url: sem fallback urlretrieve, host validado (SSRF).
7. Rota /api/* desconhecida responde 404 JSON rápido (não trava).
8. /api/upload: limite de tamanho, só extensões de mídia, sem overwrite.

Os testes rodam contra o servidor em 127.0.0.1 — o token efêmero gerado no
boot NÃO é exigido de clientes loopback (decisão documentada no PR); os
testes 18/21 verificam que, com MONTANHA_TOKEN explícito, cliente sem token
leva 401 e o cookie autentica.
"""

import http.client
import json
import os
import sys
import threading
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

PROJECT_ROOT = Path(__file__).parent.parent.resolve()
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import server


class TestSecurityP0(unittest.TestCase):
    test_port = 4196

    @classmethod
    def setUpClass(cls):
        cls.httpd = server.ThreadingHTTPServer(
            ("127.0.0.1", cls.test_port), server.UnifiedMediaStudioHandler
        )
        cls.server_thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.server_thread.start()
        time.sleep(0.5)
        cls.media_file = server.DOWNLOADS_DIR / "sec_test_video.mp4"
        cls.media_file.write_bytes(b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 100)
        cls.media_name = cls.media_file.name

    @classmethod
    def tearDownClass(cls):
        try:
            cls.media_file.unlink(missing_ok=True)
        except Exception:
            pass
        if hasattr(cls, "httpd") and cls.httpd:
            cls.httpd.shutdown()
            cls.httpd.server_close()

    # -- helpers ------------------------------------------------------------
    def _raw(self, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.test_port, timeout=10)
        conn.request(method, path, body=body, headers=headers or {})
        resp = conn.getresponse()
        data = resp.read()
        conn.close()
        return resp.status, dict(resp.getheaders()), data

    def _get(self, path, headers=None):
        return self._raw("GET", path, headers=headers)

    def _post_json(self, path, payload, headers=None):
        h = {"Content-Type": "application/json"}
        if headers:
            h.update(headers)
        return self._raw("POST", path, body=json.dumps(payload).encode("utf-8"), headers=h)

    # -- 1. /stream e /download ---------------------------------------------
    def test_01_stream_arbitrary_read_blocked(self):
        status, _, _ = self._get("/stream?file=/etc/hostname")
        self.assertIn(status, (403, 404), f"/etc/hostname deve ser recusado, veio {status}")

    def test_02_stream_allowed_media_ok(self):
        status, _, body = self._get(f"/stream?file={urllib.parse.quote(str(self.media_file))}")
        self.assertEqual(status, 200)
        self.assertGreater(len(body), 0)

    def test_03_download_traversal_blocked(self):
        status, _, _ = self._get("/download?file=" + urllib.parse.quote(str(PROJECT_ROOT / "server.py")))
        self.assertIn(status, (403, 404))

    # -- 2. traversal em arquivos estáticos ---------------------------------
    def test_04_static_traversal_blocked(self):
        status, _, body = self._get("/..%2fserver.py")
        self.assertIn(status, (403, 404))
        self.assertNotIn(b"UnifiedMediaStudioHandler", body)

    # -- 3. delete-media ------------------------------------------------------
    def test_05_delete_media_outside_allowlist_refused(self):
        victim = Path("/tmp/sec_test_victim.txt")
        victim.write_text("nao apague")
        try:
            status, _, raw = self._post_json("/api/delete-media", {"paths": [str(victim)]})
            data = json.loads(raw.decode("utf-8"))
            self.assertEqual(data.get("status"), "error")
            self.assertTrue(victim.exists(), "arquivo fora da allowlist não pode ser apagado")
        finally:
            victim.unlink(missing_ok=True)

    def test_06_delete_media_inside_allowlist_ok(self):
        target = server.DOWNLOADS_DIR / "sec_test_delete_me.mp4"
        target.write_bytes(b"x")
        status, _, raw = self._post_json("/api/delete-media", {"paths": [str(target)]})
        data = json.loads(raw.decode("utf-8"))
        self.assertEqual(data.get("status"), "success")
        self.assertFalse(target.exists())

    # -- 4. pid de projeto ----------------------------------------------------
    def test_07_save_project_traversal_pid_rejected(self):
        status, _, raw = self._post_json(
            "/api/save-project", {"id": "../../evil", "name": "x"}
        )
        self.assertEqual(status, 400)
        self.assertFalse((PROJECT_ROOT.parent / "evil.json").exists())
        self.assertFalse((PROJECT_ROOT / "evil.json").exists())

    def test_08_load_project_traversal_pid_rejected(self):
        status, _, raw = self._post_json("/api/load-project", {"id": "../server"})
        self.assertEqual(status, 400)

    # -- 5. bind / CORS --------------------------------------------------------
    def test_09_default_bind_is_loopback(self):
        self.assertEqual(server.MONTANHA_HOST, "127.0.0.1")

    def test_10_cors_no_wildcard(self):
        _, headers, _ = self._get("/api/tts/voices", headers={"Origin": "https://evil.example"})
        acao = {k.lower(): v for k, v in headers.items()}.get("access-control-allow-origin")
        self.assertNotEqual(acao, "*")
        self.assertNotEqual(acao, "https://evil.example")

    def test_11_cors_localhost_allowed(self):
        _, headers, _ = self._get("/api/tts/voices", headers={"Origin": "http://localhost:3000"})
        acao = {k.lower(): v for k, v in headers.items()}.get("access-control-allow-origin")
        self.assertEqual(acao, "http://localhost:3000")

    # -- 6. SSRF no import-cloud-url -------------------------------------------
    def test_12_import_file_url_rejected(self):
        status, _, raw = self._post_json("/api/import-cloud-url", {"url": "file:///etc/passwd"})
        data = json.loads(raw.decode("utf-8"))
        self.assertEqual(status, 400)
        self.assertEqual(data.get("status"), "error")

    def test_13_import_disallowed_host_rejected(self):
        status, _, raw = self._post_json(
            "/api/import-cloud-url", {"url": "https://example.com/video.mp4"}
        )
        data = json.loads(raw.decode("utf-8"))
        self.assertEqual(status, 400)
        self.assertEqual(data.get("status"), "error")

    def test_14_import_private_ip_rejected(self):
        status, _, raw = self._post_json(
            "/api/import-cloud-url", {"url": "https://127.0.0.1/secret.mp4"}
        )
        data = json.loads(raw.decode("utf-8"))
        self.assertEqual(status, 400)
        self.assertEqual(data.get("status"), "error")

    # -- 7. rota desconhecida não trava ----------------------------------------
    def test_15_unknown_api_returns_404_fast(self):
        start = time.time()
        status, _, raw = self._post_json("/api/inexistente", {"x": 1})
        elapsed = time.time() - start
        self.assertEqual(status, 404)
        self.assertLess(elapsed, 5, "rota desconhecida não pode travar")
        self.assertEqual(json.loads(raw.decode("utf-8")).get("status"), "error")

    # -- 8. upload --------------------------------------------------------------
    def test_16_upload_disallowed_extension_rejected(self):
        boundary = "----secboundary"
        body = (
            f"--{boundary}\r\n"
            'Content-Disposition: form-data; name="file"; filename="evil.exe"\r\n'
            "Content-Type: application/octet-stream\r\n\r\n"
            "MZfake\r\n"
            f"--{boundary}--\r\n"
        ).encode("utf-8")
        status, _, raw = self._raw(
            "POST", "/api/upload", body=body,
            headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        )
        self.assertEqual(status, 400)
        self.assertFalse((server.DOWNLOADS_DIR / "evil.exe").exists())

    def test_17_upload_no_silent_overwrite(self):
        boundary = "----secboundary2"
        target = server.DOWNLOADS_DIR / "sec_test_dup.mp4"
        target.write_bytes(b"original")
        try:
            body = (
                f"--{boundary}\r\n"
                'Content-Disposition: form-data; name="file"; filename="sec_test_dup.mp4"\r\n'
                "Content-Type: video/mp4\r\n\r\n"
                "novoconteudo\r\n"
                f"--{boundary}--\r\n"
            ).encode("utf-8")
            status, _, raw = self._raw(
                "POST", "/api/upload", body=body,
                headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
            )
            data = json.loads(raw.decode("utf-8"))
            self.assertEqual(status, 200)
            self.assertEqual(data.get("status"), "success")
            self.assertNotEqual(data.get("filename"), "sec_test_dup.mp4")
            self.assertEqual(target.read_bytes(), b"original")
        finally:
            target.unlink(missing_ok=True)
            for f in server.DOWNLOADS_DIR.glob("sec_test_dup_*.mp4"):
                f.unlink(missing_ok=True)

    # -- token explícito ---------------------------------------------------------
    def test_18_explicit_token_required(self):
        orig_explicit, orig_token = server.MONTANHA_TOKEN_EXPLICIT, server.AUTH_TOKEN
        server.MONTANHA_TOKEN_EXPLICIT = True
        server.AUTH_TOKEN = "token-de-teste-fixo"
        try:
            status, _, _ = self._post_json("/api/delete-media", {"paths": ["x.mp4"]})
            self.assertEqual(status, 401)
            status, _, raw = self._post_json(
                "/api/delete-media", {"paths": ["nao_existe_xyz.mp4"]},
                headers={"X-MONTANHA-TOKEN": "token-de-teste-fixo"},
            )
            self.assertNotEqual(status, 401)
        finally:
            server.MONTANHA_TOKEN_EXPLICIT = orig_explicit
            server.AUTH_TOKEN = orig_token

    # -- regressões da revisão cega --------------------------------------------
    def test_19_multipart_arbitrary_path_does_not_dispatch(self):
        # O bloco multipart despachava `acao` para qualquer caminho, contornando
        # o token. Agora só "/" e "/api/upload" despacham.
        boundary = "----secboundary3"
        body = (
            f"--{boundary}\r\n"
            'Content-Disposition: form-data; name="acao"\r\n\r\n'
            "pdf_gerar\r\n"
            f"--{boundary}--\r\n"
        ).encode("utf-8")
        for path in ("/rota-qualquer", "/api/list-media"):
            status, _, raw = self._raw(
                "POST", path, body=body,
                headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
            )
            self.assertEqual(status, 404, f"multipart para {path} deve dar 404")

    def test_20_cross_site_post_refused(self):
        status, _, raw = self._post_json(
            "/api/delete-media", {"paths": ["x.mp4"]},
            headers={"Origin": "https://evil.example"},
        )
        self.assertEqual(status, 403)

    def test_21_cookie_authenticates_mutating_route(self):
        # GET / entrega o token como cookie HttpOnly ao navegador local;
        # o cookie autentica rotas mutantes mesmo com token explícito.
        orig_explicit, orig_token = server.MONTANHA_TOKEN_EXPLICIT, server.AUTH_TOKEN
        server.MONTANHA_TOKEN_EXPLICIT = True
        server.AUTH_TOKEN = "token-de-teste-fixo"
        try:
            _, headers, _ = self._get("/")
            cookies = {k.lower(): v for k, v in headers.items()}.get("set-cookie", "")
            self.assertIn("montanha_token=token-de-teste-fixo", cookies)
            status, _, _ = self._post_json(
                "/api/delete-media", {"paths": ["nao_existe_xyz.mp4"]},
                headers={"Cookie": "montanha_token=token-de-teste-fixo"},
            )
            self.assertNotEqual(status, 401)
        finally:
            server.MONTANHA_TOKEN_EXPLICIT = orig_explicit
            server.AUTH_TOKEN = orig_token

    def test_22_tts_voice_traversal_sanitized(self):
        req = urllib.request.Request(
            f"http://127.0.0.1:{self.test_port}/api/tts",
            data=json.dumps({"text": "Teste.", "voice": "pt-../../../tmp/evil"}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            data = json.loads(e.read().decode("utf-8"))
        if data.get("status") == "success":
            self.assertNotIn("..", data.get("filename", ""))
            self.assertTrue(os.path.exists(data["server_path"]))
            self.assertTrue(str(data["server_path"]).startswith(str(server.DOWNLOADS_DIR)))
            os.remove(data["server_path"])
        else:
            # Sem rede p/ TTS neste ambiente, o erro honesto também é aceitável;
            # o ponto é que nada é escrito fora de DOWNLOADS_DIR.
            self.assertFalse(os.path.exists("/tmp/evil.mp3"))

    def test_23_project_symlink_refused(self):
        link = server.PROJECTS_DIR / "sec_link.json"
        target = Path("/tmp/sec_link_target.json")
        target.write_text('{"id": "sec_link"}')
        try:
            if link.exists() or link.is_symlink():
                link.unlink()
            link.symlink_to(target)
            status, _, _ = self._post_json("/api/load-project", {"id": "sec_link"})
            self.assertEqual(status, 400)
        finally:
            if link.is_symlink():
                link.unlink()
            target.unlink(missing_ok=True)


if __name__ == "__main__":
    unittest.main()
