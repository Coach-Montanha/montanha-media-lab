# ARCHITECTURE.md — Montanha Media Lab

Mapa de entrada do projeto. Estado descrito é o da branch `main` após
os merges de 18/12/2026: PR #6 (local-only, removeu o stub serverless),
PR #8 (F1 fundação — front dividido) e PR #9 (F2 editor moderno).

## Visão geral

```
┌──────────────────────┐      HTTP localhost       ┌─────────────────────┐
│ public/ (HTML+css/js)│ ◄──────────────────────► │ server.py           │
│ (front estático)     │   /api/*  + arquivos     │ ThreadingHTTPServer │
└──────────────────────┘                           │  + engine.py        │
                                                   └──────┬──────────────┘
                                                          │ subprocess /
                                                          │ faster-whisper
                                                   ┌──────▼──────────────┐
                                                   │ FFmpeg · yt-dlp     │
                                                   │ Whisper · edge-tts  │
                                                   └─────────────────────┘
app/ (Android, Gradle) espelha o front inteiro em
app/src/main/assets/studio/ (via scripts/sync-studio-front.sh)
```

O projeto é **local-only**: o servidor roda no Windows ou no Termux
(Android) e serve o front + a API na mesma origem. Não há backend em
nuvem.

## `server.py` (~81 KB, o servidor)

- `http.server.ThreadingHTTPServer` + `BaseHTTPRequestHandler`; só stdlib
  no núcleo, `Pillow` obrigatória no boot, `edge-tts` opcional.
- Serve o front de `public/` e os endpoints `/api/*`.
- Porta: `get_default_port()` — env `PORT` vence; senão 4190 no Windows,
  8080 no Termux/Linux.
- Diretórios de mídia: Downloads (Windows: `~/Downloads`; Termux: procura
  `/storage/emulated/0/Download`, `/sdcard/Download`, `~/storage/downloads`),
  `uploads/` e `exports/` — resolvidos só dentro da allowlist
  (`_resolve_media_path`).
- Segurança: bind `127.0.0.1` por padrão (`MONTANHA_HOST`); token
  `MONTANHA_TOKEN` (ou efêmero por boot) exigido nas rotas mutantes via
  header `X-MONTANHA-TOKEN`; upload até 500 MB (`MONTANHA_MAX_UPLOAD_MB`)
  e só extensões de `ALLOWED_UPLOAD_EXTS`; download só dos hosts de
  `DOWNLOAD_ALLOWED_HOSTS` (TikTok, Instagram, YouTube e CDNs deles).
- Endpoints `/api/*` (confirmados em `server.py`): `list-media`,
  `get-recent-media`, `upload`, `delete-media`, `open-folder`,
  `import-cloud-url`, `extract-audio`, `capture-frame`, `cut-silence`,
  `detect-silence` / `silence-detect`, `beat-detect`, `generate-subtitles`,
  `auto-captions`, `save-caption-segments`, `tts`, `tts-voices`,
  `cleanup-tts-cache`, `export-final`, `projects`, `save-project`,
  `load-project`, `delete-project`, `adb-camera`, `adb-pull-redmi`,
  `job-status` (progresso real de jobs criados com `async_job=true`,
  PR #9).

## `engine.py` (processamento de mídia)

Funções puras de mídia, usadas pelo `server.py`:

| Função | O que faz |
|---|---|
| `get_video_info` | Metadados do vídeo |
| `extract_audio` | Extrai áudio (MP3) |
| `capture_frame` | Captura um frame (PNG) |
| `detect_beats` | Detecção de batidas |
| `detect_silence` / `detect_silence_points` | Intervalos de silêncio |
| `cut_silence` | Corta silêncios |
| `compute_speech_segments` | Segmentos de fala a partir do silêncio |
| `generate_subtitles` | Legendas `.SRT`/`.ASS` via faster-whisper (modelo padrão `tiny`, idioma padrão `pt`) |
| `get_filter_complex_chain` | Cadeias de filtros |
| `EXPORT_PRESETS` | Presets de export Reels/TikTok/YouTube/Feed (PR #9) |

## Front (`public/`)

Front estático servido pelo `server.py`, dividido no PR #8 (F1):
`public/index.html` só HTML estático, `public/css/`
(`tailwind-lite.css`, `icons.css`, `animations.css`) e `public/js/`
(módulos numerados com `defer`, em ordem — o último é
`07-editor-f2.js`, do PR #9). Sem CDN no caminho crítico; assets
estáticos com cache (`Cache-Control` + ETag/304), index com `no-cache`.
Edite em `public/` e rode `scripts/sync-studio-front.sh` para espelhar
em `app/src/main/assets/studio/` — as cópias devem ficar idênticas
(há teste que verifica isso).

Editor (PR #9, F2): undo/redo com 50 estados, waveform por clipe de
vídeo, snap magnético, legenda Hormozi em 1 clique no preview, presets
de export e progresso real de jobs via `/api/job-status`.

## App Android (`app/`)

- `app/src/main/`: `AndroidManifest.xml`, `java/` (`MainActivity.kt`),
  `assets/studio/` (front inteiro espelhado de `public/`), `res/`.
- Build: Gradle (`build.gradle`, `settings.gradle`, `gradle.properties`,
  `gradlew`) e `compilar_apk_termux.sh`.
- Assinatura do APK via Secrets do CI (keystore **não** commitado).

## `api/` e `vercel.json` — removidos

O PR #6 (mergeado em 18/12/2026) removeu `api/index.py` (stub
serverless que fingia sucesso sem processar nada) e `vercel.json`
(formato legado `builds`+`routes`) e reescreveu o README como
local-only. Não reintroduza nenhum dos dois.

## Outros diretórios/arquivos

| Caminho | Papel |
|---|---|
| `tests/` | Suíte de testes (119 testes no PR #9: `test_security_p0.py`, `test_m1_*`, `test_e2e_edge.py`, `test_limpeza_f5.py`, `test_vercel_local_only.py`, `test_fundacao_f1.py`, `test_editor_f2.py`) |
| `projects/` | Projetos salvos (ver `/api/projects`) |
| `requirements.txt` | Dependências Python, com versões pinadas só onde foram verificadas (o próprio arquivo explica o critério) |
| `package.json` | `scripts.start` = `python server.py` |
| `iniciar_desktop.bat` / `iniciar_desktop_silencioso.vbs` | Atalhos Windows |
| `setup_oracle_vps.sh` | Script da VPS Oracle — corrigido no PR #8: `/opt/montanha-media-lab`, instala `faster-whisper`/`edge-tts`, systemd `montanha-media-lab.service` roda o `server.py` |
| `PENDENCIAS-F1.md` / `PENDENCIAS-F2.md` | Pendências declaradas dos PRs #8/#9 (vendorizar Font Awesome/fontes, Hormozi no export etc.) |
| `DOSSIE_TECNICO_HANDOFF.md` | Handoff técnico (hardware alvo Redmi 12/Helio G88, cheat sheet Termux, SLM offline Qwen2.5-1.5B) |
| `.github/workflows/build_apk.yml` | CI de build do APK |
