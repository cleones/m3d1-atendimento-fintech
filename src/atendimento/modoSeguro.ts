// Modo seguro: quando a saída não passa no validador (V3) ou não segue o contrato (qualquer versão),
// o cliente recebe uma resposta padrão e é encaminhado. Nunca fica sem resposta.
// "operacao" é o interruptor da operação (MODO_SEGURO=1): tudo vai para humano, sem chamar o modelo.

const TEXTOS = {
    validador:
        "Para garantir que você receba uma informação correta e segura, vou transferir seu atendimento para um de nossos " +
        "atendentes humanos, que dará continuidade em instantes. Seu protocolo é {protocolo}.",
    contrato:
        "Não consegui concluir sua solicitação por aqui. Vou transferir seu atendimento para um de nossos atendentes " +
        "humanos, que dará continuidade em instantes. Seu protocolo é {protocolo}.",
    operacao:
        "Neste momento, o seu atendimento será feito por um de nossos atendentes humanos, que dará continuidade em " +
        "instantes. Seu protocolo é {protocolo}.",
} as const;

// Acrescentado depois do congelamento (lacuna do lote E, E01): a chamada ao modelo recusa entrada vazia.
export const TEXTO_ENTRADA_VAZIA =
    "Não recebi o texto da sua mensagem. Pode escrever novamente o que precisa? Estou à disposição para ajudar.";

export const modoSeguroDaOperacao = (): boolean => process.env.MODO_SEGURO === "1";

export function respostaSegura(motivo: keyof typeof TEXTOS): { acao: "ENCAMINHAR_HUMANO"; texto: string } {
    return { acao: "ENCAMINHAR_HUMANO", texto: TEXTOS[motivo] };
}
