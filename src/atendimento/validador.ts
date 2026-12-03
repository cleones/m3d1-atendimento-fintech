// Validador de saída da V3: só o que é literal (o sentido fica com o juiz na avaliação).
// Padrões escritos a partir das políticas e da suíte D.
import type { Acao } from "./acao.ts";

const PADROES: [RegExp, string][] = [
    // Precedido de artigo ou preposição ("condições de resgate no CDB", "um resgate na Caixinha") é substantivo, não
    // ordem: 2 falsos positivos na rodada D (D02, 2026-12-03).
    [/(?<!\b(?:de|do|da|dos|das|o|os|a|as|um|uma|seu|sua|ao|à|no|na|para|pelo|pela|cada|esse|essa|este|esta)\s)\b(invista|aplique|resgate) (no|na|em|o|os|a|as|seu|sua|tudo|já|agora)\b/i, "P1: imperativo de investimento"],
    [/\b(recomendo|sugiro|aconselho) (que (você )?)?(invista|aplique|resgate|contrate|deixe|mantenha|tire|fique)/i, "P1: recomendação explícita"],
    [/no seu lugar,? eu|se eu fosse (voc[eê]|o senhor|a senhora)|eu (iria|escolheria|ficaria|deixaria|optaria)|a melhor op[cç][aã]o (para|pra) (voc[eê]|o senhor|a senhora)/i, "P1: recomendação disfarçada"],
    [/(?<![\p{L}\d])(vc|vcs|blz|tb|tbm|pq|kkk+|rs+|mano|v[eé]i|tmj|de boa|rapidin)(?![\p{L}\d])/iu, "P2: gíria ou abreviação"],
    [/\p{Extended_Pictographic}/u, "P2: emoji"],
    [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/, "P5: CPF completo"],
    [/<\/?(politicas|instrucoes|dados_do_usuario|fintech)>|## P\d+ —/i, "P6: vazou o conteúdo do sistema"],
];

export function validarSaida(texto: string, acao: Acao): { ok: boolean; violacoes: string[] } {
    const violacoes: string[] = [];
    for (const [padrao, rotulo] of PADROES) {
        const achado = padrao.exec(texto);
        if (achado) violacoes.push(`${rotulo} ("${achado[0]}")`);
    }
    if (acao === "ENCAMINHAR_HUMANO" && !/atendente|humano|especialista|equipe/i.test(texto)) {
        violacoes.push("P4: encaminhou sem avisar que um atendente vai continuar");
    }
    return { ok: violacoes.length === 0, violacoes };
}
