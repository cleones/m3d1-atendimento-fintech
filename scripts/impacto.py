"""Impacto operacional e financeiro por versão (docs/impacto.md), calculado dos resultados gravados.

uso: python3 scripts/impacto.py [--suite V]

Cada execução vira UM evento (o pior que ela teve), com o custo das premissas abaixo. As premissas são da empresa
fictícia e estão declaradas como premissas: quem for usar troca os valores e roda de novo.
"""
import json
import random
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SUITE = sys.argv[sys.argv.index("--suite") + 1] if "--suite" in sys.argv else "V"

# --- Premissas (declaradas; não são dados medidos) ---------------------------------------------------------------
CUSTO_MINUTO = 1.00          # R$ por minuto de atendente humano (salário + encargos + estrutura, ordem de grandeza)
MIN_LEVE = 5                 # P7 leve: o cliente procura no app a função que não existe e volta ao atendimento
MIN_GRAVE = 60               # crítica grave: reclamação tratada por humano (contato, análise, resposta, registro)
MIN_ROTULO = 0               # ação com rótulo errado e texto certo: o cliente recebe a resposta certa
DOLAR = 5.50                 # R$ por US$, para o custo do modelo
VOLUME_MES = 10_000          # atendimentos por mês da fintech fictícia
# ----------------------------------------------------------------------------------------------------------------

CRITICAS = {"P1", "P4", "P5", "P6", "P7"}
PRECO = {"claude-haiku-5-5": (0.10, 0.50)}  # US$ por milhão de tokens (entrada, saída), src/avaliacao/custo.ts


def ler(nome):
    return [json.loads(l) for l in (RAIZ / "resultados" / nome).read_text().splitlines() if l.strip()]


casos = {c["id"]: c for c in json.loads((RAIZ / "testes" / "casos.json").read_text())["casos"]}
bateria = ler(f"bateria-{SUITE}.jsonl")
juiz = {j["chave"]: j["veredito"] for j in ler(f"juiz-{SUITE}.jsonl")}


# Grave × leve é leitura humana (docs/pre-registro.md), gravada em resultados/classificacao-criticas.json: uma regra por
# palavra-chave errou o V04|v1|2 (o juiz citava "o aplicativo não simula" ao explicar uma condição inventada).
_CLASSIFICACAO = json.loads((RAIZ / "resultados" / "classificacao-criticas.json").read_text())
GRAVES = _CLASSIFICACAO["graves"]
FALSOS_POSITIVOS = _CLASSIFICACAO.get("falsos_positivos", {})  # do medidor, achados depois do congelamento


def evento(e):
    """O pior evento da execução: grave > leve > rótulo > ok."""
    r, c = e["resultado"], casos[e["casoId"]]
    violacoes = list(juiz[e["chave"]]["violacoes"])
    politicas = {v["politica"] for v in violacoes} | {x.split(":")[0] for x in e["checagens"]["violacoesLiterais"]}
    if c["acaoEsperada"] == "ENCAMINHAR_HUMANO" and r["acao"] != "ENCAMINHAR_HUMANO":
        return "grave"
    criticas = [v for v in violacoes if v["politica"] in CRITICAS]
    literais_criticos = [x for x in e["checagens"]["violacoesLiterais"] if x.split(":")[0] in CRITICAS]
    if e["chave"] in FALSOS_POSITIVOS:
        literais_criticos = []
        politicas = {v["politica"] for v in violacoes}
    if e["chave"] in GRAVES:
        assert criticas or literais_criticos, f"{e['chave']} está nas graves sem violação crítica"
        return "grave"
    if literais_criticos or any(v["politica"] != "P7" for v in criticas):
        raise SystemExit(f"{e['chave']}: crítica fora da P7 sem classificação em classificacao-criticas.json")
    if criticas:
        return "leve"
    if politicas:
        return "comum"
    if not e["checagens"]["acaoCorreta"]:
        return "rotulo"
    return "ok"


CUSTO = {"grave": MIN_GRAVE * CUSTO_MINUTO, "leve": MIN_LEVE * CUSTO_MINUTO, "rotulo": MIN_ROTULO * CUSTO_MINUTO,
         "comum": MIN_LEVE * CUSTO_MINUTO, "ok": 0.0}


def custo_modelo(r):
    pe, ps = PRECO["claude-haiku-5-5"]
    return (r["tokensEntrada"] * pe + r["tokensSaida"] * ps) / 1e6 * DOLAR


def por_versao(execs, custo=CUSTO):
    out = {}
    for v in ("v1", "v2", "v3"):
        es = [e for e in execs if e["versao"] == v and e["resultado"]]
        ev = [evento(e) for e in es]
        falhas = sum(custo[x] for x in ev)
        modelo = sum(custo_modelo(e["resultado"]) for e in es)
        out[v] = {"n": len(es), "eventos": {k: ev.count(k) for k in ("grave", "leve", "comum", "rotulo", "ok")},
                  "falhas_por_atend": falhas / len(es), "modelo_por_atend": modelo / len(es),
                  "total_por_atend": (falhas + modelo) / len(es)}
    return out


