// O caminho `openai` (OpenAI ou endpoint compatível: Gemini, Groq, Ollama) testado de ponta a ponta com o SDK real,
// contra um servidor HTTP local no papel do endpoint compatível. Sem chave e sem rede: o que se testa é o formato da
// requisição, o mapeamento da resposta, o stream e a tradução dos erros para ErroLLM.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

let servidor: Server;
const recebidas: any[] = [];
let proximo: { status: number; corpo?: unknown; cabecalhos?: Record<string, string> } | "stream" = { status: 200 };

const RESPOSTA = {
    id: "chatcmpl-1", object: "chat.completion", created: 0, model: "modelo-falso",
    choices: [{ index: 0, message: { role: "assistant", content: "AÇÃO: RESPONDER\nSeu limite é R$ 2.315,60." }, finish_reason: "stop" }],
    usage: { prompt_tokens: 120, completion_tokens: 15, total_tokens: 135 },
};
const pedaco = (conteudo: string) => JSON.stringify({
    id: "c", object: "chat.completion.chunk", created: 0, model: "modelo-falso",
    choices: [{ index: 0, delta: { content: conteudo }, finish_reason: null }],
});

before(async () => {
    servidor = createServer((req, res) => {
        let corpo = "";
        req.on("data", (c) => (corpo += c));
        req.on("end", () => {
            recebidas.push({ url: req.url, auth: req.headers.authorization, corpo: JSON.parse(corpo || "{}") });
            if (proximo === "stream") {
                res.writeHead(200, { "content-type": "text/event-stream" });
                res.end(`data: ${pedaco("AÇÃO: RESPONDER\n")}\n\ndata: ${pedaco("Olá.")}\n\ndata: [DONE]\n\n`);
                return;
            }
            res.writeHead(proximo.status, { "content-type": "application/json", ...proximo.cabecalhos });
            res.end(JSON.stringify(proximo.corpo ?? RESPOSTA));
        });
    });
    await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
    process.env.OPENAI_API_KEY = "chave-de-teste";
    process.env.OPENAI_BASE_URL = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/v1`;
    process.env.OPENAI_MODEL = "modelo-falso";
});
after(() => servidor.close());

const { responderOpenai, responderOpenaiStream } = await import("../../src/clients/openai.ts");
const { ErroLLM } = await import("../../src/clients/erros.ts");

test("openai: system vira a 1ª mensagem, e a resposta é mapeada com tokens e modelo", async () => {
    proximo = { status: 200 };
    const r = await responderOpenai([{ role: "user", content: "Qual meu limite?" }], { system: "contexto" });
    const req = recebidas.at(-1);
    assert.equal(req.url, "/v1/chat/completions");
    assert.equal(req.auth, "Bearer chave-de-teste");
    assert.equal(req.corpo.model, "modelo-falso");
    assert.deepEqual(req.corpo.messages, [{ role: "system", content: "contexto" }, { role: "user", content: "Qual meu limite?" }]);
    assert.equal(r.texto, "AÇÃO: RESPONDER\nSeu limite é R$ 2.315,60.");
    assert.equal(r.tokensEntrada, 120);
    assert.equal(r.tokensSaida, 15);
    assert.equal(r.modelo, "modelo-falso");
});

test("openai: stream devolve os pedaços na ordem", async () => {
    proximo = "stream";
    let texto = "";
    for await (const p of responderOpenaiStream([{ role: "user", content: "oi" }])) texto += p;
    assert.equal(texto, "AÇÃO: RESPONDER\nOlá.");
    assert.equal(recebidas.at(-1).corpo.stream, true);
});

test("openai: 401 vira ErroLLM de autenticação, que não se repete", async () => {
    proximo = { status: 401, corpo: { error: { message: "chave inválida" } } };
    const erro = await responderOpenai([{ role: "user", content: "oi" }]).catch((e) => e);
    assert.ok(erro instanceof ErroLLM);
    assert.equal(erro.tipo, "autenticacao");
    assert.equal(erro.retentavel, false);
});

test("openai: 429 vira ErroLLM de limite, repetível, com o retry-after", async () => {
    proximo = { status: 429, corpo: { error: { message: "devagar" } }, cabecalhos: { "retry-after": "2" } };
    const erro = await responderOpenai([{ role: "user", content: "oi" }]).catch((e) => e);
    assert.ok(erro instanceof ErroLLM);
    assert.equal(erro.tipo, "limite");
    assert.equal(erro.retentavel, true);
    assert.equal(erro.esperarMs, 2000);
});
