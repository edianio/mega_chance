"use strict";

const engine = globalThis.MegaChance;
const $ = (id) => document.getElementById(id);
const integer = new Intl.NumberFormat("pt-BR");
const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 8 });
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const listing = new Intl.ListFormat("pt-BR", { type: "conjunction" });
const STRATEGIES = { coverage: "Reduzir sobreposição", random: "Aleatório sem repetição" };
const RESULT_ACTIONS = ["copy-all", "download", "print", "clear"];
const STORAGE_KEY = "mega-chance:arranjo";
const MAX_FILE_BYTES = 5000000;
const PAGE_SIZE = 24;
let cards = [];
let arrangement = null;
let check = null;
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

function numbersText(numbers, separator = " - ") {
  return numbers.map((number) => String(number).padStart(2, "0")).join(separator);
}

function cardText(card, index) {
  return `Cartão ${String(index + 1).padStart(3, "0")}: ${numbersText(card)}`;
}

function prizesText(prizes) {
  const parts = [["sena", "senas"], ["quina", "quinas"], ["quadra", "quadras"]]
    .filter(([tier]) => prizes[tier] > 0)
    .map(([tier, plural]) => `${integer.format(prizes[tier])} ${prizes[tier] === 1 ? tier : plural}`);
  return listing.format(parts);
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
    if (check?.draw.includes(number)) {
      ball.classList.add("is-hit");
      const hit = document.createElement("span");
      hit.className = "sr-only";
      hit.textContent = " (sorteada)";
      ball.append(hit);
    }
    numbers.append(ball);
  }
  const footer = document.createElement("p");
  footer.className = "game-card-footer";
  if (check) {
    const hits = check.result.hits[index];
    const prizes = prizesText(engine.prizesFor(card.length, hits));
    article.classList.toggle("is-winner", prizes !== "");
    if (prizes) footer.append(icon("check"));
    footer.append(`${hits} ${hits === 1 ? "acerto" : "acertos"}${prizes ? ` · ${prizes}` : ""}`);
  } else {
    footer.append(icon("check"), `${card.length} dezenas · cartão exclusivo neste arranjo`);
  }
  article.append(header, numbers, footer);
  return article;
}

function renderCards(all = false) {
  const start = all ? 0 : currentPage * PAGE_SIZE;
  const end = all ? cards.length : Math.min(start + PAGE_SIZE, cards.length);
  const fragment = document.createDocumentFragment();
  for (let i = start; i < end; i += 1) {
    const index = check ? check.order[i] : i;
    fragment.append(createCard(cards[index], index, !all));
  }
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
    : "Este arranjo supera 20 milhões de apostas simples. O limite desconsidera sobreposições e pode ser maior que a chance real.";
  summary.append(note);
  summary.hidden = false;
}

function exportText() {
  const coverage = arrangement.coverage;
  const lines = [
    "MEGA CHANCE — ARRANJO DE JOGOS",
    `Gerado em: ${arrangement.date.toLocaleString("pt-BR")}`,
    `Cartões: ${integer.format(cards.length)} | Números por cartão: ${arrangement.size}`,
    `Estratégia: ${STRATEGIES[arrangement.strategy]}${arrangement.strategy === "coverage" ? " (heurística)" : ""}`,
    `Valor por cartão: ${money(arrangement.cost.cardCostCents)}`,
    `Valor total: ${money(arrangement.cost.totalCents)} (sem tarifa de serviço)` ,
    "Preço-base: R$ 6,00 por aposta simples. Fonte: CAIXA, consulta em 17/11/2026.",
    coverage.exact
      ? `Combinações de seis únicas: ${integer.format(coverage.unique)} | Chance de sena: ${percent.format(coverage.unique / coverage.totalOutcomes)}`
      : `Limite superior da chance de sena: ${percent.format(coverage.upperBound / coverage.totalOutcomes)} (cobertura exata não calculada)`,
    ...(check ? [`Resultado conferido: ${numbersText(check.draw)} | ${prizesText(check.result) || "nenhum cartão premiado"}`] : []),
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

function saveArrangement() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ strategy: arrangement.strategy, date: arrangement.date.toISOString(), cards }));
    return true;
  } catch {
    // Sem espaço ou armazenamento bloqueado: não deixa um arranjo antigo passar pelo atual.
    forgetArrangement();
    return false;
  }
}

