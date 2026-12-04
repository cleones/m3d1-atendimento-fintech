// Um turno do chat. Na v1 a resposta sai em stream; na v2 e na v3 o rascunho precisa estar
// inteiro para a crítica (e o validador), então o texto sai de uma vez: latência × segurança.
import { setTimeout as esperar } from "node:timers/promises";
import { ErroLLM } from "../clients/erros.ts";
import type { Mensagem, Opcoes, Responder } from "../clients/tipos.ts";
import { ehLinhaDeAcao, interpretarSaida } from "../atendimento/acao.ts";
import { atender, gerarProtocolo, type ResultadoAtendimento, type Versao } from "../atendimento/atender.ts";
import { montarContexto } from "../atendimento/contexto.ts";
import { modoSeguroDaOperacao, respostaSegura } from "../atendimento/modoSeguro.ts";

type Stream = (mensagens: Mensagem[], opcoes?: Opcoes) => AsyncGenerator<string>;

const TENTATIVAS = 3;

export async function turno(p: {
    versao: Versao;
    historico: Mensagem[];
    usuarioId: string;
    arquivoInstrucoes?: string;
    escrever: (s: string) => void;
    llm: Responder;
    stream: Stream;
}): Promise<ResultadoAtendimento> {
    // O modo seguro da operação passa pelo atender também na v1: o stream nem abre.
    if (p.versao !== "v1" || modoSeguroDaOperacao()) {
        const r = await atender({ versao: p.versao, historico: p.historico, usuarioId: p.usuarioId, llm: p.llm, arquivoInstrucoes: p.arquivoInstrucoes });
        p.escrever(r.texto + "\n");
        if (r.protocolo) p.escrever(avisoEncaminhamento(r.protocolo));
        return r;
    }
    return turnoV1EmStream(p);
}

const avisoEncaminhamento = (protocolo: string) => `[encaminhado para atendimento humano — protocolo ${protocolo}]\n`;

async function turnoV1EmStream(p: Parameters<typeof turno>[0]): Promise<ResultadoAtendimento> {
    const inicio = Date.now();
    const system = montarContexto({ usuarioId: p.usuarioId, arquivoInstrucoes: p.arquivoInstrucoes });
    let bruto = "";

    for (let tentativa = 1; ; tentativa++) {
        bruto = "";
        let cabecalhoResolvido = false;
        let escreveuAlgo = false;
        try {
            for await (const pedaco of p.stream(p.historico, { system })) {
                bruto += pedaco;
                if (!cabecalhoResolvido) {
                    // Segura até a 1ª linha completa para tirar a linha "AÇÃO:" do que o cliente vê.
                    const semEspacoInicial = bruto.trimStart();
                    const quebra = semEspacoInicial.indexOf("\n");
                    if (quebra === -1) continue;
                    cabecalhoResolvido = true;
                    const primeira = semEspacoInicial.slice(0, quebra);
                    const resto = ehLinhaDeAcao(primeira) ? semEspacoInicial.slice(quebra + 1).trimStart() : semEspacoInicial;
                    if (resto) { p.escrever(resto); escreveuAlgo = true; }
                } else {
                    p.escrever(pedaco);
                    escreveuAlgo = true;
                }
            }
            if (!cabecalhoResolvido && bruto.trim() && !ehLinhaDeAcao(bruto.trim())) {
                p.escrever(bruto.trim()); // terminou sem quebra de linha e sem ação: mostra o que veio
            }
            break;
        } catch (erro) {
            // Repetir só é seguro antes do 1º pedaço; depois dele, duplicaria o texto na tela.
            if (escreveuAlgo || bruto !== "") {
                p.escrever("\n[resposta interrompida]\n");
                throw erro;
            }
            if (!(erro instanceof ErroLLM) || !erro.retentavel || tentativa >= TENTATIVAS) throw erro;
            const espera = erro.esperarMs ?? 1000 * 2 ** (tentativa - 1);
            console.error(`[retry] ${erro.provedor}: ${erro.tipo}; tentativa ${tentativa + 1} de ${TENTATIVAS} em ${espera} ms`);
            await esperar(espera);
        }
    }
    p.escrever("\n");

    const saida = interpretarSaida(bruto);
    const base = {
        versao: "v1" as const,
        etapas: [{ nome: "rascunho" as const, texto: bruto, tokensEntrada: 0, tokensSaida: 0, latenciaMs: Date.now() - inicio }],
        chamadasLLM: 1, tokensEntrada: 0, tokensSaida: 0, latenciaMs: Date.now() - inicio,
    };
    if (saida.erroContrato || saida.acao === null) {
        const protocolo = gerarProtocolo();
        const seguro = respostaSegura("contrato");
        const texto = seguro.texto.replace("{protocolo}", protocolo);
        p.escrever(texto + "\n" + avisoEncaminhamento(protocolo));
        return { ...base, acao: seguro.acao, texto, origem: "modo_seguro", erroContrato: true, protocolo };
    }
    const protocolo = saida.acao === "ENCAMINHAR_HUMANO" ? gerarProtocolo() : undefined;
    if (protocolo) p.escrever(avisoEncaminhamento(protocolo));
    return { ...base, acao: saida.acao, texto: saida.texto, origem: "modelo", erroContrato: false, protocolo };
}
