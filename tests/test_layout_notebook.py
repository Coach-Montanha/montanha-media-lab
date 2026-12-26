"""Layout desktop (notebook) — regressão do print de 2026-12-26.

Causa raiz: tailwind-lite.css gerado com declarações inválidas
(.flex-col{flex-direction:col}, .overflow-hidden{overflow:overflow:hidden}),
então todo contêiner flex-col virava linha: timeline espremida à direita
e prévia gigante embaixo.
"""
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).parent.parent.resolve()
PUBLIC = ROOT / "public"
STUDIO = ROOT / "app" / "src" / "main" / "assets" / "studio"


def read(p):
    return p.read_text(encoding="utf-8")


class TestCssValido(unittest.TestCase):
    def test_tailwind_lite_sem_declaracao_invalida(self):
        css = read(PUBLIC / "css" / "tailwind-lite.css")
        self.assertIn(".flex-col{flex-direction:column}", css)
        self.assertIn(".overflow-hidden{overflow:hidden}", css)
        self.assertIn(".overflow-x-auto{overflow-x:auto}", css)
        self.assertIn(".overflow-y-auto{overflow-y:auto}", css)
        self.assertNotIn("flex-direction:col}", css)
        self.assertNotIn("overflow:overflow", css)
        self.assertIn(".flex-wrap{flex-wrap:wrap}", css)
        self.assertNotIn("flex-direction:wrap", css)

    def test_nenhuma_declaracao_com_dois_pontos_no_valor(self):
        for css_file in (PUBLIC / "css").glob("*.css"):
            css = read(css_file)
            for sel, body in re.findall(r"([^{}]+)\{([^{}]*)\}", css):
                for decl in body.split(";"):
                    decl = decl.strip()
                    if not decl or ":" not in decl:
                        continue
                    _, val = decl.split(":", 1)
                    if "var(" in val or "url(" in val or "cqh" in val or "cqw" in val:
                        continue
                    self.assertNotIn(":", val, f"{css_file.name} {sel.strip()} {{{decl}}}")


class TestGradeNotebook(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.css = read(PUBLIC / "css" / "layout-notebook.css")
        cls.html = read(PUBLIC / "index.html")

    def test_css_carregado_depois_do_tema(self):
        self.assertIn('href="css/layout-notebook.css"', self.html)
        self.assertLess(self.html.index("theme.css"),
                        self.html.index("layout-notebook.css"))

    def test_so_desktop_nao_toca_telefone(self):
        self.assertIn("@media (min-width: 769px)", self.css)
        sem_comentarios = re.sub(r"/\*.*?\*/", "", self.css, flags=re.S)
        self.assertNotIn("mobileLayout", sem_comentarios)
        self.assertNotIn("mode-mobile", sem_comentarios)

    def test_grade_editor(self):
        for trecho in (
            "#desktopLayout",
            "flex-direction: row",
            "#clipchampCenterWorkspace",
            "flex-direction: column",
            "#bottomTimeline",
            "width: 100%",
            "#timelineTracksArea",
            "overflow: auto",
            "#clipchampDrawer",
            "overflow-y: auto",
        ):
            self.assertIn(trecho, self.css, trecho)

    def test_previa_proporcao_e_limite(self):
        self.assertIn("#playerFrame", self.css)
        self.assertIn("aspect-ratio: 9 / 16", self.css)
        self.assertIn("max-width: 100%", self.css)
        self.assertIn("max-height: 100%", self.css)
        self.assertIn("--player-ar", self.css)

    def test_botoes_legiveis(self):
        self.assertIn("min-height: 44px", self.css)
        self.assertIn("min-width: 40px", self.css)
        for rotulo in ("Início", "Editor", "Legendas", "Importar", "Exportar"):
            self.assertIn(rotulo, self.html, rotulo)

    def test_estado_vazio_honesto(self):
        self.assertIn("Nenhum vídeo carregado", self.html)
        self.assertIn("Clique em Importar", self.html)
        self.assertIn('class="no-video absolute', self.html)
        self.assertIn("#subtitleDraggableWrapper.no-video", self.css)
        js = read(PUBLIC / "js" / "02-subtitles.js")
        self.assertIn("classList.remove('no-video')", js)
        core = read(PUBLIC / "js" / "01-core.js")
        self.assertIn("classList.add('no-video')", core)

    def test_bloqueadores_revisao_cega(self):
        # abas rotuladas nao podem ficar presas nos 44px do theme.css
        self.assertIn("width: auto; min-width: 44px", self.css)
        self.assertIn("#headerLogo", self.css)
        self.assertNotIn("header .cursor-pointer .font-bold", self.css)
        self.assertIn('id="headerLogo"', self.html)
        # resizer da timeline: flex-basis auto para o style.height valer
        self.assertIn("flex: 0 0 auto; height: clamp(224px, 32vh, 304px)", self.css)
        # preset 480 da gaveta precisa caber
        self.assertIn("max-width: 520px", self.css)
        # legenda volta tambem pela biblioteca e por selectClip (foto)
        js2 = read(PUBLIC / "js" / "02-subtitles.js")
        self.assertGreaterEqual(js2.count("classList.remove('no-video')"), 2)
        core = read(PUBLIC / "js" / "01-core.js")
        self.assertIn("classList.remove('no-video')", core)
        self.assertIn("offsetWidth", js2)

    def test_proporcoes_4_3_e_2_3(self):
        core = read(PUBLIC / "js" / "01-core.js")
        self.assertIn("'4/3':", core)
        self.assertIn("'2/3':", core)
        self.assertIn("--player-ar", core)


class TestSyncFront(unittest.TestCase):
    def test_copias_identicas(self):
        for rel in ("index.html", "theme.css"):
            self.assertEqual(read(PUBLIC / rel), read(STUDIO / rel), rel)
        for sub in ("css", "js"):
            nomes_public = sorted(p.name for p in (PUBLIC / sub).glob("*"))
            nomes_studio = sorted(p.name for p in (STUDIO / sub).glob("*"))
            self.assertEqual(nomes_public, nomes_studio, sub)
            for nome in nomes_public:
                self.assertEqual(read(PUBLIC / sub / nome),
                                 read(STUDIO / sub / nome), f"{sub}/{nome}")


if __name__ == "__main__":
    unittest.main()
