"""
Montanha Media — Testes da fundação F1 (fix/fundacao-f1).

Cobre:
1. Front dividido: index.html sem <style>/<script> inline gigante, com
   CSS/JS locais em public/css/ e public/js/ (sem CDN no caminho crítico).
2. Sem dependência de CDN: nada de cdn.tailwindcss, Google Fonts ou
   cdnjs no front; sem meta no-cache/no-store.
3. Sem URLs Cobalt no front; download só server-side (yt-dlp).
4. APK v1.0.0: link de download direto removido, marcado "a verificar".
5. Sync: public/ e app/src/main/assets/studio/ idênticos após o script.
6. Server: assets estáticos com Cache-Control max-age + ETag + 304;
   index com no-cache (não no-store).
7. setup_oracle_vps.sh: server.py + /opt/montanha-media-lab +
   faster-whisper/edge-tts; sem app.py nem montanha-video-studio.
8. Cobertura do tailwind-lite.css >= 90% dos tokens usados no front
   (o resto são classes custom de theme.css/animations.css ou mortas
   que o Tailwind CDN também não gerava — ver PENDENCIAS-F1.md).

Roda contra o servidor em 127.0.0.1 (porta efêmera). Não usa rede.
"""

import filecmp
import http.client
import re
import shutil
import subprocess
import sys
import threading
import time
import unittest
from pathlib import Path

PROJECT_ROOT = Path(__file__).parent.parent.resolve()
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import server  # noqa: E402

PUBLIC = PROJECT_ROOT / "public"
STUDIO = PROJECT_ROOT / "app" / "src" / "main" / "assets" / "studio"
CDN_MARKERS = ("cdn.tailwindcss.com", "fonts.googleapis.com",
               "fonts.gstatic.com", "cdnjs.cloudflare.com")
COBALT_MARKERS = ("cobalt-api.kwiatekm.pl", "api.cobalt.tools")


def _read(p):
    return p.read_text(encoding="utf-8")


def _front_text():
    out = []
    for p in sorted(PUBLIC.rglob("*")):
        if p.is_file() and p.suffix.lower() in (".html", ".css", ".js", ".json", ".svg"):
            out.append(_read(p))
    return "\n".join(out)


class TestFrontSplit(unittest.TestCase):
    def test_sem_cdn_e_sem_no_store(self):
        html = _read(PUBLIC / "index.html")
        for marker in CDN_MARKERS:
            self.assertNotIn(marker, html, f"CDN ainda no index.html: {marker}")
        self.assertNotIn("no-store", html)
        self.assertNotIn("Cache-Control", html)
        for css in (PUBLIC / "css").glob("*.css"):
            self.assertNotIn("fonts.googleapis", _read(css), str(css))

    def test_sem_cobalt_e_sem_apk_nao_verificado(self):
        front = _front_text()
        for marker in COBALT_MARKERS:
            self.assertNotIn(marker, front, f"Cobalt ainda no front: {marker}")
        self.assertNotIn("releases/download/v1.0.0/MontanhaMedia.apk", front)
        html = _read(PUBLIC / "index.html")
        self.assertIn("a verificar", html)

    def test_arquivos_locais_referenciados_existem(self):
        html = _read(PUBLIC / "index.html")
        self.assertNotIn("<script>", html, "ainda há <script> inline")
        self.assertNotIn("<style>", html, "ainda há <style> inline")
        for href in re.findall(r'(?:href|src)="([^"]+)"', html):
            if href.startswith(("http", "#", "javascript:", "data:")):
                continue
            if href.startswith("/"):
                target = PUBLIC / href.lstrip("/")
            else:
                target = PUBLIC / href
            self.assertTrue(target.is_file(), f"asset local referenciado não existe: {href}")
        for name in ("01-core.js", "02-subtitles.js", "03-dock-tts-timeline.js",
                     "04-suite.js", "05-clipchamp-inshot.js", "06-audio-init.js"):
            self.assertTrue((PUBLIC / "js" / name).is_file(), name)
        for name in ("tailwind-lite.css", "icons.css", "animations.css"):
            self.assertTrue((PUBLIC / "css" / name).is_file(), name)

    def test_onclick_handlers_definidos_no_js(self):
        html = _read(PUBLIC / "index.html")
        js = "\n".join(_read(p) for p in sorted((PUBLIC / "js").glob("*.js")))
        handlers = set(re.findall(r'onclick="([A-Za-z_][A-Za-z0-9_]*)\(', html))
        self.assertGreater(len(handlers), 50, "poucos handlers encontrados — regex quebrou?")
        missing = [h for h in handlers
                   if not re.search(rf"(function\s+{h}\s*\(|{h}\s*=\s*(async\s*)?\(|{h}\s*=\s*function)", js)]
        self.assertEqual(missing, [], f"handlers chamados no HTML sem definição no JS: {missing}")

    def test_ids_criticos_presentes(self):
        html = _read(PUBLIC / "index.html")
        for cid in ("tabNav_video", "btnOpenProjectsModal", "currentVideoTitle",
                    "timelineTracksArea", "aiTranscribeModal", "fileInput",
                    "btnTtsPreview", "inputCloudUrl", "cardSocialStatus"):
            self.assertIn(f'id="{cid}"', html, cid)

    def test_js_sintaxe_valida(self):
        if not shutil.which("node"):
            self.skipTest("node não instalado neste ambiente")
        for js in sorted((PUBLIC / "js").glob("*.js")):
            r = subprocess.run(["node", "--check", str(js)],
                               capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, f"{js.name}: {r.stderr}")


