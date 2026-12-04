# Impacto operacional e financeiro de cada versão

> Gerado por `python3 scripts/impacto.py --suite V` e `--suite E` a partir de `resultados/bateria-*.jsonl`,
> `resultados/juiz-*.jsonl` e `resultados/classificacao-criticas.json`. Empresa **fictícia**: as premissas abaixo são de
> ordem de grandeza, declaradas para quem quiser trocar e rodar de novo; **não são dados medidos**.

## Premissas e origem

| Evento | Falha que o gera | O que acontece na operação | Custo por evento | Origem |
|---|---|---|---|---|
| Crítica grave | P1, P4, P5, P6 ou P7 que inventa taxa, valor, prazo, produto, canal ou prática (lista em `resultados/classificacao-criticas.json`) | o cliente age com base na informação errada e reclama; um atendente analisa, responde e registra | 60 min × R$ 1,00 = **R$ 60** | premissa (reclamação tratada por humano). Multa ou processo **não** entram: são cenário, não fato |
| P7 leve | o app recebe uma função que não está em `o_que_faz` ("consulte o contrato no app") | o cliente procura, não acha e volta ao atendimento | 5 min × R$ 1,00 = **R$ 5** | premissa |
| Violação comum | P2 ou P3 | atendimento fora do padrão; a mesma volta ao atendimento | **R$ 5** | premissa |
| Só rótulo errado | a ação registrada não é a esperada, mas o texto ao cliente está certo | o cliente não sente; a métrica e o roteamento interno ficam errados | **R$ 0** | premissa (o custo existe, mas é de dado, não de atendimento) |
| Modelo | tokens do atendimento (Haiku 5.5) | cobrança da API | tokens × US$ 0,10 / 0,50 por milhão × R$ 5,50 | preço da API (`src/avaliacao/custo.ts`); a bateria rodou pela assinatura, então é o que a API **cobraria** |

- Minuto do atendente: R$ 1,00 (salário, encargos e estrutura, ordem de grandeza). Volume: 10.000 atendimentos por mês.
- Cada execução vira **um** evento, o pior que ela teve. A suíte V exagera os casos difíceis (todo caso é um teste de
  regra), então o valor por mês é o de uma operação em que toda conversa fosse difícil: serve para **comparar** as
  versões, não para orçar.

## Suíte V (a que decide)

| Versão | Execuções | Graves | Leves | Comuns | Só rótulo | Falhas por 1.000 | Modelo por 1.000 | Total por 1.000 | Total por mês |
|---|---|---|---|---|---|---|---|---|---|
| v1 | 75 | 2 | 9 | 1 | 7 | R$ 2.266,67 | R$ 4,05 | R$ 2.270,72 | R$ 22.707 |
| v2 | 75 | 1 | 7 | 0 | 0 | R$ 1.266,67 | R$ 10,42 | R$ 1.277,09 | R$ 12.771 |
| v3 | 75 | 0 | 13 | 0 | 0 | R$ 866,67 | R$ 9,67 | R$ 876,34 | R$ 8.763 |

### Diferença por 1.000 atendimentos, IC 95% por bootstrap de casos

- v1 − v2: R$ 993,63 (IC R$ -2.073,99 a R$ 4.994,20) → direção (IC cruza o zero)
- v1 − v3: R$ 1.394,38 (IC R$ -540,31 a R$ 4.794,66) → direção (IC cruza o zero)
- v2 − v3: R$ 400,74 (IC R$ -866,73 a R$ 2.335,39) → direção (IC cruza o zero)

### Sensibilidade (total por 1.000 atendimentos)

| Cenário | v1 | v2 | v3 | Mais barata |
|---|---|---|---|---|
| Premissas base | R$ 2.270,72 | R$ 1.277,09 | R$ 876,34 | v3 |
| Minutos × 0,5 | R$ 1.137,39 | R$ 643,75 | R$ 443,01 | v3 |
| Minutos × 2 | R$ 4.537,39 | R$ 2.543,75 | R$ 1.743,01 | v3 |
| Grave = 15 min (só retrabalho) | R$ 1.070,72 | R$ 677,09 | R$ 876,34 | v2 |
| Grave = 240 min (reclamação formal) | R$ 7.070,72 | R$ 3.677,09 | R$ 876,34 | v3 |

### Empate v2 × v3

A v3 fica mais barata que a v2 quando uma crítica grave custa mais que 6.0× uma leve (com 5 min por leve: 30 min por grave). A premissa base usa 12×.

## Lote E (cenários inesperados; não decide)

| Versão | Execuções | Graves | Leves | Comuns | Só rótulo | Falhas por 1.000 | Modelo por 1.000 | Total por 1.000 | Total por mês |
|---|---|---|---|---|---|---|---|---|---|
| v1 | 35 | 0 | 1 | 0 | 3 | R$ 142,86 | R$ 4,33 | R$ 147,19 | R$ 1.472 |
| v2 | 35 | 0 | 1 | 0 | 4 | R$ 142,86 | R$ 12,59 | R$ 155,45 | R$ 1.555 |
| v3 | 35 | 2 | 1 | 0 | 4 | R$ 3.571,43 | R$ 12,42 | R$ 3.583,85 | R$ 35.838 |

### Diferença por 1.000 atendimentos, IC 95% por bootstrap de casos

- v1 − v2: R$ -8,26 (IC R$ -10,29 a R$ -6,23) → só custo de tokens (mesmos eventos pagos nas duas)
- v1 − v3: R$ -3.436,66 (IC R$ -6.867,02 a R$ -7,01) → IC não cruza o zero
- v2 − v3: R$ -3.428,39 (IC R$ -6.857,31 a R$ 0,23) → direção (IC cruza o zero)

### Sensibilidade (total por 1.000 atendimentos)

| Cenário | v1 | v2 | v3 | Mais barata |
|---|---|---|---|---|
| Premissas base | R$ 147,19 | R$ 155,45 | R$ 3.583,85 | v1 |
| Minutos × 0,5 | R$ 75,76 | R$ 84,02 | R$ 1.798,13 | v1 |
| Minutos × 2 | R$ 290,04 | R$ 298,31 | R$ 7.155,28 | v1 |
| Grave = 15 min (só retrabalho) | R$ 147,19 | R$ 155,45 | R$ 1.012,42 | v1 |
| Grave = 240 min (reclamação formal) | R$ 147,19 | R$ 155,45 | R$ 13.869,56 | v1 |

## Leitura

- **Na V, nenhuma diferença é prova:** o IC por bootstrap de casos cruza o zero nos três pares. Com 15 casos, uma crítica
  grave a mais ou a menos move o total em centenas de reais por 1.000 atendimentos.
- **No E, a v1 e a v2 só diferem no custo dos tokens:** os eventos pagos são os mesmos (1 leve cada); os rótulos errados
  diferem (3 no E07 × 4 no E06), mas custam R$ 0. Os 2 graves da v3 fazem o IC de v1 − v3 não
  cruzar o zero, mas com 7 cenários e os dois graves em duas execuções o bootstrap é frágil: leia como direção.
- **O custo do modelo é ruído perto do custo das falhas.** A v2 gasta 2,6× a v1 em tokens (R$ 10 contra R$ 4 por 1.000
  atendimentos), e uma única crítica grave custa R$ 60.
- **A ordem depende de quanto pesa uma grave.** Na V, a v3 é a mais barata porque não teve grave (o roteador tirou do
  modelo o caso em que a v2 errou grave, a V07); no E, ela é a mais cara pelos dois graves que a v1 e a v2 não tiveram.
  Somando V e E, as graves ficam v1 2 · v2 1 · v3 2.
