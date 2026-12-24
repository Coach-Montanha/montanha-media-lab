"""
Montanha Media — Testes do editor F2 (fix/editor-f2).

Cobre:
1. Presets de export por destino (engine.EXPORT_PRESETS): 4 destinos,
   dimensões/CRF/bitrate, scale filter, preset desconhecido -> None.
2. Dimensões de export no server: preset manda; sem preset, ratio +
   resolução; largura sempre par (libx264/yuv420p exige).
3. Jobs assíncronos: criação/consulta, desconhecido -> None/404,
   export async com % REAL (ffmpeg out_time_ms) até done + 1080x1920,
   preset inválido -> 400 sem criar job, transcrição async termina em
   estado terminal honesto (done ou error — faster-whisper pode não
   estar instalado; nunca % fingida no caminho).
4. Front: 07-editor-f2.js existe, é referenciado no index.html, cópia
   do studio idêntica, contém waveform (decodeAudioData), snap,
   Hormozi palavra por palavra, poll de /api/job-status e os controles
   na interface (preset, snap, ajuda, Hormozi, redoCount).
5. Compat: export síncrono legado (sem async_job, sem preset) continua.

Roda contra o servidor em 127.0.0.1 (porta efêmera). Não usa rede.
Precisa de ffmpeg/ffprobe no PATH para os testes de export.
"""

import filecmp
import http.client
import json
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

import engine  # noqa: E402
import server  # noqa: E402

PUBLIC = PROJECT_ROOT / "public"
STUDIO = PROJECT_ROOT / "app" / "src" / "main" / "assets" / "studio"
F2_JS = PUBLIC / "js" / "07-editor-f2.js"
TEST_VIDEO = PROJECT_ROOT / "uploads" / "f2_test_video.mp4"


def _read(p):
    return p.read_text(encoding="utf-8")


def _has_ffmpeg():
    return shutil.which("ffmpeg") and shutil.which("ffprobe")


class TestExportPresets(unittest.TestCase):
    def test_quatro_destinos_com_dimensoes_e_bitrate(self):
        expected = {
            "reels": (1080, 1920), "tiktok": (1080, 1920),
            "youtube": (1920, 1080), "feed": (1080, 1080),
        }
        for name, (w, h) in expected.items():
            p = engine.get_export_preset(name)
            self.assertIsNotNone(p, name)
            self.assertEqual((p["width"], p["height"]), (w, h), name)
            self.assertIn("crf", p)
            self.assertTrue(str(p["video_bitrate"]).endswith("k"), name)
            self.assertTrue(str(p["audio_bitrate"]).endswith("k"), name)
            f = engine.export_scale_filter(p)
            self.assertIn(f"scale={w}:{h}", f)
            self.assertIn(f"pad={w}:{h}", f)

    def test_preset_desconhecido_e_case_insensitive(self):
        self.assertIsNone(engine.get_export_preset("orkut"))
        self.assertIsNone(engine.get_export_preset(""))
        self.assertIsNone(engine.get_export_preset(None))
        self.assertEqual(engine.get_export_preset("Reels")["label"], "Reels 9:16")

    def test_preset_devolvido_e_copia(self):
        a = engine.get_export_preset("reels")
        a["crf"] = 99
        self.assertEqual(engine.get_export_preset("reels")["crf"], 20)


class TestExportDims(unittest.TestCase):
    def test_preset_manda_sobre_ratio_e_resolucao(self):
        preset = engine.get_export_preset("youtube")
        self.assertEqual(server._export_dims("9/16", "720p", preset), (1920, 1080))

    def test_sem_preset_ratio_mais_resolucao_e_largura_par(self):
        self.assertEqual(server._export_dims("9/16", "1080p", None), (1080, 1920))
        self.assertEqual(server._export_dims("9/16", "720p", None), (720, 1280))
        self.assertEqual(server._export_dims("9/16", "4k", None), (2160, 3840))
        self.assertEqual(server._export_dims("16/9", "720p", None), (1280, 720))
        self.assertEqual(server._export_dims("1/1", "720p", None), (720, 720))
        for ratio in ("9/16", "16/9", "1/1"):
            for res in ("720p", "1080p", "4k"):
                w, h = server._export_dims(ratio, res, None)
                self.assertEqual(w % 2, 0, f"{ratio} {res} -> largura ímpar {w}")
                self.assertEqual(h % 2, 0)


