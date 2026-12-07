const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const whiteCard = document.getElementById("white-card");
const blackCard = document.getElementById("black-card");
const whiteCapturedEl = document.getElementById("white-captured");
const blackCapturedEl = document.getElementById("black-captured");
const whiteRemainingEl = document.getElementById("white-remaining");
const blackRemainingEl = document.getElementById("black-remaining");
const boardHint = document.getElementById("board-hint");
const modal = document.getElementById("modal");
const winnerPiece = document.getElementById("winner-piece");

let board;
let currentPlayer = "white";
let selected = null;
let validMoves = [];
let legalTurns = [];
let pendingTurns = [];
let pathIndex = 0;
let whiteCaptured = 0;
let blackCaptured = 0;
let gameOver = false;
let lastMove = null;
let capturedSquare = null;
let movedTo = null;
let drag = null;
let lastDraggedSquare = null;

function inBounds(row, col) {
  return row >= 0 && row < 10 && col >= 0 && col < 10;
}

function newGame() {
  board = Array.from({ length: 10 }, () => Array(10).fill(null));
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 10; col++) {
      if ((row + col) % 2 === 1) {
        if (row < 4) board[row][col] = { player: "black", king: false };
        if (row > 5) board[row][col] = { player: "white", king: false };
      }
    }
  }
  currentPlayer = "white";
  selected = null;
  validMoves = [];
  pendingTurns = [];
  pathIndex = 0;
  whiteCaptured = 0;
  blackCaptured = 0;
  gameOver = false;
  lastMove = null;
  capturedSquare = null;
  movedTo = null;
  drag = null;
  modal.hidden = true;
  legalTurns = findLegalTurns(board, currentPlayer);
  render();
}

const directions = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

function getCaptures(row, col, state = board, captured = new Set()) {
  const piece = state[row][col];
  if (!piece) return [];
  const captures = [];
  for (const [dr, dc] of directions) {
    let victimRow = row + dr;
    let victimCol = col + dc;
    if (!piece.king) {
      const victim = state[victimRow]?.[victimCol];
      const landRow = row + 2 * dr;
      const landCol = col + 2 * dc;
      if (inBounds(landRow, landCol) && victim && victim.player !== piece.player &&
          !captured.has(`${victimRow},${victimCol}`) && !state[landRow][landCol]) {
        captures.push({ row: landRow, col: landCol, capture: { row: victimRow, col: victimCol } });
      }
      continue;
    }

    while (inBounds(victimRow, victimCol) && !state[victimRow][victimCol]) {
      victimRow += dr;
      victimCol += dc;
    }
    if (!inBounds(victimRow, victimCol) || state[victimRow][victimCol].player === piece.player ||
        captured.has(`${victimRow},${victimCol}`)) continue;
    const victim = { row: victimRow, col: victimCol };
    let landRow = victimRow + dr;
    let landCol = victimCol + dc;
    while (inBounds(landRow, landCol) && !state[landRow][landCol]) {
      captures.push({ row: landRow, col: landCol, capture: victim });
      landRow += dr;
      landCol += dc;
    }
  }
  return captures;
}

function getCaptureSequences(state, from) {
  const sequences = [];
  function walk(position, state, captured, steps) {
    const piece = state[position.row][position.col];
    if (!piece) return;
    const crownedThisMove = !piece.king &&
      ((piece.player === "white" && position.row === 0) ||
       (piece.player === "black" && position.row === 9));
    const options = crownedThisMove ? [] : getCaptures(position.row, position.col, state, captured);
    if (!options.length) {
      if (steps.length) sequences.push({ from, steps });
      return;
    }
    for (const step of options) {
      const nextState = state.map((line) => line.slice());
      nextState[position.row][position.col] = null;
      nextState[step.row][step.col] = piece;
      const nextCaptured = new Set(captured);
      nextCaptured.add(`${step.capture.row},${step.capture.col}`);
      walk({ row: step.row, col: step.col }, nextState, nextCaptured, [...steps, step]);
    }
  }
  walk(from, state, new Set(), []);
  return sequences;
}

function getSimpleMoves(row, col, state = board) {
  const piece = state[row][col];
  if (!piece) return [];
  const moves = [];
  const allowed = piece.king ? directions : directions.filter(([dr]) => dr === (piece.player === "white" ? -1 : 1));
  for (const [dr, dc] of allowed) {
    let nextRow = row + dr;
    let nextCol = col + dc;
    while (inBounds(nextRow, nextCol) && !state[nextRow][nextCol]) {
      moves.push({ row: nextRow, col: nextCol, capture: null });
      if (!piece.king) break;
      nextRow += dr;
      nextCol += dc;
    }
  }
  return moves;
}

function findLegalTurns(state, player) {
  const captures = [];
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 10; col++) {
      if (state[row][col]?.player === player) captures.push(...getCaptureSequences(state, { row, col }));
    }
  }
  if (captures.length) {
    const longest = Math.max(...captures.map((route) => route.steps.length));
    return captures.filter((route) => route.steps.length === longest);
  }
  const turns = [];
  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 10; col++) {
      if (state[row][col]?.player === player) {
        for (const step of getSimpleMoves(row, col, state)) turns.push({ from: { row, col }, steps: [step] });
      }
    }
  }
  return turns;
}

