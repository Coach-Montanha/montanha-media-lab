# AGENTS.md — Montanha Media Lab

Regras para qualquer agente de IA operando neste repositório. Leia antes de
editar qualquer coisa.

## O que é o projeto

Estúdio local de edição de vídeo/foto/áudio: transcrição com Whisper
(faster-whisper) e legendas `.SRT`/`.ASS`, extração de MP3 via FFmpeg,
download sem marca d'água de TikTok/Instagram/YouTube via yt-dlp, composição
visual (Needle) e PDF Intelligence. Servidor Python em `server.py` +
`engine.py`, front estático em `public/` e app Android em `app/`.

**Decisão arquitetural (PR #6, mergeado em 18/12/2026): o projeto é local-only.** Não há
deploy serverless: yt-dlp, FFmpeg e Whisper precisam de binários locais e de
execuções longas. Não reintroduza `api/index.py`, `vercel.json` nem rota
`/processar` — o stub serverless foi removido de propósito.

## Como rodar

```bash
python server.py
```

- **Windows:** porta padrão **4190** → `http://127.0.0.1:4190`
- **Termux/Android:** porta padrão **8080** → `http://localhost:8080`
- A porta vem de `server.py:get_default_port()`: `PORT` (env) vence, senão
  4190 no Windows e 8080 no Termux/Linux.
- Dependências: `pip install -r requirements.txt` — `Pillow==10.2.0` é
  obrigatória no boot; `yt-dlp`, `faster-whisper` e `edge-tts` são
  importados sob demanda; `playwright` só para a suíte de testes.
- APK Android: ver `compilar_apk_termux.sh` e `app/` (Gradle).

## Variáveis de ambiente

Ver `.env.example`. Confirmadas em `server.py`:

| Variável | Padrão | Efeito |
|---|---|---|
| `MONTANHA_HOST` | `127.0.0.1` | Bind do servidor. Só use `0.0.0.0` com `MONTANHA_TOKEN` definido |
| `MONTANHA_TOKEN` | (efêmero por boot) | Exigido de **todos** os clientes quando definido; senão, só de clientes fora do loopback |
| `MONTANHA_MAX_UPLOAD_MB` | `500` | Limite de upload |
| `MONTANHA_CORS_ORIGINS` | (vazio) | Origens CORS extras |
| `PORT` | 4190 / 8080 | Sobrescreve a porta padrão |

## Testes

Os testes vivem em `tests/`. **Comando exato de execução não documentado
no repo — não verificado.** Na validação do PR #9 (mergeado em
18/12/2026) a suíte tinha 119 testes (1 falha + 3 erros, todos
pré-existentes de ambiente: playwright ausente, 2× edge-tts ausente,
`test_challenge_02` TTS rate/pitch). Antes de declarar
que algo funciona, rode a suíte e reporte o resultado real.

## Segurança — não enfraquecer

- Bind padrão é só localhost. Expor na LAN exige `MONTANHA_HOST=0.0.0.0`
  **explícito** e `MONTANHA_TOKEN` definido.
- Rotas `POST /api/` mutantes (upload, download, TTS, export, projetos,
  apagar mídia) e `GET /api/adb-camera` exigem o header
  `X-MONTANHA-TOKEN` conforme `_require_token` em `server.py`.
- Download só dos hosts da allowlist `DOWNLOAD_ALLOWED_HOSTS` (TikTok,
  Instagram, YouTube e CDNs deles). Não amplie a allowlist sem revisão.
- Caminhos de mídia só são resolvidos dentro de Downloads/uploads/exports
  (`_resolve_media_path`). Não aceite caminhos fora da allowlist.
- Uploads: só as extensões de `ALLOWED_UPLOAD_EXTS`, até
  `MONTANHA_MAX_UPLOAD_MB` (padrão 500 MB).
- Nunca commite segredos, keystore ou tokens. Assinatura do APK é via
  Secrets do CI (ver README).

## O que não tocar sem pedir

- `server.py` (monolito de ~81 KB) e `engine.py`: só mexer com teste
  cobrindo a mudança.
- Front dividido (PR #8, mergeado em 18/12/2026): `public/index.html`
  só HTML estático + `public/css/` + `public/js/` (módulos com `defer`).
  Edite em `public/` e rode `scripts/sync-studio-front.sh` para espelhar
  em `app/src/main/assets/studio/` — as cópias devem ficar idênticas
  (há teste que verifica isso).
- `setup_oracle_vps.sh`: corrigido no PR #8 — clona em
  `/opt/montanha-media-lab`, instala `faster-whisper`/`edge-tts` e o
  systemd (`montanha-media-lab.service`) roda o `server.py`.

## Docs

- `README.md` — visão geral e como rodar (local-only desde o PR #6,
  mergeado em 18/12/2026).
- `ARCHITECTURE.md` — mapa dos módulos.
- `DOSSIE_TECNICO_HANDOFF.md` — handoff técnico (hardware alvo, cheat
  sheet Termux, config do SLM offline).
