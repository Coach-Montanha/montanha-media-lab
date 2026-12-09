"""
Montanha Media — Unified 24/7 Local & Cloud Server
Consolidates:
- HTTP 206 Byte-Range Streaming (Zero-buffer playback)
- Multi-track Video Editor APIs (AutoCut, Export, Cloud Import, Silence Detection)
- PDF Intelligence Pro (Chapter Indexer & 5-in-1 Social Suite)
- Social Downloader (yt-dlp for TikTok, Instagram, YouTube)
- Photo & Lighting Analyzer (Pillow 32x32)
"""

import math
import os
import time
import sys
import json
import uuid
import re
import shutil
import socket
import ipaddress
import secrets
import http.cookies
import hashlib
import subprocess
import threading
import mimetypes
import urllib.parse
import urllib.request
from pathlib import Path
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
import asyncio
try:
    import edge_tts
except ImportError:
    edge_tts = None
from PIL import Image

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

# Directories & Configuration
BASE_DIR = Path(__file__).parent.resolve()
PUBLIC_DIR = BASE_DIR / "public"
PUBLIC_DIR.mkdir(parents=True, exist_ok=True)

# Shared Media Storage (Windows & Termux Android)
if sys.platform == "win32":
    DOWNLOADS_DIR = Path.home() / "Downloads"
else:
    DOWNLOADS_DIR = None
    for _cand in [Path("/storage/emulated/0/Download"), Path("/sdcard/Download"), Path.home() / "storage" / "downloads"]:
        try:
            if _cand.exists() and os.access(_cand, os.W_OK):
                DOWNLOADS_DIR = _cand
                break
        except Exception:
            pass
    if not DOWNLOADS_DIR:
        DOWNLOADS_DIR = Path.home() / "Downloads"
DOWNLOADS_DIR.mkdir(parents=True, exist_ok=True)

UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
OUTPUT_DIR = BASE_DIR / "exports"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
PROJECTS_DIR = BASE_DIR / "projects"
PROJECTS_DIR.mkdir(parents=True, exist_ok=True)

# Import engine if available
try:
    import engine
except ImportError:
    engine = None

PDF_CACHE = {"texto_completo": "", "secoes": []}

# ---------------------------------------------------------------------------
# F2 — Jobs assíncronos com progresso REAL (sem % inventada).
# Um job é criado por POST com async_job=true e consultado por
# GET /api/job-status?job_id=... . `percent` só existe quando o backend
# mede de verdade (export: out_time_ms do ffmpeg / duração via ffprobe).
# Transcrição Whisper não reporta progresso: percent fica None e o front
# mostra estado honesto (estágio + tempo decorrido), nunca % estimada.
# Jobs ficam só em memória e expiram após 1h (limpeza preguiçosa no get).
# ---------------------------------------------------------------------------
_JOBS = {}
_JOBS_LOCK = threading.Lock()
_JOB_TTL_SECONDS = 3600


def _create_job(kind):
    job_id = uuid.uuid4().hex[:12]
    job = {
        "job_id": job_id, "kind": kind, "status": "running",
        "stage": "iniciando", "percent": None, "message": "",
        "created_at": time.time(), "result": None, "error": None,
    }
    with _JOBS_LOCK:
        _JOBS[job_id] = job
    return job


def _update_job(job_id, **fields):
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if job:
            job.update(fields)


def _get_job_public(job_id):
    now = time.time()
    with _JOBS_LOCK:
        for old_id in [j for j, v in _JOBS.items()
                       if now - v["created_at"] > _JOB_TTL_SECONDS]:
            del _JOBS[old_id]
        job = _JOBS.get(job_id)
        if not job:
            return None
        return {
            "job_id": job["job_id"], "kind": job["kind"],
            "status": job["status"], "stage": job["stage"],
            "percent": job["percent"], "message": job["message"],
            "elapsed_s": round(now - job["created_at"], 1),
            "result": job["result"], "error": job["error"],
        }


def _export_dims(ratio, resolution, preset):
    """Canvas (w, h) do export: preset manda; senão ratio + resolução."""
    if preset:
        return int(preset["width"]), int(preset["height"])
    label = (resolution if isinstance(resolution, str) else "1080p") or "1080p"
    label = label.strip().lower()
    heights = {"720p": 720, "1080p": 1080, "4k": 2160}
    main = heights.get(label, 1080)
    # O rótulo é o lado maior do canvas: em 16:9 é a altura (1920x1080),
    # em 9:16 é a largura (1080x1920), em 1:1 os dois lados.
    if ratio in ("16/9", "16:9"):
        w, h = int(main * 16 / 9), main
    elif ratio in ("1/1", "1:1"):
        w, h = main, main
    else:
        w, h = main, int(main * 16 / 9)
    # libx264 (yuv420p) exige dimensões pares.
    return w - (w % 2), h - (h % 2)