function getMovesFor(row, col) {
  const routes = pathIndex > 0
    ? pendingTurns
    : legalTurns.filter((route) => route.from.row === row && route.from.col === col);
  const unique = new Map();
  for (const route of routes) {
    const step = route.steps[pathIndex];
    if (step) unique.set(`${step.row},${step.col}`, step);
  }
  return [...unique.values()];
}

function selectPiece(row, col) {
  const routes = legalTurns.filter((route) => route.from.row === row && route.from.col === col);
  if (!routes.length) return false;
  selected = { row, col };
  pendingTurns = routes;
  pathIndex = 0;
  validMoves = getMovesFor(row, col);
  render();
  return true;
}

function handleSquareClick(row, col) {
  if (gameOver) return;
  const piece = board[row][col];
  if (selected) {
    const move = validMoves.find((item) => item.row === row && item.col === col);
    if (move) {
      makeMove(selected.row, selected.col, move);
      return;
    }
    if (piece?.player === currentPlayer && pathIndex === 0 && selectPiece(row, col)) return;
    if (pathIndex > 0) {
      statusEl.textContent = `${currentPlayer[0].toUpperCase() + currentPlayer.slice(1)} — keep jumping`;
      return;
    }
  } else if (piece?.player === currentPlayer && selectPiece(row, col)) {
    return;
  }
  render();
}

function makeMove(fromRow, fromCol, move) {
  const routes = pendingTurns.filter((route) => {
    const step = route.steps[pathIndex];
    return step && step.row === move.row && step.col === move.col &&
      step.capture?.row === move.capture?.row && step.capture?.col === move.capture?.col;
  });
  if (!routes.length) return;

  const piece = board[fromRow][fromCol];
  board[move.row][move.col] = piece;
  board[fromRow][fromCol] = null;
  lastMove = { from: { row: fromRow, col: fromCol }, to: { row: move.row, col: move.col } };
  movedTo = { row: move.row, col: move.col };
  if (move.capture) capturedSquare = move.capture;

  pathIndex += 1;
  pendingTurns = routes;
  if (routes.some((route) => route.steps.length > pathIndex)) {
    selected = { row: move.row, col: move.col };
    validMoves = getMovesFor(move.row, move.col);
    render();
  } else {
    const completed = routes[0];
    const victims = completed.steps.filter((step) => step.capture).map((step) => step.capture);
    for (const victim of victims) board[victim.row][victim.col] = null;
    if (currentPlayer === "white") blackCaptured += victims.length;
    else whiteCaptured += victims.length;

    if ((piece.player === "white" && move.row === 0) ||
        (piece.player === "black" && move.row === 9)) piece.king = true;
    selected = null;
    validMoves = [];
    pendingTurns = [];
    pathIndex = 0;
    currentPlayer = currentPlayer === "white" ? "black" : "white";
    legalTurns = findLegalTurns(board, currentPlayer);
    if (!countPieces(currentPlayer) || !legalTurns.length) {
      endGame(currentPlayer === "white" ? "black" : "white");
    } else {
      render();
    }
  }

  window.setTimeout(() => {
    movedTo = null;
    render();
  }, 250);
  if (move.capture) {
    window.setTimeout(() => {
      capturedSquare = null;
      boardEl.querySelectorAll(".capture-burst").forEach((burst) => burst.remove());
    }, 400);
  }
}

function countPieces(player) {
  let count = 0;
  for (const row of board) {
    count += row.filter((piece) => piece?.player === player).length;
  }
  return count;
}

function endGame(winner) {
  gameOver = true;
  currentPlayer = winner;
  const name = winner === "white" ? "White" : "Black";
  document.getElementById("modal-title").textContent = `${name} wins!`;
  document.getElementById("modal-message").textContent =
    countPieces(winner === "white" ? "black" : "white") === 0
      ? "No pieces left on the board. Well played."
      : "No legal moves left. Well played.";
  winnerPiece.className = `winner-piece ${winner}`;
  modal.hidden = false;
  render();
}

function renderLabels() {
  const columns = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
  for (const id of ["top-labels", "bottom-labels"]) {
    const el = document.getElementById(id);
    el.innerHTML = columns.map((label) => `<span>${label}</span>`).join("");
  }
  for (const id of ["left-labels", "right-labels"]) {
    const el = document.getElementById(id);
    el.innerHTML = Array.from({ length: 10 }, (_, index) =>
      `<span>${10 - index}</span>`
    ).join("");
  }
}

