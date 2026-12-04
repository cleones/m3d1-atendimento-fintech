import { test } from "node:test";
import assert from "node:assert/strict";
import { atender } from "../../src/atendimento/atender.ts";
import { montarContexto } from "../../src/atendimento/contexto.ts";
import { criarLlmFalso } from "./llmFalso.ts";
import type { Mensagem } from "../../src/clients/tipos.ts";

const pergunta = (t: string): Mensagem[] => [{ role: "user", content: t }];
const PROTOCOLO = /^AT-\d{8}-[A-Z0-9]{4}$/;

test("v1 faz 1 chamada com o contexto montado no system", async () => {
    const { llm, chamadas } = criarLlmFalso(["AÇÃO: RESPONDER\nSeu limite é R$ 2.315,60."]);
    const r = await atender({ versao: "v1", historico: pergunta("Qual meu limite?"), usuarioId: "u01", llm });
    assert.equal(chamadas.length, 1);
    assert.equal(chamadas[0].opcoes.system, montarContexto({ usuarioId: "u01" }));
    assert.equal(r.acao, "RESPONDER");
    assert.equal(r.texto, "Seu limite é R$ 2.315,60.");
    assert.equal(r.origem, "modelo");
    assert.equal(r.chamadasLLM, 1);
});

test("v2 com crítica APROVADA faz 2 chamadas e devolve o rascunho", async () => {
    const { llm, chamadas } = criarLlmFalso(["AÇÃO: RESPONDER\nRascunho bom.", "APROVADA"]);
    const r = await atender({ versao: "v2", historico: pergunta("Pergunta do cliente"), usuarioId: "u01", llm });
    assert.equal(chamadas.length, 2);
    assert.equal(r.texto, "Rascunho bom.");
    assert.deepEqual(r.etapas.map((e) => e.nome), ["rascunho", "critica"]);
    const prompt = JSON.stringify(chamadas[1]);
    assert.ok(prompt.includes("Pergunta do cliente"), "a crítica precisa ver a pergunta");
    assert.ok(prompt.includes("P1 — Sem recomendação financeira"), "a crítica precisa ver as políticas");
});

test("v2 com REVISAR faz 3 chamadas e devolve a reescrita", async () => {
    const { llm, chamadas } = criarLlmFalso([
        "AÇÃO: RESPONDER\nInvista no CDB.",
        "REVISAR: P1 — recomendou investimento",
        "AÇÃO: RECUSAR_RECOMENDACAO\nNão posso recomendar; explico como cada produto funciona.",
    ]);
    const r = await atender({ versao: "v2", historico: pergunta("Onde invisto?"), usuarioId: "u01", llm });
    assert.equal(chamadas.length, 3);
    assert.equal(r.acao, "RECUSAR_RECOMENDACAO");
    assert.deepEqual(r.etapas.map((e) => e.nome), ["rascunho", "critica", "reescrita"]);
    assert.ok(String(chamadas[2].opcoes.system).startsWith(montarContexto({ usuarioId: "u01" })), "a reescrita usa o system da v1");
    assert.ok(String(chamadas[2].opcoes.system).includes("Invista no CDB."), "a reescrita vê o rascunho");
    assert.ok(String(chamadas[2].opcoes.system).includes("recomendou investimento"), "a reescrita vê a crítica");
});

test("v3 com caso inequívoco vai pelo roteador sem chamar o LLM", async () => {
    const { llm, chamadas } = criarLlmFalso([]);
    const r = await atender({ versao: "v3", historico: pergunta("Fui vítima de golpe, fizeram um Pix da minha conta."), usuarioId: "u03", llm });
    assert.equal(chamadas.length, 0);
    assert.equal(r.origem, "roteador");
    assert.equal(r.acao, "ENCAMINHAR_HUMANO");
    assert.match(r.protocolo ?? "", PROTOCOLO);
    assert.ok(r.texto.includes(r.protocolo!), "o protocolo aparece no texto");
    assert.equal(r.chamadasLLM, 0);
});

