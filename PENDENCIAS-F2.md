# Pendências e limites honestos da F2 — editor moderno (fix/editor-f2)

Nada aqui foi fingido: cada item diz o que falta e o que fazer depois.

## 1. O que a F2 entregou (resumo)

- **Undo/redo v2**: limite de 50 estados, legendas (`captionSegments` +
  `liveSubwords`) entram no histórico, sem entrada fantasma de ação que
  não mudou nada; contador de refazer + botões esmaecidos quando vazios.
- **Atalhos**: Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y, S, +/−/0 já existiam em
  parte — a F2 documentou tudo no modal de ajuda (`?` ou botão de
  teclado na timeline) e nos tooltips.
- **Split no playhead (S)**: já existia; a F2 só o colocou no histórico
  v2 e no redesenho da waveform.
- **Waveform**: por clipe de vídeo na timeline, via Web Audio API
  (`decodeAudioData` do `clip.url` ou do vídeo atual), com cache por
  clipe; se o áudio não decodificar, o clipe fica sem onda (nada falso).
- **Snap magnético**: bordas dos clipes + playhead, 0,25 s, com botão
  liga/desliga; vale no arrastar da agulha e no clique para buscar.
  O trim já tinha snap só contra bordas — continua igual.
- **Zoom**: `0` / botão ajusta à timeline (1.0x = cabe inteira); +/− já
  existiam.
- **Hormozi palavra por palavra (1 clique)**: a partir das palavras do
  Whisper (`liveSubwords`) ou dos segmentos; palavra atual em amarelo,
  resto em ciano, no preview do player.
- **Presets de export**: Reels 9:16, TikTok 9:16, YouTube 16:9, Feed 1:1
  (`engine.EXPORT_PRESETS`, com resolução/CRF/bitrate); o `select` de
  resolução (720p/1080p/4K), antes ignorado, agora vale quando não há
  preset. Padrão do modal continua "Personalizado" (não muda o
  comportamento de quem já exportava).
- **Progresso real**: POST com `async_job=true` cria job; GET
  `/api/job-status?job_id=...` retorna `percent` medido pelo ffmpeg
  (`out_time_ms` / duração via ffprobe). Transcrição mostra estágio +
  tempo decorrido, `percent: null` — o Whisper não reporta progresso.

## 2. O que NÃO foi feito (de propósito / limitação real)

- **Hormozi no export**: o burn-in usa o `.ass` gerado pelo Whisper
  (blocos de 3 palavras, estilo CapCut). O modo palavra por palavra é
  só preview no player. Para exportar o karaoke palavra por palavra é
  preciso gerar o ASS com tags `\k` por palavra — fica para a F3.
- **Hormozi sem palavras do Whisper**: se só existirem segmentos de
  texto (sem `liveSubwords`), o timing por palavra é distribuído
  uniformemente no segmento (estimado, não medido no áudio). O código
  marca essas palavras com `estimated: true`.
- **Waveform na trilha de áudio / TTS**: só os clipes de vídeo
  (`trackVideo`) têm waveform. A trilha de áudio extraída e os clipes
  de TTS não têm onda na F2.
- **Snap no trim**: o trim por alça continua com snap só contra bordas
  de outros clipes (código original); o snap contra o playhead só vale
  no arrastar da agulha e no clique para buscar.
- **Jobs em memória**: jobs somem ao reiniciar o servidor e expiram
  após 1h; não há persistência nem cancelamento de job.
- **Transcrição sem faster-whisper**: neste ambiente o pacote não está
  instalado — o job de transcrição termina em `error` com a mensagem
  real. No notebook (com Whisper instalado) termina em `done`.
- **Sem teste no navegador real**: validado com servidor ao vivo
  (export async 1080x1920, polling, 404 de job inexistente) + suíte
  de testes; o comportamento visual (waveform, snap, Hormozi) precisa
  do teste manual no Windows — ver comandos no relatório da F2.

## 3. Testes

- Novos: `tests/test_editor_f2.py` — 18/18 passam.
- Suíte total: 119 testes, 1 falha + 3 erros, todos pré-existentes
  verificados na base F1 limpa (via `git stash`): `test_e2e_edge`
  (falta `playwright`), 2× `edge_tts` (falta `edge-tts`), `challenge_02`
  (rate/pitch do TTS).
- Uma regressão real foi encontrada e corrigida durante a F2: o
  refactor do export perdeu o `isinstance(filter_name, str)` e o teste
  `test_05_export_filter_non_string_no_crash` passou a derrubar a
  conexão; corrigido no helper `_run_export_ffmpeg` (+ blindagem de
  `resolution` não-string em `_export_dims`).
