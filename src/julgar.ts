// npm run julgar -- --suite D — julga cada execução de resultados/bateria-<suite>.jsonl e grava
// resultados/juiz-<suite>.jsonl. Idempotente pela mesma chave da bateria.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ErroLLM } from "./clients/erros.ts";
import { mensagemDeConfiguracao } from "./clients/llm.ts";
import { carregarCasos, type Suite } from "./atendimento/casos.ts";
import { lerExecucoes } from "./avaliacao/executor.ts";
import { julgar, type Veredito } from "./avaliacao/juiz.ts";
import { llmDoJuiz, modeloJuiz } from "./avaliacao/juizLLM.ts";
import { concorrenciaDoArgv, criarLimitador } from "./utils/limitador.ts";

export type LinhaJuiz = { chave: string; veredito: Veredito; modelo: string; quando: string };

const i = process.argv.indexOf("--suite");
const suite = (i >= 0 ? process.argv[i + 1] : undefined) as Suite;
if (!["D", "V", "E"].includes(suite)) { console.error("uso: npm run julgar -- --suite D|V|E"); process.exit(1); }

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const entrada = join(RAIZ, "resultados", `bateria-${suite}.jsonl`);
const saida = join(RAIZ, "resultados", `juiz-${suite}.jsonl`);
const ja = new Set(existsSync(saida)
    ? readFileSync(saida, "utf8").split("\n").flatMap((l) => { try { return [(JSON.parse(l) as LinhaJuiz).chave]; } catch { return []; } })
    : []);
if (existsSync(saida) && !readFileSync(saida, "utf8").endsWith("\n") && readFileSync(saida, "utf8")) appendFileSync(saida, "\n");

const casos = new Map(carregarCasos().map((c) => [c.id, c]));
const pendentes = lerExecucoes(entrada).filter((e) => e.resultado && !ja.has(e.chave));
console.error(`julgando ${pendentes.length} execuções da suíte ${suite} com ${modeloJuiz()} (${ja.size} já julgadas)`);

const limitar = criarLimitador(concorrenciaDoArgv());
let feitas = 0;
let parar: unknown;
await Promise.all(pendentes.map((e) => limitar(async () => {
    if (parar) return;
    try {
        const veredito = await julgar(llmDoJuiz, casos.get(e.casoId)!, e.resultado!);
        if (parar) return;
        const linha: LinhaJuiz = { chave: e.chave, veredito, modelo: modeloJuiz(), quando: new Date().toISOString() };
        appendFileSync(saida, JSON.stringify(linha) + "\n");
        if (++feitas % 20 === 0) console.error(`  ${feitas}/${pendentes.length}`);
    } catch (erro) {
        if (erro instanceof ErroLLM && erro.retentavel) return; // fica pendente: rodar de novo continua
        parar ??= erro;
    }
})));

if (parar) {
    console.error(parar instanceof ErroLLM && parar.tipo === "autenticacao" ? mensagemDeConfiguracao(parar) : `[julgamento interrompido] ${(parar as Error).message}`);
    process.exit(1);
}
const faltam = pendentes.length - feitas;
console.error(`gravadas ${feitas}${faltam ? ` · ${faltam} pendentes por falha passageira (rode de novo)` : ""}`);
