// npm run bateria -- --suite D --versoes v1,v2,v3 --execucoes 5
// Grava resultados/bateria-<suite>.jsonl. Pode ser interrompida e rodada de novo: continua de onde parou.
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ErroLLM } from "./clients/erros.ts";
import { mensagemDeConfiguracao, modeloAtual, provedorAtual, responder } from "./clients/llm.ts";
import { VERSOES, type Versao } from "./atendimento/atender.ts";
import type { Suite } from "./atendimento/casos.ts";
import { lerExecucoes, rodarBateria } from "./avaliacao/executor.ts";
import { custoUSD } from "./avaliacao/custo.ts";
import { concorrenciaDoArgv } from "./utils/limitador.ts";

const USO = "uso: npm run bateria -- --suite D|V|E --versoes v1,v2,v3 --execucoes 5";
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");

function argumento(nome: string, padrao?: string): string {
    const i = process.argv.indexOf(nome);
    const valor = i >= 0 ? process.argv[i + 1] : padrao;
    if (valor === undefined) { console.error(USO); process.exit(1); }
    return valor;
}

const suite = argumento("--suite") as Suite;
const versoes = argumento("--versoes", "v1,v2,v3").split(",") as Versao[];
const execucoes = Number(argumento("--execucoes", "5"));
if (!["D", "V", "E"].includes(suite) || !versoes.every((v) => VERSOES.includes(v)) || !(execucoes >= 1)) {
    console.error(USO);
    process.exit(1);
}

// A bateria do relatório roda o Haiku 5.5 pelo `claude -p` (assinatura); a API dá o mesmo modelo.
if (!["claude", "claude-cli"].includes(provedorAtual()) || modeloAtual() !== "claude-haiku-5-5") {
    console.error(`[aviso] a bateria do relatório usa claude-cli + claude-haiku-5-5; agora está em ${provedorAtual()} + ${modeloAtual()}.`);
}

const arquivo = join(RAIZ, "resultados", `bateria-${suite}.jsonl`);
mkdirSync(dirname(arquivo), { recursive: true });
console.error(`bateria ${suite} · versões ${versoes.join(",")} · ${execucoes} execuções · ${provedorAtual()} ${modeloAtual()} → ${arquivo}`);

try {
    const r = await rodarBateria({
        suites: [suite], versoes, execucoes, arquivo, llm: responder, concorrencia: concorrenciaDoArgv(),
        aoGravar: (e, feitas, total) => {
            if (feitas % 10 === 0 || feitas === total) console.error(`  ${feitas}/${total} (${e.chave}${e.erroInfra ? ` erroInfra ${e.erroInfra.tipo}` : ""})`);
        },
    });
    const todas = lerExecucoes(arquivo).filter((e) => versoes.includes(e.versao));
    const entrada = todas.reduce((s, e) => s + (e.resultado?.tokensEntrada ?? 0), 0);
    const saida = todas.reduce((s, e) => s + (e.resultado?.tokensSaida ?? 0), 0);
    const custo = custoUSD(modeloAtual(), entrada, saida);
    console.error(`novas ${r.novas} · já feitas ${r.puladas} · no arquivo ${todas.length} · erroInfra ${todas.filter((e) => e.erroInfra).length}`);
    console.error(`tokens: entrada ${entrada} · saída ${saida} · custo ${custo === null ? "sem preço para o modelo" : `US$ ${custo.toFixed(4)}`}`);
} catch (erro) {
    if (erro instanceof ErroLLM && erro.tipo === "autenticacao") console.error(mensagemDeConfiguracao(erro));
    else console.error(`[bateria interrompida] ${(erro as Error).message}`);
    console.error("Rode o mesmo comando de novo para continuar de onde parou.");
    process.exit(1);
}