function forgetArrangement() {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* armazenamento indisponível */ }
}

function restoreArrangement() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved) return false;
    const coverage = engine.analyzeCoverage(saved.cards);
    const size = saved.cards[0].length;
    const date = new Date(saved.date);
    const unique = new Set(saved.cards.map(String)).size === saved.cards.length;
    if (!unique || !Object.hasOwn(STRATEGIES, saved.strategy) || Number.isNaN(date.getTime())) return false;
    arrangement = { size, strategy: saved.strategy, cost: engine.arrangementCost(saved.cards.length, size), coverage, date, saved: true };
    cards = saved.cards;
    return true;
  } catch {
    return false;
  }
}

function resetCheck() {
  check = null;
  $("draw-input").value = "";
  $("draw-input").removeAttribute("aria-invalid");
  $("check-error").hidden = true;
  $("check-result").textContent = "";
  $("clear-check").hidden = true;
}

function updateClearButton() {
  const label = arrangement?.file ? "Fechar arquivo" : "Apagar arranjo";
  $("clear").title = label;
  $("clear").setAttribute("aria-label", label);
  $("clear").querySelector("use").setAttribute("href", arrangement?.file ? "#i-close" : "#i-trash");
}

function showArrangement() {
  const { size, strategy, coverage, date, saved, file } = arrangement;
  currentPage = 0;
  resetCheck();
  $("open-error").hidden = true;
  $("empty-state").hidden = true;
  $("result-badge").textContent = `${integer.format(cards.length)} ${cards.length === 1 ? "jogo único" : "jogos únicos"}`;
  $("result-badge").hidden = false;
  $("result-description").textContent = `${file ? `Arquivo ${file} · ` : ""}${size} números por cartão · ${STRATEGIES[strategy]} · Gerado em ${dateTime.format(date)}`;
  $("save-status").textContent = file
    ? "Aberto de um arquivo, sem alterar o arranjo salvo neste navegador."
    : saved
    ? "Arranjo salvo neste navegador."
    : "Não foi possível salvar neste navegador: baixe o .txt para não perder os cartões.";
  $("result-footnote").hidden = false;
  $("check-form").hidden = false;
  RESULT_ACTIONS.forEach((id) => { $(id).disabled = false; });
  updateGenerateLabel();
  updateClearButton();
  renderCoverage(coverage);
  renderCards();
}

// Um resultado costuma servir para vários arquivos: mantém as dezenas ao trocar de arranjo.
function switchArrangement() {
  const checked = check !== null;
  const draw = checked ? numbersText(check.draw, " ") : $("draw-input").value;
  showArrangement();
  $("draw-input").value = draw;
  if (checked) checkDraw(draw);
}

async function openArrangement(file) {
  $("open-error").hidden = true;
  try {
    if (file.size > MAX_FILE_BYTES) throw new RangeError("O arquivo é grande demais para ser um arranjo do Mega Chance.");
    const opened = engine.parseArrangement(await file.text());
    const strategy = Object.keys(STRATEGIES).find((key) => STRATEGIES[key] === opened.strategy);
    if (!strategy) throw new RangeError("A estratégia informada no arquivo não é reconhecida.");
    const coverage = engine.analyzeCoverage(opened.cards);
    if (arrangement && !arrangement.file && !arrangement.saved
      && !window.confirm("O arranjo atual não está salvo neste navegador e será perdido. Abrir o arquivo mesmo assim?")) return;
    cards = opened.cards;
    arrangement = { size: opened.size, strategy, cost: engine.arrangementCost(cards.length, opened.size), coverage, date: opened.date, file: file.name };
    switchArrangement();
    notify(`Arquivo aberto: ${integer.format(cards.length)} ${cards.length === 1 ? "cartão" : "cartões"}.`);
    if (!check) $("draw-input").focus();
  } catch (error) {
    $("open-error").textContent = `${file.name}: ${error instanceof RangeError ? error.message : "não foi possível ler o arquivo."}`;
    $("open-error").hidden = false;
  }
}