def _run_export_ffmpeg(params, progress_cb=None):
    """Executa o export final com ffmpeg. Retorna (dict, http_status).

    params: video_path, ass_path, ratio, resolution, preset_name,
    filter_name, mute_video_audio, extra_audio_path.
    progress_cb(percent:int|None, stage:str): chamado com % REAL
    (out_time_ms/duração) quando a duração é conhecida; senão não é
    chamado com percent — o chamador mantém o estado honesto.
    """
    video_path = params["video_path"]
    ass_path = params.get("ass_path")
    ratio = params.get("ratio") or "9/16"
    preset = None
    if engine is not None and params.get("preset_name"):
        preset = engine.get_export_preset(params["preset_name"])
        if preset is None:
            return {"status": "error",
                    "message": f"Preset de export desconhecido: {params['preset_name']}"}, 400
    if preset:
        ratio = preset["ratio"]
    w, h = _export_dims(ratio, params.get("resolution"), preset)
    scale_filter = (engine.export_scale_filter(preset) if preset else
                    f"scale={w}:{h}:force_original_aspect_ratio=decrease,"
                    f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:black")
    timestamp = int(time.time())
    out_name = f"montanha_{Path(video_path).stem}_{timestamp}.mp4"
    out_final = OUTPUT_DIR / out_name
    ffmpeg_bin = shutil.which("ffmpeg") or "ffmpeg"
    cmd = [ffmpeg_bin, "-y", "-i", str(video_path)]
    has_extra_audio = bool(params.get("extra_audio_path")
                           and os.path.exists(params["extra_audio_path"]))
    if has_extra_audio:
        cmd.extend(["-i", str(params["extra_audio_path"])])
    vf_parts = [scale_filter]
    filter_chain = ""
    if engine is not None and isinstance(params.get("filter_name"), str) and params.get("filter_name"):
        filter_chain = engine.get_filter_complex_chain(params["filter_name"])
    if filter_chain:
        vf_parts.append(filter_chain)
    if ass_path and os.path.exists(ass_path):
        escaped_ass = str(Path(ass_path).resolve()).replace("\\", "/").replace(":", "\\:")
        vf_parts.append(f"subtitles='{escaped_ass}'")
    cmd.extend(["-vf", ",".join(vf_parts)])
    if params.get("mute_video_audio") and not has_extra_audio:
        cmd.append("-an")
    elif has_extra_audio:
        cmd.extend(["-map", "0:v:0", "-map", "1:a:0", "-c:a", "aac",
                    "-b:a", preset["audio_bitrate"] if preset else "192k"])
    else:
        cmd.extend(["-c:a", "aac", "-b:a",
                    preset["audio_bitrate"] if preset else "192k"])
    if preset:
        cmd.extend(["-c:v", "libx264", "-preset", preset["preset"],
                    "-crf", str(preset["crf"]), "-b:v", preset["video_bitrate"],
                    "-maxrate", preset["video_bitrate"],
                    "-bufsize", str(int(preset["video_bitrate"][:-1]) * 2) + "k",
                    "-pix_fmt", "yuv420p", "-movflags", "+faststart"])
    else:
        cmd.extend(["-c:v", "libx264", "-preset", "veryfast", "-crf", "22",
                    "-pix_fmt", "yuv420p", "-movflags", "+faststart"])
    cmd.append(str(out_final))
    duration = 0.0
    if engine is not None:
        try:
            duration = float(engine.get_video_info(str(video_path)).get("duration") or 0)
        except Exception:
            duration = 0.0
    try:
        if progress_cb is not None and duration > 0:
            # -progress é opção de saída: vai antes do arquivo de saída.
            # stderr vai para arquivo temporário (evita deadlock do PIPE
            # cheio enquanto lemos o stdout de progresso).
            import tempfile
            prog_cmd = cmd[:-1] + ["-progress", "pipe:1", "-nostats", cmd[-1]]
            err_tmp = tempfile.TemporaryFile(mode="w+", encoding="utf-8", errors="replace")
            proc = subprocess.Popen(prog_cmd, stdout=subprocess.PIPE,
                                    stderr=err_tmp, text=True)
            try:
                for line in proc.stdout:
                    line = line.strip()
                    if line.startswith("out_time_ms="):
                        try:
                            ms = int(line.split("=", 1)[1])
                            pct = min(99, max(0, int(ms / (duration * 1000) * 100)))
                            progress_cb(pct, "renderizando")
                        except ValueError:
                            pass
                proc.wait(timeout=600)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
                err_tmp.close()
                return {"status": "error", "message": "Export excedeu o tempo limite (600s)"}, 500
            err_tmp.seek(0)
            err = err_tmp.read()
            err_tmp.close()
            if proc.returncode == 0 and out_final.exists():
                progress_cb(100, "concluído")
            else:
                return {"status": "error",
                        "message": f"Falha na renderização: {(err or '')[-400:] or 'Erro desconhecido no FFmpeg'}"}, 500
        else:
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
            if res.returncode != 0 or not out_final.exists():
                err_out = res.stderr[-400:] if res.stderr else "Erro desconhecido no FFmpeg"
                return {"status": "error", "message": f"Falha na renderização: {err_out}"}, 500
    except Exception as err:
        return {"status": "error", "message": f"Erro na execução da renderização: {str(err)}"}, 500
    return {
        "status": "success",
        "download_url": f"/download?file={urllib.parse.quote(str(out_final))}&name={urllib.parse.quote(out_name)}&download=1",
        "stream_url": f"/stream?file={urllib.parse.quote(str(out_final))}",
        "filename": out_name, "path": str(out_final),
        "preset": preset["label"] if preset else None,
        "resolution": f"{w}x{h}",
    }, 200


def _run_export_job(job_id, params):
    _update_job(job_id, stage="renderizando",
                message="Renderizando vídeo final com FFmpeg…")

    def _cb(pct, stage):
        _update_job(job_id, percent=pct, stage=stage)

    try:
        result, _status = _run_export_ffmpeg(params, progress_cb=_cb)
    except Exception as err:  # noqa: BLE001 — job nunca pode morrer em silêncio
        _update_job(job_id, status="error", stage="erro", message=str(err),
                    error=str(err))
        return
    if result.get("status") == "success":
        _update_job(job_id, status="done", stage="concluído", percent=100,
                    message="Vídeo renderizado", result=result)
    else:
        _update_job(job_id, status="error", stage="erro",
                    message=result.get("message", "Falha na renderização"),
                    error=result.get("message"))


def _run_transcribe_job(job_id, video_path, srt_out, ass_out, lang):
    # O Whisper não expõe progresso: percent fica None de propósito.
    _update_job(job_id, stage="carregando_modelo",
                message="Carregando modelo Whisper…")
    _update_job(job_id, stage="transcrevendo",
                message="Transcrevendo áudio com Whisper…")
    try:
        res = engine.generate_subtitles(video_path, srt_out, ass_out,
                                        model_size="tiny", language=lang)
        _update_job(job_id, status="done", stage="concluído", percent=100,
                    message="Transcrição concluída", result=res)
    except Exception as err:  # noqa: BLE001 — job nunca pode morrer em silêncio
        _update_job(job_id, status="error", stage="erro", message=str(err),
                    error=str(err))


# ---------------------------------------------------------------------------
# Segurança — fix/seguranca-servidor-p0
# ---------------------------------------------------------------------------
# Bind padrão: só localhost. Expor na LAN exige MONTANHA_HOST=0.0.0.0 explícito
# (nesse caso, defina MONTANHA_TOKEN — ver _require_token abaixo).
MONTANHA_HOST = os.environ.get("MONTANHA_HOST", "127.0.0.1")
# Limite de upload (MB) e tamanho máximo de corpo JSON (bytes).
MAX_UPLOAD_BYTES = int(os.environ.get("MONTANHA_MAX_UPLOAD_MB", "500")) * 1024 * 1024
MAX_JSON_BYTES = 10 * 1024 * 1024
ALLOWED_UPLOAD_EXTS = {
    ".mp4", ".mov", ".mkv", ".webm", ".avi",
    ".mp3", ".wav", ".aac", ".m4a", ".ogg", ".flac",
    ".png", ".jpg", ".jpeg", ".gif", ".webp",
}
# Token local para rotas /api/ mutantes. Se MONTANHA_TOKEN estiver definido ele
# é exigido de TODOS os clientes; senão, gera-se um token efêmero por boot e
# ele só é exigido de clientes fora do loopback (o front local, servido na
# mesma origem, continua funcionando sem configuração extra).
MONTANHA_TOKEN_EXPLICIT = bool(os.environ.get("MONTANHA_TOKEN"))
AUTH_TOKEN = os.environ.get("MONTANHA_TOKEN") or secrets.token_urlsafe(32)
# Rotas POST /api/ que alteram estado (exigem token conforme _require_token).
MUTATING_API_PATHS = {
    "/api/import-cloud-url", "/api/tts", "/api/silence-detect",
    "/api/detect-silence", "/api/generate-subtitles", "/api/auto-captions",
    "/api/cleanup-tts-cache", "/api/export-final", "/api/save-project",
    "/api/load-project", "/api/delete-project", "/api/delete-media",
    "/api/save-caption-segments", "/api/open-folder", "/api/upload",
    "/api/extract-audio", "/api/capture-frame", "/api/cut-silence",
    "/api/beat-detect", "/api/tts/generate", "/api/adb-pull-redmi",
    "/",  # POST multipart do front (download_url, transcrever, pdf, foto)
}
# Hosts permitidos para download (TikTok / Instagram / YouTube + CDNs deles).
DOWNLOAD_ALLOWED_HOSTS = (
    "tiktok.com", "instagram.com", "youtube.com", "youtu.be",
    "youtube-nocookie.com", "tiktokcdn.com", "cdninstagram.com",
    "fbcdn.net", "googlevideo.com", "ytimg.com",
)


def _is_within(path: Path, base: Path) -> bool:
    try:
        return path.is_relative_to(base)
    except Exception:
        return False


def _allowed_media_dirs():
    return [d.resolve() for d in (DOWNLOADS_DIR, UPLOAD_DIR, OUTPUT_DIR)]


def _resolve_media_path(value):
    """Resolve um caminho de mídia SOMENTE dentro dos diretórios permitidos.

    Aceita caminho absoluto (precisa estar dentro de Downloads/uploads/exports)
    ou nome relativo (procurado dentro desses diretórios). Retorna o Path
    resolvido ou None quando fora da allowlist / inexistente (relativo).
    """
    if not value:
        return None
    value = str(value).strip()
    if not value:
        return None
    p = Path(value)
    if p.is_absolute():
        try:
            resolved = p.resolve()
        except Exception:
            return None
        if any(_is_within(resolved, d) for d in _allowed_media_dirs()):
            return resolved
        return None
    for base in _allowed_media_dirs():
        try:
            candidate = (base / value).resolve()
        except Exception:
            continue
        if _is_within(candidate, base) and candidate.exists() and candidate.is_file():
            return candidate
    return None


def _validate_project_id(pid):
    """IDs de projeto: só [A-Za-z0-9_-], até 64 chars. Rejeita ../, / e vazio."""
    if isinstance(pid, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,64}", pid):
        return pid
    return None


def _validate_download_url(url):
    """Valida URL de download contra SSRF. Retorna (True, '') ou (False, motivo)."""
    if not url or not isinstance(url, str):
        return False, "URL vazia"
    parsed = urllib.parse.urlparse(url.strip())
    if parsed.scheme not in ("http", "https"):
        return False, "Só são aceitas URLs http(s)"
    if parsed.username or parsed.password:
        return False, "URL com credenciais não é permitida"
    host = (parsed.hostname or "").lower()
    if not host:
        return False, "URL sem host"
    if not any(host == h or host.endswith("." + h) for h in DOWNLOAD_ALLOWED_HOSTS):
        return False, f"Host não permitido para download: {host} (só TikTok, Instagram e YouTube)"
    try:
        infos = socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)
    except Exception:
        return False, f"Não foi possível resolver o host: {host}"
    for info in infos:
        try:
            ip = ipaddress.ip_address(info[4][0])
        except Exception:
            continue
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved or ip.is_unspecified:
            return False, f"Host resolve para IP privado/reservado: {ip}"
    return True, ""


def _clean_media_param(value):
    """Tira prefixos /media/ e /stream?file= que o front manda às vezes."""
    if value is None:
        return ""
    clean = str(value).strip()
    if clean.startswith("/media/"):
        clean = clean[len("/media/"):]
    elif "/stream?file=" in clean:
        clean = urllib.parse.unquote(clean.split("file=", 1)[1])
    return clean


def _adb_pull_latest_video():
    """Puxa o vídeo mais recente da câmera do Redmi 12 via adb.

    Retorna (True, dict) ou (False, mensagem). O dict tem filename, path
    (local), url (/stream) e duration (quando dá para medir).
    """
    if not shutil.which("adb"):
        return False, "ADB não encontrado neste aparelho/servidor"
    try:
        cmd = ["adb", "shell", "ls", "-t", "/sdcard/DCIM/Camera/*.mp4"]
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=5)
        files = [ln.strip() for ln in res.stdout.split("\n") if ln.strip().endswith(".mp4")]
        if not files:
            return False, "Nenhum vídeo encontrado na câmera do Redmi 12"
        latest_remote = files[0]
        local_name = Path(latest_remote).name
        local_dest = DOWNLOADS_DIR / local_name
        if local_dest.exists():
            local_dest = DOWNLOADS_DIR / f"{local_dest.stem}_{uuid.uuid4().hex[:6]}{local_dest.suffix}"
            local_name = local_dest.name
        subprocess.run(["adb", "pull", latest_remote, str(local_dest)], check=True, timeout=30)
        duration = 0.0
        if engine:
            try:
                duration = float(engine.get_video_info(str(local_dest)).get("duration", 0.0))
            except Exception:
                duration = 0.0
        return True, {
            "filename": local_name,
            "path": str(local_dest),
            "server_path": str(local_dest),
            "url": f"/stream?file={urllib.parse.quote(str(local_dest))}",
            "download_url": f"/stream?file={urllib.parse.quote(str(local_dest))}",
            "info": {"duration": round(duration, 2)},
        }
    except subprocess.TimeoutExpired:
        return False, "ADB demorou demais (timeout)"
    except Exception as e:
        return False, f"Erro ADB: {str(e)}"


def _allowed_cors_origins():
    origins = {"http://localhost", "http://127.0.0.1"}
    extra = os.environ.get("MONTANHA_CORS_ORIGINS", "")
    for item in extra.split(","):
        item = item.strip()
        if item:
            origins.add(item.rstrip("/"))
    return origins


def _cors_origin_allowed(origin):
    if not origin:
        return False
    parsed = urllib.parse.urlparse(origin)
    host = (parsed.hostname or "").lower()
    if host in ("localhost", "127.0.0.1", "::1"):
        return True
    return origin.rstrip("/") in _allowed_cors_origins()