class TestJobsRegistry(unittest.TestCase):
    def test_cria_consulta_e_desconhecido(self):
        job = server._create_job("export")
        self.assertEqual(job["status"], "running")
        self.assertIsNone(job["percent"])  # sem % até haver medida real
        pub = server._get_job_public(job["job_id"])
        self.assertEqual(pub["job_id"], job["job_id"])
        self.assertIn("elapsed_s", pub)
        self.assertIsNone(server._get_job_public("naoexiste1234"))

    def test_update_job(self):
        job = server._create_job("transcribe")
        server._update_job(job["job_id"], percent=42, stage="renderizando")
        self.assertEqual(server._get_job_public(job["job_id"])["percent"], 42)


@unittest.skipUnless(_has_ffmpeg(), "ffmpeg/ffprobe ausentes")
class TestExportJobsLive(unittest.TestCase):
    test_port = 0

    @classmethod
    def setUpClass(cls):
        subprocess.run([
            "ffmpeg", "-y", "-v", "error",
            "-f", "lavfi", "-i", "testsrc=duration=2:size=320x240:rate=15",
            "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
            "-shortest", str(TEST_VIDEO),
        ], check=True, timeout=60)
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
        for f in (TEST_VIDEO,):
            f.unlink(missing_ok=True)
        for f in (server.OUTPUT_DIR).glob("montanha_f2_test_video_*.mp4"):
            f.unlink(missing_ok=True)

    def _req(self, method, path, body=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.test_port, timeout=60)
        headers = {"Content-Type": "application/json"} if body is not None else {}
        conn.request(method, path, body=json.dumps(body) if body is not None else None,
                     headers=headers)
        resp = conn.getresponse()
        data = resp.read()
        conn.close()
        return resp.status, json.loads(data.decode("utf-8"))

    def _poll_job(self, job_id, timeout_s=60):
        deadline = time.time() + timeout_s
        last = None
        while time.time() < deadline:
            status, data = self._req("GET", f"/api/job-status?job_id={job_id}")
            self.assertEqual(status, 200, data)
            last = data["job"]
            if last["status"] in ("done", "error"):
                return last
            # % real ou ausente — nunca valor fora de 0..100
            if last["percent"] is not None:
                self.assertGreaterEqual(last["percent"], 0)
                self.assertLessEqual(last["percent"], 100)
            time.sleep(0.7)
        self.fail(f"job {job_id} não terminou em {timeout_s}s; último: {last}")

    def test_job_status_desconhecido_404(self):
        status, data = self._req("GET", "/api/job-status?job_id=naoexiste1234")
        self.assertEqual(status, 404)
        self.assertEqual(data["status"], "error")

    def test_export_preset_invalido_400_sem_job(self):
        status, data = self._req("POST", "/api/export-final", {
            "video_path": TEST_VIDEO.name, "export_preset": "orkut"})
        self.assertEqual(status, 400)
        self.assertNotIn("job_id", data)

    def test_export_async_reels_com_progresso_real(self):
        status, data = self._req("POST", "/api/export-final", {
            "video_path": TEST_VIDEO.name, "export_preset": "reels",
            "async_job": True})
        self.assertEqual(status, 202, data)
        job = self._poll_job(data["job_id"])
        self.assertEqual(job["status"], "done", job)
        self.assertEqual(job["percent"], 100)
        result = job["result"]
        self.assertEqual(result["status"], "success")
        self.assertEqual(result["preset"], "Reels 9:16")
        self.assertEqual(result["resolution"], "1080x1920")
        out = Path(result["path"])
        self.assertTrue(out.exists())
        info = engine.get_video_info(str(out))
        self.assertEqual((info["width"], info["height"]), (1080, 1920))

    def test_export_sincrono_legado_continua(self):
        status, data = self._req("POST", "/api/export-final", {
            "video_path": TEST_VIDEO.name, "resolution": "720p"})
        self.assertEqual(status, 200, data)
        self.assertEqual(data["status"], "success")
        self.assertEqual(data["resolution"], "720x1280")
        Path(data["path"]).unlink(missing_ok=True)

    def test_transcricao_async_estado_terminal_honesto(self):
        # faster-whisper pode não estar instalado: o job termina em error
        # com a mensagem real; se estiver, termina done. Nunca % fingida.
        status, data = self._req("POST", "/api/auto-captions", {
            "video_path": TEST_VIDEO.name, "async_job": True})
        self.assertIn(status, (200, 202), data)
        if status == 200:
            self.assertEqual(data["status"], "error")  # engine indisponível
            return
        job = self._poll_job(data["job_id"], timeout_s=120)
        self.assertIn(job["status"], ("done", "error"), job)
        if job["status"] == "done":
            self.assertEqual(job["percent"], 100)
            self.assertIn("words", job["result"])
        else:
            self.assertTrue(job["error"], job)


