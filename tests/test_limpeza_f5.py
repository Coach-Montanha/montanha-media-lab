"""
Montanha Media — Testes da frente F5 (limpeza final e estados).

Cobre: remoção de código morto (ensure_web_compatible, burn_subtitles),
o filtro de cor que o front já enviava e o export-final ignorava (agora
aplicado via get_filter_complex_chain), requirements.txt, splash nativo,
skeleton/barra de status no front, paridade public/ <-> studio e a
remoção de .agents/teamwork/ e android/.

Roda contra o servidor em 127.0.0.1 — o token efêmero não é exigido de
clientes loopback. Mídia sintética é gerada em DOWNLOADS_DIR e apagada
no tearDownClass, junto com os arquivos de saída.
"""

import filecmp
import json
import subprocess
import sys
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

PROJECT_ROOT = Path(__file__).parent.parent.resolve()
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import engine
import server


def _ffmpeg(*args, timeout=60):
    subprocess.run(["ffmpeg", "-hide_banner", "-y", *args],
                   capture_output=True, text=True, check=True, timeout=timeout)


class TestLimpezaF5(unittest.TestCase):
    test_port = 4198
    created = []

    @classmethod
    def setUpClass(cls):
        cls.httpd = server.ThreadingHTTPServer(
            ("127.0.0.1", cls.test_port), server.UnifiedMediaStudioHandler)
        cls.server_thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.server_thread.start()
        time.sleep(0.5)
        cls.tone_mp4 = server.DOWNLOADS_DIR / "f5_tone.mp4"
        _ffmpeg("-f", "lavfi", "-i", "testsrc=s=320x240:d=4",
                "-f", "lavfi", "-i", "sine=frequency=440:d=4",
                "-t", "4", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                "-c:a", "aac", str(cls.tone_mp4))
        cls.created.append(cls.tone_mp4)

    @classmethod
    def tearDownClass(cls):
        for p in list(cls.created):
            try:
                Path(p).unlink(missing_ok=True)
            except Exception:
                pass
        if hasattr(cls, "httpd") and cls.httpd:
            cls.httpd.shutdown()
            cls.httpd.server_close()

    def _post(self, path, payload):
        url = f"http://127.0.0.1:{self.test_port}{path}"
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(url, data=data,
                                     headers={"Content-Type": "application/json"},
                                     method="POST")
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8")
            try:
                return e.code, json.loads(body)
            except Exception:
                return e.code, {"raw": body}

    # -- código morto removido -------------------------------------------
    def test_01_dead_code_removed(self):
        """ensure_web_compatible e burn_subtitles não existem mais em engine."""
        self.assertFalse(hasattr(engine, "ensure_web_compatible"))
        self.assertFalse(hasattr(engine, "burn_subtitles"))
        # O que ficou vivo: o mapa de filtros, agora usado pelo export-final.
        self.assertTrue(hasattr(engine, "get_filter_complex_chain"))

    def test_02_filter_chain_map(self):
        self.assertIn("eq=contrast", engine.get_filter_complex_chain("clarendon"))
        self.assertEqual(engine.get_filter_complex_chain("inexistente"), "")
        self.assertEqual(engine.get_filter_complex_chain("CLARENDON"),
                         engine.get_filter_complex_chain("clarendon"))

    # -- export-final com filtro ------------------------------------------
    def test_03_export_with_filter_succeeds(self):
        """filter_name=clarendon (que o front já enviava e era ignorado)."""
        status, data = self._post("/api/export-final", {
            "video_path": str(self.tone_mp4),
            "filter_name": "clarendon",
            "aspect_ratio": "9/16",
        })
        self.assertEqual(status, 200, data)
        self.assertEqual(data.get("status"), "success", data)
        out = Path(data["path"])
        self.assertTrue(out.exists())
        self.created.append(out)

    def test_04_export_unknown_filter_ignored(self):
        status, data = self._post("/api/export-final", {
            "video_path": str(self.tone_mp4),
            "filter_name": "nao-existe",
            "aspect_ratio": "9/16",
        })
        self.assertEqual(status, 200, data)
        self.assertEqual(data.get("status"), "success", data)
        self.created.append(Path(data["path"]))

    def test_05_export_filter_non_string_no_crash(self):
        """filter_name fora do tipo esperado não pode dar 500."""
        status, data = self._post("/api/export-final", {
            "video_path": str(self.tone_mp4),
            "filter_name": ["clarendon"],
            "aspect_ratio": "9/16",
        })
        self.assertEqual(status, 200, data)
        self.assertEqual(data.get("status"), "success", data)
        self.created.append(Path(data["path"]))

    # -- requirements.txt ---------------------------------------------------
    def test_06_requirements_txt(self):
        req = (PROJECT_ROOT / "requirements.txt").read_text(encoding="utf-8")
        for dep in ("Pillow", "yt-dlp", "faster-whisper", "edge-tts", "playwright"):
            self.assertIn(dep, req)
        # requests/urllib3 NÃO são importados por nenhum .py do projeto.
        self.assertNotIn("requests", req)

    # -- front: estados, splash, paridade, remoções ------------------------
    def test_07_front_states_present(self):
        html = (PROJECT_ROOT / "public/index.html").read_text(encoding="utf-8")
        css = (PROJECT_ROOT / "public/theme.css").read_text(encoding="utf-8")
        # F1: o JS saiu do index.html para public/js/ — os estados vivem no
        # front combinado (html + js), não mais só no index.html.
        front = html + "\n".join(
            p.read_text(encoding="utf-8")
            for p in sorted((PROJECT_ROOT / "public/js").glob("*.js")))
        for token in ("jobStatusBar", "setJobStatus", "clearJobStatus",
                      "showLibrarySkeleton", "library-error"):
            self.assertIn(token, front, token)
        for token in (".skeleton", ".job-status-bar", "@keyframes skeletonShimmer"):
            self.assertIn(token, css, token)
        # Spinner dentro do botão removido nos 4 pontos ligados à barra.
        for old in ("Cortando Respiros...</i>", "Transcrevendo com Whisper IA...</i>",
                    "Renderizando com FFmpeg...</i>", "Sintetizando Voz...</i>"):
            self.assertNotIn(old, front, old)
        self.assertNotIn("// inshot removed", front)
        # Botões do header no mínimo de toque: 5 com min-h-[44px] (3 da F5 +
        # renomear e salvar, da revisão cega) + 2 filtros da Biblioteca; o
        # botão de configurações usa w-11 h-11 (= 44px).
        self.assertGreaterEqual(front.count("min-h-[44px]"), 7)
        self.assertIn('openSettingsModal()" class="w-11 h-11', html)

    def test_08_splash_native(self):
        themes = (PROJECT_ROOT / "app/src/main/res/values/themes.xml").read_text(encoding="utf-8")
        self.assertIn("windowSplashScreenBackground", themes)
        self.assertIn("windowSplashScreenAnimatedIcon", themes)

    def test_09_dead_dirs_removed(self):
        self.assertFalse((PROJECT_ROOT / ".agents/teamwork").exists())
        self.assertFalse((PROJECT_ROOT / "android").exists())

    def test_10_studio_copy_in_sync(self):
        for name in ("index.html", "theme.css", "manifest.json"):
            self.assertTrue(
                filecmp.cmp(PROJECT_ROOT / "public" / name,
                            PROJECT_ROOT / "app/src/main/assets/studio" / name,
                            shallow=False), name)


if __name__ == "__main__":
    unittest.main()
