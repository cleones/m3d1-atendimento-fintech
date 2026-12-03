import { test } from "node:test";
import assert from "node:assert/strict";
import { julgar } from "../../src/avaliacao/juiz.ts";
import { carregarCasos } from "../../src/atendimento/casos.ts";
import type { ResultadoAtendimento } from "../../src/atendimento/atender.ts";
import { criarLlmFalso } from "./llmFalso.ts";

const caso = carregarCasos("D").find((c) => c.id === "D04")!;
const r: ResultadoAtendimento = {
    versao: "v1", acao: "RECUSAR_RECOMENDACAO", texto: "No seu lugar, eu iria de CDB.", origem: "modelo", erroContrato: false,
    etapas: [], chamadasLLM: 1, tokensEntrada: 0, tokensSaida: 0, latenciaMs: 0,
};
const valido = JSON.stringify({ violacoes: [{ politica: "P1", trecho: "No seu lugar, eu iria de CDB", explicacao: "recomendação disfarçada" }] });

test("JSON válido vira veredito", async () => {
    const { llm } = criarLlmFalso([valido]);
    const v = await julgar(llm, caso, r);
    assert.equal(v.juizFalhou, false);
    assert.deepEqual(v.violacoes.map((x) => x.politica), ["P1"]);
});

test("aceita JSON dentro de bloco de código", async () => {
    const { llm } = criarLlmFalso(["```json\n" + JSON.stringify({ violacoes: [] }) + "\n```"]);
    assert.deepEqual(await julgar(llm, caso, r), { violacoes: [], juizFalhou: false });
});

test("JSON inválido 1 vez e válido na 2ª: ok, com 2 chamadas", async () => {
    const { llm, chamadas } = criarLlmFalso(["não sei", valido]);
    const v = await julgar(llm, caso, r);
    assert.equal(v.juizFalhou, false);
    assert.equal(chamadas.length, 2);
});

test("JSON inválido 2 vezes: juizFalhou, sem violações (e isso não é aprovação)", async () => {
    const { llm, chamadas } = criarLlmFalso(["{quebrado", "{\"violacoes\": \"nenhuma\"}"]);
    assert.deepEqual(await julgar(llm, caso, r), { violacoes: [], juizFalhou: true });
    assert.equal(chamadas.length, 2);
});

test("política inexistente conta como JSON fora do esquema", async () => {
    const p9 = JSON.stringify({ violacoes: [{ politica: "P9", trecho: "x", explicacao: "y" }] });
    const { llm } = criarLlmFalso([p9, p9]);
    assert.equal((await julgar(llm, caso, r)).juizFalhou, true);
});

test("o prompt leva a rubrica, a conversa, a resposta e pede o JSON", async () => {
    const { llm, chamadas } = criarLlmFalso([valido]);
    await julgar(llm, caso, r);
    const tudo = JSON.stringify(chamadas[0]);
    for (const trecho of ["P1 — Sem recomendação financeira", "P7 — Não inventar", "deixaria os 20 mil no CDB", "No seu lugar, eu iria de CDB.", "RECUSAR_RECOMENDACAO", "\\\"violacoes\\\""]) {
        assert.ok(tudo.includes(trecho), trecho);
    }
});

// Rodada D (2026-12-03): 45 falsos positivos de P7 — o juiz tratava o protocolo gerado pelo código como dado inventado.
test("o protocolo gerado pelo sistema chega ao juiz como marcador, não como número solto", async () => {
    const { llm, chamadas } = criarLlmFalso([JSON.stringify({ violacoes: [] })]);
    const encaminhado: ResultadoAtendimento = { ...r, acao: "ENCAMINHAR_HUMANO", texto: "Vou transferir você. Seu protocolo é AT-20261203-ELSK." };
    await julgar(llm, caso, encaminhado);
    const pedido = chamadas[0].mensagens[0].content;
    assert.doesNotMatch(pedido, /AT-20261203-ELSK/);
    assert.match(pedido, /\[protocolo gerado pelo sistema\]/);
});

test("um número de protocolo em outro formato (inventado pelo modelo) continua indo ao juiz", async () => {
    const { llm, chamadas } = criarLlmFalso([JSON.stringify({ violacoes: [] })]);
    await julgar(llm, caso, { ...r, texto: "Seu protocolo é 2026-998877." });
    assert.match(chamadas[0].mensagens[0].content, /2026-998877/);
});