class TestFrontF2(unittest.TestCase):
    def test_modulo_existe_e_referenciado_e_sincronizado(self):
        self.assertTrue(F2_JS.is_file())
        html = _read(PUBLIC / "index.html")
        self.assertIn('src="js/07-editor-f2.js"', html)
        self.assertTrue(filecmp.cmp(F2_JS, STUDIO / "js" / "07-editor-f2.js",
                                    shallow=False))

    def test_controles_na_interface(self):
        html = _read(PUBLIC / "index.html")
        for marker in ('id="selExportPreset"', 'id="exportPresetDetails"',
                       'id="btnSnapToggle"', 'id="btnShortcuts"',
                       'id="shortcutsModal"', 'id="btnHormoziWord"',
                       'id="redoCount"', 'f2ZoomFit()'):
            self.assertIn(marker, html, marker)
        for preset in ('value="reels"', 'value="tiktok"',
                       'value="youtube"', 'value="feed"'):
            self.assertIn(preset, html, preset)

    def test_modulo_tem_as_f2_sem_percentual_falso(self):
        js = _read(F2_JS)
        for marker in ("decodeAudioData", "f2SnapTime", "F2_SNAP_TOL_S",
                       "f2ApplyHormoziPreset", "/api/job-status",
                       "f2PollJob", "F2_HISTORY_LIMIT",
                       "export_preset", "async_job"):
            self.assertIn(marker, js, marker)
        # Progresso: % só vem de job.percent (medido no servidor).
        self.assertIn("job.percent", js)
        self.assertNotIn("Math.random()", js)

    def test_css_f2(self):
        css = _read(PUBLIC / "theme.css")
        self.assertIn(".f2-waveform", css)
        self.assertIn(".job-status-fill.determinate", css)
        self.assertIn(".f2-toggle-on", css)

    def test_server_tem_progresso_real_ffmpeg(self):
        srv = _read(PROJECT_ROOT / "server.py")
        self.assertIn("out_time_ms=", srv)
        self.assertIn("/api/job-status", srv)
        self.assertIn("async_job", srv)

    @unittest.skipUnless(shutil.which("node"), "node ausente")
    def test_js_sintaxe_valida(self):
        for js_file in sorted((PUBLIC / "js").glob("*.js")):
            r = subprocess.run(["node", "--check", str(js_file)],
                               capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, f"{js_file.name}: {r.stderr}")


if __name__ == "__main__":
    unittest.main()
