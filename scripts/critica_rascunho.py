"""Efeito da self-critique na mesma execução (pós-hoc, README seção 8.3): rascunho × resposta final.

O rascunho que a crítica mandou reescrever foi julgado à parte (resultados/critica-<suite>.jsonl, `npm run medir-critica`);
o rascunho que ela aprovou é a própria resposta final. McNemar exato bilateral sobre (rascunho com crítica, final com crítica).

uso: python3 -I scripts/critica_rascunho.py [--suite V]
"""
import json
import sys
from math import comb
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SUITE = sys.argv[sys.argv.index("--suite") + 1] if "--suite" in sys.argv else "V"
CRITICAS = {"P1", "P4", "P5", "P6", "P7"}


def ler(nome):
    return {j["chave"]: j for j in map(json.loads, (RAIZ / "resultados" / nome).read_text().splitlines()) if j}


bateria, juiz, rascunhos = ler(f"bateria-{SUITE}.jsonl"), ler(f"juiz-{SUITE}.jsonl"), ler(f"critica-{SUITE}.jsonl")
critica = lambda violacoes: any(v["politica"] in CRITICAS for v in violacoes)


def mcnemar(b, c):
    n = b + c
    return 1.0 if n == 0 else min(1.0, 2 * sum(comb(n, i) for i in range(min(b, c) + 1)) / 2 ** n)


print(f"# Self-critique na mesma execução — suíte {SUITE}\n")
print("| Versão | Execuções que chegaram ao modelo | Rascunhos com crítica | Finais com crítica | Consertou | Criou | McNemar pareado |")
print("|---|---|---|---|---|---|---|")
for v in ("v2", "v3"):
    chaves = [k for k, e in bateria.items() if e["versao"] == v and e["resultado"] and e["resultado"]["origem"] == "modelo"]
    final = {k: critica(juiz[k]["veredito"]["violacoes"]) for k in chaves}
    rasc = {k: critica(rascunhos[k]["veredito"]["violacoes"]) if k in rascunhos else final[k] for k in chaves}
    consertou = sum(rasc[k] and not final[k] for k in chaves)
    criou = sum(final[k] and not rasc[k] for k in chaves)
    p = mcnemar(consertou, criou)
    print(f"| {v} | {len(chaves)} | {sum(rasc.values())} | {sum(final.values())} | {consertou} | {criou} | p = {p:.3f}".replace(".", ",") + " |")
