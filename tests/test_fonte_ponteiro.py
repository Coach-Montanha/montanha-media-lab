"""Fonte grande no notebook + ponteiro (agulha) — regressão 2026-12-26.

Coach, depois do layout do PR #10: (1) fonte pequena demais — quer
fonte grande e visível, como numa conversa (~16px principal, 14–15px
rótulos/botões); (2) "falha no ponteiro, que carrega lá na frente e
muitas vezes não volta; o vídeo fica rodando mas mostra outro local".

Causa do ponteiro: o seek mudava só o currentTime, sem trocar
selectedClipIndex, e o ontimeupdate tratava o clipe selecionado como
jaula (posição fora de [start,end] era desfeita); fim sem handler
'ended' deixava a agulha parada no fim; mobileVideo disputava o
relógio e updateMobilePlayheadPosition se chamava recursivamente com
`vid` inexistente (ReferenceError).
"""
import pathlib
import re
import shutil
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
CSS = (ROOT / "public/css/layout-notebook.css").read_text(encoding="utf-8")
CORE = (ROOT / "public/js/01-core.js").read_text(encoding="utf-8")
F2 = (ROOT / "public/js/07-editor-f2.js").read_text(encoding="utf-8")


class TestFonteNotebook(unittest.TestCase):
    def test_01_texto_principal_16_e_titulos_maiores(self):
        self.assertIn("body.mode-desktop {\n    font-size: 16px", CSS)
        self.assertIn("body.mode-desktop h1 { font-size: 24px; }", CSS)
        self.assertIn("body.mode-desktop h2 { font-size: 20px; }", CSS)

    def test_02_utilitarias_pequenas_remapeadas_so_desktop(self):
        for cls in (r".text-\[8px\]", r".text-\[9px\]",
                    r".text-\[10px\]", r".text-\[11px\]"):
            self.assertIn(f"body.mode-desktop {cls}", CSS)
        self.assertIn("body.mode-desktop .text-xs { font-size: 15px", CSS)
        self.assertIn("body.mode-desktop .text-sm { font-size: 16px", CSS)
        # Tudo dentro do bloco desktop: telefone/APK não muda.
        self.assertIn("@media (min-width: 769px)", CSS)

    def test_03_nenhuma_fonte_abaixo_de_14_fora_excecoes(self):
        # Exceção nomeada: contadores undo/redo em botão-ícone de 40px.
        sem_excecao = re.sub(
            r"body\.mode-desktop #undoCount,.*?font-size: 12px !important; \}",
            "", CSS, flags=re.S)
        pequenos = [int(n) for n in
                    re.findall(r"font-size:\s*(\d+)px", sem_excecao)
                    if int(n) < 14]
        self.assertEqual(pequenos, [], f"fontes <14px no desktop: {pequenos}")

    def test_04_abas_e_botoes_15_sem_rebaixamento(self):
        self.assertNotIn("font-size: 12px; }", CSS.replace(
            "font-size: 12px !important; }", ""))
        self.assertIn("#mainSuiteTabs .tool-pill-btn { padding: 0 10px; "
                      "font-size: 15px; }", CSS)
        self.assertIn("body.mode-desktop .nav-tab { font-size: 15px", CSS)

    def test_05_paineis_rolam_em_vez_de_encolher_fonte(self):
        self.assertIn("#drawerContent { overflow-y: auto;", CSS)
        self.assertIn("#clipchampDrawer { font-size: 16px; }", CSS)


class TestPonteiroEstatico(unittest.TestCase):
    def test_01_sem_recursao_mobile(self):
        self.assertNotIn("updateMobilePlayheadPosition(vid.currentTime)", CORE)

    def test_02_ended_tratado(self):
        self.assertIn("vid.onended", CORE)
        self.assertIn("mobVid.onended", CORE)

    def test_03_um_dono_do_relogio_por_modo(self):
        self.assertIn("if (currentMode !== 'mobile') return;", CORE)
        self.assertIn("if (currentMode === 'mobile') return;", CORE)

    def test_04_seek_centralizado(self):
        self.assertIn("function seekToTimelineTime(t)", CORE)
        self.assertGreaterEqual(F2.count("seekToTimelineTime("), 3)
        # Overrides do F2 não buscam mais direto no elemento.
        self.assertNotIn("studioVideo').currentTime = t", F2)
        self.assertNotIn("studioVideo').currentTime = seekTime", F2)

    def test_05_sem_jaula_do_clipe_selecionado(self):
        self.assertNotIn("cur < c.start - 0.1", CORE)


