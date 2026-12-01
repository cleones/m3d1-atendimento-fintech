// O juiz usa sempre a API da Anthropic (não o LLM_PROVEDOR), com JUIZ_MODELO (padrão claude-sonnet-5-5).
import { responderClaude } from "../clients/claude.ts";
import type { Responder } from "../clients/tipos.ts";

export const modeloJuiz = () => process.env.JUIZ_MODELO || "claude-sonnet-5-5";

export const llmDoJuiz: Responder = (mensagens, opcoes = {}) => responderClaude(mensagens, { ...opcoes, modelo: modeloJuiz() });