function clearArrangement() {
  cards = [];
  arrangement = null;
  currentPage = 0;
  resetCheck();
  ["result-badge", "result-footnote", "check-form", "coverage-summary", "pagination"].forEach((id) => { $(id).hidden = true; });
  RESULT_ACTIONS.forEach((id) => { $(id).disabled = true; });
  $("cards-grid").replaceChildren();
  $("result-description").textContent = "Seu próximo arranjo aparece aqui.";
  $("empty-state").hidden = false;
  updateGenerateLabel();
  updateClearButton();
}

function updateGenerateLabel() {
  $("generate-button").querySelector("span").textContent = cards.length ? "Gerar novo arranjo" : "Gerar cartões";
}

function scrollToResults() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  $("results-title").scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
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
  const focused = document.activeElement;
  let generatedNow = false;
  controls.forEach((control) => { control.disabled = true; });
  await new Promise((resolve) => setTimeout(resolve, 40));
  try {
    const generated = engine.generateCards(count, size, strategy);
    const coverage = engine.analyzeCoverage(generated);
    cards = generated;
    arrangement = { size, strategy, cost: engine.arrangementCost(count, size), coverage, date: new Date() };
    arrangement.saved = saveArrangement();
    showArrangement();
    generatedNow = true;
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
    updateGenerateLabel();
    updateConfiguration();
    // Desativar os controles tira o foco de quem navega pelo teclado.
    if (document.activeElement === document.body) focused?.focus({ preventScroll: true });
    if (generatedNow) scrollToResults();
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
$("open").addEventListener("click", () => $("open-file").click());
$("open-file").addEventListener("change", (event) => {
  const [file] = event.currentTarget.files;
  if (file) openArrangement(file);
  // Permite escolher o mesmo arquivo de novo.
  event.currentTarget.value = "";
});
$("clear").addEventListener("click", () => {
  if (arrangement.file) {
    if (restoreArrangement()) switchArrangement();
    else clearArrangement();
    $("open").focus();
    notify("Arquivo fechado.");
    return;
  }
  if (!window.confirm("Apagar este arranjo? Os cartões não poderão ser recuperados.")) return;
  forgetArrangement();
  clearArrangement();
  $("generate-button").focus();
  notify("Arranjo apagado.");
});
function checkDraw(typed) {
  resetCheck();
  $("draw-input").value = typed;
  currentPage = 0;
  try {
    const draw = engine.parseDraw(typed);
    const result = engine.checkCards(cards, draw);
    const order = cards.map((_, index) => index).sort((a, b) => result.hits[b] - result.hits[a]);
    check = { draw, result, order };
    $("draw-input").value = numbersText(draw, " ");
    $("clear-check").hidden = false;
    $("check-result").textContent = `Resultado ${numbersText(draw)}: ` + (result.winners
      ? `${integer.format(result.winners)} ${result.winners === 1 ? "cartão premiado" : "cartões premiados"}, com ${prizesText(result)}. Os cartões com mais acertos aparecem primeiro. Confirme no site da CAIXA.`
      : `nenhum cartão premiado. O melhor teve ${result.best} ${result.best === 1 ? "acerto" : "acertos"}; a premiação começa na quadra.`);
  } catch (error) {
    $("check-error").textContent = error instanceof RangeError ? error.message : "Não foi possível conferir o resultado.";
    $("check-error").hidden = false;
    $("draw-input").setAttribute("aria-invalid", "true");
    $("draw-input").focus();
  }
  renderCards();
}

$("check-form").addEventListener("submit", (event) => {
  event.preventDefault();
  checkDraw($("draw-input").value);
});
$("clear-check").addEventListener("click", () => {
  resetCheck();
  currentPage = 0;
  renderCards();
  $("draw-input").focus();
});
window.addEventListener("beforeprint", () => { if (cards.length) renderCards(true); });
window.addEventListener("afterprint", () => { if (cards.length) renderCards(); });
for (const [id, delta] of [["previous-page", -1], ["next-page", 1]]) {
  $(id).addEventListener("click", () => {
    currentPage += delta;
    renderCards();
    if ($(id).disabled) $(id === "next-page" ? "previous-page" : "next-page").focus({ preventScroll: true });
    scrollToResults();
  });
}
if (restoreArrangement()) {
  $("card-count").value = cards.length;
  $("number-count").value = arrangement.size;
  $("strategy").value = arrangement.strategy;
  showArrangement();
}
updateConfiguration();
