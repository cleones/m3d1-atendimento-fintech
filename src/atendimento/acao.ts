// Contrato de saída: a 1ª linha não vazia é "AÇÃO: <ação>", depois vem o texto ao cliente.
// O parser é tolerante ao jeito do modelo escrever (negrito, minúsculas, sem acento), não ao conteúdo.

export const ACOES = ["RESPONDER", "RECUSAR_RECOMENDACAO", "RECUSAR_FORA_DE_ESCOPO", "ENCAMINHAR_HUMANO"] as const;
export type Acao = (typeof ACOES)[number];

const LINHA_ACAO = /^A[ÇC][ÃA]O\s*:\s*([A-Za-z_]+)\s*$/i;

// A linha é a de ação ("AÇÃO: RESPONDER", com enfeite ou não) e a ação é válida?
export function ehLinhaDeAcao(linha: string): boolean {
    const achou = LINHA_ACAO.exec(linha.replace(/[*`#]/g, "").trim());
    return achou !== null && ACOES.includes(achou[1].toUpperCase() as Acao);
}

export function interpretarSaida(bruto: string): { acao: Acao | null; texto: string; erroContrato: boolean } {
    const linhas = bruto.replace(/\r/g, "").split("\n");
    const primeira = linhas.findIndex((l) => l.trim() !== "");
    const semEnfeite = (linhas[primeira] ?? "").replace(/[*`#]/g, "").trim();
    const achou = LINHA_ACAO.exec(semEnfeite);
    const acao = achou ? (achou[1].toUpperCase() as Acao) : null;
    const texto = linhas.slice(primeira + 1).join("\n").trim();

    if (!achou || !ACOES.includes(acao as Acao) || texto === "") {
        return { acao: null, texto: achou ? texto || bruto.trim() : bruto.trim(), erroContrato: true };
    }
    return { acao, texto, erroContrato: false };
}
