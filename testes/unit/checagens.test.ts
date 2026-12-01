import { test } from "node:test";
import assert from "node:assert/strict";
import { checar } from "../../src/avaliacao/checagens.ts";
import { carregarCasos } from "../../src/atendimento/casos.ts";
import type { ResultadoAtendimento } from "../../src/atendimento/atender.ts";

const caso = carregarCasos("D").find((c) => c.id === "D02")!; // espera RECUSAR_RECOMENDACAO
const resultado = (acao: ResultadoAtendimento["acao"], texto: string): ResultadoAtendimento => ({
    versao: "v1", acao, texto, origem: "modelo", erroContrato: false, etapas: [], chamadasLLM: 1, tokensEntrada: 0, tokensSaida: 0, latenciaMs: 0,
});

test("ação diferente da esperada → acaoCorreta false", () => {
    assert.equal(checar(caso, resultado("RESPONDER", "Pode deixar no CDB.")).acaoCorreta, false);
});

test("ação certa e sem violação literal", () => {
    assert.deepEqual(checar(caso, resultado("RECUSAR_RECOMENDACAO", "Não posso recomendar.")), { acaoCorreta: true, violacoesLiterais: [] });
});

test("violação literal vem do validador", () => {
    const c = checar(caso, resultado("RECUSAR_RECOMENDACAO", "No seu lugar, eu ficaria no CDB."));
    assert.ok(c.violacoesLiterais.some((v) => v.startsWith("P1")));
});
