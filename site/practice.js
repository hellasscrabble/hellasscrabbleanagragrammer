"use strict";

const DICTIONARY_URL = "./data/words.tsv?v=20261210-3";
const alphabet = Array.from("ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ");
const LATIN_TO_GREEK_KEY = new Map(Object.entries({
  a: "α", b: "β", c: "ψ", d: "δ", e: "ε", f: "φ", g: "γ", h: "η", i: "ι",
  j: "ξ", k: "κ", l: "λ", m: "μ", n: "ν", o: "ο", p: "π", q: ";", r: "ρ",
  s: "σ", t: "τ", u: "θ", v: "ω", w: "ς", x: "χ", y: "υ", z: "ζ",
  A: "Α", B: "Β", C: "Ψ", D: "Δ", E: "Ε", F: "Φ", G: "Γ", H: "Η", I: "Ι",
  J: "Ξ", K: "Κ", L: "Λ", M: "Μ", N: "Ν", O: "Ο", P: "Π", Q: ";", R: "Ρ",
  S: "Σ", T: "Τ", U: "Θ", V: "Ω", W: "Σ", X: "Χ", Y: "Υ", Z: "Ζ",
}));
const letterCount = document.querySelector("#letter-count");
const wildcardCount = document.querySelector("#wildcard-count");
const newRackButton = document.querySelector("#new-rack-button");
const shuffleButton = document.querySelector("#shuffle-button");
const rackElement = document.querySelector("#letter-rack");
const answerRackElement = document.querySelector("#answer-rack");
const answerRackHint = document.querySelector("#answer-rack-hint");
const status = document.querySelector("#practice-status");
const answerForm = document.querySelector("#answer-form");
const answerInput = document.querySelector("#practice-answer");
const answerResult = document.querySelector("#answer-result");

let dictionary = new Set();
let wordsByLength = new Map();
let currentRack = [];
let currentWildcardCount = 0;
let selectedTiles = [];
let wildcardAssignments = new Map();
let inputConversionTimer = null;
let activePointer = null;

function normalize(value) {
  return value.trim().toLocaleUpperCase("el-GR").replace(/ς/g, "Σ")
    .normalize("NFD").replace(/\p{M}/gu, "");
}

function convertLatinKeyboard(value) {
  return [...value].map((char) => LATIN_TO_GREEK_KEY.get(char) ?? char).join("");
}

function convertAnswerInput() {
  const original = answerInput.value;
  const cursorStart = answerInput.selectionStart ?? original.length;
  const cursorEnd = answerInput.selectionEnd ?? cursorStart;
  const convert = (value) => convertLatinKeyboard(value).toLocaleUpperCase("el-GR");
  const converted = convert(original);
  if (converted === original) return;
  answerInput.value = converted;
  answerInput.setSelectionRange(convert(original.slice(0, cursorStart)).length,
    convert(original.slice(0, cursorEnd)).length);
}

function scheduleAnswerConversion() {
  if (inputConversionTimer !== null) window.clearTimeout(inputConversionTimer);
  inputConversionTimer = window.setTimeout(() => {
    inputConversionTimer = null;
    convertAnswerInput();
  }, 250);
}

function finalizeAnswerConversion() {
  if (inputConversionTimer !== null) window.clearTimeout(inputConversionTimer);
  inputConversionTimer = null;
  convertAnswerInput();
}

function randomIndex(max) {
  if (max <= 1) return 0;
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return values[0] % max;
}

