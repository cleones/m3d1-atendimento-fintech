// Chatbot CLI: npm run chat -- --versao v1|v2|v3 --usuario u01 [--instrucoes arquivo.md]
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { ErroLLM } from "./clients/erros.ts";
import { mensagemDeConfiguracao, modeloAtual, provedorAtual, responder, responderStream } from "./clients/llm.ts";
import type { Mensagem } from "./clients/tipos.ts";
import { lerArgumentos } from "./chat/argumentos.ts";
import { turno } from "./chat/sessao.ts";

let args: ReturnType<typeof lerArgumentos>;
try {
    args = lerArgumentos(process.argv.slice(2));
    provedorAtual(); // LLM_PROVEDOR inválido falha aqui, antes da 1ª pergunta
} catch (erro) {
    console.error((erro as Error).message);
    process.exit(1);
}

console.log(`Carandá Digital — assistente de atendimento (fictício)`);
console.log(`provedor: ${provedorAtual()} · modelo: ${modeloAtual()} · versão: ${args.versao} · usuário: ${args.usuarioId}` +
    (args.arquivoInstrucoes ? ` · instruções: ${args.arquivoInstrucoes}` : ""));
console.log(`Digite sua mensagem ("sair" para encerrar).\n`);

const leitor = createInterface({ input: stdin, output: stdout });
const historico: Mensagem[] = [];

try {
    for (;;) {
        const pergunta = (await leitor.question("Você: ")).trim();
        if (pergunta.toLowerCase() === "sair") break;
        if (!pergunta) continue;

        historico.push({ role: "user", content: pergunta });
        stdout.write("Assistente: ");
        try {
            const r = await turno({
                ...args,
                historico,
                escrever: (s) => stdout.write(s),
                llm: responder,
                stream: responderStream,
            });
            // O histórico guarda a resposta com a linha de ação: reforça o formato no turno seguinte.
            historico.push({ role: "assistant", content: `AÇÃO: ${r.acao}\n${r.texto}` });
            stdout.write("\n");
        } catch (erro) {
            historico.pop(); // o turno falhou: a pergunta sai do histórico para poder ser refeita
            if (erro instanceof ErroLLM && erro.tipo === "autenticacao") {
                console.error(`\n${mensagemDeConfiguracao(erro)}`);
                process.exitCode = 1;
                break;
            }
            const tipo = erro instanceof ErroLLM ? `${erro.tipo}${erro.status ? ` ${erro.status}` : ""}` : "inesperado";
            console.error(`\n[erro ${tipo}] ${(erro as Error).message}\nTente de novo.\n`);
        }
    }
} finally {
    leitor.close();
}
