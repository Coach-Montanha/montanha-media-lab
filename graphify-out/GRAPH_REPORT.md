# Graphify Knowledge Graph Report

## 📌 Project Architecture Overview
- **Root Directory:** `C:\Users\Administrator\Documents\Projetos\montanha-media-lab`
- **Total Indexable Files:** 21
- **Total Relationships:** 130

## 🏛️ Key Modules ("God Nodes")
- **`server.py`** (80.7 KB) — Exporta: `_is_within, _allowed_media_dirs, _resolve_media_path, _validate_project_id, _validate_download_url`
- **`engine.py`** (17.8 KB) — Exporta: `fmt_time_srt, fmt_time_ass, get_video_info, extract_audio, capture_frame`
- **`tests/test_endpoints_fantasmas.py`** (15.5 KB) — Exporta: `_make_wav, _make_clicks_wav, _ffmpeg, TestEndpointsFantasmas`
- **`tests/test_limpeza_f5.py`** (7.7 KB) — Exporta: `_ffmpeg, TestLimpezaF5`
- **`tests/test_m1_adversarial.py`** (14.4 KB) — Exporta: `safe_unlink, TestM1AdversarialChallenge`
- **`api/index.py`** (1.0 KB) — Exporta: `handler`
- **`tests/test_e2e_edge.py`** (32.8 KB) — Exporta: `TestMontanhaMediaE2E`
- **`tests/test_m1_backend.py`** (12.8 KB) — Exporta: `TestM1BackendAndEngine`
- **`tests/test_m1_challenger.py`** (19.0 KB) — Exporta: `TestM1EmpiricalChallenger`
- **`tests/test_security_p0.py`** (14.4 KB) — Exporta: `TestSecurityP0`

## 🔗 Dependency Map
### `api/index.py`
  Imports: `http.server`, `json`

### `engine.py`
  Imports: `os`, `re`, `subprocess`, `json`, `pathlib`, `typing`

### `server.py`
  Imports: `math`, `os`, `time`, `sys`, `json`, `uuid`, `re`, `shutil`, `socket`, `ipaddress`, `secrets`, `http.cookies`, `subprocess`, `mimetypes`, `urllib.parse`, `urllib.request`, `pathlib`, `http.server`, `asyncio`, `PIL`

### `tests/test_e2e_edge.py`
  Imports: `json`, `os`, `sys`, `time`, `unittest`, `urllib.error`, `urllib.parse`, `urllib.request`, `playwright.sync_api`

### `tests/test_endpoints_fantasmas.py`
  Imports: `json`, `math`, `os`, `struct`, `subprocess`, `sys`, `threading`, `time`, `unittest`, `urllib.error`, `urllib.request`, `wave`, `pathlib`, `engine`, `server`

### `tests/test_limpeza_f5.py`
  Imports: `filecmp`, `json`, `subprocess`, `sys`, `threading`, `time`, `unittest`, `urllib.error`, `urllib.request`, `pathlib`, `engine`, `server`

### `tests/test_m1_adversarial.py`
  Imports: `asyncio`, `http.client`, `json`, `os`, `shutil`, `socket`, `subprocess`, `sys`, `tempfile`, `threading`, `time`, `unittest`, `urllib.parse`, `urllib.request`, `pathlib`, `unittest.mock`, `engine`, `server`

### `tests/test_m1_backend.py`
  Imports: `ast`, `json`, `math`, `os`, `struct`, `subprocess`, `sys`, `tempfile`, `threading`, `time`, `unittest`, `urllib.error`, `urllib.parse`, `urllib.request`, `wave`, `pathlib`, `engine`, `server`

### `tests/test_m1_challenger.py`
  Imports: `ast`, `concurrent.futures`, `json`, `math`, `os`, `struct`, `sys`, `tempfile`, `threading`, `time`, `unittest`, `urllib.error`, `urllib.parse`, `urllib.request`, `wave`, `pathlib`, `engine`, `server`

### `tests/test_security_p0.py`
  Imports: `http.client`, `json`, `os`, `sys`, `threading`, `time`, `unittest`, `urllib.error`, `urllib.parse`, `urllib.request`, `pathlib`, `server`

## ⚡ Zero-Token Context Usage
Utilize este relatório como referência primária de arquitetura para evitar chamadas de leitura desnecessárias.