@unittest.skipUnless(shutil.which("node"), "node indisponível")
class TestPonteiroLogicaPura(unittest.TestCase):
    def _run(self, expr):
        m = re.search(r"// \[ponteiro-puro:inicio\](.*?)// \[ponteiro-puro:fim\]",
                      CORE, flags=re.S)
        self.assertIsNotNone(m, "bloco puro do ponteiro não encontrado")
        code = m.group(1) + f"\nconsole.log(JSON.stringify({expr}));\n"
        out = subprocess.run(["node", "-e", code], capture_output=True,
                             text=True, timeout=30)
        self.assertEqual(out.returncode, 0, out.stderr)
        return out.stdout.strip()

    CLIPS = "[{start:0,end:32.1},{start:32.1,end:48.4}]"

    def test_seek_pausado_para_clipe_anterior_nao_e_desfeito(self):
        # Coach clica em 10s com o clipe 2 selecionado: seleção troca,
        # sem salto para 32.1 ("lá na frente").
        out = self._run(f"resolvePlayback({self.CLIPS}, 1, 10, false, 'timeupdate')")
        self.assertIn('"action":"select"', out)
        self.assertIn('"clipIdx":0', out)
        self.assertIn('"time":10', out)

    def test_seek_pausado_fora_de_clipe_manda(self):
        out = self._run(f"resolvePlayback({self.CLIPS}, 1, 60, false, 'timeupdate')")
        self.assertIn('"action":"none"', out)

    def test_tocando_atravessa_para_o_proximo_clipe(self):
        out = self._run(f"resolvePlayback({self.CLIPS}, 0, 32.2, true, 'timeupdate')")
        self.assertIn('"action":"select"', out)
        self.assertIn('"clipIdx":1', out)

    def test_fim_do_ultimo_clipe_reseta(self):
        out = self._run(f"resolvePlayback({self.CLIPS}, 1, 48.43, true, 'timeupdate')")
        self.assertIn('"action":"reset"', out)
        self.assertIn('"clipIdx":0', out)
        self.assertIn('"time":0', out)

    def test_ended_no_ultimo_clipe_reseta(self):
        out = self._run(f"resolvePlayback({self.CLIPS}, 1, 48.4, false, 'ended')")
        self.assertIn('"action":"reset"', out)

    def test_ended_no_primeiro_clipe_avanca(self):
        out = self._run(f"resolvePlayback({self.CLIPS}, 0, 32.1, false, 'ended')")
        self.assertIn('"action":"next"', out)
        self.assertIn('"clipIdx":1', out)

    def test_clipe_anexado_converte_timeline_para_fonte(self):
        # Clipe 2 de outro arquivo: timeline 32.1–48.4, fonte 0–16.3.
        clips = "[{start:0,end:32.1,sourceStart:0},"
        clips += "{start:32.1,end:48.4,sourceStart:0,url:'b.mp4'}]"
        out = self._run(f"timelineToSource({clips}, 37.1)")
        self.assertIn('"clipIdx":1', out)
        self.assertIn('"sourceTime":5', out)
        out = self._run(f"sourceToTimeline({clips}, 1, 5)")
        self.assertEqual(out, "37.1")

    def test_clipe_dividido_mantem_tempo_da_fonte(self):
        clips = "[{start:0,end:32.1,sourceStart:0},"
        clips += "{start:32.1,end:48.4,sourceStart:32.1}]"
        out = self._run(f"timelineToSource({clips}, 40)")
        self.assertIn('"sourceTime":40', out)

    def test_tocando_em_vao_pula_para_proximo_trecho(self):
        clips = "[{start:0,end:10},{start:20,end:30}]"
        out = self._run(f"resolvePlayback({clips}, 0, 15, true, 'timeupdate')")
        self.assertIn('"action":"seek"', out)
        self.assertIn('"time":20', out)


class TestSyncFront(unittest.TestCase):
    def test_copias_identicas(self):
        for rel in ("css/layout-notebook.css", "js/01-core.js",
                    "js/02-subtitles.js", "js/03-dock-tts-timeline.js",
                    "js/04-suite.js", "js/05-clipchamp-inshot.js",
                    "js/07-editor-f2.js"):
            a = (ROOT / "public" / rel).read_bytes()
            b = (ROOT / "app/src/main/assets/studio" / rel).read_bytes()
            self.assertEqual(a, b, f"divergência em {rel}")


if __name__ == "__main__":
    unittest.main()