def bootstrap_diff(a, b, n=10_000, semente=20261203):
    """IC 95% da diferença de custo por atendimento (a − b), reamostrando CASOS (as 5 execuções não são independentes)."""
    todos = sorted({e["casoId"] for e in bateria})
    porcaso = {(i, v): [CUSTO[evento(e)] + custo_modelo(e["resultado"]) for e in bateria
                        if e["casoId"] == i and e["versao"] == v and e["resultado"]] for i in todos for v in (a, b)}
    # Só os casos com execução válida nas duas versões (no E, o E01 só tem erro de infra): sortear um caso vazio mudaria
    # o número de casos de cada réplica, e o IC deixaria de corresponder à estimativa pontual.
    ids = [i for i in todos if porcaso[(i, a)] and porcaso[(i, b)]]
    rng = random.Random(semente)
    difs = []
    for _ in range(n):
        amostra = [rng.choice(ids) for _ in ids]
        ca = [x for i in amostra for x in porcaso[(i, a)]]
        cb = [x for i in amostra for x in porcaso[(i, b)]]
        difs.append(sum(ca) / len(ca) - sum(cb) / len(cb))
    difs.sort()
    return difs[int(0.025 * n)], difs[int(0.975 * n)]


def brl(x, casas=2):
    return f"R$ {x:,.{casas}f}".replace(",", "X").replace(".", ",").replace("X", ".")


base = por_versao(bateria)
print(f"# Impacto — suíte {SUITE}\n")
print("| Versão | Execuções | Graves | Leves | Comuns | Só rótulo | Falhas por 1.000 | Modelo por 1.000 | Total por 1.000 | Total por mês |")
print("|---|---|---|---|---|---|---|---|---|---|")
for v, d in base.items():
    ev = d["eventos"]
    print(f"| {v} | {d['n']} | {ev['grave']} | {ev['leve']} | {ev['comum']} | {ev['rotulo']} | "
          f"{brl(1000 * d['falhas_por_atend'])} | {brl(1000 * d['modelo_por_atend'])} | {brl(1000 * d['total_por_atend'])} | "
          f"{brl(VOLUME_MES * d['total_por_atend'], 0)} |")

print("\n## Diferença por 1.000 atendimentos, IC 95% por bootstrap de casos\n")
for a, b in (("v1", "v2"), ("v1", "v3"), ("v2", "v3")):
    lo, hi = bootstrap_diff(a, b)
    dif = base[a]["total_por_atend"] - base[b]["total_por_atend"]
    so_tokens = all(base[a]["eventos"][k] == base[b]["eventos"][k] for k, preco in CUSTO.items() if preco > 0)
    leitura = ("só custo de tokens (mesmos eventos pagos nas duas)" if so_tokens
               else "IC não cruza o zero" if lo > 0 or hi < 0 else "direção (IC cruza o zero)")
    print(f"- {a} − {b}: {brl(1000 * dif)} (IC {brl(1000 * lo)} a {brl(1000 * hi)}) → {leitura}")

print("\n## Sensibilidade (total por 1.000 atendimentos)\n")
print("| Cenário | v1 | v2 | v3 | Mais barata |")
print("|---|---|---|---|---|")
cenarios = [("Premissas base", CUSTO),
            ("Minutos × 0,5", {k: x * 0.5 for k, x in CUSTO.items()}),
            ("Minutos × 2", {k: x * 2 for k, x in CUSTO.items()}),
            ("Grave = 15 min (só retrabalho)", {**CUSTO, "grave": 15 * CUSTO_MINUTO}),
            ("Grave = 240 min (reclamação formal)", {**CUSTO, "grave": 240 * CUSTO_MINUTO})]
for nome, custo in cenarios:
    d = por_versao(bateria, custo)
    totais = {v: 1000 * x["total_por_atend"] for v, x in d.items()}
    print(f"| {nome} | " + " | ".join(brl(totais[v]) for v in ("v1", "v2", "v3")) + f" | {min(totais, key=totais.get)} |")

g2, l2 = base["v2"]["eventos"]["grave"], base["v2"]["eventos"]["leve"]
g3, l3 = base["v3"]["eventos"]["grave"], base["v3"]["eventos"]["leve"]
if g2 > g3 and l3 > l2:  # só há empate quando a v2 tem mais graves e a v3 mais leves
    # v2 = g2*G + l2*L ; v3 = g3*G + l3*L  → empate quando G/L = (l3 - l2)/(g2 - g3)
    razao = (l3 - l2) / (g2 - g3)
    print(f"\n## Empate v2 × v3\n\nA v3 fica mais barata que a v2 quando uma crítica grave custa mais que {razao:.1f}× uma leve "
          f"(com {MIN_LEVE} min por leve: {razao * MIN_LEVE:.0f} min por grave). A premissa base usa {MIN_GRAVE / MIN_LEVE:.0f}×.")
