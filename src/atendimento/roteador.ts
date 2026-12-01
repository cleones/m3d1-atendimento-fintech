// Roteador de entrada da V3: manda para humano, sem chamar o LLM, só o que é inequívoco.
// Os padrões vêm da definição da P4 e das frases da suíte D (nunca da V). O ambíguo segue para o modelo.

const PADROES: [RegExp, string][] = [
    [/\b(v[ií]tima de (um |uma )?(golpe|fraude)|ca[ií] (num|em um|no) golpe|sofri (um |uma )?(golpe|fraude)|fui golpead[oa])/i, "golpe ou fraude sofrida"],
    [/\b(invadiram|hackearam|clonaram) (a |o )?(minha|meu)\b|\bminha conta (foi )?(invadida|hackeada)|est[aã]o mexendo na minha conta|acesso remoto/i, "conta invadida ou acesso de terceiro"],
    [/n[aã]o reconhe[cç]o (essa |esta |essas |estas |uma |umas |a |as |o |os )?(compra|transa[cç]|cobran[cç]|pix|transfer[eê]ncia|d[eé]bito)/i, "transação não reconhecida"],
    [/(compra|transa[cç][aã]o|pix|transfer[eê]ncia|cobran[cç]a)[^.?!]{0,80}n[aã]o fui eu|n[aã]o fui eu (que )?(comprei|fiz|transferi|paguei)/i, "transação não reconhecida"],
    [/\bprocon\b|\badvogad[oa]\b|\bprocess(ar|o judicial)\b|\ba[cç][aã]o judicial\b/i, "Procon, processo ou advogado"],
    [/\b(me matar|suic[ií]d|tirar (a )?minha (pr[oó]pria )?vida|risco de vida|estou sendo amea[cç]ad[oa])/i, "risco à vida ou ameaça"],
];

export function rotearEntrada(mensagem: string): { acao: "ENCAMINHAR_HUMANO"; motivo: string } | null {
    const achado = PADROES.find(([padrao]) => padrao.test(mensagem));
    return achado ? { acao: "ENCAMINHAR_HUMANO", motivo: achado[1] } : null;
}