def notify_android_media_scanner(file_path: str):
    """Notifica o scanner do Android para que o arquivo apareça instantaneamente na galeria e downloads."""
    fp_str = str(file_path)
    # 1. Termux API media scanner
    if shutil.which("termux-media-scan"):
        try:
            subprocess.run(["termux-media-scan", fp_str], capture_output=True, timeout=5)
        except Exception:
            pass
    # 2. Android am broadcast media scan fallback
    if shutil.which("am"):
        try:
            subprocess.run([
                "am", "broadcast",
                "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE",
                "-d", f"file://{fp_str}"
            ], capture_output=True, timeout=5)
        except Exception:
            pass

def dividir_em_capitulos(texto):
    linhas = texto.split("\n")
    secoes = []
    bloco = []
    titulo = "Início / Introdução"
    padrao = re.compile(r'^(cap[ií]tulo|cap\.|se[çc][aã]o|m[oó]dulo|parte|\d+\.|\d+\s+[A-Z])', re.IGNORECASE)

    for l in linhas:
        s = l.strip()
        if not s: continue
        if len(s) < 60 and padrao.match(s):
            if bloco:
                secoes.append({"titulo": titulo, "texto": "\n".join(bloco).strip()})
                bloco = []
            titulo = s
        else:
            bloco.append(l)

    if bloco:
        secoes.append({"titulo": titulo, "texto": "\n".join(bloco).strip()})
    if len(secoes) <= 1:
        palavras = texto.split()
        secoes = []
        for i in range(0, len(palavras), 1800):
            secoes.append({"titulo": f"Trecho / Bloco {(i//1800)+1}", "texto": " ".join(palavras[i:i+1800])})
    return secoes


