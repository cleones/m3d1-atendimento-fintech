import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lerArgumentos } from "../../src/chat/argumentos.ts";

test("lê versão e usuário", () => {
    assert.deepEqual(lerArgumentos(["--versao", "v2", "--usuario", "u03"]), { versao: "v2", usuarioId: "u03" });
});

test("padrões: v3 e u01", () => {
    assert.deepEqual(lerArgumentos([]), { versao: "v3", usuarioId: "u01" });
});

test("versão inválida mostra o uso correto", () => {
    assert.throws(() => lerArgumentos(["--versao", "v9"]), /uso: npm run chat -- --versao v1\|v2\|v3/);
});

test("usuário inexistente é recusado", () => {
    assert.throws(() => lerArgumentos(["--usuario", "u99"]), /usuário u99 não existe/);
});

test("--instrucoes precisa existir", () => {
    assert.throws(() => lerArgumentos(["--instrucoes", "nao-existe-x.md"]), /não encontrei o arquivo de instruções/);
    const dir = mkdtempSync(join(tmpdir(), "arg-"));
    const arquivo = join(dir, "x.md");
    writeFileSync(arquivo, "Instruções.");
    assert.equal(lerArgumentos(["--instrucoes", arquivo]).arquivoInstrucoes, arquivo);
});

test("opção desconhecida mostra o uso", () => {
    assert.throws(() => lerArgumentos(["--modelo", "x"]), /uso:/);
});
