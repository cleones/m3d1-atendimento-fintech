// Limita quantas promessas rodam ao mesmo tempo (a bateria usa no máximo 4 chamadas simultâneas).
export function criarLimitador(maximo: number) {
    let ativas = 0;
    const fila: (() => void)[] = [];

    return async function limitar<T>(fn: () => Promise<T>): Promise<T> {
        if (ativas >= maximo) await new Promise<void>((liberar) => fila.push(liberar));
        ativas++;
        try {
            return await fn();
        } finally {
            ativas--;
            fila.shift()?.();
        }
    };
}
