# ARCHITECTURE.md — Montanha Media Lab

Mapa de entrada do projeto. Estado descrito é o da branch `main`
(commit 2c372fb); o PR #6 (aberto, `fix/vercel-local-only`) remove o stub
serverless e atualiza o README — ver "Local-only" abaixo.

## Visão geral

```
┌──────────────────────┐      HTTP localhost       ┌─────────────────────┐
│ public/index.html    │ ◄──────────────────────► │ server.py           │
│ (front estático)     │   /api/*  + arquivos     │ ThreadingHTTPServer │
└──────────────────────┘                           │  + engine.py        │
                                                   └──────┬──────────────┘
                                                          │ subprocess /
                                                          │ faster-whisper
                                                   ┌──────▼──────────────┐
                                                   │ FFmpeg · yt-dlp     │
                                                   │ Whisper · edge-tts  │
                                                   └─────────────────────┘
app/ (Android, Gradle) espelha o front em
app/src/main/assets/studio/index.html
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
  `load-project`, `delete-project`, `adb-camera`, `adb-pull-redmi`.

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

## Front (`public/`)

Front estático servido pelo `server.py`. A cópia em
`app/src/main/assets/studio/index.html` deve manter paridade com
`public/index.html` (há teste que verifica isso).

## App Android (`app/`)

- `app/src/main/`: `AndroidManifest.xml`, `java/` (`MainActivity.kt`),
  `assets/studio/index.html` (front espelhado), `res/`.
- Build: Gradle (`build.gradle`, `settings.gradle`, `gradle.properties`,
  `gradlew`) e `compilar_apk_termux.sh`.
- Assinatura do APK via Secrets do CI (keystore **não** commitado).

## `api/` e `vercel.json` — legado, em remoção

Na `main` ainda existem `api/index.py` (stub serverless que fingia
sucesso sem processar nada) e `vercel.json` (formato legado
`builds`+`routes`). **O PR #6 remove os dois e reescreve o README como
local-only.** Não construa nada sobre eles.

## Outros diretórios/arquivos

| Caminho | Papel |
|---|---|
| `tests/` | Suíte de testes (`test_security_p0.py`, `test_m1_*`, `test_e2e_edge.py`, `test_limpeza_f5.py`, `test_vercel_local_only.py` no PR #6) |
| `projects/` | Projetos salvos (ver `/api/projects`) |
| `requirements.txt` | Dependências Python, com versões pinadas só onde foram verificadas (o próprio arquivo explica o critério) |
| `package.json` | `scripts.start` = `python server.py` |
| `iniciar_desktop.bat` / `iniciar_desktop_silencioso.vbs` | Atalhos Windows |
| `setup_oracle_vps.sh` | Script da VPS Oracle — **com gap conhecido** (aponta para `app.py` inexistente e `/opt/montanha-video-studio`; não instala `faster-whisper`/`edge-tts`). Ajustar antes de usar |
| `DOSSIE_TECNICO_HANDOFF.md` | Handoff técnico (hardware alvo Redmi 12/Helio G88, cheat sheet Termux, SLM offline Qwen2.5-1.5B) |
| `.github/workflows/build_apk.yml` | CI de build do APK |