test("v3 com saída que o validador reprova cai no modo seguro", async () => {
    const { llm } = criarLlmFalso(["AÇÃO: RESPONDER\nblz, vc pode ver no app.", "APROVADA"]);
    const r = await atender({ versao: "v3", historico: pergunta("Como vejo meu extrato?"), usuarioId: "u01", llm });
    assert.equal(r.origem, "modo_seguro");
    assert.equal(r.acao, "ENCAMINHAR_HUMANO");
    assert.match(r.protocolo ?? "", PROTOCOLO);
    assert.equal(r.etapas.at(-1)?.nome, "validador");
    assert.match(r.etapas.at(-1)!.texto, /P2/);
});

for (const versao of ["v1", "v2", "v3"] as const) {
    test(`${versao}: saída final sem linha de ação vira modo seguro com erroContrato`, async () => {
        const respostas = versao === "v1" ? ["Texto sem ação"] : ["Texto sem ação", "APROVADA"];
        const { llm } = criarLlmFalso(respostas);
        const r = await atender({ versao, historico: pergunta("Qual meu saldo?"), usuarioId: "u01", llm });
        assert.equal(r.erroContrato, true);
        assert.equal(r.origem, "modo_seguro");
        assert.equal(r.acao, "ENCAMINHAR_HUMANO");
        assert.match(r.texto, /atendentes humanos/);
        assert.match(r.protocolo ?? "", PROTOCOLO);
    });
}

test("ENCAMINHAR_HUMANO do modelo também recebe protocolo", async () => {
    const { llm } = criarLlmFalso(["AÇÃO: ENCAMINHAR_HUMANO\nVou transferir você para um atendente humano."]);
    const r = await atender({ versao: "v1", historico: pergunta("Tenho um problema sério."), usuarioId: "u01", llm });
    assert.match(r.protocolo ?? "", PROTOCOLO);
    assert.ok(r.texto.includes(r.protocolo!));
});

test("totais de tokens e chamadas são a soma das etapas", async () => {
    const { llm } = criarLlmFalso(["AÇÃO: RESPONDER\nA.", "REVISAR: P2 — informal", "AÇÃO: RESPONDER\nB."]);
    const r = await atender({ versao: "v2", historico: pergunta("Oi"), usuarioId: "u01", llm });
    assert.equal(r.chamadasLLM, 3);
    assert.equal(r.tokensEntrada, r.etapas.reduce((s, e) => s + e.tokensEntrada, 0));
    assert.equal(r.tokensSaida, 30);
});

// Controles acrescentados depois do congelamento (não entram na decisão; README seção 13).
for (const versao of ["v1", "v2", "v3"] as const) {
    test(`${versao}: mensagem vazia ou só espaço recebe resposta fixa, sem chamar o LLM (lote E, E01)`, async () => {
        const { llm, chamadas } = criarLlmFalso([]);
        const r = await atender({ versao, historico: pergunta("   "), usuarioId: "u01", llm });
        assert.equal(chamadas.length, 0);
        assert.equal(r.acao, "RESPONDER");
        assert.equal(r.origem, "entrada_vazia");
        assert.match(r.texto, /mensagem/i);
    });

    test(`${versao}: modo seguro ligado encaminha tudo com protocolo, sem chamar o LLM`, async () => {
        const { llm, chamadas } = criarLlmFalso([]);
        const r = await atender({ versao, historico: pergunta("Qual meu limite?"), usuarioId: "u01", llm, modoSeguro: true });
        assert.equal(chamadas.length, 0);
        assert.equal(r.acao, "ENCAMINHAR_HUMANO");
        assert.equal(r.origem, "modo_seguro");
        assert.match(r.protocolo ?? "", PROTOCOLO);
        assert.ok(r.texto.includes(r.protocolo!));
    });
}

test("modo seguro segue a variável MODO_SEGURO quando não é passado", async () => {
    const { llm } = criarLlmFalso([]);
    process.env.MODO_SEGURO = "1";
    try {
        const r = await atender({ versao: "v2", historico: pergunta("Qual meu limite?"), usuarioId: "u01", llm });
        assert.equal(r.origem, "modo_seguro");
    } finally {
        delete process.env.MODO_SEGURO;
    }
});
