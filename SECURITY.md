# Política de Segurança — Montanha Media Lab

## Reportar uma vulnerabilidade

**Não abra issue pública com detalhes da falha.** Reporte de forma privada
pelos canais do repositório no GitHub (Security Advisory) ou contate o
mantenedor (`Coach-Montanha`). Inclua: o que foi encontrado, onde (arquivo
e versão/commit), impacto estimado e, se possível, passos para reproduzir.

## O que o projeto já protege

- Bind padrão só em localhost (`127.0.0.1`); expor na LAN exige
  `MONTANHA_HOST=0.0.0.0` explícito **com** `MONTANHA_TOKEN` definido.
- Rotas `POST /api/` mutantes exigem o header `X-MONTANHA-TOKEN`.
- Downloads restritos à allowlist (TikTok, Instagram, YouTube e CDNs).
- Caminhos de mídia resolvidos só dentro de Downloads/uploads/exports.
- Upload limitado (padrão 500 MB) e só com extensões permitidas.
- Keystore de assinatura do APK via Secrets do CI, nunca commitado.

## Fora de escopo

O servidor foi desenhado para uso local (Windows/Termux). Não o exponha
diretamente à internet sem um proxy com autenticação na frente — esse
cenário não foi auditado.
