"""
Montanha Media — Testes da frente Vercel (local-only).

Cobre: remoção do stub de API serverless (api/index.py) e da config
de deploy (vercel.json); README e Dossiê sem nenhuma alegação de
deploy em nuvem e sem link local vazado; package.json sem "main"
apontando para api/; front sem referência a Vercel ou à rota
/processar; paridade public/ <-> studio mantida.
"""

import filecmp
import json
import os
import unittest
from pathlib import Path

PROJECT_ROOT = Path(__file__).parent.parent.resolve()

PUBLIC_INDEX = PROJECT_ROOT / "public" / "index.html"
STUDIO_INDEX = PROJECT_ROOT / "app" / "src" / "main" / "assets" / "studio" / "index.html"


class TestVercelLocalOnly(unittest.TestCase):
    def test_01_stub_api_removido(self):
        self.assertFalse((PROJECT_ROOT / "api" / "index.py").exists(),
                         "api/index.py (stub serverless) ainda existe")

    def test_02_vercel_json_removido(self):
        self.assertFalse((PROJECT_ROOT / "vercel.json").exists(),
                         "vercel.json ainda existe")

    def test_03_readme_sem_vercel(self):
        text = (PROJECT_ROOT / "README.md").read_text(encoding="utf-8")
        self.assertNotIn("vercel", text.lower(),
                         "README.md ainda menciona Vercel")
        self.assertNotIn("SEU_USUARIO", text,
                         "README.md ainda tem o clone com SEU_USUARIO")
        self.assertNotIn("file:///", text,
                         "README.md ainda tem link file:/// vazado")
        self.assertIn("Coach-Montanha/montanha-media-lab", text,
                      "README.md não tem o clone correto do repo")

    def test_04_dossie_sem_vercel(self):
        text = (PROJECT_ROOT / "DOSSIE_TECNICO_HANDOFF.md").read_text(encoding="utf-8")
        self.assertNotIn("vercel", text.lower(),
                         "DOSSIE_TECNICO_HANDOFF.md ainda menciona Vercel")

    def test_05_readme_documenta_local_only(self):
        text = (PROJECT_ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn("local-only", text.lower(),
                      "README.md não declara o projeto como local-only")
        self.assertIn("python server.py", text,
                      "README.md não documenta como rodar no Windows")
        self.assertIn("http://localhost:8080", text,
                      "README.md não documenta o acesso no Termux/Android")
        self.assertIn("setup_oracle_vps.sh", text,
                      "README.md não documenta o caminho VPS Oracle")

    def test_06_package_json_sem_main_api(self):
        data = json.loads((PROJECT_ROOT / "package.json").read_text(encoding="utf-8"))
        main = data.get("main", "")
        self.assertNotIn("api/", main,
                         'package.json ainda aponta "main" para api/')
        self.assertNotIn("vercel", data.get("description", "").lower(),
                         "package.json ainda menciona Vercel na descrição")
        self.assertEqual(data.get("scripts", {}).get("start"), "python server.py",
                         'package.json perdeu scripts.start "python server.py"')

    def test_07_front_sem_vercel_ou_processar(self):
        for path in (PUBLIC_INDEX, STUDIO_INDEX):
            text = path.read_text(encoding="utf-8")
            self.assertNotIn("vercel", text.lower(),
                             f"{path.name} ({path}) menciona Vercel")
            self.assertNotIn("/processar", text,
                             f"{path.name} ({path}) referencia /processar")

    def test_08_front_paridade_public_studio(self):
        self.assertTrue(filecmp.cmp(PUBLIC_INDEX, STUDIO_INDEX, shallow=False),
                        "public/index.html e app/.../studio/index.html divergiram")

    def test_09_nenhum_arquivo_vercel_restante(self):
        hits = []
        for root, dirs, files in os.walk(PROJECT_ROOT):
            dirs[:] = [d for d in dirs if d not in (".git", "__pycache__", "graphify-out")]
            for name in files:
                path = Path(root) / name
                if path == Path(__file__).resolve():
                    continue  # este próprio teste de remoção
                if name in ("AGENTS.md", "ARCHITECTURE.md", "CONTRIBUTING.md"):
                    continue  # documentação que registra a remoção histórica
                if "vercel" in name.lower():
                    hits.append(str(path))
                    continue
                try:
                    content = path.read_text(encoding="utf-8", errors="strict")
                except (UnicodeDecodeError, ValueError):
                    continue  # binário — não é doc nem código
                if "vercel" in content.lower():
                    hits.append(str(path))
        self.assertEqual(hits, [], f"menções a 'vercel' restantes: {hits}")


if __name__ == "__main__":
    unittest.main()
