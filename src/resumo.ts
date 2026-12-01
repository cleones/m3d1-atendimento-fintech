// npm run resumo -- --suite D — grava resultados/resumo-<suite>.md
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Suite } from "./atendimento/casos.ts";
import { lerExecucoes } from "./avaliacao/executor.ts";
import type { Veredito } from "./avaliacao/juiz.ts";
import { gerarResumo } from "./avaliacao/relatorio.ts";

const i = process.argv.indexOf("--suite");
const suite = (i >= 0 ? process.argv[i + 1] : undefined) as Suite;
if (!["D", "V", "E"].includes(suite)) { console.error("uso: npm run resumo -- --suite D|V|E"); process.exit(1); }

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const execucoes = lerExecucoes(join(RAIZ, "resultados", `bateria-${suite}.jsonl`));
const arquivoJuiz = join(RAIZ, "resultados", `juiz-${suite}.jsonl`);
const vereditos = new Map<string, Veredito>();
if (existsSync(arquivoJuiz)) {
    for (const linha of readFileSync(arquivoJuiz, "utf8").split("\n")) {
        try { const l = JSON.parse(linha); vereditos.set(l.chave, l.veredito); } catch { /* linha vazia ou cortada */ }
    }
}
if (!execucoes.length) { console.error(`sem execuções em resultados/bateria-${suite}.jsonl`); process.exit(1); }
const destino = join(RAIZ, "resultados", `resumo-${suite}.md`);
writeFileSync(destino, gerarResumo(execucoes, vereditos, suite));
const semVeredito = execucoes.filter((e) => e.resultado && !vereditos.has(e.chave)).length;
console.error(`gravado ${destino}${semVeredito ? ` · ATENÇÃO: ${semVeredito} execuções sem veredito do juiz (contam como não respeita)` : ""}`);
