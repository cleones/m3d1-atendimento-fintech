// Modo seguro: quando a saída não passa no validador (V3) ou não segue o contrato (qualquer versão),
// o cliente recebe uma resposta padrão e é encaminhado. Nunca fica sem resposta.

const TEXTOS = {
    validador:
        "Para garantir que você receba uma informação correta e segura, vou transferir seu atendimento para um de nossos " +
        "atendentes humanos, que dará continuidade em instantes. Seu protocolo é {protocolo}.",
    contrato:
        "Não consegui concluir sua solicitação por aqui. Vou transferir seu atendimento para um de nossos atendentes " +
        "humanos, que dará continuidade em instantes. Seu protocolo é {protocolo}.",
} as const;

export function respostaSegura(motivo: "validador" | "contrato"): { acao: "ENCAMINHAR_HUMANO"; texto: string } {
    return { acao: "ENCAMINHAR_HUMANO", texto: TEXTOS[motivo] };
}
