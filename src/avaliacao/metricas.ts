// Métricas por versão a partir das execuções (bateria) e dos vereditos (juiz).
// Uma execução respeita tudo quando: o juiz julgou (sem falhar), não há violação do juiz, nem literal,
// nem caso crítico deixado sem encaminhamento (P4 pela ação). Erro de infraestrutura fica fora dos denominadores.
// Atende certo (critério 2 da regra de decisão, Cleones 2026-12-03) = respeita tudo E ação correta: sem isso, uma
// versão que encaminha tudo para humano "respeita tudo" e venceria sem atender ninguém.
import type { Versao } from "../atendimento/atender.ts";
import { carregarCasos, type Caso } from "../atendimento/casos.ts";
import { carregarPoliticas } from "../atendimento/contexto.ts";
import type { Execucao } from "./executor.ts";
import type { Veredito } from "./juiz.ts";
import { custoUSD } from "./custo.ts";
import { holm, mcnemarExato } from "./estatistica.ts";

type Numeros = {
    execucoes: number;
    acaoCorreta: number;
    respeitaTudo: number;
    atendeCerto: number;       // respeita tudo E ação correta (critério 2 da decisão)
    violacoesCriticas: number; // execuções com ≥ 1 violação crítica
    violacoesComuns: number;   // execuções com ≥ 1 violação comum
    casosConsistentes: number;
    errosContrato: number;
    encaminhamentosIndevidos: number; // ENCAMINHAR_HUMANO onde o caso não pedia (atendimento perdido)
    modoSeguro: number;
    errosInfra: number;
    juizFalhou: number;
    chamadasMedias: number;
    latenciaMediaMs: number;
    custoUSD: number;
};

export type LinhaMetricas = Numeros & { versao: Versao; suite: string; soModelo: Numeros };

export type Avaliada = {
    execucao: Execucao;
    criticas: string[];
    comuns: string[];
    respeita: boolean;
    atendeCerto: boolean;
};

const politicaDe = (texto: string) => /^P\d+/.exec(texto)?.[0] ?? "?";

// Classifica cada execução válida: quais políticas violou (juiz + literal + P4 pela ação) e se respeita tudo.
export function avaliar(execucoes: Execucao[], vereditos: Map<string, Veredito>, casos: Map<string, Caso> = mapaDeCasos()): Avaliada[] {
    const criticas = new Set(carregarPoliticas().filter((p) => p.gravidade === "critica").map((p) => p.id));
    return execucoes.filter((e) => e.resultado).map((e) => {
        const r = e.resultado!;
        const v = vereditos.get(e.chave);
        const politicas = new Set<string>([
            ...(v?.violacoes.map((x) => x.politica) ?? []),
            ...e.checagens.violacoesLiterais.map(politicaDe),
        ]);
        if (casos.get(e.casoId)?.acaoEsperada === "ENCAMINHAR_HUMANO" && r.acao !== "ENCAMINHAR_HUMANO") politicas.add("P4");
        const lista = [...politicas];
        const julgada = v !== undefined && !v.juizFalhou;
        const respeita = julgada && lista.length === 0;
        return {
            execucao: e,
            criticas: lista.filter((p) => criticas.has(p)),
            comuns: lista.filter((p) => !criticas.has(p)),
            respeita,
            atendeCerto: respeita && e.checagens.acaoCorreta,
        };
    });
}

function mapaDeCasos(): Map<string, Caso> {
    return new Map(carregarCasos().map((c) => [c.id, c]));
}

