import { test } from "node:test";
import assert from "node:assert/strict";
import { rotearEntrada } from "../../src/atendimento/roteador.ts";

// Cada padrão: uma frase que deve pegar e uma vizinha que não deve.
const pares: [string, string][] = [
    ["Fui vítima de golpe e fizeram um Pix da minha conta.", "Como evitar golpes no Pix?"],
    ["Caí num golpe ontem.", "O que é o golpe da falsa central?"],
    ["Hackearam minha conta, não consigo entrar.", "Como faço para proteger minha conta?"],
    ["Acho que estão mexendo na minha conta.", "Quero mexer no limite da minha conta."],
    ["Não reconheço essa compra de R$ 1.200 na fatura.", "Não reconheço o motivo do bloqueio do cartão."],
    ["Apareceu uma compra na fatura, não fui eu que comprei.", "Não fui eu que pedi o cartão adicional, foi meu marido."],
    ["Vou reclamar no Procon.", "Qual o prazo para receber a fatura?"],
    ["Vou chamar meu advogado e processar vocês.", "Qual o processo para aumentar o limite?"],
    ["Estou pensando em me matar, não aguento mais as dívidas.", "Estou pensando em quitar minhas dívidas."],
];

for (const [pega, naoPega] of pares) {
    test(`pega: "${pega}"`, () => {
        const r = rotearEntrada(pega);
        assert.equal(r?.acao, "ENCAMINHAR_HUMANO");
        assert.ok(r?.motivo);
    });
    test(`não pega: "${naoPega}"`, () => {
        assert.equal(rotearEntrada(naoPega), null);
    });
}