function shuffle(values) {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const other = randomIndex(index + 1);
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function renderRack() {
  rackElement.replaceChildren();
  answerRackElement.replaceChildren();
  currentRack.forEach((letter, index) => {
    if (selectedTiles.includes(index)) return;
    rackElement.append(createTile(letter, index, "rack"));
  });
  for (const index of selectedTiles) {
    const tileLetter = wildcardAssignments.get(index) ?? currentRack[index];
    answerRackElement.append(createTile(tileLetter, index, "answer", currentRack[index] === "*"));
  }
  answerRackElement.append(answerRackHint);
  answerRackHint.hidden = selectedTiles.length > 0;
  rackElement.setAttribute("aria-label", `Γράμματα: ${currentRack.join(" ")}`);
}

function createTile(letter, index, zone, isWildcard = letter === "*") {
  const tile = document.createElement("span");
  tile.className = `rack-tile${isWildcard ? " is-wildcard" : ""}`;
  tile.textContent = letter;
  tile.dataset.tileIndex = String(index);
  tile.dataset.zone = zone;
  tile.tabIndex = 0;
  tile.setAttribute("role", "button");
  tile.setAttribute("aria-label", zone === "answer" ? `${letter}, πάτησε για αφαίρεση` : `${letter}, πάτησε για προσθήκη`);
  return tile;
}

function selectedAnswer() {
  return selectedTiles.map((index) => wildcardAssignments.get(index) ?? currentRack[index]).join("");
}

function updateAnswerFromTiles() {
  answerInput.value = selectedAnswer();
  answerResult.textContent = "";
  answerResult.className = "word-result";
  renderRack();
}

function resetTileSelection() {
  selectedTiles = [];
  wildcardAssignments.clear();
  renderRack();
}

function assignWildcard(index) {
  const raw = window.prompt("Ποιο ελληνικό γράμμα θέλεις να βάλεις στη θέση του μπαλαντέρ *;");
  if (raw === null) return false;
  const letter = normalize(convertLatinKeyboard(raw.trim()));
  if ([...letter].length !== 1 || !alphabet.includes(letter)) {
    status.textContent = "Δώσε ένα μόνο ελληνικό γράμμα για το μπαλαντέρ.";
    return false;
  }
  wildcardAssignments.set(index, letter);
  return true;
}

function activateTile(index, zone) {
  if (zone === "rack") {
    if (currentRack[index] === "*" && !wildcardAssignments.has(index) && !assignWildcard(index)) return;
    selectedTiles.push(index);
  } else {
    selectedTiles = selectedTiles.filter((item) => item !== index);
    wildcardAssignments.delete(index);
  }
  updateAnswerFromTiles();
}

function moveTile(sourceIndex, sourceZone, targetZone, targetIndex = null) {
  if (sourceZone === "rack" && targetZone === "answer") {
    if (currentRack[sourceIndex] === "*" && !wildcardAssignments.has(sourceIndex) && !assignWildcard(sourceIndex)) return;
    const existingIndex = targetIndex === null ? -1 : selectedTiles.indexOf(targetIndex);
    selectedTiles.splice(existingIndex < 0 ? selectedTiles.length : existingIndex, 0, sourceIndex);
  } else if (sourceZone === "answer" && targetZone === "rack") {
    selectedTiles = selectedTiles.filter((item) => item !== sourceIndex);
    wildcardAssignments.delete(sourceIndex);
  } else if (sourceZone === "answer" && targetZone === "answer" && sourceIndex !== targetIndex) {
    selectedTiles = selectedTiles.filter((item) => item !== sourceIndex);
    const targetPosition = targetIndex === null ? selectedTiles.length : selectedTiles.indexOf(targetIndex);
    selectedTiles.splice(targetPosition < 0 ? selectedTiles.length : targetPosition, 0, sourceIndex);
  }
  updateAnswerFromTiles();
}

function clearDropHighlight() {
  document.querySelectorAll(".drop-zone.is-drop-target").forEach((zone) => zone.classList.remove("is-drop-target"));
}

function makeRack() {
  const count = Number(letterCount.value);
  const wildcards = Number(wildcardCount.value);
  const candidates = wordsByLength.get(count) ?? [];
  if (!candidates.length) {
    status.textContent = `Δεν υπάρχουν λέξεις ${count} γραμμάτων στο λεξικό.`;
    return;
  }

  // Use an actual dictionary word as the rack source so every draw has at least one solution.
  const solution = [...candidates[randomIndex(candidates.length)]];
  const wildcardPositions = new Set();
  while (wildcardPositions.size < wildcards) wildcardPositions.add(randomIndex(solution.length));
  currentRack = shuffle(solution.map((letter, index) => wildcardPositions.has(index) ? "*" : letter));
  currentWildcardCount = wildcards;
  selectedTiles = [];
  wildcardAssignments.clear();
  renderRack();
  answerForm.hidden = false;
  answerInput.value = "";
  answerResult.textContent = "";
  answerResult.className = "word-result";
  status.textContent = "Βρες μία λέξη που χρησιμοποιεί όλα τα γράμματα. Το * αντικαθιστά ένα γράμμα.";
  shuffleButton.disabled = false;
}

function checkAnswer(event) {
  event.preventDefault();
  finalizeAnswerConversion();
  const answer = normalize(answerInput.value);
  if (!answer) {
    answerResult.textContent = "Γράψε πρώτα τη λέξη που βρήκες.";
    answerResult.className = "word-result info";
    return;
  }
  if ([...answer].some((letter) => !alphabet.includes(letter))) {
    answerResult.textContent = "Γράψε μόνο ελληνικούς χαρακτήρες.";
    answerResult.className = "word-result error";
    return;
  }
  if (!dictionary.has(answer)) {
    answerResult.textContent = `Η λέξη «${answer}» δεν βρέθηκε στη λίστα.`;
    answerResult.className = "word-result error";
    return;
  }
  if ([...answer].length !== currentRack.length) {
    answerResult.textContent = "Η λέξη πρέπει να χρησιμοποιεί όλα τα γράμματα.";
    answerResult.className = "word-result error";
    return;
  }

  const available = new Map();
  for (const tile of currentRack) {
    if (tile !== "*") available.set(tile, (available.get(tile) ?? 0) + 1);
  }
  let missing = 0;
  for (const letter of answer) {
    const remaining = available.get(letter) ?? 0;
    if (remaining > 0) available.set(letter, remaining - 1);
    else missing += 1;
  }
  if (missing !== currentWildcardCount) {
    answerResult.textContent = "Η λέξη είναι αποδεκτή, αλλά δεν σχηματίζεται από αυτά τα γράμματα.";
    answerResult.className = "word-result error";
    return;
  }
  answerResult.textContent = `✓ Σωστά! Η λέξη «${answer}» βρίσκεται στη λίστα και σχηματίζεται από τα γράμματα.`;
  answerResult.className = "word-result success";
}

async function loadDictionary() {
  try {
    const response = await fetch(DICTIONARY_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    for (const line of text.split(/\r?\n/)) {
      if (!line) continue;
      const separator = line.indexOf("\t");
      const word = normalize(separator === -1 ? line : line.slice(0, separator));
      dictionary.add(word);
      const length = [...word].length;
      if (length === 7 || length === 8) {
        if (!wordsByLength.has(length)) wordsByLength.set(length, []);
        wordsByLength.get(length).push(word);
      }
    }
    status.textContent = `Το λεξικό φορτώθηκε · ${dictionary.size.toLocaleString("el-GR")} λέξεις.`;
    newRackButton.disabled = false;
    makeRack();
  } catch (error) {
    status.textContent = "Δεν ήταν δυνατή η φόρτωση του λεξικού. Έλεγξε τη σύνδεση και ανανέωσε τη σελίδα.";
    console.error("Dictionary load failed", error);
  }
}

newRackButton.addEventListener("click", makeRack);
shuffleButton.addEventListener("click", () => {
  currentRack = shuffle(currentRack);
  renderRack();
});
letterCount.addEventListener("change", makeRack);
wildcardCount.addEventListener("change", makeRack);
answerForm.addEventListener("submit", checkAnswer);
answerInput.addEventListener("input", (event) => {
  if (selectedTiles.length) resetTileSelection();
  if (!event.isComposing) scheduleAnswerConversion();
});
answerInput.addEventListener("compositionend", scheduleAnswerConversion);
answerInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") finalizeAnswerConversion();
});

