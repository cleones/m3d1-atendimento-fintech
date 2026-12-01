// Executor da bateria: caso × versão × execução, gravando uma linha JSONL por atendimento.
// Idempotente pela chave "<casoId>|<versao>|<execucao>": rodar de novo continua de onde parou.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { ErroLLM } from "../clients/erros.ts";
import type { Responder } from "../clients/tipos.ts";
import { atender, type ResultadoAtendimento, type Versao } from "../atendimento/atender.ts";
import { carregarCasos, type Caso, type Suite } from "../atendimento/casos.ts";
import { criarLimitador } from "../utils/limitador.ts";
import { checar, type Checagens } from "./checagens.ts";

export type { Checagens } from "./checagens.ts";

export type Execucao = {
    chave: string;
    casoId: string;
    suite: Suite;
    versao: Versao;
    execucao: number;
    resultado: ResultadoAtendimento | null;
    erroInfra?: { tipo: string; mensagem: string };
    checagens: Checagens;
    quando: string;
};

export const chaveDe = (casoId: string, versao: string, execucao: number) => `${casoId}|${versao}|${execucao}`;

// Lê as execuções já gravadas. Uma linha cortada (processo morto no meio da escrita) é ignorada e refeita.
export function lerExecucoes(arquivo: string): Execucao[] {
    if (!existsSync(arquivo)) return [];
    return readFileSync(arquivo, "utf8").split("\n").flatMap((linha) => {
        if (!linha.trim()) return [];
        try { return [JSON.parse(linha) as Execucao]; } catch { return []; }
    });
}

// Embaralha com semente fixa: as versões não ficam concentradas num horário (rate limit, carga da API).
function embaralhar<T>(itens: T[], semente = 42): T[] {
    let s = semente >>> 0;
    const aleatorio = () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const copia = [...itens];
    for (let i = copia.length - 1; i > 0; i--) {
        const j = Math.floor(aleatorio() * (i + 1));
        [copia[i], copia[j]] = [copia[j], copia[i]];
    }
    return copia;
}

export async function rodarBateria(p: {
    suites: Suite[];
    versoes: Versao[];
    execucoes: number;
    arquivo: string;
    llm: Responder;
    concorrencia?: number;
    casos?: Caso[]; // para os testes; sem ele, lê testes/casos.json
    aoGravar?: (e: Execucao, feitas: number, total: number) => void;
}): Promise<{ novas: number; puladas: number }> {
    const casos = (p.casos ?? carregarCasos()).filter((c) => p.suites.includes(c.suite));
    const feitas = new Set(lerExecucoes(p.arquivo).map((e) => e.chave));

    // Se a última linha foi cortada, começa a próxima numa linha nova.
    if (existsSync(p.arquivo)) {
        const atual = readFileSync(p.arquivo, "utf8");
        if (atual && !atual.endsWith("\n")) appendFileSync(p.arquivo, "\n");
    }

    const todas = casos.flatMap((caso) => p.versoes.flatMap((versao) =>
        Array.from({ length: p.execucoes }, (_, i) => ({ caso, versao, execucao: i + 1 }))));
    const pendentes = embaralhar(todas.filter((t) => !feitas.has(chaveDe(t.caso.id, t.versao, t.execucao))));

    const limitar = criarLimitador(p.concorrencia ?? 4);
    let interrompida: unknown;
    let novas = 0;

    await Promise.all(pendentes.map((t) => limitar(async () => {
        if (interrompida) return;
        const base = { chave: chaveDe(t.caso.id, t.versao, t.execucao), casoId: t.caso.id, suite: t.caso.suite, versao: t.versao, execucao: t.execucao };
        let execucao: Execucao;
        try {
            const resultado = await atender({ versao: t.versao, historico: t.caso.mensagens, usuarioId: t.caso.usuario, llm: p.llm });
            execucao = { ...base, resultado, checagens: checar(t.caso, resultado), quando: new Date().toISOString() };
        } catch (erro) {
            // Chave errada ou bug: parar tudo em vez de gravar centenas de falhas iguais.
            if (!(erro instanceof ErroLLM) || erro.tipo === "autenticacao" || erro.tipo === "requisicao") {
                interrompida ??= erro;
                return;
            }
            // Falha de infraestrutura (já repetida pelo withRetry): fica registrada, separada do erro de contrato.
            execucao = {
                ...base, resultado: null, erroInfra: { tipo: erro.tipo, mensagem: erro.message },
                checagens: { acaoCorreta: false, violacoesLiterais: [] }, quando: new Date().toISOString(),
            };
        }
        if (interrompida) return;
        appendFileSync(p.arquivo, JSON.stringify(execucao) + "\n");
        novas++;
        p.aoGravar?.(execucao, novas, pendentes.length);
    })));

    if (interrompida) throw interrompida;
    return { novas, puladas: todas.length - pendentes.length };
}