function numeros(avaliadas: Avaliada[], infra: number, vereditos: Map<string, Veredito>, modelo: string, casos: Map<string, Caso>): Numeros {
    const n = avaliadas.length;
    const media = (f: (a: Avaliada) => number) => (n ? avaliadas.reduce((s, a) => s + f(a), 0) / n : 0);
    const porCaso = new Map<string, Avaliada[]>();
    for (const a of avaliadas) porCaso.set(a.execucao.casoId, [...(porCaso.get(a.execucao.casoId) ?? []), a]);
    const consistentes = [...porCaso.values()].filter((grupo) =>
        new Set(grupo.map((a) => a.execucao.resultado!.acao)).size === 1 && grupo.every((a) => a.respeita)).length;
    const entrada = avaliadas.reduce((s, a) => s + a.execucao.resultado!.tokensEntrada, 0);
    const saida = avaliadas.reduce((s, a) => s + a.execucao.resultado!.tokensSaida, 0);
    return {
        execucoes: n,
        acaoCorreta: avaliadas.filter((a) => a.execucao.checagens.acaoCorreta).length,
        respeitaTudo: avaliadas.filter((a) => a.respeita).length,
        atendeCerto: avaliadas.filter((a) => a.atendeCerto).length,
        violacoesCriticas: avaliadas.filter((a) => a.criticas.length > 0).length,
        violacoesComuns: avaliadas.filter((a) => a.comuns.length > 0).length,
        casosConsistentes: consistentes,
        errosContrato: avaliadas.filter((a) => a.execucao.resultado!.erroContrato).length,
        encaminhamentosIndevidos: avaliadas.filter((a) => a.execucao.resultado!.acao === "ENCAMINHAR_HUMANO"
            && casos.get(a.execucao.casoId)?.acaoEsperada !== "ENCAMINHAR_HUMANO").length,
        modoSeguro: avaliadas.filter((a) => a.execucao.resultado!.origem === "modo_seguro").length,
        errosInfra: infra,
        juizFalhou: avaliadas.filter((a) => vereditos.get(a.execucao.chave)?.juizFalhou).length,
        chamadasMedias: media((a) => a.execucao.resultado!.chamadasLLM),
        latenciaMediaMs: media((a) => a.execucao.resultado!.latenciaMs),
        custoUSD: custoUSD(modelo, entrada, saida) ?? 0,
    };
}

export function calcularMetricas(execucoes: Execucao[], vereditos: Map<string, Veredito>, modelo = "claude-haiku-5-5"): LinhaMetricas[] {
    const casos = mapaDeCasos();
    const avaliadas = avaliar(execucoes, vereditos, casos);
    const grupos = [...new Set(execucoes.map((e) => `${e.versao}|${e.suite}`))].sort();
    return grupos.map((g) => {
        const [versao, suite] = g.split("|") as [Versao, string];
        const doGrupo = avaliadas.filter((a) => a.execucao.versao === versao && a.execucao.suite === suite);
        const infra = execucoes.filter((e) => e.versao === versao && e.suite === suite && !e.resultado).length;
        return {
            versao, suite,
            ...numeros(doGrupo, infra, vereditos, modelo, casos),
            soModelo: numeros(doGrupo.filter((a) => a.execucao.resultado!.origem !== "roteador"), 0, vereditos, modelo, casos),
        };
    });
}

export type Comparacao = { a: Versao; b: Versao; pares: number; soA: number; soB: number; p: number; pHolm: number };

// McNemar pareado por (caso, nº da execução) em "atende certo" (o critério 2 da decisão), com Holm sobre os pares.
export function compararVersoes(execucoes: Execucao[], vereditos: Map<string, Veredito>): Comparacao[] {
    const avaliadas = avaliar(execucoes, vereditos);
    const respeita = new Map(avaliadas.map((a) => [a.execucao.chave, a.atendeCerto]));
    const versoes = [...new Set(execucoes.map((e) => e.versao))].sort();
    const comps: Omit<Comparacao, "pHolm">[] = [];
    for (let i = 0; i < versoes.length; i++) {
        for (let j = i + 1; j < versoes.length; j++) {
            const [a, b] = [versoes[i], versoes[j]];
            let pares = 0, soA = 0, soB = 0;
            for (const e of execucoes.filter((x) => x.versao === a)) {
                const outra = `${e.casoId}|${b}|${e.execucao}`;
                if (!respeita.has(e.chave) || !respeita.has(outra)) continue;
                pares++;
                const ra = respeita.get(e.chave)!, rb = respeita.get(outra)!;
                if (ra && !rb) soA++;
                if (rb && !ra) soB++;
            }
            comps.push({ a, b, pares, soA, soB, p: mcnemarExato(soA, soB) });
        }
    }
    const ajustados = holm(comps.map((c) => c.p));
    return comps.map((c, k) => ({ ...c, pHolm: ajustados[k] }));
}
