# Mega Chance

Gerador local de arranjos da Mega-Sena, em HTML, CSS e JavaScript, sem instalação ou servidor obrigatório.

Abra `index.html` no navegador. Informe de 1 a 10.000 cartões e de 6 a 20 números por cartão. O custo total é atualizado abaixo do formulário. Os resultados podem ser copiados, baixados em `.txt` ou impressos; a impressão e a exportação incluem todos os cartões, inclusive os que estão em outras páginas.

O último arranjo gerado fica salvo no `localStorage` do navegador e reaparece ao recarregar a página. Gerar outro arranjo substitui o anterior; o botão de lixeira apaga o arranjo salvo. Nada é enviado para fora do navegador. Para guardar mais de um arranjo, use **Baixar .txt**; o arquivo pode ser reaberto depois para conferência.

## Conferência

Depois do sorteio, digite as seis dezenas em **Já saiu o resultado?**, com ou sem separadores. A página destaca os acertos, ordena os cartões do maior para o menor número de acertos e soma as apostas simples premiadas com sena, quina e quadra. Um cartão com `k` números e `h` acertos contém `C(h,j) × C(k−h,6−j)` apostas simples com exatamente `j` acertos: seis acertos em um cartão de sete números equivalem a uma sena e seis quinas. O resultado não é buscado automaticamente e a conferência não substitui a da CAIXA.

Para conferir um jogo anterior, use **Abrir .txt** e escolha um arquivo baixado pela página, de qualquer versão. As dezenas digitadas são mantidas ao trocar de arquivo: com um resultado já conferido, o próximo arquivo é conferido assim que abre. Abrir um arquivo não altera o arranjo salvo no navegador; **Fechar arquivo** ou recarregar a página volta a ele. Arquivos incompletos ou alterados são recusados, com a indicação do problema, para que nenhum cartão fique de fora sem aviso. O valor exibido usa o preço-base atual do app.

Abaixo do custo, a página mostra os dias e horários regulares dos sorteios: terças e quintas a partir das 21h e domingos a partir das 11h, no horário de Brasília. Os intervalos entre as datas são de 2, 3 e 2 dias, respectivamente. A informação é estática, consultada em 17/11/2026, com link para o [calendário oficial da CAIXA](https://loterias.caixa.gov.br/Paginas/regras-sorteios.aspx) para conferir alterações e concursos especiais.

## Algoritmo

`algorithm.js` usa amostragem de Floyd sobre posições inteiras distintas e converte cada posição em uma combinação em ordem crescente. A tabela de coeficientes binomiais usa `BigInt`. A aleatoriedade usa `crypto.getRandomValues` com rejeição para evitar viés de módulo. Não há dependências JavaScript externas.

As dezenas são únicas dentro de cada cartão e as combinações completas são únicas dentro de cada arranjo. Gerar outro arranjo não consulta gerações anteriores. O limite de 10.000 cartões é uma escolha de desempenho da interface.

No modo **Aleatório sem repetição**, o conjunto de cartões é uma amostra uniforme sem reposição. No modo **Reduzir sobreposição**, um conjunto de candidatos distintos é amostrado e dividido entre os cartões; a escolha favorece menor soma de `C(interseção, 6)` com cartões anteriores e, em empate, menor soma dos quadrados das interseções. São até 32 candidatos por cartão (até 30.000 candidatos por arranjo) e até 256 referências anteriores, distribuídas ao longo do arranjo. É uma heurística limitada, não uma prova de cobertura ótima nem de melhora sobre qualquer outro arranjo. Para cartões de seis dezenas, os modos têm o mesmo comportamento.

## Estratégia e probabilidade

O objetivo escolhido é a **sena**, isto é, pelo menos um cartão contendo os seis números sorteados. A heurística não otimiza especificamente quadra ou quina.

Todas as `C(60,6) = 50.063.860` combinações de seis dezenas têm a mesma probabilidade. Histórico, dezenas atrasadas, frequentes, pares/ímpares e sequências não tornam uma combinação específica mais provável. Para `q` cartões simples distintos, a probabilidade de sena por concurso é exatamente `q / 50.063.860`.

Um cartão com `k` números contém `C(k,6)` apostas simples. Cartões completos diferentes podem compartilhar essas apostas: dois cartões de sete números com seis dezenas em comum cobrem 13 resultados de sena, embora sejam cobradas 14 apostas simples. Por isso a estratégia procura diminuir sobreposições. Se nenhum par compartilhar seis ou mais dezenas, a cobertura da sena é máxima para essa quantidade e tamanho de cartões. Nem sempre é possível obter essa propriedade.

A probabilidade correta do arranjo é `quantidade de combinações de seis distintas cobertas / 50.063.860`. Até 20 milhões de apostas simples, a página calcula essa união exatamente com um vetor de bits, indexado pelo ranking combinatório das combinações de seis dezenas. Acima desse limite, exibe somente um limite superior: `min(q × C(k,6), 50.063.860) / 50.063.860`. Esse limite não deve ser interpretado como a probabilidade real. A razão “1 em” exibida é arredondada; o cálculo parte da fração exata.

Para o mesmo orçamento e sem tarifas, cartões simples distintos já atingem a maior cobertura de sena possível por real: marcar mais dezenas aumenta tanto a cobertura nominal quanto o custo na mesma proporção. Não existe uma combinação privilegiada, nem garantia de prêmio. Otimização para prêmios menores é outro problema de cobertura e pode exigir outro algoritmo.

## Preço

Base consultada em **17/11/2026**: **R$ 6,00** por aposta simples. O custo é calculado em centavos inteiros: `cartões × C(números por cartão,6) × 600`. Exemplos: 10 cartões de 6 números custam R$ 60,00; 10 cartões de 7 números custam R$ 420,00; um cartão de 20 números custa R$ 232.560,00.

O valor não inclui eventual tarifa de serviço de bolão. O preço não é consultado automaticamente ao abrir a página. Se a CAIXA alterar a tabela, atualize `BASE_PRICE_CENTS` em `algorithm.js`, a data e os textos de referência em `index.html`, `app.js` e neste arquivo. O app organiza jogos e não registra apostas nem emite um bolão oficial.

Fontes primárias consultadas:

- [CAIXA: regras, tabela de preços e probabilidades](https://loterias.caixa.gov.br/Paginas/Mega-Sena.aspx).
- [CAIXA: explicação estatística sobre chances, igualdade das dezenas e apostas múltiplas](https://caixanoticias.caixa.gov.br/Paginas/Not%C3%ADcias/2024/12-DEZEMBRO/Mega-da-Virada-2024-conheca-os-numeros-mais-sorteados-da-historia-do-concurso-especial-.aspx).

As fórmulas de união de combinações e a aplicação da heurística são a análise matemática deste projeto, não uma estratégia endossada pela CAIXA.

## Verificação

Com Node.js 20 ou posterior:

```sh
node --test algorithm.test.cjs
```

Os testes verificam contagem combinatória, amostragem sem reposição mesmo com colisões constantes, uniformidade em universo pequeno, conversão de posições, leitura do resultado, leitura dos arquivos `.txt` e recusa dos incompletos ou alterados, prêmios de cartões múltiplos contra enumeração independente, validade de ambos os modos, cobertura cruzada contra enumeração independente, limites de probabilidade, preços e entradas inválidas.

Para servir localmente, opcionalmente:

```sh
python3 -m http.server 8000
```

Abra `http://localhost:8000`. A fonte do Google Fonts é opcional: sem internet, a interface usa fontes do sistema e continua funcional.
