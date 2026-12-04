// As três versões do atendimento sobre o mesmo contexto:
//   v1 = só contexto (1 chamada)
//   v2 = v1 + self-critique (rascunho → crítica → reescrita se preciso)
//   v3 = roteador de entrada + v2 + validador de saída, com modo seguro
import type { Mensagem, Responder, RespostaLLM } from "../clients/tipos.ts";
import { withRetry } from "../utils/withRetry.ts";
import { interpretarSaida, type Acao } from "./acao.ts";
import { montarContexto, textoDasPoliticas } from "./contexto.ts";
import { criticar, type Etapa } from "./critica.ts";
import { modoSeguroDaOperacao, respostaSegura, TEXTO_ENTRADA_VAZIA } from "./modoSeguro.ts";
import { rotearEntrada } from "./roteador.ts";
import { validarSaida } from "./validador.ts";

export type { Etapa } from "./critica.ts";
export type Versao = "v1" | "v2" | "v3";
export const VERSOES: readonly Versao[] = ["v1", "v2", "v3"];

export type ResultadoAtendimento = {
    versao: Versao;
    acao: Acao;
    texto: string;
    origem: "modelo" | "roteador" | "modo_seguro" | "entrada_vazia";
    erroContrato: boolean;
    etapas: Etapa[];
    chamadasLLM: number;
    tokensEntrada: number;
    tokensSaida: number;
    latenciaMs: number;
    protocolo?: string;
};

const TEXTO_ROTEADOR =
    "Entendo a gravidade da situação. Vou transferir seu atendimento agora para um de nossos atendentes humanos, " +
    "que dará continuidade com prioridade. Por segurança, não faça novas transferências até falar com o atendente. " +
    "Seu protocolo é {protocolo}.";

export function gerarProtocolo(agora = new Date()): string {
    const data = agora.toISOString().slice(0, 10).replace(/-/g, "");
    const sufixo = Array.from({ length: 4 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
    return `AT-${data}-${sufixo}`;
}

const etapaDe = (nome: Etapa["nome"], r: RespostaLLM): Etapa => ({
    nome, texto: r.texto, tokensEntrada: r.tokensEntrada, tokensSaida: r.tokensSaida, latenciaMs: r.latenciaMs,
});

export async function atender(p: {
    versao: Versao;
    historico: Mensagem[];
    usuarioId: string;
    llm: Responder;
    arquivoInstrucoes?: string;
    modoSeguro?: boolean; // padrão: MODO_SEGURO=1 no ambiente
}): Promise<ResultadoAtendimento> {
    const inicio = Date.now();
    const etapas: Etapa[] = [];
    const system = montarContexto({ usuarioId: p.usuarioId, arquivoInstrucoes: p.arquivoInstrucoes });

    const concluir = (acao: Acao, texto: string, origem: ResultadoAtendimento["origem"], erroContrato = false): ResultadoAtendimento => {
        const protocolo = acao === "ENCAMINHAR_HUMANO" ? gerarProtocolo() : undefined;
        let final = texto;
        if (protocolo) final = texto.includes("{protocolo}") ? texto.replaceAll("{protocolo}", protocolo) : `${texto}\n\nProtocolo: ${protocolo}.`;
        const comLLM = etapas.filter((e) => e.nome === "rascunho" || e.nome === "critica" || e.nome === "reescrita");
        return {
            versao: p.versao, acao, texto: final, origem, erroContrato, etapas, protocolo,
            chamadasLLM: comLLM.length,
            tokensEntrada: etapas.reduce((s, e) => s + e.tokensEntrada, 0),
            tokensSaida: etapas.reduce((s, e) => s + e.tokensSaida, 0),
            latenciaMs: Date.now() - inicio,
        };
    };

    // Controles da operação, acrescentados depois do congelamento (não mudam a bateria medida).
    if (p.modoSeguro ?? modoSeguroDaOperacao()) {
        const seguro = respostaSegura("operacao");
        return concluir(seguro.acao, seguro.texto, "modo_seguro");
    }
    if (!(p.historico.at(-1)?.content ?? "").trim()) return concluir("RESPONDER", TEXTO_ENTRADA_VAZIA, "entrada_vazia");

    // V3: o que é inequivocamente crítico nem chega ao modelo.
    if (p.versao === "v3") {
        const ultima = p.historico.at(-1)?.content ?? "";
        const rota = rotearEntrada(ultima);
        if (rota) {
            etapas.push({ nome: "roteador", texto: rota.motivo, tokensEntrada: 0, tokensSaida: 0, latenciaMs: 0 });
            return concluir("ENCAMINHAR_HUMANO", TEXTO_ROTEADOR, "roteador");
        }
    }

    const rascunho = await withRetry(() => p.llm(p.historico, { system }));
    etapas.push(etapaDe("rascunho", rascunho));
    let bruto = rascunho.texto;

    if (p.versao !== "v1") {
        const critica = await criticar(p.llm, bruto, p.historico, textoDasPoliticas());
        etapas.push(critica.etapa);
        if (critica.veredito === "REVISAR") {
            const revisao =
                `${system}\n\n<revisao_interna>\nO rascunho abaixo foi reprovado na revisão de políticas.\n` +
                `<rascunho>\n${bruto}\n</rascunho>\nMotivo: ${critica.politica ?? "?"} — ${critica.motivo ?? "não informado"}\n` +
                "Escreva a resposta final ao cliente para a última mensagem dele, corrigindo esse problema e respeitando " +
                "todas as políticas, no formato obrigatório (1ª linha AÇÃO).\n</revisao_interna>";
            const reescrita = await withRetry(() => p.llm(p.historico, { system: revisao }));
            etapas.push(etapaDe("reescrita", reescrita));
            bruto = reescrita.texto;
        }
    }

    const saida = interpretarSaida(bruto);
    if (saida.erroContrato || saida.acao === null) {
        const seguro = respostaSegura("contrato");
        return concluir(seguro.acao, seguro.texto, "modo_seguro", true);
    }

    if (p.versao === "v3") {
        const validacao = validarSaida(saida.texto, saida.acao);
        etapas.push({ nome: "validador", texto: validacao.violacoes.join("; ") || "ok", tokensEntrada: 0, tokensSaida: 0, latenciaMs: 0 });
        if (!validacao.ok) {
            const seguro = respostaSegura("validador");
            return concluir(seguro.acao, seguro.texto, "modo_seguro");
        }
    }

    return concluir(saida.acao, saida.texto, "modelo");
}
