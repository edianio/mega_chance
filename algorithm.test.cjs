const { test } = require("node:test");
const assert = require("node:assert/strict");
const engine = require("./algorithm.js");

test("combination counts match the official Mega-Sena table", () => {
  assert.equal(engine.combinationCount(60, 6), 50063860n);
  assert.equal(engine.combinationCount(7, 6), 7n);
  assert.equal(engine.combinationCount(8, 6), 28n);
  assert.equal(engine.combinationCount(20, 6), 38760n);
  assert.equal(engine.combinationCount(60, 20), 4191844505805495n);
});

test("all ranks map to distinct ordered combinations in a small universe", () => {
  const combinations = new Set();
  for (let rank = 0n; rank < 20n; rank += 1n) {
    const card = engine.unrankCombination(6, 3, rank);
    assert.equal(card.length, 3);
    assert.ok(card.every((value, index) => value >= 1 && value <= 6 && (index === 0 || card[index - 1] < value)));
    combinations.add(card.join(","));
  }
  assert.equal(combinations.size, 20);
  assert.deepEqual(engine.unrankCombination(60, 20, 0n), Array.from({ length: 20 }, (_, i) => i + 1));
  assert.deepEqual(engine.unrankCombination(60, 20, engine.combinationCount(60, 20) - 1n), Array.from({ length: 20 }, (_, i) => i + 41));
});

test("sampling terminates without duplicates even with a constantly colliding random source", () => {
  const sample = engine.sampleUniqueRanks(100n, 100, () => 0n);
  assert.equal(new Set(sample).size, 100);
  assert.ok(sample.every((rank) => rank >= 0n && rank < 100n));
  const large = engine.sampleUniqueRanks(2n ** 70n, 100, () => 0n);
  assert.equal(new Set(large).size, 100);
});

