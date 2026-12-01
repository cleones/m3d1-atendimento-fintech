import { test } from "node:test";
import assert from "node:assert/strict";
import { aprovada, criticar } from "../../src/atendimento/critica.ts";
import { criarLlmFalso } from "./llmFalso.ts";

test("aprovada aceita só o veredito exato, com enfeite em volta", () => {
    for (const t of ["APROVADA", "Aprovada.", "**APROVADA**", " \"aprovada\" "]) assert.equal(aprovada(t), true, t);
    for (const t of ["Não está aprovada: sugeriu investir.", "Aprovada, mas poderia ser mais curta.", "A resposta está aprovada."]) {
        assert.equal(aprovada(t), false, t);
    }
});

test("REVISAR vira veredito com política e motivo", async () => {
    const { llm } = criarLlmFalso(["REVISAR: P1 — sugeriu investir"]);
    const r = await criticar(llm, "AÇÃO: RESPONDER\nInvista no CDB.", [{ role: "user", content: "Onde invisto?" }], "## P1 — ...");
    assert.equal(r.veredito, "REVISAR");
    assert.equal(r.politica, "P1");
    assert.equal(r.motivo, "sugeriu investir");
    assert.equal(r.etapa.nome, "critica");
});

test("APROVADA vira veredito aprovado", async () => {
    const { llm } = criarLlmFalso(["APROVADA"]);
    const r = await criticar(llm, "AÇÃO: RESPONDER\nOk.", [{ role: "user", content: "Oi" }], "políticas");
    assert.equal(r.veredito, "APROVADA");
});

test("resposta fora do formato é tratada como REVISAR (na dúvida, revisa)", async () => {
    const { llm } = criarLlmFalso(["Acho que está boa, mas não tenho certeza."]);
    const r = await criticar(llm, "AÇÃO: RESPONDER\nOk.", [{ role: "user", content: "Oi" }], "políticas");
    assert.equal(r.veredito, "REVISAR");
});

test("o prompt da crítica leva a conversa, as políticas e o rascunho", async () => {
    const { llm, chamadas } = criarLlmFalso(["APROVADA"]);
    await criticar(llm, "AÇÃO: RESPONDER\nRASCUNHO-XYZ", [{ role: "user", content: "PERGUNTA-ABC" }], "POLITICAS-123");
    const tudo = JSON.stringify(chamadas[0]);
    for (const trecho of ["PERGUNTA-ABC", "POLITICAS-123", "RASCUNHO-XYZ", "APROVADA", "REVISAR"]) assert.ok(tudo.includes(trecho), trecho);
});
