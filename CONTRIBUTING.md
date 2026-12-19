# Contribuindo — Montanha Media Lab

## Fluxo

1. Abra uma issue descrevendo o que vai mudar (ou comente numa existente).
2. Crie uma branch a partir da `main` (`fix/...`, `feat/...`, `docs/...`).
3. Faça mudanças pequenas e focadas; rode a suíte em `tests/` e reporte o
   resultado no PR.
4. Abra o PR para a `main` com descrição do que mudou e como foi testado.

## Regras

- **Local-only:** não reintroduza deploy serverless (`api/index.py`,
  `vercel.json`, rota `/processar`). Ver PR #6 e `AGENTS.md`.
- **Segurança primeiro:** não enfraqueça bind localhost, token, allowlist
  de hosts de download nem a resolução de caminhos de mídia. Ver
  `AGENTS.md` e `SECURITY.md`.
- **Sem segredos no repo:** tokens, keystores e credenciais vão para
  variáveis de ambiente ou Secrets do CI — nunca commitados.
- **Front em paridade:** edite em `public/` (HTML + `css/` + `js/`) e
  rode `scripts/sync-studio-front.sh` — `app/src/main/assets/studio/`
  deve continuar idêntico a `public/`.
- Escreva em pt-BR nos docs e nas mensagens de commit.