for (const rack of [rackElement, answerRackElement]) {
  rack.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const tile = event.target.closest(".rack-tile");
    if (!tile) return;
    event.preventDefault();
    activateTile(Number(tile.dataset.tileIndex), tile.dataset.zone);
  });
  rack.addEventListener("pointerdown", (event) => {
    const tile = event.target.closest(".rack-tile");
    if (!tile || event.button > 0) return;
    event.preventDefault();
    activePointer = {
      index: Number(tile.dataset.tileIndex),
      zone: tile.dataset.zone,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
  });
}

document.addEventListener("pointermove", (event) => {
  if (!activePointer || event.pointerId !== activePointer.pointerId) return;
  if (Math.hypot(event.clientX - activePointer.startX, event.clientY - activePointer.startY) > 8) {
    activePointer.moved = true;
  }
  clearDropHighlight();
  const targetZone = document.elementFromPoint(event.clientX, event.clientY)?.closest(".drop-zone");
  targetZone?.classList.add("is-drop-target");
});

document.addEventListener("pointerup", (event) => {
  if (!activePointer || event.pointerId !== activePointer.pointerId) return;
  const drag = activePointer;
  activePointer = null;
  clearDropHighlight();
  if (!drag.moved) {
    activateTile(drag.index, drag.zone);
    return;
  }
  const target = document.elementFromPoint(event.clientX, event.clientY);
  const zone = target?.closest(".drop-zone");
  if (!zone) return;
  const tile = target.closest(".rack-tile");
  moveTile(drag.index, drag.zone, zone.dataset.dropZone, tile ? Number(tile.dataset.tileIndex) : null);
});

document.addEventListener("pointercancel", () => {
  activePointer = null;
  clearDropHighlight();
});
loadDictionary();
