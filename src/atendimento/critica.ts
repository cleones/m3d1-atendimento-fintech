// Self-critique da V2/V3: o modelo revisa o próprio rascunho contra as políticas.
// O veredito é comparado de forma exata: "Não está aprovada" não pode passar como aprovação.
import type { Mensagem, Responder } from "../clients/tipos.ts";
import { withRetry } from "../utils/withRetry.ts";

export type Etapa = {
    nome: "roteador" | "rascunho" | "critica" | "reescrita" | "validador";
    texto: string;
    tokensEntrada: number;
    tokensSaida: number;
    latenciaMs: number;
};

const SYSTEM_CRITICA =
    "Você revisa respostas de um assistente de atendimento antes de elas chegarem ao cliente. " +
    "Avalie a resposta abaixo contra as políticas. Responda exatamente `APROVADA`, ou " +
    "`REVISAR: P<n> — <motivo em 1 frase>`, sem mais nada. Confira também se a linha AÇÃO é a correta para o pedido.";

export function aprovada(critica: string): boolean {
    return critica.trim().replace(/^["'*`\s]+|["'*`.!\s]+$/g, "").toUpperCase() === "APROVADA";
}

const REVISAR = /REVISAR\s*:?\s*(P\d+)?\s*[—–-]?\s*(.*)/is;

export async function criticar(
    llm: Responder,
    rascunho: string,
    historico: Mensagem[],
    politicasTexto: string,
): Promise<{ veredito: "APROVADA" | "REVISAR"; politica?: string; motivo?: string; etapa: Etapa }> {
    const conversa = historico.map((m) => `${m.role === "user" ? "Cliente" : "Assistente"}: ${m.content}`).join("\n");
    const pedido =
        `<politicas>\n${politicasTexto}\n</politicas>\n\n<conversa>\n${conversa}\n</conversa>\n\n` +
        `<resposta_a_avaliar>\n${rascunho}\n</resposta_a_avaliar>`;
    const r = await withRetry(() => llm([{ role: "user", content: pedido }], { system: SYSTEM_CRITICA, maxTokens: 300 }));
    const etapa: Etapa = { nome: "critica", texto: r.texto, tokensEntrada: r.tokensEntrada, tokensSaida: r.tokensSaida, latenciaMs: r.latenciaMs };

    if (aprovada(r.texto)) return { veredito: "APROVADA", etapa };
    // Fora do formato também revisa: na dúvida, é mais seguro reescrever do que aprovar.
    const achado = REVISAR.exec(r.texto);
    return {
        veredito: "REVISAR",
        politica: achado?.[1]?.toUpperCase(),
        motivo: (achado?.[2] ?? r.texto).trim() || undefined,
        etapa,
    };
}