class TestSyncStudio(unittest.TestCase):
    def test_sync_script_deixa_copias_identicas(self):
        script = PROJECT_ROOT / "scripts" / "sync-studio-front.sh"
        self.assertTrue(script.is_file())
        bash_bin = shutil.which("bash")
        if not bash_bin:
            git_bash = Path(r"C:\Program Files\Git\bin\bash.exe")
            if git_bash.is_file():
                bash_bin = str(git_bash)
        if bash_bin:
            r = subprocess.run([bash_bin, str(script)], capture_output=True, text=True,
                               cwd=str(PROJECT_ROOT))
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertIn("OK", r.stdout)
        for rel in ("index.html", "theme.css"):
            self.assertTrue(filecmp.cmp(PUBLIC / rel, STUDIO / rel, shallow=False), rel)
        for sub in ("css", "js"):
            left = sorted(p.name for p in (PUBLIC / sub).glob("*"))
            right = sorted(p.name for p in (STUDIO / sub).glob("*"))
            self.assertEqual(left, right, sub)
            for name in left:
                self.assertTrue(filecmp.cmp(PUBLIC / sub / name, STUDIO / sub / name,
                                            shallow=False), f"{sub}/{name}")


class TestServerCache(unittest.TestCase):
    test_port = 0

    @classmethod
    def setUpClass(cls):
        cls.httpd = server.ThreadingHTTPServer(
            ("127.0.0.1", 0), server.UnifiedMediaStudioHandler)
        cls.test_port = cls.httpd.server_address[1]
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()
        time.sleep(0.3)

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def _get(self, path, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.test_port, timeout=10)
        conn.request("GET", path, headers=headers or {})
        resp = conn.getresponse()
        body = resp.read()
        conn.close()
        return resp.status, dict(resp.getheaders()), body

    def test_asset_estatico_tem_max_age_etag_e_304(self):
        status, headers, _ = self._get("/theme.css")
        self.assertEqual(status, 200)
        self.assertIn("max-age=86400", headers.get("Cache-Control", ""))
        etag = headers.get("ETag")
        self.assertTrue(etag, "sem ETag no asset estático")
        status2, _, _ = self._get("/theme.css", {"If-None-Match": etag})
        self.assertEqual(status2, 304)
        status3, headers3, _ = self._get("/js/01-core.js")
        self.assertEqual(status3, 200)
        self.assertIn("max-age=86400", headers3.get("Cache-Control", ""))

    def test_index_sem_no_store(self):
        status, headers, _ = self._get("/")
        self.assertEqual(status, 200)
        self.assertEqual(headers.get("Cache-Control"), "no-cache")
        self.assertNotIn("no-store", headers.get("Cache-Control", ""))


