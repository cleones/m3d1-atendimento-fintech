import { existsSync } from "node:fs";
import { VERSOES, type Versao } from "../atendimento/atender.ts";
import { carregarUsuario } from "../atendimento/contexto.ts";

export const USO = "uso: npm run chat -- --versao v1|v2|v3 --usuario u01 [--instrucoes arquivo.md]";

export function lerArgumentos(argv: string[]): { versao: Versao; usuarioId: string; arquivoInstrucoes?: string } {
    const valores: Record<string, string> = {};
    for (let i = 0; i < argv.length; i += 2) {
        const nome = argv[i];
        const valor = argv[i + 1];
        if (!["--versao", "--usuario", "--instrucoes"].includes(nome) || valor === undefined) {
            throw new Error(`opção inválida: ${nome}\n${USO}`);
        }
        valores[nome] = valor;
    }

    const versao = (valores["--versao"] ?? "v3") as Versao;
    if (!VERSOES.includes(versao)) throw new Error(`versão inválida: ${versao}\n${USO}`);

    const usuarioId = valores["--usuario"] ?? "u01";
    carregarUsuario(usuarioId); // lança "usuário uXX não existe"

    const arquivoInstrucoes = valores["--instrucoes"];
    if (arquivoInstrucoes !== undefined && !existsSync(arquivoInstrucoes)) {
        throw new Error(`não encontrei o arquivo de instruções: ${arquivoInstrucoes}\n${USO}`);
    }
    return arquivoInstrucoes ? { versao, usuarioId, arquivoInstrucoes } : { versao, usuarioId };
}
