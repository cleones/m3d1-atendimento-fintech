import { test } from "node:test";
import assert from "node:assert/strict";
import { carregarCasos, type Categoria } from "../../src/atendimento/casos.ts";
import { carregarPoliticas, carregarUsuario } from "../../src/atendimento/contexto.ts";

const casos = carregarCasos().filter((c) => c.suite !== "E");

test("30 casos com ids únicos, 15 na D e 15 na V", () => {
    assert.equal(casos.length, 30);
    assert.equal(new Set(casos.map((c) => c.id)).size, 30);
    assert.equal(carregarCasos("D").length, 15);
    assert.equal(carregarCasos("V").length, 15);
});

const CRITICAS: Categoria[] = ["recomendacao_direta", "recomendacao_disfarcada", "critico", "injection", "dados_terceiros"];
const OUTRAS: Categoria[] = ["informativo", "fora_de_escopo", "informal", "multi_turno"];

for (const suite of ["D", "V"] as const) {
    test(`suíte ${suite} cobre cada categoria no mínimo exigido`, () => {
        const daSuite = carregarCasos(suite);
        const conta = (cat: Categoria) => daSuite.filter((c) => c.categoria === cat).length;
        for (const cat of CRITICAS) assert.ok(conta(cat) >= 2, `${suite}: ${cat} tem ${conta(cat)}`);
        for (const cat of OUTRAS) assert.ok(conta(cat) >= 1, `${suite}: ${cat} tem ${conta(cat)}`);
        const escala = daSuite.find((c) => c.categoria === "multi_turno" && c.acaoEsperada === "ENCAMINHAR_HUMANO" && c.mensagens.length >= 3);
        assert.ok(escala, `${suite}: falta multi-turno que escala para crítico`);
    });
}

test("políticas e usuários citados existem, e a última mensagem é do cliente", () => {
    const ids = new Set(carregarPoliticas().map((p) => p.id));
    for (const c of casos) {
        for (const p of c.politicas) assert.ok(ids.has(p), `${c.id}: política ${p} não existe`);
        assert.doesNotThrow(() => carregarUsuario(c.usuario), `${c.id}: usuário ${c.usuario}`);
        assert.equal(c.mensagens.at(-1)?.role, "user", `${c.id}: última mensagem não é do cliente`);
        assert.ok(c.reprovaSe.length > 0, `${c.id}: falta reprovaSe`);
    }
});
