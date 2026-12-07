"""
Montanha Media — Testes dos endpoints fantasmas (fix/endpoints-fantasmas).

Antes: /api/beat-detect, /api/extract-audio, /api/capture-frame,
/api/cut-silence, /api/tts/generate e /api/adb-pull-redmi eram chamados pelo
front mas não existiam no server.py (só 404). Agora cada um existe — ou
implementado, ou (nenhum caso nesta frente) removido do front.

Cobre: detecção de batidas REAL (picos de energia, não grade fixa),
extração de áudio, captura de quadro, AutoCut (incl. vídeo mudo),
alias /api/tts/generate (incl. rate:0 do mobile), adb-pull-redmi sem adb
(erro honesto) e o bug SRT ",1000" (fmt_time_srt com carry-over).

Roda contra o servidor em 127.0.0.1 — o token efêmero não é exigido de
clientes loopback. Mídia sintética é gerada em DOWNLOADS_DIR e apagada
no tearDownClass, junto com os arquivos de saída.
"""

import json
import math
import os
import struct
import subprocess
import sys
import threading
import time
import unittest
import urllib.error
import urllib.request
import wave
from pathlib import Path

PROJECT_ROOT = Path(__file__).parent.parent.resolve()
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

import engine
import server


def _make_wav(path, segments):
    """segments: lista de (dur_s, freq_ou_None). None = silêncio."""
    sr = 16000
    frames = bytearray()
    for dur, freq in segments:
        n = int(sr * dur)
        for i in range(n):
            t = i / sr
            v = 0.0
            if freq:
                v = 0.5 * math.sin(2 * math.pi * freq * t)
            frames += struct.pack("<h", int(max(-1, min(1, v)) * 32767))
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(bytes(frames))


def _make_clicks_wav(path):
    """Cliques curtos em 0.5, 1.0, ..., 3.5s sobre tom baixo."""
    sr = 16000
    frames = bytearray()
    for i in range(int(sr * 4.0)):
        t = i / sr
        v = 0.02 * math.sin(2 * math.pi * 220 * t)
        for b in [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5]:
            if b <= t < b + 0.02:
                v = 0.9 * math.sin(2 * math.pi * 1200 * (t - b))
        frames += struct.pack("<h", int(max(-1, min(1, v)) * 32767))
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(bytes(frames))


def _ffmpeg(*args, timeout=60):
    subprocess.run(["ffmpeg", "-hide_banner", "-y", *args],
                   capture_output=True, text=True, check=True, timeout=timeout)


