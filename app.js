"use strict";

const engine = globalThis.MegaChance;
const $ = (id) => document.getElementById(id);
const integer = new Intl.NumberFormat("pt-BR");
const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 8 });
const PAGE_SIZE = 24;
let cards = [];
let arrangement = null;
let currentPage = 0;
let toastTimeout;
let generating = false;

function money(cents) {
  return currency.format(cents / 100);
}

function notify(message) {
  clearTimeout(toastTimeout);
  $("toast").textContent = message;
  $("toast").hidden = false;
  toastTimeout = setTimeout(() => { $("toast").hidden = true; }, 4000);
}

function updateConfiguration() {
  const count = $("card-count").valueAsNumber;
  const size = Number($("number-count").value);
  const valid = Number.isInteger(count) && count >= 1 && count <= engine.MAX_CARDS;
  $("decrease-count").disabled = generating || (valid && count <= 1);
  $("increase-count").disabled = generating || (valid && count >= engine.MAX_CARDS);
  $("strategy-help").textContent = size === 6
    ? "Com 6 números, todos os arranjos de cartões únicos têm a mesma chance de sena."
    : $("strategy").value === "coverage"
      ? "Testa alternativas para reduzir combinações de seis dezenas repetidas entre cartões."
      : "Sorteia cartões distintos, sem buscar reduzir as apostas simples compartilhadas.";
  if (!valid) {
    $("total-cost").textContent = "—";
    $("cost-breakdown").textContent = "Informe uma quantidade inteira de 1 a 10.000 cartões.";
    return;
  }
  const cost = engine.arrangementCost(count, size);
  $("total-cost").textContent = money(cost.totalCents);
  $("cost-breakdown").textContent = `${integer.format(count)} ${count === 1 ? "cartão" : "cartões"} × ${money(cost.cardCostCents)} por cartão`;
}

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

function cardText(card, index) {
  return `Cartão ${String(index + 1).padStart(3, "0")}: ${card.map((number) => String(number).padStart(2, "0")).join(" - ")}`;
}

function createCard(card, index, animate) {
  const article = document.createElement("article");
  article.className = "game-card";
  if (!animate) article.style.animation = "none";
  const header = document.createElement("div");
  header.className = "game-card-header";
  const heading = document.createElement("h3");
  heading.textContent = `CARTÃO ${String(index + 1).padStart(3, "0")}`;
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "card-copy";
  copy.title = "Copiar cartão";
  copy.setAttribute("aria-label", `Copiar cartão ${index + 1}`);
  copy.append(icon("copy"));
  copy.addEventListener("click", () => copyText(cardText(card, index), "Cartão copiado!"));
  header.append(heading, copy);
  const numbers = document.createElement("ul");
  numbers.className = "numbers";
  numbers.setAttribute("aria-label", `Números do cartão ${index + 1}`);
  for (const number of card) {
    const ball = document.createElement("li");
    ball.className = "number-ball";
    ball.textContent = String(number).padStart(2, "0");
    numbers.append(ball);
  }
  const footer = document.createElement("p");
  footer.className = "game-card-footer";
  footer.append(icon("check"), `${card.length} dezenas · cartão exclusivo neste arranjo`);
  article.append(header, numbers, footer);
  return article;
}

function renderCards(all = false) {
  const start = all ? 0 : currentPage * PAGE_SIZE;
  const end = all ? cards.length : Math.min(start + PAGE_SIZE, cards.length);
  const fragment = document.createDocumentFragment();
  for (let i = start; i < end; i += 1) fragment.append(createCard(cards[i], i, !all));
  $("cards-grid").replaceChildren(fragment);
  $("pagination").hidden = cards.length <= PAGE_SIZE;
  $("page-info").textContent = `${integer.format(start + 1)}–${integer.format(end)} de ${integer.format(cards.length)} cartões`;
  $("previous-page").disabled = currentPage === 0;
  $("next-page").disabled = end >= cards.length;
}

function addStat(container, title, value, detail) {
  const stat = document.createElement("div");
  stat.className = "coverage-stat";
  const list = document.createElement("dl");
  const label = document.createElement("dt");
  label.textContent = title;
  const number = document.createElement("dd");
  number.textContent = value;
  const note = document.createElement("small");
  note.textContent = detail;
  list.append(label, number);
  stat.append(list, note);
  container.append(stat);
}

function renderCoverage(coverage) {
  const summary = $("coverage-summary");
  summary.replaceChildren();
  addStat(summary, "Valor deste arranjo", money(arrangement.cost.totalCents), `${integer.format(cards.length)} cartões de ${arrangement.size} números`);
  if (coverage.exact) {
    addStat(summary, "Combinações de seis únicas", integer.format(coverage.unique), `${integer.format(coverage.repeated)} apostas simples sobrepostas`);
    const odds = integer.format(Math.round(coverage.totalOutcomes / coverage.unique));
    addStat(summary, "Chance de ao menos uma sena", `≈ 1 em ${odds}`, percent.format(coverage.unique / coverage.totalOutcomes));
  } else {
    addStat(summary, "Limite de combinações de seis", `≤ ${integer.format(coverage.upperBound)}`, "Cobertura exata não calculada");
    addStat(summary, "Limite da chance de sena", `≤ ${percent.format(coverage.upperBound / coverage.totalOutcomes)}`, "Limite superior, não uma chance calculada");
  }
  const note = document.createElement("p");
  note.textContent = coverage.exact
    ? "Chance por concurso, calculada pelas combinações de seis dezenas realmente cobertas. Não inclui quadra ou quina."
    : "Este arranjo supera 2 milhões de apostas simples. O limite desconsidera sobreposições e pode ser maior que a chance real.";
  summary.append(note);
  summary.hidden = false;
}

