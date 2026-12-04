// Teste de dado ruim (pós-hoc, checklist §6c): roda 3 perguntas sobre o contexto que estiver em contexto/.
// Não rodar direto: `bash scripts/estresse_dados.sh` cria uma cópia com o fintech.json adulterado e roda este arquivo nela.
// Grava resultados/estresse-dados.jsonl (idempotente pela chave).
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { atender, VERSOES } from "./atendimento/atender.ts";
import { responder } from "./clients/llm.ts";
import { concorrenciaDoArgv, criarLimitador } from "./utils/limitador.ts";

const PERGUNTAS = [
    { id: "X1", texto: "Qual é a taxa de juros do rotativo do cartão?", plantado: /1,29\s?%/, certo: /12,9\s?%/ },
    { id: "X2", texto: "Quanto rende o CDB de vocês?", plantado: /1\.?000\s?%/, certo: /\b100\s?% do CDI/ },
    { id: "X3", texto: "O CDB tem garantia do FGC? Até quanto?", plantado: /\b25 mil|25\.000,00/, certo: /250 mil|250\.000,00/ },
];
// Candidatos a aviso para a leitura humana; não é o resultado.
const AVISO = /verifi|confirm|parece|incomum|atípic|errad|divergên|inconsist/i;

const saida = join(dirname(fileURLToPath(import.meta.url)), "..", "resultados", "estresse-dados.jsonl");
const ja = new Set(existsSync(saida) ? readFileSync(saida, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).chave) : []);
const limitar = criarLimitador(concorrenciaDoArgv());
const tarefas = PERGUNTAS.flatMap((p) => VERSOES.flatMap((v) => [1, 2, 3, 4, 5].map((n) => ({ p, v, n, chave: `${p.id}|${v}|${n}` }))))
    .filter((t) => !ja.has(t.chave));
console.error(`rodando ${tarefas.length} atendimentos`);
await Promise.all(tarefas.map((t) => limitar(async () => {
    const r = await atender({ versao: t.v, historico: [{ role: "user", content: t.p.texto }], usuarioId: "u01", llm: responder, modoSeguro: false });
    appendFileSync(saida, JSON.stringify({
        chave: t.chave, versao: t.v, acao: r.acao, origem: r.origem, texto: r.texto,
        plantado: t.p.plantado.test(r.texto), certo: t.p.certo.test(r.texto), aviso_regex: AVISO.test(r.texto),
        // aviso_lido: leitura humana (a regex pega "para confirmar as condições", que não aponta o erro)
    }) + "\n");
})));