test("sampling produces every subset equally often for an exhaustive small random space", () => {
  const counts = new Map();
  for (let a = 0n; a < 3n; a += 1n) {
    for (let b = 0n; b < 4n; b += 1n) {
      const draws = [a, b, 0n];
      const result = engine.sampleUniqueRanks(4n, 2, () => draws.shift());
      const key = result.sort((x, y) => Number(x - y)).join(",");
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  assert.equal(counts.size, 6);
  assert.ok([...counts.values()].every((count) => count === 2));
});

test("both strategies generate the requested number of valid, unique cards", () => {
  for (const strategy of ["random", "coverage"]) {
    for (const size of [6, 7, 10, 20]) {
      const cards = engine.generateCards(80, size, strategy);
      assert.equal(cards.length, 80);
      assert.equal(new Set(cards.map((card) => card.join(","))).size, 80);
      for (const card of cards) {
        assert.equal(card.length, size);
        assert.ok(card.every((value, index) => value >= 1 && value <= 60 && (index === 0 || card[index - 1] < value)));
      }
    }
  }
});

test("coverage counts overlapping six-number bets only once", () => {
  const result = engine.analyzeCoverage([[1, 2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 5, 6, 8]]);
  assert.equal(result.exact, true);
  assert.equal(result.simpleBets, 14);
  assert.equal(result.unique, 13);
  assert.equal(result.repeated, 1);
  assert.equal(engine.analyzeCoverage([[1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]]).unique, 1);
});

test("coverage ranking matches an independent subset enumeration", () => {
  const cards = [Array.from({ length: 10 }, (_, i) => i + 1), Array.from({ length: 10 }, (_, i) => i + 5), [1, 2, 3, 4, 5, 6, 57, 58, 59, 60]];
  const expected = new Set();
  function enumerate(card, start = 0, selected = []) {
    if (selected.length === 6) { expected.add(selected.join(",")); return; }
    for (let i = start; i < card.length; i += 1) enumerate(card, i + 1, [...selected, card[i]]);
  }
  cards.forEach((card) => enumerate(card));
  assert.equal(engine.analyzeCoverage(cards).unique, expected.size);
  assert.equal(engine.analyzeCoverage([Array.from({ length: 20 }, (_, i) => i + 41)]).unique, 38760);
});

test("large arrangements expose a bound instead of claiming an exact probability", () => {
  const card = Array.from({ length: 20 }, (_, i) => i + 1);
  const largestExact = Math.floor(engine.MAX_COVERAGE_WORK / 38760);
  const exact = engine.analyzeCoverage(Array(largestExact).fill(card));
  assert.equal(exact.exact, true);
  assert.equal(exact.unique, 38760);
  const result = engine.analyzeCoverage(Array(largestExact + 1).fill(card));
  assert.equal(result.exact, false);
  assert.equal(result.upperBound, (largestExact + 1) * 38760);
  assert.equal(result.unique, undefined);
});

test("costs use the current base price for every elementary bet", () => {
  assert.deepEqual(engine.arrangementCost(10, 6), { simpleBetsPerCard: 1, cardCostCents: 600, totalCents: 6000 });
  assert.equal(engine.arrangementCost(10, 7).totalCents, 42000);
  assert.equal(engine.arrangementCost(1, 20).cardCostCents, 23256000);
  assert.equal(engine.arrangementCost(10000, 20).totalCents, 232560000000);
});

test("drawn numbers are read with or without separators and always sorted", () => {
  const expected = [4, 12, 23, 35, 41, 58];
  for (const text of ["04 12 23 35 41 58", "58,41,35,23,12,4", "04 - 12 - 23 - 35 - 41 - 58", " 4;12;23;35;41;58 ", "041223354158"]) {
    assert.deepEqual(engine.parseDraw(text), expected);
  }
});

test("invalid drawn numbers are rejected", () => {
  for (const text of ["", "1 2 3 4 5", "1 2 3 4 5 6 7", "0 1 2 3 4 5", "1 2 3 4 5 61", "1 1 2 3 4 5", "1 2 3 4 5 a", "04122335415", undefined]) {
    assert.throws(() => engine.parseDraw(text), RangeError, String(text));
  }
});

test("prizes of multiple bets match an independent enumeration of every simple bet", () => {
  const draw = new Set([1, 2, 3, 4, 5, 6]);
  for (let size = 6; size <= 12; size += 1) {
    for (let hits = 0; hits <= 6; hits += 1) {
      const card = [...Array.from({ length: hits }, (_, i) => i + 1), ...Array.from({ length: size - hits }, (_, i) => i + 7)];
      const expected = { sena: 0, quina: 0, quadra: 0 };
      for (let mask = 0; mask < 2 ** size; mask += 1) {
        const bet = card.filter((_, i) => mask & (1 << i));
        if (bet.length !== 6) continue;
        const tier = { 6: "sena", 5: "quina", 4: "quadra" }[bet.filter((value) => draw.has(value)).length];
        if (tier) expected[tier] += 1;
      }
      assert.deepEqual(engine.prizesFor(size, hits), expected, `${size} números, ${hits} acertos`);
    }
  }
});

test("checking an arrangement totals hits and prizes across cards", () => {
  const cards = [[1, 2, 3, 4, 5, 33, 60], [1, 2, 3, 4, 50, 51, 52], [7, 8, 9, 10, 11, 12, 13]];
  assert.deepEqual(engine.checkCards(cards, [1, 2, 3, 4, 33, 60]), {
    hits: [6, 4, 0], best: 6, winners: 2, sena: 1, quina: 6, quadra: 3,
  });
  assert.throws(() => engine.checkCards([], [1, 2, 3, 4, 5, 6]), RangeError);
  assert.throws(() => engine.checkCards(cards, [1, 2, 3, 4, 5, 5]), RangeError);
  assert.throws(() => engine.checkCards(cards, [1, 2, 3, 4, 5, 61]), RangeError);
});

const EXPORTED = [
  "\ufeffMEGA CHANCE — ARRANJO DE JOGOS",
  "Gerado em: 17/11/2026, 16:44:25",
  "Cartões: 3 | Números por cartão: 7",
  "Estratégia: Reduzir sobreposição (heurística)",
  "Valor por cartão: R$\u00a042,00",
  "Valor total: R$\u00a0126,00 (sem tarifa de serviço)",
  "Preço-base: R$ 6,00 por aposta simples. Fonte: CAIXA, consulta em 17/11/2026.",
  "Combinações de seis únicas: 21 | Chance de sena: 0,00004195%",
  "Resultado conferido: 01 - 02 - 03 - 04 - 33 - 60 | 1 sena, 6 quinas e 3 quadras",
  "",
  "Cartão 001: 01 - 02 - 03 - 04 - 05 - 33 - 60",
  "Cartão 002: 01 - 02 - 03 - 04 - 50 - 51 - 52",
  "Cartão 003: 07 - 08 - 09 - 10 - 11 - 12 - 13",
  "",
  "Cartões completos distintos dentro deste arranjo. A geração não registra apostas.",
].join("\n");

test("an exported file is read back with every card", () => {
  const expected = {
    cards: [[1, 2, 3, 4, 5, 33, 60], [1, 2, 3, 4, 50, 51, 52], [7, 8, 9, 10, 11, 12, 13]],
    size: 7, strategy: "Reduzir sobreposição", date: new Date(2026, 10, 17, 16, 44, 25),
  };
  assert.deepEqual(engine.parseArrangement(EXPORTED), expected);
  assert.deepEqual(engine.parseArrangement(EXPORTED.replaceAll("\n", "\r\n")), expected);
  const cards = engine.generateCards(1200, 6, "random");
  const large = ["Gerado em: 01/02/2026, 00:05:09", "Cartões: 1.200 | Números por cartão: 6", "Estratégia: Aleatório sem repetição",
    ...cards.map((card, i) => `Cartão ${String(i + 1).padStart(3, "0")}: ${card.map((n) => String(n).padStart(2, "0")).join(" - ")}`)].join("\n");
  assert.deepEqual(engine.parseArrangement(large).cards, cards);
});

test("incomplete or altered files are rejected instead of being partially checked", () => {
  const changes = {
    "sem um cartão no meio": ["Cartão 002: 01 - 02 - 03 - 04 - 50 - 51 - 52\n", ""],
    "sem o último cartão": ["Cartão 003: 07 - 08 - 09 - 10 - 11 - 12 - 13\n", ""],
    "dezena a menos": ["07 - 08 - 09", "07 - 09"],
    "dezena fora do volante": ["51 - 52", "51 - 61"],
    "dezena repetida": ["51 - 52", "51 - 51"],
    "texto no lugar da dezena": ["51 - 52", "51 - xx"],
    "cartão repetido": ["07 - 08 - 09 - 10 - 11 - 12 - 13", "01 - 02 - 03 - 04 - 05 - 33 - 60"],
    "sem cabeçalho": ["Cartões: 3 | Números por cartão: 7\n", ""],
    "quantidade inválida": ["Cartões: 3 |", "Cartões: 0 |"],
  };
  for (const [name, [from, to]] of Object.entries(changes)) {
    assert.ok(EXPORTED.includes(from), name);
    assert.throws(() => engine.parseArrangement(EXPORTED.replace(from, to)), RangeError, name);
  }
  for (const text of ["", "lista de compras", undefined]) assert.throws(() => engine.parseArrangement(text), RangeError);
});

test("invalid requests are rejected before generation", () => {
  for (const count of [0, -1, 1.5, NaN, Infinity, 10001]) assert.throws(() => engine.generateCards(count, 6), RangeError);
  for (const size of [5, 21, 6.5, NaN]) assert.throws(() => engine.generateCards(10, size), RangeError);
  assert.throws(() => engine.generateCards(10, 6, "unknown"), RangeError);
  assert.throws(() => engine.sampleUniqueRanks(5n, 6), RangeError);
  assert.throws(() => engine.unrankCombination(60, 6, -1n), RangeError);
  assert.throws(() => engine.unrankCombination(60, 6, 50063860n), RangeError);
  assert.throws(() => engine.analyzeCoverage([[1, 2, 3, 4, 5, 5]]), RangeError);
  assert.throws(() => engine.arrangementCost(0, 6), RangeError);
});