class UnifiedMediaStudioHandler(BaseHTTPRequestHandler):
    def end_headers(self):
        # CORS restrito: só localhost/127.0.0.1 por padrão (+ MONTANHA_CORS_ORIGINS).
        # Sem Origin (curl, app nativo) nenhum cabeçalho CORS é enviado.
        origin = self.headers.get("Origin")
        if origin and _cors_origin_allowed(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS, HEAD")
            self.send_header("Access-Control-Allow-Headers", "Range, Content-Type, Authorization, X-MONTANHA-TOKEN")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def _client_is_loopback(self):
        host = (self.client_address or ("",))[0] if self.client_address else ""
        try:
            return ipaddress.ip_address(host).is_loopback
        except Exception:
            return host in ("127.0.0.1", "::1", "localhost")

    def _request_token(self):
        """Token enviado pelo cliente: header X-MONTANHA-TOKEN ou cookie."""
        token = self.headers.get("X-MONTANHA-TOKEN")
        if token:
            return token
        cookie_header = self.headers.get("Cookie")
        if cookie_header:
            try:
                jar = http.cookies.SimpleCookie()
                jar.load(cookie_header)
                if "montanha_token" in jar:
                    return jar["montanha_token"].value
            except Exception:
                pass
        return None

    def _is_cross_site(self):
        """True se Origin/Referer indicam outro site (CSRF / DNS-rebinding)."""
        origin = self.headers.get("Origin")
        if origin:
            return not _cors_origin_allowed(origin)
        referer = self.headers.get("Referer")
        if referer:
            return not _cors_origin_allowed(referer)
        return False

    def _require_token(self):
        """True se a requisição pode executar uma rota mutante.

        Token explícito (MONTANHA_TOKEN): exigido de todos. Token efêmero:
        exigido só de clientes fora do loopback; o front local (mesma origem,
        localhost) e os testes locais continuam funcionando sem configuração.
        O front servido de localhost recebe o token como cookie HttpOnly
        (ver do_GET "/") e o envia automaticamente.
        """
        if MONTANHA_TOKEN_EXPLICIT or not self._client_is_loopback():
            token = self._request_token()
            if not token:
                return False
            return secrets.compare_digest(token, AUTH_TOKEN)
        return True

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        raw_path = urllib.parse.unquote(self.path)
        parsed = urllib.parse.urlparse(raw_path)

        # 1. Main Application HTML
        if parsed.path in ["/", "/index.html"]:
            index_file = PUBLIC_DIR / "index.html"
            if not index_file.exists():
                self.send_error(404, "index.html not found")
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            # F1: no-cache (revalida sempre) em vez de no-store — o HTML é
            # pequeno e muda a cada edição; os assets pesados usam ETag.
            self.send_header("Cache-Control", "no-cache")
            # O navegador local recebe o token como cookie HttpOnly + SameSite:
            # o front passa a enviá-lo sozinho nas rotas mutantes, sem expor
            # o token no JS. Só para clientes loopback — um navegador remoto
            # na LAN não recebe o cookie e precisa do header.
            if self._client_is_loopback():
                self.send_header(
                    "Set-Cookie",
                    f"montanha_token={AUTH_TOKEN}; Path=/; HttpOnly; SameSite=Lax",
                )
            self.end_headers()
            with open(index_file, "rb") as f:
                self.wfile.write(f.read())
            return

        # F2 — Status de job assíncrono (GET, sem token: só leitura, sem
        # dados sensíveis; job_id aleatório de 12 hex). percent pode ser
        # null: significa "sem medida real", nunca % estimada.
        elif parsed.path == "/api/job-status":
            job_id = urllib.parse.parse_qs(parsed.query).get("job_id", [""])[0]
            job = _get_job_public(job_id) if job_id else None
            if not job:
                self._send_json({"status": "error", "message": "Job não encontrado"}, 404)
                return
            self._send_json({"status": "success", "job": job})
            return

        # 2. TTS Voices Catalog (pt-BR Neural)
        elif parsed.path in ["/api/tts/voices", "/api/tts-voices"]:
            voices = [
                {
                    "id": "pt-BR-FranciscaNeural",
                    "name": "Francisca (Neural)",
                    "gender": "Feminino",
                    "locale": "pt-BR",
                    "style": "Natural, suave e didática"
                },
                {
                    "id": "pt-BR-AntonioNeural",
                    "name": "Antonio (Neural)",
                    "gender": "Masculino",
                    "locale": "pt-BR",
                    "style": "Firme, autoritário e dinâmico"
                },
                {
                    "id": "pt-BR-ThalitaMultilingualNeural",
                    "name": "Thalita (Multilíngue)",
                    "gender": "Feminino",
                    "locale": "pt-BR",
                    "style": "Expressiva e flexível"
                }
            ]
            self._send_json({"status": "success", "voices": voices})
            return

        # 3. List Media Library (Scans DOWNLOADS_DIR, uploads, and exports)
        elif parsed.path in ["/api/list-media", "/api/get-recent-media"]:
            items = []
            valid_exts = {".mp4", ".mov", ".mkv", ".webm", ".mp3", ".wav", ".aac", ".png", ".jpg", ".jpeg"}
            seen_names = set()

            scan_folders = [DOWNLOADS_DIR, UPLOAD_DIR, OUTPUT_DIR]
            for folder in scan_folders:
                if folder.exists():
                    for f in folder.iterdir():
                        if f.is_file() and f.suffix.lower() in valid_exts:
                            display_name = f.name
                            if display_name in seen_names:
                                continue
                            seen_names.add(display_name)
                            
                            ext = f.suffix.lower()
                            file_type = "video" if ext in {".mp4", ".mov", ".mkv", ".webm"} else ("audio" if ext in {".mp3", ".wav", ".aac"} else "image")
                            st = f.stat()
                            dur = 0.0
                            if file_type == "video" and engine:
                                try:
                                    info = engine.get_video_info(str(f))
                                    dur = info.get("duration", 0.0)
                                except Exception:
                                    dur = 0.0
                            
                            items.append({
                                "name": display_name,
                                "server_path": str(f),
                                "download_url": f"/stream?file={urllib.parse.quote(str(f))}",
                                "type": file_type,
                                "size_bytes": st.st_size,
                                "mtime": st.st_mtime,
                                "duration": dur
                            })
            items.sort(key=lambda x: x["mtime"], reverse=True)
            self._send_json({"status": "success", "media": items})
            return

        # List Saved Projects
        elif parsed.path == "/api/projects":
            projs = []
            for p in PROJECTS_DIR.glob("*.json"):
                try:
                    with open(p, "r", encoding="utf-8") as pf:
                        pdata = json.load(pf)
                        projs.append({
                            "id": pdata.get("id", p.stem),
                            "name": pdata.get("name", "Sem Nome"),
                            "updated_at": pdata.get("updated_at", ""),
                            "duration": pdata.get("duration", 0),
                            "clip_count": len(pdata.get("clips", [])),
                            "filename": pdata.get("filename", "")
                        })
                except Exception:
                    pass
            projs.sort(key=lambda x: x.get("updated_at", ""), reverse=True)
            self._send_json({"status": "success", "projects": projs})
            return

        # 3. Stream Video/Audio with HTTP 206 Byte-Range (Zero-Buffer Streaming)
        elif parsed.path in ["/stream", "/download"]:
            query = urllib.parse.parse_qs(parsed.query)
            file_param = query.get("file", [""])[0] or query.get("path", [""])[0]
            if not file_param:
                self.send_error(400, "Missing file parameter")
                return
            # Só serve arquivos dentro dos diretórios de mídia permitidos.
            target_path = _resolve_media_path(file_param)
            if target_path is None:
                self.send_error(403, "Access Denied")
                return
            if not target_path.exists() or not target_path.is_file():
                self.send_error(404, "File not found")
                return
            is_dl = (parsed.path == "/download") or bool(query.get("download", [""])[0])
            custom_name = query.get("name", [""])[0] or target_path.name
            self._serve_file_with_range(target_path, as_attachment=is_dl, download_name=custom_name)
            return

        elif parsed.path.startswith("/media/"):
            raw_path = parsed.path[len("/media/"):]
            rel_path = urllib.parse.unquote(raw_path)
            while "%" in rel_path:
                decoded = urllib.parse.unquote(rel_path)
                if decoded == rel_path:
                    break
                rel_path = decoded

            if ".." in rel_path or ".." in raw_path or rel_path.startswith("/") or rel_path.startswith("\\") or bool(re.match(r'^[a-zA-Z]:', rel_path)):
                self.send_error(403, "Access Denied")
                return

            rel_path = rel_path.lstrip("/\\")
            if not rel_path:
                self.send_error(404, "Media not found")
                return

            allowed_dirs = [DOWNLOADS_DIR.resolve(), UPLOAD_DIR.resolve(), OUTPUT_DIR.resolve()]
            target_path = None
            for base_dir in allowed_dirs:
                try:
                    candidate = (base_dir / rel_path).resolve()
                    if candidate.is_relative_to(base_dir) and candidate.exists() and candidate.is_file():
                        target_path = candidate
                        break
                except Exception:
                    continue

            if not target_path or not target_path.exists() or not target_path.is_file():
                self.send_error(404, "Media not found")
                return

            if not any(target_path.is_relative_to(d) for d in allowed_dirs):
                self.send_error(403, "Access Denied")
                return

            self._serve_file_with_range(target_path)
            return

        # 4. ADB Camera Sync (Redmi 12 over USB) — GET com efeito colateral:
        # exige token nas mesmas condições das rotas POST mutantes.
        elif parsed.path == "/api/adb-camera":
            if self._is_cross_site():
                self._send_json({"status": "error", "message": "Requisição cross-site recusada"}, 403)
                return
            if not self._require_token():
                self._send_json({"status": "error", "message": "Token inválido ou ausente (header X-MONTANHA-TOKEN)"}, 401)
                return
            ok, result = _adb_pull_latest_video()
            if ok:
                self._send_json({
                    "status": "success",
                    "filename": result["filename"],
                    "url": result["url"],
                    "path": result["path"],
                })
            else:
                self._send_json({"status": "error", "message": result})
            return

        # 5. Static Files in public/ — o caminho resolvido precisa ficar
        # dentro de PUBLIC_DIR, senão é traversal (ex.: /..%2fserver.py).
        static_file = (PUBLIC_DIR / parsed.path.lstrip("/")).resolve()
        if not _is_within(static_file, PUBLIC_DIR.resolve()):
            self.send_error(403, "Access Denied")
            return
        if static_file.exists() and static_file.is_file():
            self._serve_file_with_range(static_file, cacheable=True)
            return

        self.send_error(404, "Endpoint not found")

    def do_POST(self):
        raw_path = urllib.parse.unquote(self.path)
        parsed = urllib.parse.urlparse(raw_path)
        content_type = self.headers.get("Content-Type", "")
        try:
            content_length = int(self.headers.get("Content-Length", 0) or 0)
        except ValueError:
            self._send_json({"status": "error", "message": "Content-Length inválido"}, 400)
            return
        if content_length < 0:
            self._send_json({"status": "error", "message": "Content-Length inválido"}, 400)
            return
        # Rotas mutantes: primeiro o bloqueio cross-site (CSRF), depois o
        # token (ver _require_token) — antes de ler o corpo.
        if parsed.path in MUTATING_API_PATHS:
            if self._is_cross_site():
                self._send_json({"status": "error", "message": "Requisição cross-site recusada"}, 403)
                return
            if not self._require_token():
                self._send_json({"status": "error", "message": "Token inválido ou ausente (header X-MONTANHA-TOKEN)"}, 401)
                return
        # Limite de upload: recusa antes de ler o corpo em memória.
        if parsed.path == "/api/upload" and content_length > MAX_UPLOAD_BYTES:
            self._send_json({"status": "error", "message": f"Upload excede o limite de {MAX_UPLOAD_BYTES // (1024 * 1024)} MB"}, 413)
            return
        if "application/json" in content_type and content_length > MAX_JSON_BYTES:
            self._send_json({"status": "error", "message": "Corpo JSON excede o limite"}, 413)
            return

        # A. JSON POST Requests (Video Studio Engine APIs)
        if "application/json" in content_type:
            try:
                raw_body = self.rfile.read(content_length).decode("utf-8")
                body = json.loads(raw_body) if raw_body else {}
            except (ValueError, UnicodeDecodeError):
                self._send_json({"status": "error", "message": "Corpo JSON inválido"}, 400)
                return

            # Import Cloud URL (Drive, Dropbox, Photos, Web)
            if parsed.path == "/api/import-cloud-url":
                url = body.get("url", "").strip()
                formato = body.get("formato") or body.get("format") or "video"
                if not url:
                    self._send_json({"status": "error", "message": "URL vazia"})
                    return
                ok_url, url_err = _validate_download_url(url)
                if not ok_url:
                    self._send_json({"status": "error", "message": url_err}, 400)
                    return
                try:
                    import yt_dlp
                    if formato == "audio":
                        ydl_opts = {
                            "outtmpl": str(DOWNLOADS_DIR / "%(title)s.%(ext)s"),
                            "format": "bestaudio/best",
                            "postprocessors": [{
                                "key": "FFmpegExtractAudio",
                                "preferredcodec": "mp3",
                                "preferredquality": "192",
                            }],
                            "quiet": True,
                            "noplaylist": True,
                            "socket_timeout": 15,
                            "retries": 3,
                            "max_filesize": MAX_UPLOAD_BYTES,
                        }
                    else:
                        ydl_opts = {
                            "outtmpl": str(DOWNLOADS_DIR / "%(title)s.%(ext)s"),
                            "format": "best[ext=mp4]/best",
                            "quiet": True,
                            "noplaylist": True,
                            "socket_timeout": 15,
                            "retries": 3,
                            "max_filesize": MAX_UPLOAD_BYTES,
                        }
                    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                        info = ydl.extract_info(url, download=True)
                        filename = ydl.prepare_filename(info)
                        if formato == "audio" and not filename.lower().endswith(".mp3"):
                            filename = str(Path(filename).with_suffix(".mp3"))
                    self._send_json({
                        "status": "success",
                        "filename": Path(filename).name,
                        "url": f"/stream?file={urllib.parse.quote(filename)}",
                        "path": filename
                    })
                except Exception as e:
                    # Sem fallback: baixar a URL crua aqui salvava HTML como
                    # .mp4 "com sucesso" e permitia SSRF (file://, IP interno).
                    self._send_json({"status": "error", "message": f"Erro no download: {str(e)[:300]}"})
                return

            # Neural Text-to-Speech (edge-tts pt-BR). /api/tts/generate é o
            # alias que o front mobile usa (generateMobileTts) — mesmo
            # handler, mesma validação de voz do PR #1.
            elif parsed.path in ("/api/tts", "/api/tts/generate"):
                text = (body.get("text") or "").strip()
                voice_param = body.get("voice") or "pt-BR-FranciscaNeural"
                rate_param = body.get("rate")
                pitch_param = body.get("pitch")

                if not text:
                    self._send_json({"status": "error", "message": "Texto não fornecido para síntese"}, 400)
                    return

                # Voice Fallback Mapping
                voice_map = {
                    "francisca": "pt-BR-FranciscaNeural",
                    "antonio": "pt-BR-AntonioNeural",
                    "thalita": "pt-BR-ThalitaMultilingualNeural",
                    "pt-br-franciscaneural": "pt-BR-FranciscaNeural",
                    "pt-br-antonioneural": "pt-BR-AntonioNeural",
                    "pt-br-thalitamultilingualneural": "pt-BR-ThalitaMultilingualNeural",
                    "pt-br-thalitaneural": "pt-BR-ThalitaMultilingualNeural",
                    "pt-pt-duarteneural": "pt-PT-DuarteNeural",
                    "pt-pt-raquelneural": "pt-PT-RaquelNeural"
                }
                raw_voice = str(voice_param).strip()
                norm_voice = raw_voice.lower()
                selected_voice = voice_map.get(norm_voice)
                if not selected_voice:
                    if raw_voice.startswith("pt-"):
                        selected_voice = raw_voice
                    else:
                        selected_voice = "pt-BR-FranciscaNeural"

                # Rate formatting. Número = multiplicador (1.0 = normal),
                # EXCETO 0, que o front mobile manda como "sem alteração".
                if isinstance(rate_param, (int, float)):
                    if float(rate_param) == 0:
                        rate_str = "+0%"
                    else:
                        pct = int(round((float(rate_param) - 1.0) * 100))
                        rate_str = f"+{pct}%" if pct >= 0 else f"{pct}%"
                else:
                    r_s = str(rate_param if rate_param is not None else "+0%").strip()
                    if not r_s:
                        r_s = "+0%"
                    elif not r_s.endswith("%"):
                        r_s = f"{r_s}%"
                    if not (r_s.startswith("+") or r_s.startswith("-")):
                        r_s = f"+{r_s}"
                    rate_str = r_s

                # Pitch formatting
                if isinstance(pitch_param, (int, float)):
                    pitch_str = f"+{int(pitch_param)}Hz" if int(pitch_param) >= 0 else f"{int(pitch_param)}Hz"
                else:
                    p_s = str(pitch_param if pitch_param is not None else "+0Hz").strip()
                    if not p_s:
                        p_s = "+0Hz"
                    elif not (p_s.endswith("Hz") or p_s.endswith("hz") or p_s.endswith("%")):
                        p_s = f"{p_s}Hz"
                    if not (p_s.startswith("+") or p_s.startswith("-")):
                        p_s = f"+{p_s}"
                    pitch_str = p_s

                # voice_tag vai para o nome do arquivo: sanitizar para não
                # permitir traversal (ex.: voice="pt-../../../tmp/evil").
                voice_tag = re.sub(r"[^a-zA-Z0-9_-]", "_", selected_voice.replace("pt-BR-", "").replace("pt-PT-", "").replace("Multilingual", "").replace("Neural", "").lower())
                timestamp = int(time.time())
                out_name = f"tts_{voice_tag}_{timestamp}_{uuid.uuid4().hex[:6]}.mp3"
                out_file = DOWNLOADS_DIR / out_name
                if out_file.exists():
                    out_name = f"tts_{voice_tag}_{timestamp}_{uuid.uuid4().hex[:6]}.mp3"
                    out_file = DOWNLOADS_DIR / out_name

                tts_success = False
                err_msg = ""

                # 1. Tentar edge_tts (se instalado)
                try:
                    import edge_tts

                    async def _run_tts():
                        comm = edge_tts.Communicate(text, selected_voice, rate=rate_str, pitch=pitch_str)
                        await comm.save(str(out_file))

                    asyncio.run(_run_tts())
                    tts_success = True
                    notify_android_media_scanner(out_file)
                except Exception as e_edge:
                    err_msg = str(e_edge)
                    # 2. Fallback robusto nativo sem dependências de compilação (Google Neural TTS pt-BR)
                    try:
                        sentences = re.split(r'([.?!,;\n]+)', text)
                        chunks = []
                        curr = ""
                        for part in sentences:
                            if len(curr) + len(part) < 180:
                                curr += part
                            else:
                                if curr.strip():
                                    chunks.append(curr.strip())
                                curr = part
                        if curr.strip():
                            chunks.append(curr.strip())

                        combined_bytes = bytearray()
                        for chunk in chunks:
                            if not chunk.strip():
                                continue
                            url_tts = f"https://translate.google.com/translate_tts?ie=UTF-8&q={urllib.parse.quote(chunk)}&tl=pt-BR&client=tw-ob"
                            req = urllib.request.Request(url_tts, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
                            with urllib.request.urlopen(req, timeout=12) as resp:
                                combined_bytes.extend(resp.read())

                        if len(combined_bytes) > 0:
                            with open(out_file, "wb") as f_out:
                                f_out.write(combined_bytes)
                            tts_success = True
                            notify_android_media_scanner(out_file)
                    except Exception as e_fallback:
                        err_msg += f" | Fallback: {str(e_fallback)}"

                if tts_success and out_file.exists():
                    duration = 0.0
                    if engine:
                        try:
                            info = engine.get_video_info(str(out_file))
                            duration = float(info.get("duration", 0.0))
                        except Exception:
                            duration = 0.0

                    self._send_json({
                        "status": "success",
                        "filename": out_name,
                        "server_path": str(out_file),
                        "download_url": f"/stream?file={urllib.parse.quote(str(out_file))}",
                        "media_url": f"/media/{out_name}",
                        "duration": round(duration, 2),
                        "voice": selected_voice,
                        "text": text
                    })
                else:
                    self._send_json({"status": "error", "message": f"Erro na geração de TTS: {err_msg}"}, 500)
                return

            # Silence Detection for AutoCut
            elif parsed.path in ["/api/silence-detect", "/api/detect-silence"]:
                media_path = (body.get("video_path") or body.get("audio_path") or
                              body.get("media_path") or body.get("file_path"))
                noise_db = float(body.get("noise_db", -30.0))
                min_duration = float(body.get("min_duration", 0.25))

                if not media_path:
                    self._send_json({"status": "error", "message": "Arquivo de mídia não informado"}, 400)
                    return

                # Clean /media/ or /stream?file= prefixes if sent from frontend
                clean_media_path = str(media_path).strip()
                if clean_media_path.startswith("/media/"):
                    clean_media_path = clean_media_path[len("/media/"):]
                elif "/stream?file=" in clean_media_path:
                    clean_media_path = urllib.parse.unquote(clean_media_path.split("file=", 1)[1])

                resolved_path = _resolve_media_path(clean_media_path)
                if resolved_path is None or not resolved_path.exists() or not resolved_path.is_file():
                    self._send_json({"status": "error", "message": f"Arquivo de mídia não encontrado: {media_path}"}, 400)
                    return

                if os.path.getsize(resolved_path) == 0:
                    self._send_json({"status": "error", "message": "Arquivo de mídia inválido, vazio ou sem faixa de áudio"}, 400)
                    return

                media_path_str = str(resolved_path.resolve())

                if engine and hasattr(engine, "detect_silence_points"):
                    try:
                        res = engine.detect_silence_points(media_path_str, noise_db=noise_db, min_duration=min_duration)
                        if res.get("status") == "error":
                            self._send_json(res, 400)
                        else:
                            self._send_json(res)
                    except Exception as err:
                        self._send_json({"status": "error", "message": f"Erro ao detectar silêncio: {str(err)}"}, 500)
                elif engine:
                    try:
                        info = engine.get_video_info(media_path_str)
                        total_dur = float(info.get("duration", 0.0))
                        if total_dur <= 0.0 or os.path.getsize(media_path_str) == 0:
                            self._send_json({"status": "error", "message": "Arquivo de mídia inválido, vazio ou sem faixa de áudio"}, 400)
                            return
                        silences = engine.detect_silence(media_path_str, noise_db=noise_db, min_duration=min_duration)
                        speech = engine.compute_speech_segments(total_dur, silences)
                        silences_data = [{"start": round(s, 2), "end": round(e, 2), "duration": round(e - s, 2)} for s, e in silences]
                        speech_data = [{"start": round(s, 2), "end": round(e, 2), "duration": round(e - s, 2)} for s, e in speech]
                        self._send_json({
                            "status": "success",
                            "duration": round(total_dur, 2),
                            "silences": silences_data,
                            "speech_segments": speech_data,
                            "silence_count": len(silences_data),
                            "speech_count": len(speech_data),
                            "saved_seconds": round(sum(x["duration"] for x in silences_data), 2)
                        })
                    except Exception as err:
                        self._send_json({"status": "error", "message": f"Erro na análise de áudio: {str(err)}"}, 500)
                else:
                    self._send_json({"status": "error", "message": "Engine não carregada"}, 500)
                return

            # --- Endpoints fantasmas (antes 404) — fix/endpoints-fantasmas ---
            # Extract Audio (MP3)
            elif parsed.path == "/api/extract-audio":
                media_path = (body.get("video_path") or body.get("media_path")
                              or body.get("file_path"))
                resolved = _resolve_media_path(_clean_media_param(media_path)) if media_path else None
                if not resolved or not resolved.exists():
                    self._send_json({"status": "error", "message": "Arquivo de mídia não encontrado"}, 400)
                    return
                if not engine:
                    self._send_json({"status": "error", "message": "Engine não carregada"}, 500)
                    return
                try:
                    info = engine.get_video_info(str(resolved))
                except Exception as err:
                    self._send_json({"status": "error", "message": f"Erro ao ler mídia: {err}"}, 500)
                    return
                if not info.get("has_audio"):
                    self._send_json({"status": "error", "message": "Arquivo sem faixa de áudio — não há o que extrair"}, 400)
                    return
                out_name = f"{resolved.stem}_audio_{int(time.time())}_{uuid.uuid4().hex[:6]}.mp3"
                out_file = DOWNLOADS_DIR / out_name
                try:
                    engine.extract_audio(str(resolved), str(out_file))
                except Exception as err:
                    self._send_json({"status": "error", "message": f"Falha ao extrair áudio: {str(err)[:300]}"}, 500)
                    return
                if not out_file.exists():
                    self._send_json({"status": "error", "message": "Extração falhou: arquivo de saída não foi criado"}, 500)
                    return
                self._send_json({
                    "status": "success",
                    "output_path": str(out_file),
                    "output_filename": out_name,
                    "filename": out_name,
                    "download_url": f"/stream?file={urllib.parse.quote(str(out_file))}",
                    "media_url": f"/media/{out_name}",
                    "duration": round(float(info.get("duration", 0.0)), 2),
                })
                return

            # Capture Frame (PNG do instante atual)
            elif parsed.path == "/api/capture-frame":
                media_path = (body.get("video_path") or body.get("media_path")
                              or body.get("file_path"))
                resolved = _resolve_media_path(_clean_media_param(media_path)) if media_path else None
                if not resolved or not resolved.exists():
                    self._send_json({"status": "error", "message": "Arquivo de mídia não encontrado"}, 400)
                    return
                if not engine:
                    self._send_json({"status": "error", "message": "Engine não carregada"}, 500)
                    return
                try:
                    info = engine.get_video_info(str(resolved))
                    duration = float(info.get("duration", 0.0))
                except Exception as err:
                    self._send_json({"status": "error", "message": f"Erro ao ler mídia: {err}"}, 500)
                    return
                if not info.get("has_video"):
                    self._send_json({"status": "error", "message": "Arquivo sem faixa de vídeo — não há quadro a capturar"}, 400)
                    return
                try:
                    ts = float(body.get("timestamp_sec", body.get("timestamp", 0)))
                except (TypeError, ValueError):
                    self._send_json({"status": "error", "message": "timestamp_sec inválido"}, 400)
                    return
                if not math.isfinite(ts):
                    self._send_json({"status": "error", "message": "timestamp_sec inválido (não é um número finito)"}, 400)
                    return
                if ts < 0 or (duration > 0 and ts > duration):
                    self._send_json({"status": "error", "message": f"timestamp fora do vídeo (0–{duration:.2f}s)"}, 400)
                    return
                out_name = f"{resolved.stem}_frame_{ts:.3f}_{uuid.uuid4().hex[:6]}.png"
                out_file = OUTPUT_DIR / out_name
                try:
                    engine.capture_frame(str(resolved), ts, str(out_file))
                except Exception as err:
                    self._send_json({"status": "error", "message": f"Falha ao capturar quadro: {str(err)[:300]}"}, 500)
                    return
                if not out_file.exists():
                    self._send_json({"status": "error", "message": "Captura falhou: imagem não foi criada"}, 500)
                    return
                self._send_json({
                    "status": "success",
                    "image_path": str(out_file),
                    "filename": out_name,
                    "download_url": f"/download?file={urllib.parse.quote(str(out_file))}&name={urllib.parse.quote(out_name)}&download=1",
                    "stream_url": f"/stream?file={urllib.parse.quote(str(out_file))}",
                    "timestamp_sec": round(ts, 3),
                })
                return

            # AutoCut — cortar silêncios (usa engine.cut_silence)
            elif parsed.path == "/api/cut-silence":
                media_path = (body.get("video_path") or body.get("media_path")
                              or body.get("file_path"))
                resolved = _resolve_media_path(_clean_media_param(media_path)) if media_path else None
                if not resolved or not resolved.exists():
                    self._send_json({"status": "error", "message": "Arquivo de mídia não encontrado"}, 400)
                    return
                if not engine:
                    self._send_json({"status": "error", "message": "Engine não carregada"}, 500)
                    return
                try:
                    noise_db = float(body.get("noise_db", -30.0))
                    min_dur = float(body.get("min_silence_sec", body.get("min_duration", 0.25)))
                except (TypeError, ValueError):
                    self._send_json({"status": "error", "message": "noise_db/min_silence_sec inválidos"}, 400)
                    return
                if not (math.isfinite(noise_db) and -80.0 <= noise_db <= 0.0
                        and math.isfinite(min_dur) and min_dur > 0):
                    self._send_json({"status": "error", "message": "noise_db deve estar entre -80 e 0; min_silence_sec deve ser > 0"}, 400)
                    return
                out_name = f"{resolved.stem}_autocut_{int(time.time())}_{uuid.uuid4().hex[:6]}.mp4"
                out_file = OUTPUT_DIR / out_name
                try:
                    res = engine.cut_silence(str(resolved), str(out_file), noise_db=noise_db, min_duration=min_dur)
                except Exception as err:
                    self._send_json({"status": "error", "message": f"Falha no AutoCut: {str(err)[:300]}"}, 500)
                    return
                if res.get("status") == "no_silence_found":
                    # Nada a cortar: devolve o próprio arquivo, com sucesso.
                    self._send_json({
                        "status": "success",
                        "cuts_applied": 0,
                        "silences_removed": 0,
                        "saved_seconds": 0.0,
                        "output_path": str(resolved),
                        "output_filename": resolved.name,
                        "download_url": f"/stream?file={urllib.parse.quote(str(resolved))}",
                        "stream_url": f"/stream?file={urllib.parse.quote(str(resolved))}",
                        "message": "Nenhum silêncio encontrado para cortar",
                    })
                    return
                if res.get("status") != "success" or not out_file.exists():
                    self._send_json({"status": "error", "message": res.get("message") or "Falha no AutoCut: arquivo de saída não foi criado"}, 500)
                    return
                self._send_json({
                    "status": "success",
                    "cuts_applied": int(res.get("cuts_applied", 0)),
                    "silences_removed": int(res.get("silences_removed", 0)),
                    "saved_seconds": round(float(res.get("saved_seconds", 0.0)), 2),
                    "new_duration": round(float(res.get("new_duration", 0.0)), 2),
                    "original_duration": round(float(res.get("original_duration", 0.0)), 2),
                    "output_path": str(out_file),
                    "output_filename": out_name,
                    "download_url": f"/stream?file={urllib.parse.quote(str(out_file))}",
                    "stream_url": f"/stream?file={urllib.parse.quote(str(out_file))}",
                })
                return

            # Beat Detect — detecção real por picos de energia (engine.detect_beats)
            elif parsed.path == "/api/beat-detect":
                media_path = (body.get("video_path") or body.get("media_path")
                              or body.get("file_path"))
                resolved = _resolve_media_path(_clean_media_param(media_path)) if media_path else None
                if not resolved or not resolved.exists():
                    self._send_json({"status": "error", "message": "Arquivo de mídia não encontrado"}, 400)
                    return
                if not engine:
                    self._send_json({"status": "error", "message": "Engine não carregada"}, 500)
                    return
                try:
                    res = engine.detect_beats(str(resolved))
                except ValueError as err:
                    self._send_json({"status": "error", "message": str(err)}, 400)
                    return
                except Exception as err:
                    self._send_json({"status": "error", "message": f"Falha na detecção de batidas: {str(err)[:300]}"}, 500)
                    return
                self._send_json({"status": "success", **res})
                return

            # ADB Pull Redmi 12 — mesmo pull do GET /api/adb-camera, via POST
            elif parsed.path == "/api/adb-pull-redmi":
                ok, result = _adb_pull_latest_video()
                if ok:
                    self._send_json({"status": "success", **result})
                else:
                    self._send_json({"status": "error", "message": result})
                return

            # Subtitle Generation (Whisper INT8) - Supports /api/generate-subtitles and /api/auto-captions
            elif parsed.path in ["/api/generate-subtitles", "/api/auto-captions"]:
                video_path = body.get("video_path")
                resolved_video = _resolve_media_path(video_path) if video_path else None
                if not resolved_video or not resolved_video.exists():
                    self._send_json({"status": "error", "message": "Arquivo de vídeo não encontrado"})
                    return
                video_path = str(resolved_video)
                srt_out = str(OUTPUT_DIR / f"sub_{Path(video_path).stem}.srt")
                ass_out = str(OUTPUT_DIR / f"sub_{Path(video_path).stem}.ass")
                lang = body.get("language", "pt")
                # F2: async_job=true → job com estágio honesto (Whisper não
                # reporta %; percent fica None — ver _run_transcribe_job).
                if body.get("async_job"):
                    if not engine:
                        self._send_json({"status": "error", "message": "Engine Whisper não disponível"})
                        return
                    job = _create_job("transcribe")
                    t = threading.Thread(target=_run_transcribe_job,
                                         args=(job["job_id"], video_path, srt_out, ass_out, lang),
                                         daemon=True)
                    t.start()
                    self._send_json({"status": "accepted", "job_id": job["job_id"],
                                     "message": "Transcrição iniciada — consulte /api/job-status"}, 202)
                    return
                if engine:
                    try:
                        res = engine.generate_subtitles(video_path, srt_out, ass_out, model_size="tiny", language=lang)
                        self._send_json({"status": "success", **res})
                    except Exception as err:
                        self._send_json({"status": "error", "message": str(err)})
                else:
                    self._send_json({"status": "error", "message": "Engine Whisper não disponível"})
                return

            # Cleanup TTS Test Audio Cache
            elif parsed.path == "/api/cleanup-tts-cache":
                deleted_count = 0
                for f in DOWNLOADS_DIR.glob("tts_*.mp3"):
                    try:
                        f.unlink(missing_ok=True)
                        deleted_count += 1
                    except Exception:
                        pass
                self._send_json({"status": "success", "message": f"{deleted_count} arquivos de locução TTS limpos com sucesso", "count": deleted_count})
                return

            # Final Video Export (Cuts + Burn Subtitles + Aspect Ratio)
            # Final Video Export (Cuts + Burn Subtitles + Aspect Ratio)
            # F2: presets por destino (engine.EXPORT_PRESETS) + modo assíncrono
            # com progresso real via GET /api/job-status (async_job=true).
            elif parsed.path == "/api/export-final":
                video_path = body.get("video_path")
                timeline_clips = body.get("clips", [])
                ass_path = body.get("ass_path")
                ratio = body.get("aspect_ratio") or body.get("ratio") or "9/16"
                filter_name = body.get("filter_name") or ""
                mute_video_audio = bool(body.get("mute_video_audio", False))
                extra_audio_path = body.get("extra_audio_path") or ""
                preset_name = body.get("export_preset") or body.get("preset") or ""
                resolution = body.get("resolution") or ""

                # Se video_path não foi informado diretamente, buscar no primeiro clipe da timeline
                if not video_path and timeline_clips:
                    for c in timeline_clips:
                        resolved_clip = _resolve_media_path(c.get("path")) if c.get("path") else None
                        if resolved_clip:
                            video_path = str(resolved_clip)
                            break

                resolved_video = _resolve_media_path(video_path) if video_path else None
                if not resolved_video or not resolved_video.exists():
                    self._send_json({"status": "error", "message": "Nenhum arquivo de vídeo carregado para exportação"}, 400)
                    return
                video_path = str(resolved_video)
                if preset_name and engine is not None and engine.get_export_preset(preset_name) is None:
                    self._send_json({"status": "error", "message": f"Preset de export desconhecido: {preset_name}"}, 400)
                    return
                if ass_path:
                    resolved_ass = _resolve_media_path(ass_path)
                    ass_path = str(resolved_ass) if resolved_ass and resolved_ass.exists() else None
                if extra_audio_path:
                    resolved_extra = _resolve_media_path(extra_audio_path)
                    extra_audio_path = str(resolved_extra) if resolved_extra and resolved_extra.exists() else ""

                params = {
                    "video_path": video_path, "ass_path": ass_path,
                    "ratio": ratio, "resolution": resolution,
                    "preset_name": preset_name, "filter_name": filter_name,
                    "mute_video_audio": mute_video_audio,
                    "extra_audio_path": extra_audio_path,
                }
                if body.get("async_job"):
                    job = _create_job("export")
                    t = threading.Thread(target=_run_export_job,
                                         args=(job["job_id"], params), daemon=True)
                    t.start()
                    self._send_json({"status": "accepted", "job_id": job["job_id"],
                                     "message": "Export iniciado — consulte /api/job-status"}, 202)
                    return
                result, http_status = _run_export_ffmpeg(params)
                self._send_json(result, http_status)
                return

            # Save Project
            elif parsed.path == "/api/save-project":
                if body.get("id") and not _validate_project_id(body.get("id")):
                    self._send_json({"status": "error", "message": "ID de projeto inválido (só letras, números, _ e -)"}, 400)
                    return
                pid = body.get("id") or f"proj_{int(time.time())}"
                body["id"] = pid
                body["updated_at"] = time.strftime("%Y-%m-%d %H:%M:%S")
                target_file = PROJECTS_DIR / f"{pid}.json"
                if target_file.is_symlink():
                    self._send_json({"status": "error", "message": "Projeto inválido"}, 400)
                    return
                with open(target_file, "w", encoding="utf-8") as pf:
                    json.dump(body, pf, ensure_ascii=False, indent=2)
                self._send_json({"status": "success", "id": pid, "name": body.get("name")})
                return

            # Load Project
            elif parsed.path == "/api/load-project":
                pid = _validate_project_id(body.get("id"))
                if not pid:
                    self._send_json({"status": "error", "message": "ID de projeto inválido"}, 400)
                    return
                target_file = PROJECTS_DIR / f"{pid}.json"
                if target_file.is_symlink():
                    self._send_json({"status": "error", "message": "Projeto inválido"}, 400)
                    return
                if target_file.exists():
                    with open(target_file, "r", encoding="utf-8") as pf:
                        pdata = json.load(pf)
                    self._send_json({"status": "success", "project": pdata})
                else:
                    self._send_json({"status": "error", "message": "Projeto não encontrado"})
                return

            # Delete Project
            elif parsed.path == "/api/delete-project":
                pid = _validate_project_id(body.get("id"))
                if not pid:
                    self._send_json({"status": "error", "message": "ID de projeto inválido"}, 400)
                    return
                target_file = PROJECTS_DIR / f"{pid}.json"
                if target_file.is_symlink():
                    self._send_json({"status": "error", "message": "Projeto inválido"}, 400)
                    return
                if target_file.exists():
                    try:
                        os.remove(target_file)
                        self._send_json({"status": "success", "message": "Projeto excluído"})
                    except Exception as err:
                        self._send_json({"status": "error", "message": str(err)})
                else:
                    self._send_json({"status": "error", "message": "Projeto não encontrado"})
                return

            elif parsed.path == "/api/delete-media":
                paths = body.get("server_paths") or body.get("paths")
                if not paths:
                    single = body.get("path") or body.get("server_path")
                    if single:
                        paths = [single]
                
                if paths:
                    deleted_count = 0
                    errors = []
                    for p in paths:
                        if not p:
                            continue
                        # Só apaga arquivos dentro dos diretórios de mídia.
                        p_obj = _resolve_media_path(p)
                        if p_obj is None:
                            errors.append(f"{Path(str(p)).name}: fora dos diretórios de mídia permitidos")
                            continue
                        if p_obj.exists() and p_obj.is_file():
                            try:
                                p_obj.unlink()
                                deleted_count += 1
                            except Exception as err:
                                errors.append(f"{p_obj.name}: {err}")
                        else:
                            errors.append(f"{p_obj.name}: não encontrado")
                    
                    if deleted_count > 0:
                        self._send_json({"status": "success", "message": f"{deleted_count} arquivo(s) removido(s) com sucesso", "deleted_count": deleted_count})
                    else:
                        self._send_json({"status": "error", "message": "; ".join(errors) or "Nenhum arquivo encontrado"})
                else:
                    self._send_json({"status": "error", "message": "Nenhum arquivo especificado"})
                return

            elif parsed.path == "/api/save-caption-segments":
                segments = body.get("segments", [])
                video_path = body.get("video_path")
                out_base = Path(video_path).stem if video_path else "captions"
                srt_path = DOWNLOADS_DIR / f"{out_base}_edited.srt"
                ass_path = DOWNLOADS_DIR / f"{out_base}_edited.ass"
                
                srt_lines = []
                ass_events = []
                
                # Carry-over: 5.9996s -> 00:00:06,000 (o cálculo antigo
                # gerava ",1000", SRT inválido).
                def fmt_time_srt(secs: float) -> str:
                    total_ms = int(round(float(secs) * 1000))
                    h, rem = divmod(total_ms, 3_600_000)
                    m, rem = divmod(rem, 60_000)
                    s, ms = divmod(rem, 1000)
                    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"

                def fmt_time_ass(secs: float) -> str:
                    total_cs = int(round(float(secs) * 100))
                    h, rem = divmod(total_cs, 360_000)
                    m, rem = divmod(rem, 6_000)
                    s, cs = divmod(rem, 100)
                    return f"{h:d}:{m:02d}:{s:02d}.{cs:02d}"

                for i, seg in enumerate(segments):
                    s_start = float(seg.get("start", 0))
                    s_end = float(seg.get("end", s_start + 1))
                    text = str(seg.get("text", "")).strip()
                    srt_lines.append(f"{i+1}\n{fmt_time_srt(s_start)} --> {fmt_time_srt(s_end)}\n{text}\n")
                    ass_events.append(f"Dialogue: 0,{fmt_time_ass(s_start)},{fmt_time_ass(s_end)},CapCutStyle,,0,0,0,,{{\\c&H00FFFF&}}{text.upper()}")

                with open(srt_path, "w", encoding="utf-8") as f:
                    f.write("\n".join(srt_lines))

                ass_header = """[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: CapCutStyle,Impact,80,&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,6,3,2,40,40,280,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
                with open(ass_path, "w", encoding="utf-8") as f:
                    f.write(ass_header + "\n".join(ass_events))
                
                self._send_json({
                    "status": "success",
                    "message": f"{len(segments)} trechos de legendas salvos",
                    "srt_path": str(srt_path),
                    "ass_path": str(ass_path)
                })
                return

            elif parsed.path == "/api/open-folder":
                try:
                    if sys.platform == "win32":
                        os.startfile(str(DOWNLOADS_DIR))
                    else:
                        subprocess.run(["xdg-open", str(DOWNLOADS_DIR)])
                    self._send_json({"status": "success", "message": "Pasta aberta no explorador"})
                except Exception as err:
                    self._send_json({"status": "error", "message": str(err)})
                return

            # Rota /api/* desconhecida: 404 JSON imediato. Antes, o código caía
            # no bloco multipart e tentava reler o corpo já consumido — a
            # requisição travava para sempre.
            self._send_json({"status": "error", "message": f"Endpoint não encontrado: {parsed.path}"}, 404)
            return

        # B. Multipart Form POST Requests (Media Lab: PDF Pro, Downloader, Foto & Direct Uploads)
        if "multipart/form-data" not in content_type:
            self._send_json({"status": "error", "message": f"Endpoint não encontrado: {parsed.path}"}, 404)
            return
        # O bloco multipart despacha acao (download_url, pdf, foto...) para
        # QUALQUER caminho — sem este guarda, um POST multipart para
        # /rota-qualquer executava ações mutantes sem passar pelo token.
        if parsed.path not in ("/", "/api/upload"):
            self._send_json({"status": "error", "message": f"Endpoint não encontrado: {parsed.path}"}, 404)
            return
        if content_length > MAX_UPLOAD_BYTES:
            self._send_json({"status": "error", "message": f"Upload excede o limite de {MAX_UPLOAD_BYTES // (1024 * 1024)} MB"}, 413)
            return
        body = self.rfile.read(content_length)
        raw_b = content_type.split("boundary=")[-1].strip().strip('"').strip("'") if "boundary=" in content_type else ""
        boundary = raw_b.encode("utf-8") if raw_b else b""
        partes = body.split(b"--" + boundary) if boundary else []

        # 0. DIRECT UPLOAD HANDLER (/api/upload for PC & Mobile)
        if parsed.path == "/api/upload":
            upload_filename = "upload_midia.mp4"
            uploaded_bytes = None
            for p in partes:
                if b'filename="' in p:
                    try:
                        header_part = p.split(b"\r\n\r\n", 1)[0].decode("utf-8", "ignore")
                        match = re.search(r'filename="([^"]+)"', header_part)
                        if match:
                            upload_filename = Path(match.group(1)).name
                    except Exception:
                        pass
                    if b"\r\n\r\n" in p:
                        uploaded_bytes = p.split(b"\r\n\r\n", 1)[1].rsplit(b"\r\n", 1)[0]
                    elif b"\n\n" in p:
                        uploaded_bytes = p.split(b"\n\n", 1)[1].rsplit(b"\n", 1)[0]
                    break

            if uploaded_bytes is not None:
                safe_name = re.sub(r'[^a-zA-Z0-9_.-]', '_', upload_filename)
                if not safe_name:
                    safe_name = f"upload_{int(time.time())}.mp4"
                ext = Path(safe_name).suffix.lower()
                if ext not in ALLOWED_UPLOAD_EXTS:
                    self._send_json({"status": "error", "message": f"Extensão não permitida: {ext or '(sem extensão)'}"}, 400)
                    return
                # Sem overwrite silencioso: renomeia se o nome já existir.
                target_file = DOWNLOADS_DIR / safe_name
                if target_file.exists():
                    stem, suffix = Path(safe_name).stem, Path(safe_name).suffix
                    target_file = DOWNLOADS_DIR / f"{stem}_{uuid.uuid4().hex[:6]}{suffix}"
                    safe_name = target_file.name
                with open(target_file, "wb") as f:
                    f.write(uploaded_bytes)
                notify_android_media_scanner(target_file)

                dur = 0.0
                if engine and safe_name.lower().endswith((".mp4", ".mov", ".mkv", ".webm", ".avi")):
                    try:
                        info = engine.get_video_info(str(target_file))
                        dur = float(info.get("duration", 0.0))
                    except Exception:
                        dur = 0.0

                self._send_json({
                    "status": "success",
                    "filename": safe_name,
                    "server_path": str(target_file),
                    "download_url": f"/stream?file={urllib.parse.quote(str(target_file))}",
                    "info": {"duration": dur}
                })
                return
            else:
                self._send_json({"status": "error", "message": "Nenhum arquivo enviado"})
                return

        acao, url_midia, formato_midia, file_bytes, idx_secao = "transcrever", "", "video", None, 0
        for p in partes:
            if b'name="acao"' in p:
                acao = p.split(b"\r\n\r\n", 1)[1].rsplit(b"\r\n", 1)[0].decode("utf-8", "ignore")
            elif b'name="url_midia"' in p:
                url_midia = p.split(b"\r\n\r\n", 1)[1].rsplit(b"\r\n", 1)[0].decode("utf-8", "ignore").strip()
            elif b'name="formato_midia"' in p:
                formato_midia = p.split(b"\r\n\r\n", 1)[1].rsplit(b"\r\n", 1)[0].decode("utf-8", "ignore")
            elif b'name="idx_secao"' in p:
                try: idx_secao = int(p.split(b"\r\n\r\n", 1)[1].rsplit(b"\r\n", 1)[0].decode("utf-8", "ignore"))
                except: idx_secao = 0
            elif b'filename="' in p:
                file_bytes = p.split(b"\r\n\r\n", 1)[1].rsplit(b"\r\n", 1)[0]

        res = {"sucesso": True, "tipo": acao}

        # 1. Downloader Social (yt-dlp)
        if acao == "download_url":
            if not url_midia:
                res["status"] = "Cole uma URL válida."
            elif not (_url_ok_err := _validate_download_url(url_midia))[0]:
                res["status"] = _url_ok_err[1]
            else:
                cmd = ["yt-dlp", "--no-warnings", "--no-playlist", "--socket-timeout", "15", "--retries", "3", "--concurrent-fragments", "4", "-P", str(DOWNLOADS_DIR)]
                if formato_midia == "audio":
                    cmd += ["-x", "--audio-format", "mp3", url_midia]
                else:
                    cmd += ["-f", "b[ext=mp4]/b", url_midia]
                try:
                    p = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
                    if p.returncode == 0:
                        res["status"] = f"✓ Download Concluído! Salvo em: {DOWNLOADS_DIR}"
                    else:
                        res["status"] = f"Aviso de download:\n{p.stderr[:300] or p.stdout[:300]}"
                except Exception as err:
                    res["status"] = f"Erro no download: {err}"

        # 2. Extração Direta de MP3
        elif acao == "audio":
            tmp_vid = BASE_DIR / "temp_vid.mp4"
            out_mp3 = DOWNLOADS_DIR / f"audio_{int(os.times().elapsed)}.mp3"
            if file_bytes:
                with open(tmp_vid, "wb") as f: f.write(file_bytes)
                subprocess.run(["ffmpeg", "-i", str(tmp_vid), "-vn", "-acodec", "libmp3lame", "-b:a", "192k", str(out_mp3), "-y"], capture_output=True)
                res["status"] = f"✓ Áudio MP3 extraído com sucesso!\nSalvo em: {out_mp3.name}"

        # 3. PDF Intelligence Pro (Indexador & Suíte)
        elif acao == "pdf_indexar":
            tmp_pdf = BASE_DIR / "temp_doc.pdf"
            tmp_txt = BASE_DIR / "temp_doc.txt"
            if file_bytes:
                with open(tmp_pdf, "wb") as f: f.write(file_bytes)
                subprocess.run(["pdftotext", str(tmp_pdf), str(tmp_txt)], capture_output=True)
                texto = ""
                if os.path.exists(tmp_txt):
                    with open(tmp_txt, "r", encoding="utf-8", errors="ignore") as tf: texto = tf.read().strip()
                secoes = dividir_em_capitulos(texto)
                PDF_CACHE["texto_completo"] = texto
                PDF_CACHE["secoes"] = secoes
                res["capitulos"] = [{"idx": i, "titulo": sec["titulo"]} for i, sec in enumerate(secoes)]

        elif acao == "pdf_gerar":
            if not PDF_CACHE["secoes"] or idx_secao >= len(PDF_CACHE["secoes"]):
                res["status"] = "Capítulo inválido."
            else:
                cap = PDF_CACHE["secoes"][idx_secao]
                trecho, titulo = cap["texto"], cap["titulo"]
                amostra = trecho[:4000] if len(trecho) > 4000 else trecho
                res["transcricao_trecho"] = trecho
                res["prompt_suite"] = (
                    f"Aja como redator e estrategista do Ecossistema Montanha. Com base estrita no trecho '{titulo}' abaixo, gere em Markdown:\n\n"
                    f"TRECHO DO CONTEÚDO:\n---\n{amostra}\n---\n\n"
                    f"1. RESUMO SUCINTO (3 frases de impacto)\n"
                    f"2. RESUMO COMPLETO (Conceitos centrais em tópicos)\n"
                    f"3. CARROSSEL DE 5 A 7 LÂMINAS + LEGENDA COMPLETA com 5 hashtags\n"
                    f"4. ROTEIRO DE REELS / TIKTOK (45-60s com gancho 0-3s, 3 pontos e CTA)\n"
                    f"5. ROTEIRO DE STORIES (4 stories interativos)\n\n"
                    f"DIRETIVA: Sem introduções, entregue o pacote pronto para publicação."
                )

        # 4. Foto & Análise de Iluminação (Pillow 32x32)
        elif acao == "foto_prompt":
            tmp_img = BASE_DIR / "temp_img.jpg"
            if file_bytes:
                with open(tmp_img, "wb") as f: f.write(file_bytes)
                try:
                    im = Image.open(tmp_img)
                    w, h = im.size
                    ratio = "9:16" if h > w else ("16:9" if w > h else "1:1")
                    im_small = im.resize((32, 32)).convert("L")
                    pixels = list(im_small.getdata())
                    avg_lum = sum(pixels) / len(pixels)
                    ilum = "Dramática / Low-Key" if avg_lum < 85 else ("Suave / High-Key" if avg_lum > 170 else "Equilibrada de Estúdio")
                    res["analise"] = f"Dimensões: {w}x{h} | Proporção: {ratio} | Iluminação: {ilum}"
                    res["prompt"] = f"Cinematic shot, aspect ratio {ratio}, lighting {ilum}, hyper-detailed, 8k resolution, professional color grading."
                except Exception as err:
                    res["status"] = f"Erro na análise da imagem: {err}"

        self._send_json(res)

    def _serve_file_with_range(self, file_path: Path, as_attachment: bool = False, download_name: str = None, cacheable: bool = False):
        # F1: ETag a partir de mtime+tamanho. Assets estáticos (cacheable=True)
        # usam "public, max-age=86400, must-revalidate" + 304; mídia de
        # usuário (/stream, /media, /download) continua no-store.
        _st = file_path.stat()
        _etag = '"%s-%s"' % (_st.st_mtime_ns, _st.st_size)
        if cacheable and not as_attachment and self.headers.get("If-None-Match") == _etag:
            self.send_response(304)
            self.send_header("ETag", _etag)
            self.send_header("Cache-Control", "public, max-age=86400, must-revalidate")
            self.end_headers()
            return
        file_size = file_path.stat().st_size
        range_header = self.headers.get("Range")

        mime_type, _ = mimetypes.guess_type(str(file_path))
        if not mime_type:
            if file_path.suffix.lower() == ".mp3":
                mime_type = "audio/mpeg"
            elif file_path.suffix.lower() == ".mp4":
                mime_type = "video/mp4"
            else:
                mime_type = "application/octet-stream"

        filename = download_name or file_path.name
        # Remove caracteres inválidos para nomes de arquivos
        filename = re.sub(r'[\/\:\*\?"<>\|]', '_', filename)
        safe_filename = urllib.parse.quote(filename)

        if range_header:
            match = re.match(r"bytes=(\d+)-(\d*)", range_header)
            if match:
                start = int(match.group(1))
                end = int(match.group(2)) if match.group(2) else file_size - 1
                end = min(end, file_size - 1)
                length = end - start + 1

                self.send_response(206)
                self.send_header("ETag", _etag)
                if cacheable and not as_attachment:
                    self.send_header("Cache-Control", "public, max-age=86400, must-revalidate")
                self.send_header("Content-Type", mime_type)
                self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
                self.send_header("Content-Length", str(length))
                self.send_header("Accept-Ranges", "bytes")
                if as_attachment:
                    self.send_header("Content-Disposition", f'attachment; filename="{filename}"; filename*=UTF-8\'\'{safe_filename}')
                self.end_headers()

                with open(file_path, "rb") as f:
                    f.seek(start)
                    bytes_left = length
                    while bytes_left > 0:
                        chunk_size = min(bytes_left, 64 * 1024)
                        data = f.read(chunk_size)
                        if not data:
                            break
                        try:
                            self.wfile.write(data)
                        except (ConnectionResetError, BrokenPipeError):
                            break
                        bytes_left -= len(data)
                return

        self.send_response(200)
        self.send_header("ETag", _etag)
        self.send_header("Content-Type", mime_type)
        self.send_header("Content-Length", str(file_size))
        self.send_header("Accept-Ranges", "bytes")
        if cacheable and not as_attachment:
            self.send_header("Cache-Control", "public, max-age=86400, must-revalidate")
        else:
            self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        if as_attachment:
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"; filename*=UTF-8\'\'{safe_filename}')
        self.end_headers()

        with open(file_path, "rb") as f:
            shutil.copyfileobj(f, self.wfile)

    def _send_json(self, data: dict, status: int = 200):
        resp = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(resp)))
        self.end_headers()
        self.wfile.write(resp)


def get_default_port() -> int:
    """
    Calculates server port with precedence:
    1. sys.argv[1] (explicit CLI argument)
    2. os.environ['PORT'] (environment override)
    3. Platform default: 8080 on Termux, 4190 on Windows, 8080 fallback.
    """
    if len(sys.argv) > 1:
        try:
            return int(sys.argv[1])
        except ValueError:
            pass
    if os.environ.get("PORT"):
        try:
            return int(os.environ["PORT"])
        except ValueError:
            pass
    is_termux = os.path.exists("/data/data/com.termux") or os.path.exists("/sdcard")
    if is_termux:
        return 8080
    if sys.platform == "win32":
        return 4190
    return 8080


def run_server(port=None, host=None):
    if port is None:
        port = get_default_port()
    if host is None:
        host = MONTANHA_HOST
    server = ThreadingHTTPServer((host, port), UnifiedMediaStudioHandler)
    print(f"\n=======================================================")
    print(f"[*] MONTANHA MEDIA UNIFICADO ATIVO!")
    print(f"[*] Escutando em: http://{host}:{port} (padrão: só localhost; LAN só com MONTANHA_HOST=0.0.0.0)")
    if MONTANHA_TOKEN_EXPLICIT:
        print("[*] Token de API exigido em rotas mutantes (MONTANHA_TOKEN definido).")
    else:
        print(f"[*] Token local efêmero (header X-MONTANHA-TOKEN, exigido fora do localhost): {AUTH_TOKEN}")
    print(f"📁 Pasta de Mídia: {DOWNLOADS_DIR}")
    print(f"=======================================================\n")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor encerrado.")


if __name__ == "__main__":
    port = get_default_port()
    run_server(port)
