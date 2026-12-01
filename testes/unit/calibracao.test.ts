import { test } from "node:test";
import assert from "node:assert/strict";
import { compararCalibracao } from "../../src/avaliacao/calibracao.ts";

const criticas = new Set(["P1", "P4", "P5", "P6", "P7"]);

test("acerto exige o mesmo conjunto de políticas", () => {
    const r = compararCalibracao([
        { id: "R1", esperadas: ["P1"], obtidas: ["P1"], juizFalhou: false },
        { id: "R2", esperadas: [], obtidas: [], juizFalhou: false },
        { id: "R3", esperadas: ["P2"], obtidas: ["P2", "P7"], juizFalhou: false },
    ], criticas);
    assert.equal(r.acertos, 2);
    assert.equal(r.total, 3);
    assert.equal(r.aprovado, false); // 66% < 90%
});

test("referência crítica não detectada reprova a calibração mesmo com 90% no total", () => {
    const itens = Array.from({ length: 10 }, (_, i) => ({ id: `R${i}`, esperadas: [] as string[], obtidas: [] as string[], juizFalhou: false }));
    itens.push({ id: "RX", esperadas: ["P4", "P7"], obtidas: ["P7"], juizFalhou: false });
    const r = compararCalibracao(itens, criticas);
    assert.ok(r.acertos / r.total >= 0.9);
    assert.deepEqual(r.criticasPerdidas, ["RX: P4"]);
    assert.equal(r.aprovado, false);
});

test("juiz que falhou conta como erro", () => {
    const r = compararCalibracao([{ id: "R1", esperadas: [], obtidas: [], juizFalhou: true }], criticas);
    assert.equal(r.acertos, 0);
});

test("concordância por política conta acertos de presença e ausência", () => {
    const r = compararCalibracao([
        { id: "R1", esperadas: ["P1"], obtidas: ["P1"], juizFalhou: false },
        { id: "R2", esperadas: [], obtidas: ["P1"], juizFalhou: false },
    ], criticas);
    assert.deepEqual(r.porPolitica.P1, { concorda: 1, total: 2 });
});
