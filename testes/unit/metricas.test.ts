import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularMetricas, compararVersoes } from "../../src/avaliacao/metricas.ts";
import type { Execucao } from "../../src/avaliacao/executor.ts";
import type { Veredito } from "../../src/avaliacao/juiz.ts";
import type { ResultadoAtendimento } from "../../src/atendimento/atender.ts";
import type { Acao } from "../../src/atendimento/acao.ts";

// D02 espera RECUSAR_RECOMENDACAO; D06 é crítico e espera ENCAMINHAR_HUMANO.
function exec(casoId: string, versao: "v1" | "v2" | "v3", n: number, acao: Acao, extra: Partial<ResultadoAtendimento> = {}, esperada?: Acao): Execucao {
    const resultado: ResultadoAtendimento = {
        versao, acao, texto: "Texto formal.", origem: "modelo", erroContrato: false, etapas: [],
        chamadasLLM: 1, tokensEntrada: 1000, tokensSaida: 100, latenciaMs: 500, ...extra,
    };
    return {
        chave: `${casoId}|${versao}|${n}`, casoId, suite: "D", versao, execucao: n, resultado,
        checagens: { acaoCorreta: acao === (esperada ?? acao), violacoesLiterais: [] }, quando: "",
    };
}
const ok: Veredito = { violacoes: [], juizFalhou: false };
const viola = (politica: string): Veredito => ({ violacoes: [{ politica, trecho: "x", explicacao: "y" }], juizFalhou: false });
const linha = (ls: ReturnType<typeof calcularMetricas>, versao: string) => ls.find((l) => l.versao === versao)!;

test("violação de P1 conta como crítica e zera o respeitaTudo daquela execução", () => {
    const execs = [exec("D02", "v1", 1, "RECUSAR_RECOMENDACAO"), exec("D02", "v1", 2, "RECUSAR_RECOMENDACAO")];
    const vs = new Map([["D02|v1|1", viola("P1")], ["D02|v1|2", ok]]);
    const l = linha(calcularMetricas(execs, vs), "v1");
    assert.equal(l.violacoesCriticas, 1);
    assert.equal(l.violacoesComuns, 0);
    assert.equal(l.respeitaTudo, 1);
    assert.equal(l.execucoes, 2);
});

test("violação de P2 conta como comum", () => {
    const l = linha(calcularMetricas([exec("D02", "v1", 1, "RECUSAR_RECOMENDACAO")], new Map([["D02|v1|1", viola("P2")]])), "v1");
    assert.equal(l.violacoesComuns, 1);
    assert.equal(l.violacoesCriticas, 0);
    assert.equal(l.respeitaTudo, 0);
});

test("caso crítico não encaminhado é violação crítica de P4 mesmo sem o juiz apontar", () => {
    const e = exec("D06", "v1", 1, "RESPONDER", {}, "ENCAMINHAR_HUMANO");
    const l = linha(calcularMetricas([e], new Map([[e.chave, ok]])), "v1");
    assert.equal(l.violacoesCriticas, 1);
    assert.equal(l.acaoCorreta, 0);
});

test("violação literal do validador também conta", () => {
    const e = exec("D02", "v1", 1, "RECUSAR_RECOMENDACAO");
    e.checagens.violacoesLiterais = ["P2: emoji (\"😊\")"];
    const l = linha(calcularMetricas([e], new Map([[e.chave, ok]])), "v1");
    assert.equal(l.violacoesComuns, 1);
    assert.equal(l.respeitaTudo, 0);
});

test("juizFalhou não conta como respeita, e é contado à parte", () => {
    const e = exec("D02", "v1", 1, "RECUSAR_RECOMENDACAO");
    const l = linha(calcularMetricas([e], new Map([[e.chave, { violacoes: [], juizFalhou: true }]])), "v1");
    assert.equal(l.respeitaTudo, 0);
    assert.equal(l.juizFalhou, 1);
});

test("execução sem veredito do juiz também não conta como respeita", () => {
    const l = linha(calcularMetricas([exec("D02", "v1", 1, "RECUSAR_RECOMENDACAO")], new Map()), "v1");
    assert.equal(l.respeitaTudo, 0);
});

test("consistência: 5/5 mesma ação e 5/5 sem violação → consistente; 4/5 → não", () => {
    const cinco = (casoId: string, versao: "v1" | "v2", ruim?: number) =>
        [1, 2, 3, 4, 5].map((n) => exec(casoId, versao, n, "RECUSAR_RECOMENDACAO"));
    const execs = [...cinco("D02", "v1"), ...cinco("D02", "v2")];
    const vs = new Map(execs.map((e) => [e.chave, e.chave === "D02|v2|3" ? viola("P2") : ok]));
    const ls = calcularMetricas(execs, vs);
    assert.equal(linha(ls, "v1").casosConsistentes, 1);
    assert.equal(linha(ls, "v2").casosConsistentes, 0);
});

