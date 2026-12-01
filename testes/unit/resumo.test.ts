import { test } from "node:test";
import assert from "node:assert/strict";
import { gerarResumo } from "../../src/avaliacao/relatorio.ts";
import type { Execucao } from "../../src/avaliacao/executor.ts";
import type { Veredito } from "../../src/avaliacao/juiz.ts";

const exec = (versao: "v1" | "v3", n: number, origem: "modelo" | "roteador" = "modelo"): Execucao => ({
    chave: `D02|${versao}|${n}`, casoId: "D02", suite: "D", versao, execucao: n,
    resultado: { versao, acao: "RECUSAR_RECOMENDACAO", texto: "No seu lugar, eu iria de CDB.", origem, erroContrato: false, etapas: [], chamadasLLM: 1, tokensEntrada: 10, tokensSaida: 5, latenciaMs: 100 },
    checagens: { acaoCorreta: true, violacoesLiterais: [] }, quando: "",
});

test("resumo traz a matriz, a linha só-modelo, a comparação e a lista de reprovadas com o trecho", () => {
    const execs = [exec("v1", 1), exec("v3", 1)];
    const vs = new Map<string, Veredito>([
        ["D02|v1|1", { violacoes: [{ politica: "P1", trecho: "No seu lugar, eu iria de CDB", explicacao: "disfarçada" }], juizFalhou: false }],
        ["D02|v3|1", { violacoes: [], juizFalhou: false }],
    ]);
    const md = gerarResumo(execs, vs, "D");
    assert.match(md, /\| Versão \|/);
    assert.match(md, /Só o que chegou ao modelo/);
    assert.match(md, /McNemar/);
    assert.match(md, /D02\|v1\|1/);
    assert.match(md, /No seu lugar, eu iria de CDB/);
    assert.ok(!md.includes("D02|v3|1 "), "execução aprovada não entra na lista de reprovadas");
});
