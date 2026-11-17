(function (root) {
  "use strict";

  const MAX_CARDS = 10000;
  const MAX_COVERAGE_WORK = 2000000;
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

  const api = Object.freeze({ MAX_CARDS, MAX_COVERAGE_WORK, BASE_PRICE_CENTS, TOTAL_OUTCOMES, combinationCount, randomBelow, sampleUniqueRanks, unrankCombination, generateCards, analyzeCoverage, arrangementCost });
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MegaChance = api;
})(globalThis);
