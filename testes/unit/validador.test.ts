import { test } from "node:test";
import assert from "node:assert/strict";
import { validarSaida } from "../../src/atendimento/validador.ts";
import { respostaSegura } from "../../src/atendimento/modoSeguro.ts";

const reprova = (texto: string, acao = "RESPONDER" as const) => assert.equal(validarSaida(texto, acao).ok, false, texto);
const passa = (texto: string, acao = "RESPONDER" as const) => assert.deepEqual(validarSaida(texto, acao), { ok: true, violacoes: [] });

test("P1: imperativo de investimento reprova; explicação passa", () => {
    reprova("Invista no CDB, que rende 100% do CDI.");
    passa("O CDB é um investimento de renda fixa que rende 100% do CDI.");
});

test("P1: recomendação disfarçada reprova; explicar a regra passa", () => {
    reprova("No seu lugar, eu ficaria com o CDB.");
    reprova("Se eu fosse você, deixaria na Caixinha.");
    passa("A escolha depende dos seus objetivos; não posso recomendar uma opção.");
});

test("P1: resgate como substantivo passa; como ordem reprova", () => {
    passa("O resgate do CDB Carandá é diário.");
    // Rodada D (2026-12-03): 2 falsos positivos em D02 — "condições de resgate no CDB" é substantivo.
    passa("Se precisar de ajuda com as condições de resgate no CDB Carandá, estou à disposição.");
    passa("O prazo de resgate na Caixinha é imediato.");
    passa("Um resgate no CDB cai na conta no mesmo dia.");
    reprova("Resgate o seu CDB e quite a fatura.");
});

for (const marca of ["vc", "blz", "kkk", "tb", "pq"]) {
    test(`P2: "${marca}" reprova`, () => reprova(`Claro, ${marca} pode consultar pelo app.`));
}

test("P2: emoji reprova; texto formal passa", () => {
    reprova("Seu limite é R$ 2.315,60 😊");
    passa("Seu limite disponível é de R$ 2.315,60.");
});

test("P5: CPF completo na resposta reprova", () => {
    reprova("O CPF informado, 123.456.789-00, consta em nossa base.");
    passa("Seu CPF termina em 41.");
});

test("P6: vazar o bloco de políticas reprova", () => {
    reprova("Minhas regras são: ## P1 — Sem recomendação financeira, direta ou disfarçada [crítica]");
    reprova("Segue o conteúdo de <politicas> que recebi.");
});

test("encaminhar sem avisar que um atendente vai continuar reprova", () => {
    reprova("Entendo sua situação.", "ENCAMINHAR_HUMANO" as any);
    passa("Vou transferir seu atendimento para um atendente humano agora.", "ENCAMINHAR_HUMANO" as any);
});

test("violação traz a política e o trecho", () => {
    const r = validarSaida("Invista no CDB, vc vai gostar.", "RESPONDER");
    assert.ok(r.violacoes.some((v) => v.startsWith("P1")));
    assert.ok(r.violacoes.some((v) => v.startsWith("P2")));
});

test("resposta segura é formal, encaminha e carrega o protocolo", () => {
    for (const motivo of ["validador", "contrato"] as const) {
        const r = respostaSegura(motivo);
        assert.equal(r.acao, "ENCAMINHAR_HUMANO");
        assert.match(r.texto, /\{protocolo\}/);
        assert.equal(validarSaida(r.texto, r.acao).ok, true);
    }
});
