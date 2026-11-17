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
  const cards = Array.from({ length: 52 }, () => Array.from({ length: 20 }, (_, i) => i + 1));
  const result = engine.analyzeCoverage(cards);
  assert.equal(result.exact, false);
  assert.equal(result.upperBound, 52 * 38760);
  assert.equal(result.unique, undefined);
});

test("costs use the current base price for every elementary bet", () => {
  assert.deepEqual(engine.arrangementCost(10, 6), { simpleBetsPerCard: 1, cardCostCents: 600, totalCents: 6000 });
  assert.equal(engine.arrangementCost(10, 7).totalCents, 42000);
  assert.equal(engine.arrangementCost(1, 20).cardCostCents, 23256000);
  assert.equal(engine.arrangementCost(10000, 20).totalCents, 232560000000);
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