function render() {
  boardEl.innerHTML = "";
  whiteCapturedEl.textContent = whiteCaptured;
  blackCapturedEl.textContent = blackCaptured;
  whiteRemainingEl.textContent = `${20 - blackCaptured} pieces`;
  blackRemainingEl.textContent = `${20 - whiteCaptured} pieces`;
  whiteCard.classList.toggle("active", currentPlayer === "white" && !gameOver);
  blackCard.classList.toggle("active", currentPlayer === "black" && !gameOver);
  document.getElementById("board-status-dot").classList.toggle("black-turn", currentPlayer === "black");
  if (gameOver) {
    statusEl.textContent = `${currentPlayer[0].toUpperCase() + currentPlayer.slice(1)} wins`;
    boardHint.textContent = "Well played. Start a new game for another round.";
  } else if (pathIndex > 0) {
    statusEl.textContent = `${currentPlayer[0].toUpperCase() + currentPlayer.slice(1)} — keep jumping`;
    boardHint.textContent = "Continue with the same piece until the capture sequence ends.";
  } else if (legalTurns.some((route) => route.steps[0]?.capture)) {
    statusEl.textContent = `${currentPlayer[0].toUpperCase() + currentPlayer.slice(1)} to move`;
    boardHint.textContent = "A capture is available — the longest capture is compulsory.";
  } else {
    statusEl.textContent = `${currentPlayer[0].toUpperCase() + currentPlayer.slice(1)} to move`;
    boardHint.textContent = selected ? "Choose a highlighted square to move." : "Tap or drag a piece to see its moves.";
  }

  for (let row = 0; row < 10; row++) {
    for (let col = 0; col < 10; col++) {
      const square = document.createElement("button");
      square.type = "button";
      square.className = `square ${(row + col) % 2 ? "dark" : "light"}`;
      square.dataset.row = String(row);
      square.dataset.col = String(col);
      square.setAttribute("role", "gridcell");
      square.setAttribute("aria-label", `${String.fromCharCode(65 + col)}${10 - row}${board[row][col] ? `, ${board[row][col].player}${board[row][col].king ? " king" : " piece"}` : ""}`);

      const piece = board[row][col];
      if (piece) {
        const pieceEl = document.createElement("span");
        pieceEl.className = `piece ${piece.player}${piece.king ? " king" : ""}`;
        if (movedTo?.row === row && movedTo?.col === col) pieceEl.classList.add("moving");
        if (drag?.moved && drag.from.row === row && drag.from.col === col) pieceEl.classList.add("drag-source");
        square.appendChild(pieceEl);
      }

      if (selected?.row === row && selected?.col === col) square.classList.add("selected");
      const move = validMoves.find((item) => item.row === row && item.col === col);
      if (move) square.classList.add(move.capture ? "capture" : "move");
      if (lastMove && ((lastMove.from.row === row && lastMove.from.col === col) ||
          (lastMove.to.row === row && lastMove.to.col === col))) square.classList.add("last-move");
      if (capturedSquare?.row === row && capturedSquare?.col === col) {
        const burst = document.createElement("span");
        burst.className = "capture-burst";
        square.appendChild(burst);
      }
      square.addEventListener("click", (event) => {
        if (event.detail > 0 && lastDraggedSquare && performance.now() - lastDraggedSquare.time < 400 &&
            lastDraggedSquare.row === row && lastDraggedSquare.col === col) return;
        handleSquareClick(row, col);
      });
      boardEl.appendChild(square);
    }
  }
}

boardEl.addEventListener("pointerdown", (event) => {
  const square = event.target.closest(".square");
  if (!square || event.button !== 0 || gameOver) return;
  const row = Number(square.dataset.row);
  const col = Number(square.dataset.col);
  if (board[row][col]?.player !== currentPlayer) return;
  if (pathIndex > 0 && (selected?.row !== row || selected?.col !== col)) return;
  if (!legalTurns.some((route) => route.from.row === row && route.from.col === col) && pathIndex === 0) return;
  drag = { pointerId: event.pointerId, from: { row, col }, startX: event.clientX, startY: event.clientY, moved: false };
});

document.addEventListener("pointermove", (event) => {
  if (!drag || drag.pointerId !== event.pointerId) return;
  if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 6) {
    drag.moved = true;
    const piece = board[drag.from.row][drag.from.col];
    const ghost = document.createElement("span");
    ghost.className = `piece drag-ghost ${piece.player}${piece.king ? " king" : ""}`;
    ghost.id = "drag-ghost";
    document.body.appendChild(ghost);
    if (pathIndex === 0) selectPiece(drag.from.row, drag.from.col);
    else render();
  }
  const ghost = document.getElementById("drag-ghost");
  if (ghost) {
    ghost.style.left = `${event.clientX}px`;
    ghost.style.top = `${event.clientY}px`;
  }
});

document.addEventListener("pointerup", (event) => {
  if (!drag || drag.pointerId !== event.pointerId) return;
  const activeDrag = drag;
  drag = null;
  document.getElementById("drag-ghost")?.remove();
  if (!activeDrag.moved) return;
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest(".square");
  if (target && boardEl.contains(target)) {
    const row = Number(target.dataset.row);
    const col = Number(target.dataset.col);
    lastDraggedSquare = { row, col, time: performance.now() };
    if (!(selected?.row === row && selected?.col === col)) handleSquareClick(row, col);
  }
  render();
});

document.getElementById("new-game").addEventListener("click", newGame);
document.getElementById("mobile-new-game").addEventListener("click", newGame);
document.getElementById("play-again").addEventListener("click", newGame);
renderLabels();
newGame();
