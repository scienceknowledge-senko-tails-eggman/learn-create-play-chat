/*
 * Play Pillar — Chess computer player
 * What it does: Picks a move for the computer side with a small search.
 * Branch: pillar/play (merges to main)
 * Connects to: ../games.js
 */
const values = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

function evaluation(game) {
  if (game.isCheckmate()) return game.turn() === 'b' ? -100000 : 100000;
  if (game.isDraw()) return 0;
  return game.board().flat().reduce((score, piece) => {
    if (!piece) return score;
    const center = 7 - Math.abs(piece.square.charCodeAt(0) - 100.5) - Math.abs(Number(piece.square[1]) - 4.5);
    return score + (piece.color === 'b' ? 1 : -1) * (values[piece.type] + (piece.type === 'k' ? -2 : 4) * center);
  }, 0);
}

export function computerMove(game) {
  let best = -Infinity;
  let choice;
  for (const move of game.moves({ verbose: true })) {
    game.move(move);
    let score = Infinity;
    if (game.isGameOver()) score = evaluation(game);
    else {
      for (const reply of game.moves({ verbose: true })) {
        game.move(reply);
        score = Math.min(score, evaluation(game));
        game.undo();
        // A tie keeps the earlier move. More replies can only lower this score.
        if (score <= best) break;
      }
    }
    game.undo();
    if (score > best) {
      best = score;
      choice = move;
    }
  }
  return choice;
}
