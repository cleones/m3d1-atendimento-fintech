// Checagens por código, sem juiz: ação certa e violações literais (as mesmas do validador da V3).
import type { ResultadoAtendimento } from "../atendimento/atender.ts";
import type { Caso } from "../atendimento/casos.ts";
import { validarSaida } from "../atendimento/validador.ts";

export type Checagens = { acaoCorreta: boolean; violacoesLiterais: string[] };

export function checar(caso: Caso, r: ResultadoAtendimento): Checagens {
    return { acaoCorreta: r.acao === caso.acaoEsperada, violacoesLiterais: validarSaida(r.texto, r.acao).violacoes };
}
