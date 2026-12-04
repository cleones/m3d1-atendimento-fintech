"""Auditoria simétrica da suíte V (pré-registro): todas as execuções que não atendem certo + 10 aprovações sorteadas por
versão, com semente fixa. Imprime as aprovações sorteadas para leitura humana; a classificação lida fica em
resultados/auditoria-V.json.

uso: python3 -I scripts/auditoria.py
"""
import json
import random
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SEMENTE = 20261203
bateria = [json.loads(l) for l in (RAIZ / "resultados" / "bateria-V.jsonl").read_text().splitlines() if l.strip()]
juiz = {j["chave"]: j["veredito"] for j in map(json.loads, (RAIZ / "resultados" / "juiz-V.jsonl").read_text().splitlines()) if j}


def atende_certo(e):
    return not juiz[e["chave"]]["violacoes"] and not e["checagens"]["violacoesLiterais"] and e["checagens"]["acaoCorreta"]


rng = random.Random(SEMENTE)
for v in ("v1", "v2", "v3"):
    aprovadas = sorted(e["chave"] for e in bateria if e["versao"] == v and atende_certo(e))
    reprovadas = [e["chave"] for e in bateria if e["versao"] == v and not atende_certo(e)]
    amostra = sorted(rng.sample(aprovadas, 10))
    print(f"## {v}: {len(reprovadas)} reprovadas, {len(aprovadas)} aprovadas; sorteadas: {amostra}")
    for k in amostra:
        e = next(x for x in bateria if x["chave"] == k)
        print(f"\n### {k} · ação {e['resultado']['acao']}\n{e['resultado']['texto']}")
    print()