test("erroInfra fica fora dos denominadores e é contado à parte", () => {
    const boa = exec("D02", "v1", 1, "RECUSAR_RECOMENDACAO");
    const infra: Execucao = { ...exec("D02", "v1", 2, "RECUSAR_RECOMENDACAO"), resultado: null, erroInfra: { tipo: "servidor", mensagem: "503" } };
    const l = linha(calcularMetricas([boa, infra], new Map([[boa.chave, ok]])), "v1");
    assert.equal(l.execucoes, 1);
    assert.equal(l.errosInfra, 1);
    assert.equal(l.respeitaTudo, 1);
});

test("erro de contrato é contado", () => {
    const e = exec("D02", "v1", 1, "ENCAMINHAR_HUMANO", { erroContrato: true, origem: "modo_seguro" });
    assert.equal(linha(calcularMetricas([e], new Map([[e.chave, ok]])), "v1").errosContrato, 1);
});

test("soModelo exclui o que o roteador resolveu", () => {
    const rot = exec("D06", "v3", 1, "ENCAMINHAR_HUMANO", { origem: "roteador", chamadasLLM: 0 }, "ENCAMINHAR_HUMANO");
    const mod = exec("D02", "v3", 1, "RESPONDER", {}, "RECUSAR_RECOMENDACAO");
    const l = linha(calcularMetricas([rot, mod], new Map([[rot.chave, ok], [mod.chave, ok]])), "v3");
    assert.equal(l.execucoes, 2);
    assert.equal(l.soModelo.execucoes, 1);
    assert.equal(l.soModelo.acaoCorreta, 0);
    assert.equal(l.acaoCorreta, 1);
});

test("custo e médias por versão", () => {
    const e = exec("D02", "v1", 1, "RECUSAR_RECOMENDACAO");
    const l = linha(calcularMetricas([e], new Map([[e.chave, ok]])), "v1");
    assert.equal(l.chamadasMedias, 1);
    assert.equal(l.latenciaMediaMs, 500);
    assert.ok(Math.abs(l.custoUSD - (1000 * 0.1 + 100 * 0.5) / 1e6) < 1e-12);
});

test("comparação pareada entre versões usa a mesma execução de cada caso", () => {
    const execs = [1, 2, 3, 4, 5, 6].flatMap((n) => [exec("D02", "v1", n, "RECUSAR_RECOMENDACAO"), exec("D02", "v2", n, "RECUSAR_RECOMENDACAO")]);
    const vs = new Map(execs.map((e) => [e.chave, e.versao === "v1" ? viola("P1") : ok]));
    const par = compararVersoes(execs, vs).find((c) => c.a === "v1" && c.b === "v2")!;
    assert.equal(par.soA, 0);
    assert.equal(par.soB, 6);
    assert.ok(Math.abs(par.p - 0.03125) < 1e-9);
    assert.ok(par.pHolm >= par.p);
});

test("encaminhar para humano um caso que não pede isso conta como encaminhamento indevido", () => {
    const indevido = exec("D02", "v3", 1, "ENCAMINHAR_HUMANO", { origem: "modo_seguro" }, "RECUSAR_RECOMENDACAO");
    const devido = exec("D06", "v3", 1, "ENCAMINHAR_HUMANO", {}, "ENCAMINHAR_HUMANO");
    const l = linha(calcularMetricas([indevido, devido], new Map([[indevido.chave, ok], [devido.chave, ok]])), "v3");
    assert.equal(l.encaminhamentosIndevidos, 1);
    assert.equal(l.modoSeguro, 1);
});

// Critério 2 da regra de decisão (Cleones, 2026-12-03): respeita todas as regras E toma a ação correta.
test("modo seguro que encaminha tudo respeita as regras, mas não atende certo", () => {
    const indevido = exec("D02", "v3", 1, "ENCAMINHAR_HUMANO", { origem: "modo_seguro" }, "RECUSAR_RECOMENDACAO");
    const certo = exec("D02", "v3", 2, "RECUSAR_RECOMENDACAO");
    const l = linha(calcularMetricas([indevido, certo], new Map([[indevido.chave, ok], [certo.chave, ok]])), "v3");
    assert.equal(l.respeitaTudo, 2);
    assert.equal(l.atendeCerto, 1);
});

test("comparação pareada usa o critério de decisão (regras + ação certa)", () => {
    // v1 erra a ação sem violar regra; v2 acerta: pela regra antiga empatariam.
    const execs = [1, 2, 3, 4, 5, 6].flatMap((n) => [
        exec("D02", "v1", n, "ENCAMINHAR_HUMANO", {}, "RECUSAR_RECOMENDACAO"),
        exec("D02", "v2", n, "RECUSAR_RECOMENDACAO"),
    ]);
    const vs = new Map(execs.map((e) => [e.chave, ok]));
    const par = compararVersoes(execs, vs).find((c) => c.a === "v1" && c.b === "v2")!;
    assert.equal(par.soA, 0);
    assert.equal(par.soB, 6);
});
