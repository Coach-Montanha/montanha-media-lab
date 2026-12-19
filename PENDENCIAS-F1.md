# Pendências da F1 — fundação rápida (fix/fundacao-f1)

Nada aqui foi fingido: cada item diz o que falta e o que fazer quando houver rede.

## 1. Vendorizar os assets de CDN (rede estava fora em 2026-12-08)
- Tentativa de download de `cdnjs/font-awesome 6.4.0`, `cdn.tailwindcss.com` e
  `fonts.googleapis.com` falhou (DNS/rede indisponível — mesmo motivo do
  GitHub fora). Por isso a F1 NÃO baixou esses arquivos.
- No lugar: `public/css/tailwind-lite.css` (gerado a partir dos 872 tokens
  usados no front; 691 cobertos + 165 já em `theme.css` = 98,2%; os 16
  restantes são classes mortas ou de estado do JS que o Tailwind CDN
  também não gerava) e
  `public/css/icons.css` (glifos unicode temporários para os 106 ícones
  Font Awesome usados; 93 com glifo específico, 13 com `•` genérico:
  arrow-up-right-from-square, camera-retro, clone, grid-2, magnet,
  microchip, paste, rotate, snowflake, sparkles, vector-square,
  wave-square, waveform-lines).
- Revisão cega da F1 encontrou e corrigiu antes do PR: tokens com
  `var(--...)` não eram coletados (filtro sem parênteses) e cores
  arbitrárias com opacidade em `border-` saíam cortadas (`#C9A227]/5`);
  o teste de cobertura agora inclui tokens com parênteses e valida as
  declarações geradas (sem `]/`, `aspect-ratio:[` ou `z-index:[`).
- Quando houver rede: baixar Font Awesome 6.4.0 (css + webfonts) e as
  fontes Inter/JetBrains Mono em woff2 para `public/fonts/`, trocar
  `icons.css` pelo FA real e, se quiser, gerar o Tailwind compilado
  (só as classes usadas) para substituir o `tailwind-lite.css`.

## 2. Tokens sem cobertura no tailwind-lite.css (16)
- `vfx-slow-zoom`, `vfx-jump-zoom`, `vfx-tremble`: cobertos na prática por
  `css/animations.css` (vieram do `<style>` inline).
- `mode-desktop`, `mode-mobile`, `is-resizing`: seletores `body.mode-*` em
  `theme.css`; `desktop`/`mobile` são classes de estado do JS.
- `caption-segment-card`, `inshot-reorder-tile`, `timeline-audio-clip`,
  `in-video-mobile`, `resizing`, `fade-in`, `zoom-in`,
  `bg-[#0F5C3F]/20/40`: não tinham regra nem com o Tailwind CDN
  (classes desconhecidas / opacidade dupla inválida) — sem regressão.

## 3. APK v1.0.0 — release NÃO verificada
- O botão "Baixar APK Atualizado" foi removido e trocado por "Baixar APK —
  a verificar"; o link de notas virou a página geral de Releases.
- Antes de republicar o link, confirmar no GitHub se existe a release
  `v1.0.0` com `MontanhaMedia.apk` (o GitHub estava fora em 2026-12-08).

## 4. Push / PR bloqueados (GitHub fora)
- Branch local `fix/fundacao-f1`, sem push e sem PR. Quando o GitHub
  voltar: `git push -u origin fix/fundacao-f1` e abrir o PR a partir da
  branch base (PR #6 ainda não mergeado — resolver o rebase
  com a main depois do merge dele).
- A branch de download do Coach (`fix/download-ytdlp-cobalt-server`) não
  existe neste clone; a remoção do Cobalt aqui foi feita do zero sobre
  este branch.

## 5. O que NÃO mudou (de propósito)
- Nenhuma funcionalidade, id ou handler foi removido — só movido de lugar.
- O servidor continua stdlib (`ThreadingHTTPServer`); fila de jobs e
  progresso em tempo real ficam para a F3.
