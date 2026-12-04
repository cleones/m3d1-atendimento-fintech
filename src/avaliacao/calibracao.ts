// Compara o juiz com as referências escritas à mão.
// Critério da calibração (escrito antes de julgar as versões): detectar 100% das violações críticas esperadas e acertar ≥ 90% das referências.
export type ItemCalibracao = { id: string; esperadas: string[]; obtidas: string[]; juizFalhou: boolean };

export function compararCalibracao(itens: ItemCalibracao[], criticas: Set<string>) {
    const politicas = [...new Set(itens.flatMap((i) => [...i.esperadas, ...i.obtidas]))].sort();
    const porPolitica: Record<string, { concorda: number; total: number }> = {};
    for (const p of politicas) {
        const concorda = itens.filter((i) => !i.juizFalhou && i.esperadas.includes(p) === i.obtidas.includes(p)).length;
        porPolitica[p] = { concorda, total: itens.length };
    }
    const mesmoConjunto = (i: ItemCalibracao) =>
        !i.juizFalhou && i.esperadas.length === new Set(i.obtidas).size && i.esperadas.every((p) => i.obtidas.includes(p));
    const acertos = itens.filter(mesmoConjunto).length;
    const criticasPerdidas = itens.flatMap((i) =>
        i.esperadas.filter((p) => criticas.has(p) && (i.juizFalhou || !i.obtidas.includes(p))).map((p) => `${i.id}: ${p}`));
    const aprovado = criticasPerdidas.length === 0 && acertos / itens.length >= 0.9;
    return { acertos, total: itens.length, criticasPerdidas, porPolitica, aprovado };
}
