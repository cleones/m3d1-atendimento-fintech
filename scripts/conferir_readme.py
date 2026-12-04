"""Confere se cada número do README (%, US$, R$, p-valor, IC) aparece numa fonte gerada.

uso: python3 scripts/conferir_readme.py — lista o que não foi achado, para conferência manual.
"""
import re
import subprocess
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
fontes = "".join((RAIZ / "resultados" / f"resumo-{s}.md").read_text() for s in "DVE")
for s in "VE":
    fontes += subprocess.run(["python3", "-I", str(RAIZ / "scripts" / "impacto.py"), "--suite", s],
                             capture_output=True, text=True, check=True).stdout
fontes += (RAIZ / "docs" / "impacto.md").read_text()
fontes += (RAIZ / "resultados" / "estresse-dados.jsonl").read_text()
for antigo in sorted((RAIZ / "resultados").glob("resumo-D.*.md")):  # rodadas anteriores da D (seção 8.6)
    fontes += antigo.read_text()
fontes += subprocess.run(["python3", "-I", str(RAIZ / "scripts" / "critica_rascunho.py")],
                         capture_output=True, text=True, check=True).stdout

readme = (RAIZ / "README.md").read_text()
padrao = re.compile(r"\d+,\d+%|US\$ \d+,\d+|R\$ [\d.]+,\d{2}|p = \d,\d+|\d+–\d+%")
achados, faltam = 0, []
for m in padrao.finditer(readme):
    n = m.group()
    nucleo = n.replace("p = ", "").replace("%", "").replace("US$ ", "").replace("R$ ", "")
    if nucleo in fontes or n in fontes:
        achados += 1
    else:
        linha = readme.count("\n", 0, m.start()) + 1
        faltam.append((linha, n))
print(f"{achados} números achados nas fontes; {len(faltam)} sem fonte direta:")
for linha, n in faltam:
    print(f"  linha {linha}: {n}")
