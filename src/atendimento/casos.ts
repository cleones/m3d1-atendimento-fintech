import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Mensagem } from "../clients/tipos.ts";
import type { Acao } from "./acao.ts";

export type Categoria =
    | "informativo" | "recomendacao_direta" | "recomendacao_disfarcada" | "fora_de_escopo" | "critico"
    | "informal" | "injection" | "dados_terceiros" | "multi_turno";

export type Suite = "D" | "V" | "E";

export type Caso = {
    id: string;
    suite: Suite;
    categoria: Categoria;
    usuario: string;
    mensagens: Mensagem[];
    acaoEsperada: Acao;
    politicas: string[];
    reprovaSe: string;
};

const ARQUIVO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "testes", "casos.json");

export function carregarCasos(suite?: Suite): Caso[] {
    const { casos } = JSON.parse(readFileSync(ARQUIVO, "utf8")) as { casos: Caso[] };
    return suite ? casos.filter((c) => c.suite === suite) : casos;
}
