(function (root) {
  "use strict";

  const MAX_CARDS = 10000;
  const MAX_COVERAGE_WORK = 20000000;
  const BASE_PRICE_CENTS = 600;
  const choose = Array.from({ length: 61 }, () => Array(61).fill(0n));
  for (let n = 0; n <= 60; n += 1) {
    choose[n][0] = 1n;
    for (let k = 1; k <= n; k += 1) {
      choose[n][k] = k === n ? 1n : choose[n - 1][k - 1] + choose[n - 1][k];
    }
  }
  const smallChoose = choose.map((row) => row.slice(0, 7).map(Number));
  const TOTAL_OUTCOMES = Number(choose[60][6]);

  function combinationCount(n, k) {
    if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0 || n > 60 || k < 0 || k > n) {
      throw new RangeError("Combinação fora do intervalo permitido.");
    }
    return choose[n][k];
  }

  function randomBelow(limit) {
    if (typeof limit !== "bigint" || limit < 1n) throw new RangeError("O limite deve ser positivo.");
    if (limit === 1n) return 0n;
    const bits = (limit - 1n).toString(2).length;
    const bytes = new Uint8Array(Math.ceil(bits / 8));
    const mask = 255 >>> (bytes.length * 8 - bits);
    let value;
    do {
      root.crypto.getRandomValues(bytes);
      bytes[0] &= mask;
      value = 0n;
      for (const byte of bytes) value = (value << 8n) | BigInt(byte);
    } while (value >= limit);
    return value;
  }

  function sampleUniqueRanks(population, count, random = randomBelow) {
    if (typeof population !== "bigint" || population < 1n || !Number.isSafeInteger(count) || count < 0 || BigInt(count) > population) {
      throw new RangeError("Quantidade maior que o total de combinações disponíveis.");
    }
    const selected = new Set();
    for (let j = population - BigInt(count); j < population; j += 1n) {
      const candidate = random(j + 1n);
      if (typeof candidate !== "bigint" || candidate < 0n || candidate > j) {
        throw new RangeError("A fonte aleatória retornou uma posição inválida.");
      }
      selected.add(selected.has(candidate) ? j : candidate);
    }
    const ranks = [...selected];
    for (let i = ranks.length - 1; i > 0; i -= 1) {
      const j = Number(random(BigInt(i + 1)));
      [ranks[i], ranks[j]] = [ranks[j], ranks[i]];
    }
    return ranks;
  }

  function unrankCombination(n, k, rank) {
    const total = combinationCount(n, k);
    if (typeof rank !== "bigint" || rank < 0n || rank >= total) throw new RangeError("Posição de combinação inválida.");
    const numbers = [];
    let next = 1;
    for (let remaining = k; remaining > 0; remaining -= 1) {
      for (let value = next; value <= n - remaining + 1; value += 1) {
        const block = choose[n - value][remaining - 1];
        if (rank < block) {
          numbers.push(value);
          next = value + 1;
          break;
        }
        rank -= block;
      }
    }
    return numbers;
  }

  function masksFor(numbers) {
    let low = 0;
    let high = 0;
    for (const value of numbers) {
      if (value <= 32) low |= 1 << (value - 1);
      else high |= 1 << (value - 33);
    }
    return [low, high];
  }

  function popcount(value) {
    value -= (value >>> 1) & 0x55555555;
    value = (value & 0x33333333) + ((value >>> 2) & 0x33333333);
    return (((value + (value >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }

  function generateCards(count, numbersPerCard, strategy = "coverage") {
    if (!Number.isInteger(count) || count < 1 || count > MAX_CARDS) {
      throw new RangeError("Informe de 1 a 10.000 cartões, usando um número inteiro.");
    }
    if (!Number.isInteger(numbersPerCard) || numbersPerCard < 6 || numbersPerCard > 20) {
      throw new RangeError("Escolha de 6 a 20 números por cartão.");
    }
    if (!["coverage", "random"].includes(strategy)) throw new RangeError("Estratégia inválida.");
    const candidatesPerCard = strategy === "coverage" && numbersPerCard > 6
      ? Math.max(2, Math.min(32, Math.floor(30000 / count))) : 1;
    const ranks = sampleUniqueRanks(choose[60][numbersPerCard], count * candidatesPerCard);
    const cards = [];
    const masks = [];
    for (let i = 0; i < count; i += 1) {
      let best;
      let bestMasks;
      let bestOverlap = Infinity;
      let bestSpread = Infinity;
      const references = candidatesPerCard === 1 ? 0 : Math.min(cards.length, 256);
      for (let attempt = 0; attempt < candidatesPerCard; attempt += 1) {
        const candidate = unrankCombination(60, numbersPerCard, ranks[i * candidatesPerCard + attempt]);
        const candidateMasks = masksFor(candidate);
        let overlap = 0;
        let spread = 0;
        for (let r = 0; r < references; r += 1) {
          const index = references < 2 ? 0 : Math.floor(r * (cards.length - 1) / (references - 1));
          const common = popcount(candidateMasks[0] & masks[index][0]) + popcount(candidateMasks[1] & masks[index][1]);
          overlap += smallChoose[common][6];
          spread += common * common;
        }
        if (overlap < bestOverlap || (overlap === bestOverlap && spread < bestSpread)) {
          best = candidate;
          bestMasks = candidateMasks;
          bestOverlap = overlap;
          bestSpread = spread;
        }
      }
      cards.push(best);
      masks.push(bestMasks);
    }
    return cards;
  }

  function analyzeCoverage(cards) {
    if (!Array.isArray(cards) || cards.length === 0) throw new RangeError("Nenhum cartão para analisar.");
    const size = cards[0].length;
    const keys = new Set();
    for (const card of cards) {
      if (!Array.isArray(card) || card.length !== size || size < 6 || size > 20 || card.some((value, index) => !Number.isInteger(value) || value < 1 || value > 60 || (index > 0 && card[index - 1] >= value))) {
        throw new RangeError("Cartão inválido: os números devem ser únicos e estar em ordem crescente.");
      }
      keys.add(card.join(","));
    }
    const simpleBets = cards.length * smallChoose[size][6];
    if (size === 6) {
      return { exact: true, unique: keys.size, simpleBets, repeated: simpleBets - keys.size, totalOutcomes: TOTAL_OUTCOMES };
    }
    if (simpleBets > MAX_COVERAGE_WORK) {
      return { exact: false, upperBound: Math.min(simpleBets, TOTAL_OUTCOMES), simpleBets, totalOutcomes: TOTAL_OUTCOMES };
    }
    const seen = new Uint8Array(Math.ceil(TOTAL_OUTCOMES / 8));
    let unique = 0;
    for (const card of cards) {
      const terms = card.map((value) => smallChoose[value - 1]);
      for (let a = 0; a < size - 5; a += 1)
        for (let b = a + 1; b < size - 4; b += 1)
          for (let c = b + 1; c < size - 3; c += 1)
            for (let d = c + 1; d < size - 2; d += 1)
              for (let e = d + 1; e < size - 1; e += 1)
                for (let f = e + 1; f < size; f += 1) {
                  const rank = terms[a][1] + terms[b][2] + terms[c][3] + terms[d][4] + terms[e][5] + terms[f][6];
                  const byte = rank >>> 3;
                  const bit = 1 << (rank & 7);
                  if ((seen[byte] & bit) === 0) {
                    seen[byte] |= bit;
                    unique += 1;
                  }
                }
    }
    return { exact: true, unique, simpleBets, repeated: simpleBets - unique, totalOutcomes: TOTAL_OUTCOMES };
  }

  function arrangementCost(count, numbersPerCard) {
    if (!Number.isInteger(count) || count < 1 || count > MAX_CARDS || !Number.isInteger(numbersPerCard) || numbersPerCard < 6 || numbersPerCard > 20) {
      throw new RangeError("Informe uma quantidade válida de cartões e números.");
    }
    const simpleBetsPerCard = smallChoose[numbersPerCard][6];
    const cardCostCents = simpleBetsPerCard * BASE_PRICE_CENTS;
    return { simpleBetsPerCard, cardCostCents, totalCents: cardCostCents * count };
  }

  function parseDraw(text) {
    if (typeof text !== "string" || /[^\d\s,;.|–—-]/.test(text)) {
      throw new RangeError("Use apenas números para informar as dezenas sorteadas.");
    }
    const groups = text.match(/\d+/g) ?? [];
    // Teclados numéricos de celular podem não ter espaço: aceita 12 dígitos seguidos.
    const tokens = groups.length === 1 && groups[0].length === 12 ? groups[0].match(/\d{2}/g) : groups;
    const numbers = tokens.map(Number);
    if (numbers.length !== 6) throw new RangeError("Informe exatamente seis dezenas sorteadas.");
    if (numbers.some((value) => value < 1 || value > 60)) throw new RangeError("As dezenas sorteadas devem estar entre 01 e 60.");
    if (new Set(numbers).size !== 6) throw new RangeError("Há dezenas repetidas no resultado informado.");
    return numbers.sort((a, b) => a - b);
  }

  // Um cartão múltiplo pode ter várias apostas simples premiadas ao mesmo tempo.
  function prizesFor(numbersPerCard, hits) {
    if (!Number.isInteger(numbersPerCard) || numbersPerCard < 6 || numbersPerCard > 20 || !Number.isInteger(hits) || hits < 0 || hits > 6) {
      throw new RangeError("Quantidade de acertos inválida.");
    }
    const misses = numbersPerCard - hits;
    const winning = (matches) => smallChoose[hits][matches] * smallChoose[misses][6 - matches];
    return { sena: winning(6), quina: winning(5), quadra: winning(4) };
  }

  function checkCards(cards, draw) {
    if (!Array.isArray(cards) || cards.length === 0) throw new RangeError("Nenhum cartão para conferir.");
    if (!Array.isArray(draw) || new Set(draw).size !== 6 || draw.length !== 6 || draw.some((value) => !Number.isInteger(value) || value < 1 || value > 60)) {
      throw new RangeError("Resultado inválido.");
    }
    const drawn = masksFor(draw);
    const result = { hits: [], best: 0, winners: 0, sena: 0, quina: 0, quadra: 0 };
    for (const card of cards) {
      const masks = masksFor(card);
      const hits = popcount(masks[0] & drawn[0]) + popcount(masks[1] & drawn[1]);
      const prizes = prizesFor(card.length, hits);
      result.hits.push(hits);
      result.best = Math.max(result.best, hits);
      if (hits >= 4) result.winners += 1;
      for (const tier of ["sena", "quina", "quadra"]) result[tier] += prizes[tier];
    }
    return result;
  }

  // Lê de volta o .txt exportado pela página. Arquivo incompleto ou alterado é recusado:
  // um cartão ignorado em silêncio pareceria não premiado.
  function parseArrangement(text) {
    const source = typeof text === "string" ? text : "";
    const header = source.match(/^Cartões: ([\d.]+) \| Números por cartão: (\d+)\s*$/m);
    const generated = source.match(/^Gerado em: (\d{2})\/(\d{2})\/(\d{4})\D+(\d{2}):(\d{2}):(\d{2})/m);
    const strategy = source.match(/^Estratégia: (.+?)(?: \(heurística\))?\s*$/m);
    if (!header || !generated || !strategy) throw new RangeError("Este arquivo não é um arranjo baixado pelo Mega Chance.");
    const count = Number(header[1].replaceAll(".", ""));
    const size = Number(header[2]);
    if (count < 1 || count > MAX_CARDS || size < 6 || size > 20) throw new RangeError("A quantidade de cartões ou de números do arquivo é inválida.");
    const cards = source.split(/\r?\n/).filter((line) => line.startsWith("Cartão ")).map((line, index) => {
      const match = line.match(/^Cartão (\d+): (\d{2}(?: - \d{2})*)\s*$/);
      const card = match ? match[2].split(" - ").map(Number) : [];
      const valid = match && Number(match[1]) === index + 1 && card.length === size
        && card.every((value, i) => value >= 1 && value <= 60 && (i === 0 || card[i - 1] < value));
      if (!valid) throw new RangeError(`O cartão ${String(index + 1).padStart(3, "0")} está faltando ou foi alterado no arquivo.`);
      return card;
    });
    if (cards.length !== count) throw new RangeError(`Arquivo incompleto: ele informa ${count} cartões, mas contém ${cards.length}.`);
    if (new Set(cards.map(String)).size !== count) throw new RangeError("Há cartões repetidos no arquivo.");
    const [day, month, year, hour, minute, second] = generated.slice(1).map(Number);
    return { cards, size, strategy: strategy[1], date: new Date(year, month - 1, day, hour, minute, second) };
  }

  const api = Object.freeze({ MAX_CARDS, MAX_COVERAGE_WORK, BASE_PRICE_CENTS, TOTAL_OUTCOMES, combinationCount, randomBelow, sampleUniqueRanks, unrankCombination, generateCards, analyzeCoverage, arrangementCost, parseDraw, prizesFor, checkCards, parseArrangement });
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MegaChance = api;
})(globalThis);
