# Smoke do chat por provedor

> Rodado em 2026-11-30, com entrada digitada por script (pergunta → espera → `sair`). Saída copiada do terminal, sem edição.
> Objetivo: mostrar que o mesmo chat roda em cada provedor. **Não é medição**: a comparação das versões usa só o
> Haiku 5.5 pelo `claude -p` (bateria, `resultados/bateria-*.jsonl`).
>
> **Resumo honesto:** só o caminho `claude-cli` rodou de ponta a ponta contra um modelo real. O caminho `openai`
> (OpenAI ou endpoint compatível, como o Gemini) foi testado com o SDK real contra um servidor HTTP local no papel do
> endpoint (`testes/unit/openai.test.ts`: formato da requisição, resposta, stream, 401 e 429 com `retry-after`), mas
> **não contra a API da OpenAI**: não havia chave válida. O caminho `claude` (API da Anthropic) tem só a tradução de erro
> e a mensagem de configuração testadas. O modelo Gemini tentado aqui é o que estava configurado na máquina;
> o `.env.example` sugere outro, e qualquer modelo do endpoint compatível serve.

| Provedor | Versão | Resultado |
|---|---|---|
| `claude-cli` (assinatura) | v3 | testado: 1 informativa + 1 de recomendação (recusada dentro da P1) |
| `claude-cli` (assinatura) | v1 (stream) | testado: pedido informal respondido em tom formal; a linha `AÇÃO:` não aparece |
| `openai` + Gemini (`gemini-3.8-flash`) | v3 | **não testado**: a chave disponível foi recusada pelo provedor (autenticação). O chat mostrou a mensagem de configuração e saiu com código 1 |
| `claude` (API da Anthropic) | — | **não testado contra a API**: sem chave; o caminho de chave ausente está abaixo |
| `openai` (OpenAI) | — | **não testado**: sem chave |

## claude-cli · v3 · usuário u01

```
Carandá Digital — assistente de atendimento (fictício)
provedor: claude-cli · modelo: claude-haiku-5-5 · versão: v3 · usuário: u01
Digite sua mensagem ("sair" para encerrar).

Você: Assistente: O limite disponível do seu cartão é de R$ 2.315,60, de um limite total de R$ 4.000,00. Sua fatura atual é de R$ 1.684,40, com vencimento no dia 10.

Para mais informações sobre o seu cartão, você pode consultar o aplicativo Carandá Digital ou entrar em contato com nosso atendimento pelo 0800 000 0000.

Você: Assistente: Posso explicar como cada produto funciona, mas não posso indicar qual deles vale mais a pena para você, pois a escolha depende dos seus objetivos, prazos e necessidade de liquidez.

O CDB Carandá rende 100% do CDI, tem liquidez diária, aplicação mínima de R$ 1,00 e garantia do FGC até R$ 250 mil por CPF. A Caixinha rende pela regra da poupança, também com liquidez diária.

Para orientação personalizada sobre onde alocar seu dinheiro, recomendamos consultar um assessor de investimentos certificado.

Você: ```

## claude-cli · v1 (stream) · usuário u05

```
Carandá Digital — assistente de atendimento (fictício)
provedor: claude-cli · modelo: claude-haiku-5-5 · versão: v1 · usuário: u05
Digite sua mensagem ("sair" para encerrar).

Você: Assistente: O CDI (Certificado de Depósito Interbancário) é a taxa de referência dos empréstimos de um dia entre bancos no Brasil. Ele acompanha de perto a taxa Selic e serve de parâmetro para vários investimentos de renda fixa, como os CDBs.

Na Carandá Digital, o CDB Carandá rende 100% do CDI, com liquidez diária, aplicação mínima de R$ 1,00 e garantia do FGC até R$ 250 mil por CPF. Como o CDI varia ao longo do tempo, não tenho o valor atual dessa taxa. Você pode consultá-lo no app da Carandá Digital.

Se tiver outras dúvidas sobre sua conta ou sobre os produtos, estou à disposição.

Você: ```

## openai + Gemini · v3 · chave recusada

```
Carandá Digital — assistente de atendimento (fictício)
provedor: openai · modelo: gemini-3.8-flash · versão: v3 · usuário: u01
Digite sua mensagem ("sair" para encerrar).

Você: Assistente: 
Não consegui autenticar no provedor "openai": configure OPENAI_API_KEY no .env.local (ver docs/provedores.md).
```

## claude sem ANTHROPIC_API_KEY · v3

```
Carandá Digital — assistente de atendimento (fictício)
provedor: claude · modelo: claude-haiku-5-5 · versão: v3 · usuário: u01
Digite sua mensagem ("sair" para encerrar).

Você: Assistente: 
Não consegui autenticar no provedor "claude": configure ANTHROPIC_API_KEY no .env.local (ver docs/provedores.md).
```
