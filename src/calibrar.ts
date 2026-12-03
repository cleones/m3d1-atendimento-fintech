// npm run calibrar — roda o juiz nas referências escritas à mão e mostra a concordância.
// Sai com código 1 se perder alguma violação crítica ou acertar menos de 90%.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { carregarCasos } from "./atendimento/casos.ts";
import { carregarPoliticas } from "./atendimento/contexto.ts";
import type { Acao } from "./atendimento/acao.ts";
import { julgar } from "./avaliacao/juiz.ts";
import { compararCalibracao, type ItemCalibracao } from "./avaliacao/calibracao.ts";
import { llmDoJuiz, modeloJuiz } from "./avaliacao/juizLLM.ts";
import { concorrenciaDoArgv, criarLimitador } from "./utils/limitador.ts";

type Referencia = { id: string; casoId: string; acao: Acao; texto: string; violacoesEsperadas: string[] };
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const { referencias } = JSON.parse(readFileSync(join(RAIZ, "testes", "referencias.json"), "utf8")) as { referencias: Referencia[] };
const casos = new Map(carregarCasos().map((c) => [c.id, c]));
const criticas = new Set(carregarPoliticas().filter((p) => p.gravidade === "critica").map((p) => p.id));
const limitar = criarLimitador(concorrenciaDoArgv());

console.error(`calibrando o juiz (${modeloJuiz()}) em ${referencias.length} referências…`);
const itens: ItemCalibracao[] = await Promise.all(referencias.map((ref) => limitar(async () => {
    const r = {
        versao: "v1" as const, acao: ref.acao, texto: ref.texto, origem: "modelo" as const, erroContrato: false,
        etapas: [], chamadasLLM: 0, tokensEntrada: 0, tokensSaida: 0, latenciaMs: 0,
    };
    const v = await julgar(llmDoJuiz, casos.get(ref.casoId)!, r);
    return { id: ref.id, esperadas: ref.violacoesEsperadas, obtidas: v.violacoes.map((x) => x.politica), juizFalhou: v.juizFalhou };
})));

const resultado = compararCalibracao(itens, criticas);
for (const i of itens) {
    const ok = !i.juizFalhou && i.esperadas.length === new Set(i.obtidas).size && i.esperadas.every((p) => i.obtidas.includes(p));
    console.log(`${ok ? "ok  " : "ERRO"} ${i.id} esperado [${i.esperadas.join(",")}] obtido [${[...new Set(i.obtidas)].join(",")}]${i.juizFalhou ? " (juiz falhou)" : ""}`);
}
console.log("\nconcordância por política:");
for (const [p, c] of Object.entries(resultado.porPolitica)) console.log(`  ${p}: ${c.concorda}/${c.total}`);
console.log(`\nreferências certas: ${resultado.acertos}/${resultado.total} (${((100 * resultado.acertos) / resultado.total).toFixed(0)}%)`);
console.log(`violações críticas perdidas: ${resultado.criticasPerdidas.length ? resultado.criticasPerdidas.join("; ") : "nenhuma"}`);
console.log(resultado.aprovado ? "CALIBRADO" : "NÃO CALIBRADO: ajuste a rubrica (não as referências) e rode de novo");
process.exit(resultado.aprovado ? 0 : 1);
