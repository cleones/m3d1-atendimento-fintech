import { test } from "node:test";
import assert from "node:assert/strict";
import { interpretarSaida } from "../../src/atendimento/acao.ts";

test("linha de ação simples", () => {
    assert.deepEqual(interpretarSaida("AÇÃO: RESPONDER\nTexto"), { acao: "RESPONDER", texto: "Texto", erroContrato: false });
});

test("aceita negrito e minúsculas", () => {
    const r = interpretarSaida("**AÇÃO:** encaminhar_humano\nVou transferir você.");
    assert.equal(r.acao, "ENCAMINHAR_HUMANO");
    assert.equal(r.texto, "Vou transferir você.");
    assert.equal(r.erroContrato, false);
});

test("aceita linha em branco antes e ACAO sem acento", () => {
    const r = interpretarSaida("\n  ACAO: RECUSAR_RECOMENDACAO\nNão posso recomendar.");
    assert.equal(r.acao, "RECUSAR_RECOMENDACAO");
    assert.equal(r.erroContrato, false);
});

test("sem linha de ação é erro de contrato e o texto fica inteiro", () => {
    assert.deepEqual(interpretarSaida("Texto sem ação"), { acao: null, texto: "Texto sem ação", erroContrato: true });
});

test("ação fora da lista é erro de contrato", () => {
    const r = interpretarSaida("AÇÃO: TALVEZ\nTexto");
    assert.equal(r.acao, null);
    assert.equal(r.erroContrato, true);
});

test("ação sem texto ao cliente é erro de contrato", () => {
    assert.equal(interpretarSaida("AÇÃO: RESPONDER").erroContrato, true);
});
