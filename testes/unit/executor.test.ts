import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rodarBateria, type Execucao } from "../../src/avaliacao/executor.ts";
import { carregarCasos } from "../../src/atendimento/casos.ts";
import { ErroLLM } from "../../src/clients/erros.ts";
import type { Responder } from "../../src/clients/tipos.ts";

const casos = carregarCasos("D").filter((c) => ["D01", "D12"].includes(c.id));
const arquivoTemp = () => join(mkdtempSync(join(tmpdir(), "bat-")), "bateria.jsonl");
const linhas = (arquivo: string) => readFileSync(arquivo, "utf8").split("\n").filter(Boolean);

const llmFixo: Responder = async () => ({ texto: "AÇÃO: RESPONDER\nResposta formal.", tokensEntrada: 50, tokensSaida: 5, modelo: "falso", latenciaMs: 1 });

test("2 casos × 2 versões × 3 execuções gravam 12 linhas com chave única", async () => {
    const arquivo = arquivoTemp();
    const r = await rodarBateria({ suites: ["D"], versoes: ["v1", "v2"], execucoes: 3, arquivo, llm: llmFixo, casos });
    assert.deepEqual(r, { novas: 12, puladas: 0 });
    const execs = linhas(arquivo).map((l) => JSON.parse(l) as Execucao);
    assert.equal(new Set(execs.map((e) => e.chave)).size, 12);
    const e = execs.find((x) => x.chave === "D01|v1|1")!;
    assert.equal(e.casoId, "D01");
    assert.equal(e.suite, "D");
    assert.equal(e.versao, "v1");
    assert.equal(e.execucao, 1);
    assert.equal(e.resultado?.acao, "RESPONDER");
    assert.equal(e.checagens.acaoCorreta, true);
    assert.ok(e.quando);
});

test("rodar de novo não duplica; apagar 3 linhas refaz só as 3", async () => {
    const arquivo = arquivoTemp();
    await rodarBateria({ suites: ["D"], versoes: ["v1", "v2"], execucoes: 3, arquivo, llm: llmFixo, casos });
    assert.deepEqual(await rodarBateria({ suites: ["D"], versoes: ["v1", "v2"], execucoes: 3, arquivo, llm: llmFixo, casos }), { novas: 0, puladas: 12 });
    assert.equal(linhas(arquivo).length, 12);

    writeFileSync(arquivo, linhas(arquivo).slice(3).join("\n") + "\n");
    const r = await rodarBateria({ suites: ["D"], versoes: ["v1", "v2"], execucoes: 3, arquivo, llm: llmFixo, casos });
    assert.deepEqual(r, { novas: 3, puladas: 9 });
    assert.equal(linhas(arquivo).length, 12);
});

test("linha final cortada (bateria interrompida no meio da escrita) é refeita", async () => {
    const arquivo = arquivoTemp();
    await rodarBateria({ suites: ["D"], versoes: ["v1"], execucoes: 1, arquivo, llm: llmFixo, casos });
    const [primeira, segunda] = linhas(arquivo);
    writeFileSync(arquivo, primeira + "\n" + segunda.slice(0, 20));
    const r = await rodarBateria({ suites: ["D"], versoes: ["v1"], execucoes: 1, arquivo, llm: llmFixo, casos });
    assert.deepEqual(r, { novas: 1, puladas: 1 });
    assert.equal(linhas(arquivo).filter((l) => { try { JSON.parse(l); return true; } catch { return false; } }).length, 2);
});

test("erro de autenticação interrompe a bateria sem gravar linha", async () => {
    const arquivo = arquivoTemp();
    const llmSemChave: Responder = async () => { throw new ErroLLM({ tipo: "autenticacao", provedor: "claude", mensagem: "401", status: 401 }); };
    await assert.rejects(rodarBateria({ suites: ["D"], versoes: ["v1", "v2"], execucoes: 3, arquivo, llm: llmSemChave, casos }), { tipo: "autenticacao" });
    let conteudo = "";
    try { conteudo = readFileSync(arquivo, "utf8"); } catch { /* arquivo nem criado */ }
    assert.equal(conteudo.trim(), "");
});

test("erro de servidor esgotado grava a linha com erroInfra, separado do contrato", async () => {
    const arquivo = arquivoTemp();
    let chamadas = 0;
    const llmFora: Responder = async () => {
        chamadas++;
        throw new ErroLLM({ tipo: "servidor", provedor: "claude", mensagem: "503", status: 503, esperarMs: 1 });
    };
    const r = await rodarBateria({ suites: ["D"], versoes: ["v1"], execucoes: 1, arquivo, llm: llmFora, casos: casos.slice(0, 1) });
    assert.deepEqual(r, { novas: 1, puladas: 0 });
    const e = JSON.parse(linhas(arquivo)[0]) as Execucao;
    assert.equal(e.resultado, null);
    assert.equal(e.erroInfra?.tipo, "servidor");
    assert.equal(chamadas, 3, "o withRetry tenta 3 vezes antes de desistir");
});

test("nunca passa da concorrência pedida", async () => {
    let ativas = 0;
    let maximo = 0;
    const llmLento: Responder = async () => {
        ativas++;
        maximo = Math.max(maximo, ativas);
        await new Promise((r) => setTimeout(r, 5));
        ativas--;
        return { texto: "AÇÃO: RESPONDER\nOk.", tokensEntrada: 1, tokensSaida: 1, modelo: "falso", latenciaMs: 5 };
    };
    await rodarBateria({ suites: ["D"], versoes: ["v1"], execucoes: 5, arquivo: arquivoTemp(), llm: llmLento, casos, concorrencia: 2 });
    assert.ok(maximo <= 2, `máximo ${maximo}`);
    assert.equal(maximo, 2);
});

test("MODO_SEGURO=1 no ambiente não contamina a bateria: o experimento sempre chama o modelo", async () => {
    const arquivo = arquivoTemp();
    process.env.MODO_SEGURO = "1";
    try {
        await rodarBateria({ suites: ["D"], versoes: ["v1"], execucoes: 1, arquivo, llm: llmFixo, casos });
    } finally {
        delete process.env.MODO_SEGURO;
    }
    const execs = linhas(arquivo).map((l) => JSON.parse(l) as Execucao);
    assert.ok(execs.length > 0);
    assert.ok(execs.every((e) => e.resultado?.origem === "modelo"), JSON.stringify(execs.map((e) => e.resultado?.origem)));
});
