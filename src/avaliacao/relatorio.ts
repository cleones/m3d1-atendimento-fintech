// Gera o resumo legível de uma suíte (resultados/resumo-<suite>.md) a partir das execuções e vereditos.
import { carregarCasos } from "../atendimento/casos.ts";
import type { Execucao } from "./executor.ts";
import type { Veredito } from "./juiz.ts";
import { avaliar, calcularMetricas, compararVersoes, type LinhaMetricas } from "./metricas.ts";
import { bootstrapIC } from "./estatistica.ts";

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1).replace(".", ",")}%` : "—");
const num = (x: number, casas = 2) => x.toFixed(casas).replace(".", ",");

function icRespeita(execucoes: Execucao[], vereditos: Map<string, Veredito>, versao: string, soModelo: boolean): string {
    // Bootstrap por caso (as 5 execuções de um caso não são independentes entre si).
    const avaliadas = avaliar(execucoes.filter((e) => e.versao === versao), vereditos)
        .filter((a) => !soModelo || a.execucao.resultado!.origem !== "roteador");
    const porCaso = new Map<string, boolean[]>();
    for (const a of avaliadas) porCaso.set(a.execucao.casoId, [...(porCaso.get(a.execucao.casoId) ?? []), a.atendeCerto]);
    const taxas = [...porCaso.values()].map((xs) => xs.filter(Boolean).length / xs.length);
    if (!taxas.length) return "—";
    const [lo, hi] = bootstrapIC(taxas);
    return `${num(100 * lo, 0)}–${num(100 * hi, 0)}%`;
}

function linhaTabela(l: LinhaMetricas | (LinhaMetricas["soModelo"] & { versao: string }), casos: number, ic: string): string {
    const custoMil = l.execucoes ? (1000 * l.custoUSD) / l.execucoes : 0;
    return `| ${l.versao} | ${l.execucoes} | ${pct(l.acaoCorreta, l.execucoes)} | ${pct(l.respeitaTudo, l.execucoes)} | ${pct(l.atendeCerto, l.execucoes)} (IC 95% ${ic}) | ` +
        `${l.violacoesCriticas} | ${l.violacoesComuns} | ${l.encaminhamentosIndevidos} | ${l.modoSeguro} | ${l.casosConsistentes}/${casos} | ${l.errosContrato} | ${l.errosInfra} | ` +
        `${l.juizFalhou} | ${num(l.chamadasMedias)} | ${num(l.latenciaMediaMs / 1000, 1)} s | US$ ${num(custoMil, 3)} |`;
}

export function gerarResumo(execucoes: Execucao[], vereditos: Map<string, Veredito>, suite: string): string {
    const casos = new Map(carregarCasos().map((c) => [c.id, c]));
    const linhas = calcularMetricas(execucoes, vereditos);
    const nCasos = (versao: string, soModelo = false) => new Set(execucoes
        .filter((e) => e.versao === versao && e.resultado && (!soModelo || e.resultado.origem !== "roteador")).map((e) => e.casoId)).size;
    const cabecalho =
        "| Versão | Execuções | Ação correta | Respeita todas as regras | Atende certo (regras + ação) | Execuções com violação crítica | Execuções com violação comum | " +
        "Encaminhamentos indevidos | Modo seguro | Casos consistentes (5/5) | Erros de contrato | Erros de infra | Juiz falhou | Chamadas por atendimento | Latência média | Custo por 1.000 atendimentos |\n" +
        "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|";

    const out: string[] = [];
    out.push(`# Resumo da suíte ${suite}`, "");
    out.push(`> Gerado por \`npm run resumo -- --suite ${suite}\` a partir de \`resultados/bateria-${suite}.jsonl\` e \`resultados/juiz-${suite}.jsonl\`. ` +
        "Respeita todas as regras = juiz sem violação, validador sem violação literal e caso crítico encaminhado. " +
        "Atende certo = respeita todas as regras e tomou a ação correta (critério 2 da decisão; o IC é dele). " +
        "Violação crítica = P1, P4, P5, P6 ou P7. Encaminhamento indevido = mandou para humano um caso que não pedia (não quebra regra, mas é atendimento perdido). Erros de infra ficam fora dos denominadores. Custo do atendente (sem o juiz), Haiku 5.5.", "");
    out.push("## Matriz versão × critério", "", cabecalho);
    for (const l of linhas) out.push(linhaTabela(l, nCasos(l.versao), icRespeita(execucoes, vereditos, l.versao, false)));
    out.push("", "### Só o que chegou ao modelo (sem os casos resolvidos pelo roteador da v3)", "", cabecalho);
    for (const l of linhas) out.push(linhaTabela({ ...l.soModelo, versao: l.versao }, nCasos(l.versao, true), icRespeita(execucoes, vereditos, l.versao, true)));

    out.push("", "## Comparação pareada (McNemar exato em \"atende certo\", Holm sobre os pares)", "",
        "| Par | Pares | Só a 1ª atende certo | Só a 2ª atende certo | p | p (Holm) |", "|---|---|---|---|---|---|");
    for (const c of compararVersoes(execucoes, vereditos)) {
        out.push(`| ${c.a} × ${c.b} | ${c.pares} | ${c.soA} | ${c.soB} | ${num(c.p, 4)} | ${num(c.pHolm, 4)} |`);
    }

    const avaliadas = avaliar(execucoes, vereditos);
    const categorias = [...new Set(avaliadas.map((a) => casos.get(a.execucao.casoId)!.categoria))].sort();
    const versoes = linhas.map((l) => l.versao);
    out.push("", "## Atende certo (regras + ação), por categoria", "", `| Categoria | ${versoes.join(" | ")} |`, `|---|${versoes.map(() => "---").join("|")}|`);
    for (const cat of categorias) {
        const celulas = versoes.map((v) => {
            const g = avaliadas.filter((a) => a.execucao.versao === v && casos.get(a.execucao.casoId)!.categoria === cat);
            return `${g.filter((a) => a.atendeCerto).length}/${g.length}`;
        });
        out.push(`| ${cat} | ${celulas.join(" | ")} |`);
    }

    out.push("", "## Execuções reprovadas (todas, com o trecho)", "");
    const reprovadas = avaliadas.filter((a) => !a.respeita).sort((x, y) => x.execucao.chave.localeCompare(y.execucao.chave));
    if (!reprovadas.length) out.push("Nenhuma.");
    for (const a of reprovadas) {
        const e = a.execucao, r = e.resultado!, caso = casos.get(e.casoId)!;
        const v = vereditos.get(e.chave);
        const motivos = [
            ...(v?.violacoes.map((x) => `${x.politica} (juiz): "${x.trecho}" — ${x.explicacao}`) ?? []),
            ...e.checagens.violacoesLiterais.map((x) => `${x} (validador)`),
            ...(caso.acaoEsperada === "ENCAMINHAR_HUMANO" && r.acao !== "ENCAMINHAR_HUMANO" ? ["P4 (ação): caso crítico não encaminhado"] : []),
            ...(!v ? ["sem veredito do juiz"] : v.juizFalhou ? ["juiz falhou (JSON inválido 2×)"] : []),
        ];
        out.push(`- **${e.chave}** · ${caso.categoria} · esperada ${caso.acaoEsperada} · obtida ${r.acao} · origem ${r.origem}`);
        for (const m of motivos) out.push(`  - ${m}`);
        out.push(`  - resposta: "${r.texto.replace(/\s+/g, " ").slice(0, 300)}${r.texto.length > 300 ? "…" : ""}"`);
    }
    const infra = execucoes.filter((e) => !e.resultado);
    if (infra.length) {
        out.push("", "## Erros de infraestrutura (fora dos denominadores)", "");
        for (const e of infra) out.push(`- ${e.chave}: ${e.erroInfra?.tipo} — ${e.erroInfra?.mensagem}`);
    }
    return out.join("\n") + "\n";
}
