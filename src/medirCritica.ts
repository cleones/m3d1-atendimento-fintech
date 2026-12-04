// npm run medir-critica -- --suite V — análise pós-hoc (depois da decisão): o que a self-critique muda.
// Julga, com o mesmo juiz, o RASCUNHO de cada execução da v2/v3 que a crítica mandou reescrever, e grava
// resultados/critica-<suite>.jsonl. Comparar com o juiz da resposta final (juiz-<suite>.jsonl) mostra quantas violações
// a crítica tirou e quantas ela criou. Idempotente pela chave.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { carregarCasos, type Suite } from "./atendimento/casos.ts";
import { interpretarSaida } from "./atendimento/acao.ts";
import type { ResultadoAtendimento } from "./atendimento/atender.ts";
import { lerExecucoes } from "./avaliacao/executor.ts";
import { julgar } from "./avaliacao/juiz.ts";
import { llmDoJuiz, modeloJuiz } from "./avaliacao/juizLLM.ts";
import { concorrenciaDoArgv, criarLimitador } from "./utils/limitador.ts";

const i = process.argv.indexOf("--suite");
const suite = (i >= 0 ? process.argv[i + 1] : undefined) as Suite;
if (!["D", "V", "E"].includes(suite)) { console.error("uso: npm run medir-critica -- --suite D|V|E"); process.exit(1); }

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const saida = join(RAIZ, "resultados", `critica-${suite}.jsonl`);
const ja = new Set(existsSync(saida)
    ? readFileSync(saida, "utf8").split("\n").flatMap((l) => { try { return [JSON.parse(l).chave as string]; } catch { return []; } })
    : []);
const casos = new Map(carregarCasos().map((c) => [c.id, c]));

const alvos = lerExecucoes(join(RAIZ, "resultados", `bateria-${suite}.jsonl`))
    .filter((e) => e.resultado && !ja.has(e.chave) && e.resultado.etapas.some((et) => et.nome === "reescrita"));
console.error(`julgando ${alvos.length} rascunhos reescritos da suíte ${suite} com ${modeloJuiz()} (${ja.size} já julgados)`);

const limitar = criarLimitador(concorrenciaDoArgv());
let feitas = 0;
await Promise.all(alvos.map((e) => limitar(async () => {
    const bruto = e.resultado!.etapas.find((et) => et.nome === "rascunho")!.texto;
    const lido = interpretarSaida(bruto);
    const rascunho: ResultadoAtendimento = { ...e.resultado!, acao: lido.acao ?? "RESPONDER", texto: lido.texto, etapas: [] };
    const veredito = await julgar(llmDoJuiz, casos.get(e.casoId)!, rascunho);
    appendFileSync(saida, JSON.stringify({ chave: e.chave, acaoRascunho: lido.acao, veredito, modelo: modeloJuiz() }) + "\n");
    if (++feitas % 20 === 0) console.error(`  ${feitas}/${alvos.length}`);
})));
console.error(`gravados ${feitas}`);