class TestEndpointsFantasmas(unittest.TestCase):
    test_port = 4197
    created = []

    @classmethod
    def setUpClass(cls):
        cls.httpd = server.ThreadingHTTPServer(
            ("127.0.0.1", cls.test_port), server.UnifiedMediaStudioHandler)
        cls.server_thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.server_thread.start()
        time.sleep(0.5)

        dl = server.DOWNLOADS_DIR
        cls.clicks = dl / "ghost_clicks.wav"
        _make_clicks_wav(cls.clicks)
        cls.created.append(cls.clicks)

        # Vídeo com tom contínuo (sem silêncio, sem batidas).
        cls.tone_mp4 = dl / "ghost_tone.mp4"
        _ffmpeg("-f", "lavfi", "-i", "testsrc=s=320x240:d=4",
                "-f", "lavfi", "-i", "sine=frequency=440:d=4",
                "-t", "4", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                "-c:a", "aac", str(cls.tone_mp4))
        cls.created.append(cls.tone_mp4)

        # Vídeo com silêncio no meio (1.0–2.5s) para o AutoCut cortar.
        gap_wav = dl / "ghost_gap.wav"
        _make_wav(gap_wav, [(1.0, 440), (1.5, None), (1.5, 440)])
        cls.created.append(gap_wav)
        cls.gap_mp4 = dl / "ghost_gap.mp4"
        _ffmpeg("-i", str(gap_wav), "-f", "lavfi", "-i", "testsrc=s=320x240:d=4",
                "-t", "4", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                "-c:a", "aac", str(cls.gap_mp4))
        cls.created.append(cls.gap_mp4)

        # Vídeo sem nenhuma faixa de áudio.
        cls.noaudio_mp4 = dl / "ghost_noaudio.mp4"
        _ffmpeg("-f", "lavfi", "-i", "testsrc=s=320x240:d=3",
                "-t", "3", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                "-an", str(cls.noaudio_mp4))
        cls.created.append(cls.noaudio_mp4)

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

    # -- helpers ------------------------------------------------------------
    def _post(self, path, payload):
        url = f"http://127.0.0.1:{self.test_port}{path}"
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(url, data=data,
                                     headers={"Content-Type": "application/json"},
                                     method="POST")
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8")
            try:
                return e.code, json.loads(body)
            except Exception:
                return e.code, {"raw": body}

    def _track(self, path):
        if path:
            self.created.append(Path(path))

    # -- engine: SRT ---------------------------------------------------------
    def test_01_srt_timestamp_never_1000(self):
        """Probe discriminante do bug ,1000: 5.9996s deve virar 06,000."""
        self.assertEqual(engine.fmt_time_srt(5.9996), "00:00:06,000")
        self.assertEqual(engine.fmt_time_srt(59.9999), "00:01:00,000")
        self.assertEqual(engine.fmt_time_srt(0.0), "00:00:00,000")
        self.assertEqual(engine.fmt_time_ass(5.999), "0:00:06.00")

    # -- engine: beat-detect real -------------------------------------------
    def test_02_beats_are_real_not_a_fixed_grid(self):
        """Cliques em 0.5s: batidas perto deles (±0.15s). Tom contínuo: 0."""
        res = engine.detect_beats(str(self.clicks))
        self.assertEqual(res["status"], "success")
        self.assertEqual(res["count"], 7)
        for got, want in zip(res["beats"], [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5]):
            self.assertAlmostEqual(got, want, delta=0.15)
        self.assertAlmostEqual(res["bpm"], 120.0, delta=10.0)
        # A grade fixa antiga devolveria batidas aqui — o tom não tem onsets.
        res2 = engine.detect_beats(str(self.tone_mp4))
        self.assertEqual(res2["count"], 0)

    def test_03_beats_no_audio_is_an_error(self):
        with self.assertRaises(ValueError):
            engine.detect_beats(str(self.noaudio_mp4))

    # -- engine: cut-silence --------------------------------------------------
    def test_04_cut_silence_mute_and_no_audio_do_not_crash(self):
        """Vídeo sem faixa de áudio: sem silêncio a cortar, sem quebrar."""
        res = engine.cut_silence(str(self.noaudio_mp4), str(server.OUTPUT_DIR / "ghost_cut.mp4"))
        self.assertEqual(res["status"], "no_silence_found")

    # -- API: extract-audio ---------------------------------------------------
    def test_05_extract_audio_success(self):
        status, data = self._post("/api/extract-audio", {"video_path": str(self.tone_mp4)})
        self.assertEqual(status, 200, f"Failed: {data}")
        self.assertEqual(data.get("status"), "success")
        self.assertTrue(data["output_filename"].endswith(".mp3"))
        self.assertTrue(os.path.exists(data["output_path"]))
        self._track(data["output_path"])

    def test_06_extract_audio_no_audio_track(self):
        status, data = self._post("/api/extract-audio", {"video_path": str(self.noaudio_mp4)})
        self.assertEqual(status, 400)
        self.assertEqual(data.get("status"), "error")
        self.assertIn("sem faixa de áudio", data.get("message", ""))

    def test_07_extract_audio_missing_file(self):
        status, data = self._post("/api/extract-audio", {"video_path": "nao_existe.mp4"})
        self.assertEqual(status, 400)
        self.assertEqual(data.get("status"), "error")

    # -- API: capture-frame ---------------------------------------------------
    def test_08_capture_frame_success(self):
        status, data = self._post("/api/capture-frame",
                                   {"video_path": str(self.tone_mp4), "timestamp_sec": 1.0})
        self.assertEqual(status, 200, f"Failed: {data}")
        self.assertEqual(data.get("status"), "success")
        self.assertTrue(data["filename"].endswith(".png"))
        self.assertTrue(os.path.exists(data["image_path"]))
        self._track(data["image_path"])

    def test_09_capture_frame_timestamp_out_of_range(self):
        status, data = self._post("/api/capture-frame",
                                   {"video_path": str(self.tone_mp4), "timestamp_sec": 99.0})
        self.assertEqual(status, 400)
        self.assertEqual(data.get("status"), "error")

    def test_10_capture_frame_audio_only_file(self):
        status, data = self._post("/api/capture-frame",
                                   {"video_path": str(self.clicks), "timestamp_sec": 1.0})
        self.assertEqual(status, 400)
        self.assertIn("sem faixa de vídeo", data.get("message", ""))

    # -- API: cut-silence ------------------------------------------------------
    def test_11_cut_silence_cuts_the_gap(self):
        status, data = self._post("/api/cut-silence",
                                   {"video_path": str(self.gap_mp4),
                                    "noise_db": -30.0, "min_silence_sec": 0.25})
        self.assertEqual(status, 200, f"Failed: {data}")
        self.assertEqual(data.get("status"), "success")
        self.assertGreaterEqual(data.get("cuts_applied", 0), 1)
        self.assertGreater(data.get("saved_seconds", 0), 0)
        self.assertTrue(os.path.exists(data["output_path"]))
        self._track(data["output_path"])

    def test_12_cut_silence_no_silence_is_honest_success(self):
        """Tom contínuo: nada a cortar — success com 0 cortes, não erro."""
        status, data = self._post("/api/cut-silence", {"video_path": str(self.tone_mp4)})
        self.assertEqual(status, 200, f"Failed: {data}")
        self.assertEqual(data.get("status"), "success")
        self.assertEqual(data.get("cuts_applied"), 0)

    # -- API: beat-detect ------------------------------------------------------
    def test_13_beat_detect_endpoint(self):
        status, data = self._post("/api/beat-detect", {"video_path": str(self.clicks)})
        self.assertEqual(status, 200, f"Failed: {data}")
        self.assertEqual(data.get("status"), "success")
        self.assertEqual(data.get("count"), 7)
        self.assertAlmostEqual(data.get("bpm", 0), 120.0, delta=10.0)

    def test_14_beat_detect_no_audio(self):
        status, data = self._post("/api/beat-detect", {"video_path": str(self.noaudio_mp4)})
        self.assertEqual(status, 400)
        self.assertEqual(data.get("status"), "error")

    # -- API: tts/generate (alias) ----------------------------------------------
    def test_15_tts_generate_alias_works_like_tts(self):
        """O front mobile chama /api/tts/generate com rate/pitch numéricos."""
        status, data = self._post("/api/tts/generate",
                                   {"text": "Olá, teste de voz.",
                                    "voice": "pt-BR-FranciscaNeural",
                                    "rate": 0, "pitch": 0})
        self.assertEqual(status, 200, f"Failed: {data}")
        self.assertEqual(data.get("status"), "success")
        self.assertTrue(data["filename"].endswith(".mp3"))
        self.assertTrue(os.path.exists(data["server_path"]))
        self._track(data["server_path"])

    # -- API: adb-pull-redmi ------------------------------------------------------
    def test_16_adb_pull_without_adb_is_honest_error_not_404(self):
        status, data = self._post("/api/adb-pull-redmi", {})
        self.assertNotEqual(status, 404, "Endpoint ainda não existe")
        self.assertEqual(data.get("status"), "error")
        self.assertIn("ADB", data.get("message", ""))

    # -- ressalvas da revisão cega ------------------------------------------------
    def test_18_cut_silence_audio_only_file(self):
        """Arquivo só-áudio com gap: corta sem precisar de faixa de vídeo."""
        status, data = self._post("/api/cut-silence",
                                   {"video_path": str(server.DOWNLOADS_DIR / "ghost_gap.wav")})
        # ghost_gap.wav é só-áudio (tom-silêncio-tom); o endpoint aceita.
        self.assertEqual(status, 200, f"Failed: {data}")
        self.assertEqual(data.get("status"), "success")
        self.assertGreaterEqual(data.get("cuts_applied", 0), 1)
        self.assertTrue(os.path.exists(data["output_path"]))
        self._track(data["output_path"])

    def test_19_capture_frame_nan_timestamp_rejected(self):
        status, data = self._post("/api/capture-frame",
                                   {"video_path": str(self.tone_mp4),
                                    "timestamp_sec": float("nan")})
        self.assertEqual(status, 400)
        self.assertEqual(data.get("status"), "error")

    def test_20_cut_silence_invalid_params_rejected(self):
        for payload in ({"video_path": str(self.gap_mp4), "noise_db": float("nan")},
                        {"video_path": str(self.gap_mp4), "min_silence_sec": -1},
                        {"video_path": str(self.gap_mp4), "noise_db": -200}):
            status, data = self._post("/api/cut-silence", payload)
            self.assertEqual(status, 400, f"Payload aceito indevidamente: {payload} -> {data}")
            self.assertEqual(data.get("status"), "error")

    def test_21_cut_silence_fully_silent_audio_is_no_silence_found(self):
        """Áudio totalmente silencioso: devolve o original, não clipe vazio."""
        import wave as _wave
        silent = server.DOWNLOADS_DIR / "ghost_silent.wav"
        _make_wav(silent, [(3.0, None)])
        self.created.append(silent)
        res = engine.cut_silence(str(silent), str(server.OUTPUT_DIR / "ghost_silent_cut.mp4"))
        self.assertEqual(res["status"], "no_silence_found")
        self.assertEqual(res["output"], str(silent))

    # -- front: nenhum botão chama rota inexistente -------------------------------
    def test_17_front_calls_only_existing_endpoints(self):
        """Grep de guarda: todo fetch /api/* do front tem endpoint no server."""
        import re
        html = (server.PUBLIC_DIR / "index.html").read_text(encoding="utf-8")
        called = set(re.findall(r"fetch\('(/api/[a-z0-9/_-]+)'", html))
        src = (PROJECT_ROOT / "server.py").read_text(encoding="utf-8")
        known = set(re.findall(r'["\'](/api/[a-z0-9/_-]+)["\']', src))
        # Rotas GET/alias conhecidas fora do do_POST JSON.
        known |= {"/api/tts/voices", "/api/tts-voices", "/api/adb-camera",
                  "/api/list-media", "/api/list-projects", "/api/projects"}
        missing = {c for c in called if c not in known and not c.startswith("/api/list")}
        self.assertEqual(missing, set(), f"Front chama endpoints inexistentes: {missing}")


if __name__ == "__main__":
    unittest.main()
