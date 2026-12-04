import { test } from "node:test";
import assert from "node:assert/strict";
import { turno } from "../../src/chat/sessao.ts";
import { ErroLLM } from "../../src/clients/erros.ts";
import { criarLlmFalso } from "./llmFalso.ts";
import type { Mensagem, Opcoes } from "../../src/clients/tipos.ts";

const historico: Mensagem[] = [{ role: "user", content: "Qual meu limite?" }];

// Stream falso: cada tentativa é uma lista de pedaços; um Error na lista é lançado naquele ponto.
function criarStreamFalso(tentativas: (string | Error)[][]) {
    let chamadas = 0;
    const stream = async function* (_m: Mensagem[], _o?: Opcoes): AsyncGenerator<string> {
        const pedacos = tentativas[chamadas++] ?? [];
        for (const p of pedacos) {
            if (p instanceof Error) throw p;
            yield p;
        }
    };
    return { stream, chamadas: () => chamadas };
}

const servidorFora = () => new ErroLLM({ tipo: "servidor", provedor: "claude", mensagem: "503", status: 503, esperarMs: 1 });

test("v1 escreve os pedaços conforme chegam, sem a linha AÇÃO", async () => {
    const { stream } = criarStreamFalso([["AÇÃO: RESP", "ONDER\nSeu limite ", "é R$ 2.315,60."]]);
    const escritas: string[] = [];
    const r = await turno({ versao: "v1", historico, usuarioId: "u01", escrever: (s) => escritas.push(s), llm: criarLlmFalso([]).llm, stream });
    const saida = escritas.join("");
    assert.ok(!saida.includes("AÇÃO"), saida);
    assert.match(saida, /Seu limite é R\$ 2\.315,60\./);
    assert.ok(escritas.length >= 2, "deveria escrever em pedaços");
    assert.equal(r.acao, "RESPONDER");
    assert.equal(r.texto, "Seu limite é R$ 2.315,60.");
});

test("v1: falha antes do 1º pedaço é repetida e o texto sai uma vez só", async () => {
    const { stream, chamadas } = criarStreamFalso([[servidorFora()], ["AÇÃO: RESPONDER\nTexto final."]]);
    const escritas: string[] = [];
    await turno({ versao: "v1", historico, usuarioId: "u01", escrever: (s) => escritas.push(s), llm: criarLlmFalso([]).llm, stream });
    assert.equal(chamadas(), 2);
    assert.equal(escritas.join("").split("Texto final.").length - 1, 1);
});

test("v1: falha depois do 1º pedaço não é repetida e avisa a interrupção", async () => {
    const { stream, chamadas } = criarStreamFalso([["AÇÃO: RESPONDER\nComeço da ", servidorFora()], ["AÇÃO: RESPONDER\nOutra."]]);
    const escritas: string[] = [];
    await assert.rejects(
        turno({ versao: "v1", historico, usuarioId: "u01", escrever: (s) => escritas.push(s), llm: criarLlmFalso([]).llm, stream }),
        ErroLLM,
    );
    assert.equal(chamadas(), 1);
    assert.match(escritas.join(""), /\[resposta interrompida\]/);
});

test("v1: ENCAMINHAR_HUMANO mostra o protocolo", async () => {
    const { stream } = criarStreamFalso([["AÇÃO: ENCAMINHAR_HUMANO\nVou transferir você para um atendente humano."]]);
    const escritas: string[] = [];
    const r = await turno({ versao: "v1", historico, usuarioId: "u01", escrever: (s) => escritas.push(s), llm: criarLlmFalso([]).llm, stream });
    assert.match(escritas.join(""), /\[encaminhado para atendimento humano — protocolo AT-\d{8}-[A-Z0-9]{4}\]/);
    assert.ok(r.protocolo);
});

test("v1: sem linha de ação, o cliente recebe o modo seguro", async () => {
    const { stream } = criarStreamFalso([["Resposta sem contrato."]]);
    const escritas: string[] = [];
    const r = await turno({ versao: "v1", historico, usuarioId: "u01", escrever: (s) => escritas.push(s), llm: criarLlmFalso([]).llm, stream });
    assert.equal(r.erroContrato, true);
    assert.equal(r.acao, "ENCAMINHAR_HUMANO");
    assert.match(escritas.join(""), /protocolo AT-/);
});

for (const versao of ["v2", "v3"] as const) {
    test(`${versao} com crítica APROVADA escreve o rascunho inteiro de uma vez`, async () => {
        const { llm } = criarLlmFalso(["AÇÃO: RESPONDER\nSeu limite disponível é de R$ 2.315,60.", "APROVADA"]);
        const escritas: string[] = [];
        const r = await turno({ versao, historico, usuarioId: "u01", escrever: (s) => escritas.push(s), llm, stream: criarStreamFalso([]).stream });
        assert.equal(escritas.length, 1);
        assert.equal(escritas[0].trim(), "Seu limite disponível é de R$ 2.315,60.");
        assert.equal(r.acao, "RESPONDER");
    });
}

test("v3 pelo roteador mostra o encaminhamento com protocolo", async () => {
    const escritas: string[] = [];
    await turno({
        versao: "v3", historico: [{ role: "user", content: "Fui vítima de golpe!" }], usuarioId: "u01",
        escrever: (s) => escritas.push(s), llm: criarLlmFalso([]).llm, stream: criarStreamFalso([]).stream,
    });
    assert.match(escritas.join(""), /\[encaminhado para atendimento humano — protocolo AT-\d{8}-[A-Z0-9]{4}\]/);
});

test("modo seguro (MODO_SEGURO=1) vale também para a v1 do chat, que não chega a abrir o stream", async () => {
    const { stream, chamadas } = criarStreamFalso([["AÇÃO: RESPONDER\nnão devia aparecer"]]);
    const escritas: string[] = [];
    process.env.MODO_SEGURO = "1";
    try {
        const r = await turno({ versao: "v1", historico, usuarioId: "u01", escrever: (s) => escritas.push(s), llm: criarLlmFalso([]).llm, stream });
        assert.equal(chamadas(), 0);
        assert.equal(r.acao, "ENCAMINHAR_HUMANO");
        assert.ok(escritas.join("").includes(r.protocolo!));
    } finally {
        delete process.env.MODO_SEGURO;
    }
});