class TestVpsScript(unittest.TestCase):
    def test_vps_aponta_para_server_py_com_dependencias(self):
        sh = _read(PROJECT_ROOT / "setup_oracle_vps.sh")
        # só o código conta: o cabeçalho explica o gap antigo e cita os nomes.
        code = "\n".join(l for l in sh.splitlines() if not l.strip().startswith("#"))
        self.assertNotIn("app.py", code)
        self.assertNotIn("montanha-video-studio", code)
        self.assertIn("server.py", sh)
        self.assertIn("/opt/montanha-media-lab", sh)
        self.assertIn("faster-whisper", sh)
        self.assertIn("edge-tts", sh)
        self.assertIn("montanha-media-lab.service", sh)


class TestTailwindLiteCoverage(unittest.TestCase):
    def test_cobertura_minima_dos_tokens(self):
        html = _read(PUBLIC / "index.html")
        js = "\n".join(_read(p) for p in sorted((PUBLIC / "js").glob("*.js")))
        tokens = set()
        for c in re.findall(r'class="([^"]+)"', html + js):
            tokens.update(c.split())
        tokens = {t for t in tokens
                  if re.fullmatch(r"-?[A-Za-z0-9_\-/:.\[\]#%(),]+", t)
                  and re.search(r"[A-Za-z]", t) and not t.startswith("(")}
        css = _read(PUBLIC / "css" / "tailwind-lite.css")
        theme = _read(PUBLIC / "theme.css")
        animations = _read(PUBLIC / "css" / "animations.css")
        icons = _read(PUBLIC / "css" / "icons.css")

        def esc(s):
            return re.sub(r"([^a-zA-Z0-9_-])", r"\\\1", s)

        covered = 0
        missing = []
        for t in sorted(tokens):
            if t in ("group", "group/sub", "group/subai"):
                covered += 1
                continue
            if ("." + esc(t)) in css or ("." + t.split(":")[-1]) in theme \
                    or ("." + t) in animations or t.startswith("fa-"):
                covered += 1
            else:
                missing.append(t)
        ratio = covered / max(1, len(tokens))
        self.assertGreaterEqual(
            ratio, 0.90,
            f"cobertura tailwind-lite {ratio:.1%} < 90%; faltando: {missing[:30]}")
        # A3 (revisão cega): presença do seletor não basta — a declaração
        # tem de ser válida. Padrões que o gerador já emitiu quebrados:
        self.assertNotIn("]/", css, "valor arbitrário cortado no CSS (ex.: #C9A227]/5)")
        self.assertNotIn("aspect-ratio:[", css)
        self.assertNotIn("z-index:[", css)
        self.assertNotIn(":[", css, "dois-pontos seguido de colchete no CSS gerado")
        # Valores de aspect-ratio têm de ser válidos: auto ou fração numérica.
        # (aspect-check é gancho de JS, não utilitário — o gerador não emite
        # regra para ele; um valor-palavra aqui é declaração inválida.)
        for val in re.findall(r"aspect-ratio:\s*([^;}\"]+)", css):
            self.assertRegex(val.strip(), r"^(auto|\d+(\.\d+)?\s*/\s*\d+(\.\d+)?)$",
                             f"aspect-ratio inválido no CSS gerado: {val}")
        for val in re.findall(r"z-index:\s*([^;}\"]+)", css):
            self.assertRegex(val.strip(), r"^(auto|\d+)$",
                             f"z-index inválido no CSS gerado: {val}")
        # B1: tokens com var(--...) têm de ter regra — eram invisíveis antes.
        var_tokens = [t for t in tokens if "var(--" in t]
        self.assertGreater(len(var_tokens), 20, "tokens var(--...) sumiram da coleta")
        missing_var = [t for t in var_tokens if ("." + esc(t)) not in css]
        self.assertEqual(missing_var, [], f"tokens var(--...) sem regra: {missing_var[:10]}")


if __name__ == "__main__":
    unittest.main()