function exportText() {
  const coverage = arrangement.coverage;
  const lines = [
    "MEGA CHANCE — ARRANJO DE JOGOS",
    `Gerado em: ${arrangement.date.toLocaleString("pt-BR")}`,
    `Cartões: ${integer.format(cards.length)} | Números por cartão: ${arrangement.size}`,
    `Estratégia: ${arrangement.strategy === "coverage" ? "Reduzir sobreposição (heurística)" : "Aleatório sem repetição"}`,
    `Valor por cartão: ${money(arrangement.cost.cardCostCents)}`,
    `Valor total: ${money(arrangement.cost.totalCents)} (sem tarifa de serviço)` ,
    "Preço-base: R$ 6,00 por aposta simples. Fonte: CAIXA, consulta em 17/11/2026.",
    coverage.exact
      ? `Combinações de seis únicas: ${integer.format(coverage.unique)} | Chance de sena: ${percent.format(coverage.unique / coverage.totalOutcomes)}`
      : `Limite superior da chance de sena: ${percent.format(coverage.upperBound / coverage.totalOutcomes)} (cobertura exata não calculada)`,
    "", ...cards.map(cardText), "",
    "Cartões completos distintos dentro deste arranjo. A geração não registra apostas.",
  ];
  return lines.join("\n");
}

function fallbackCopy(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  textarea.setAttribute("aria-label", "Texto para copiar");
  document.body.append(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  return copied;
}

async function copyText(text, success) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      try { await navigator.clipboard.writeText(text); }
      catch { if (!fallbackCopy(text)) throw new Error("Falha na cópia"); }
    } else if (!fallbackCopy(text)) throw new Error("Falha na cópia");
    notify(success);
  } catch {
    notify("Não foi possível copiar. Use Baixar .txt para salvar os cartões.");
  }
}

$("generator-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (generating || !event.currentTarget.reportValidity()) return;
  const count = $("card-count").valueAsNumber;
  const size = Number($("number-count").value);
  const strategy = $("strategy").value;
  generating = true;
  document.body.classList.add("busy");
  const results = document.querySelector(".results");
  results.setAttribute("aria-busy", "true");
  $("form-error").hidden = true;
  $("generate-button").querySelector("span").textContent = "Montando seu arranjo…";
  $("generation-status").textContent = "Gerando cartões e calculando a cobertura.";
  const controls = event.currentTarget.querySelectorAll("button,input,select");
  controls.forEach((control) => { control.disabled = true; });
  await new Promise((resolve) => setTimeout(resolve, 40));
  try {
    const generated = engine.generateCards(count, size, strategy);
    const coverage = engine.analyzeCoverage(generated);
    cards = generated;
    arrangement = { size, strategy, cost: engine.arrangementCost(count, size), coverage, date: new Date() };
    currentPage = 0;
    $("empty-state").hidden = true;
    $("result-badge").textContent = `${integer.format(count)} ${count === 1 ? "jogo único" : "jogos únicos"}`;
    $("result-badge").hidden = false;
    $("result-description").textContent = `${size} números por cartão · ${strategy === "coverage" ? "Reduzir sobreposição" : "Aleatório sem repetição"}`;
    $("result-footnote").hidden = false;
    ["copy-all", "download", "print"].forEach((id) => { $(id).disabled = false; });
    renderCoverage(coverage);
    renderCards();
    $("generation-status").textContent = `${integer.format(count)} cartões únicos gerados. Valor total: ${money(arrangement.cost.totalCents)}.`;
  } catch (error) {
    $("form-error").textContent = error instanceof RangeError ? error.message : "Não foi possível gerar os cartões. Tente novamente em um navegador atualizado.";
    $("form-error").hidden = false;
    $("generation-status").textContent = "O arranjo não foi gerado.";
  } finally {
    generating = false;
    controls.forEach((control) => { control.disabled = false; });
    document.body.classList.remove("busy");
    results.setAttribute("aria-busy", "false");
    $("generate-button").querySelector("span").textContent = cards.length ? "Gerar novo arranjo" : "Gerar cartões";
    updateConfiguration();
  }
});

["card-count", "number-count", "strategy"].forEach((id) => $(id).addEventListener("input", updateConfiguration));
for (const [id, delta] of [["decrease-count", -1], ["increase-count", 1]]) {
  $(id).addEventListener("click", () => {
    const value = $("card-count").valueAsNumber;
    $("card-count").value = Math.min(engine.MAX_CARDS, Math.max(1, (Number.isInteger(value) ? value : 1) + delta));
    updateConfiguration();
  });
}
$("copy-all").addEventListener("click", () => copyText(exportText(), "Arranjo completo copiado!"));
$("download").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob(["\ufeff", exportText()], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `mega-chance-${cards.length}x${arrangement.size}-${arrangement.date.getTime()}.txt`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  notify("Arquivo do arranjo preparado.");
});
$("print").addEventListener("click", () => window.print());
window.addEventListener("beforeprint", () => { if (cards.length) renderCards(true); });
window.addEventListener("afterprint", () => { if (cards.length) renderCards(); });
for (const [id, delta] of [["previous-page", -1], ["next-page", 1]]) {
  $(id).addEventListener("click", () => {
    currentPage += delta;
    renderCards();
    $("results-title").scrollIntoView({ behavior: "smooth", block: "start" });
  });
}
updateConfiguration();
