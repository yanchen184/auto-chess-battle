// 規則矩陣：每張卡 × 每個格子 × 兩個座位逐一比對方向表，再用帶種子的隨機對局檢查結算的不變量與座位對稱。
import { AllCards } from '../models/cards';
import { getCharacterById } from '../models/characters';
import {
  BOARD_SIZE, calculateAttackEffect, calculateNewPosition, resolveRound
} from '../services/roundEngine';
import { legalSelections, seededRandom } from '../services/selfPlay';
import { boardWith, match, player } from '../testSupport/gameFixtures';

const CELLS = Array.from({ length: BOARD_SIZE * BOARD_SIZE }, (_, i) => ({ x: i % BOARD_SIZE, y: Math.floor(i / BOARD_SIZE) }));
const SEATS = [1, 2];
const inBoard = ({ x, y }) => x >= 0 && x < BOARD_SIZE && y >= 0 && y < BOARD_SIZE;
const reflect = ({ x, y }) => ({ x: BOARD_SIZE - 1 - x, y: BOARD_SIZE - 1 - y });
const key = ({ x, y }) => `${x},${y}`;
const movementCards = Object.values(AllCards).filter((c) => c.type === 'movement');
const attackCards = Object.values(AllCards).filter((c) => c.type === 'attack');

// 座位 1 面向 +x、左手邊 −y；座位 2 面向 −x、左手邊 +y
const DIRECTION = {
  1: { forward: [1, 0], backward: [-1, 0], left: [0, -1], right: [0, 1] },
  2: { forward: [-1, 0], backward: [1, 0], left: [0, 1], right: [0, -1] }
};

describe('L3 移動卡 × 格子 × 座位', () => {
  test.each(movementCards.map((c) => [c.id, c]))('MATRIX-MOVE %s 依方向表移動，出界回傳 null', (_, card) => {
    for (const seat of SEATS) {
      for (const cell of CELLS) {
        const [dx, dy] = DIRECTION[seat][card.direction];
        const target = { x: cell.x + dx * card.range, y: cell.y + dy * card.range };
        expect(calculateNewPosition(cell, card, seat)).toEqual(inBoard(target) ? target : null);
      }
    }
  });
});

describe('L3 攻擊卡 × 格子 × 座位', () => {
  // 3×3 範圍中心是自己所在格，第 0 列是前方，第 0 欄是左手邊
  const expectedCells = (card, cell, seat) => {
    const [fx] = DIRECTION[seat].forward;
    const [, ly] = DIRECTION[seat].left;
    const result = [];
    card.pattern.forEach((row, r) => row.forEach((on, c) => {
      const target = { x: cell.x + fx * (1 - r), y: cell.y + ly * (1 - c) };
      if (on === 1 && inBoard(target)) result.push(key(target));
    }));
    return result.sort();
  };

  test.each(attackCards.map((c) => [c.id, c]))('MATRIX-ATK %s 範圍符合樣式、兩座位互為鏡像', (_, card) => {
    for (const seat of SEATS) {
      for (const cell of CELLS) {
        const board = boardWith({ me: cell });
        const cells = calculateAttackEffect(board, cell, card, seat).map(key).sort();
        expect(cells).toEqual(expectedCells(card, cell, seat));
        const mirrored = calculateAttackEffect(boardWith({ me: reflect(cell) }), reflect(cell), card, 3 - seat)
          .map((p) => key(reflect(p))).sort();
        expect(mirrored).toEqual(cells);
      }
    }
  });

  test('MATRIX-ATK-HIT 只有對手所在格算命中，自己所在格不算', () => {
    const card = attackCards.find((c) => c.id === 'attack_meteor');
    const board = boardWith({ me: { x: 2, y: 2 }, foe: { x: 3, y: 1 } });
    const hits = calculateAttackEffect(board, { x: 2, y: 2 }, card, 1).filter((p) => p.hit).map(key);
    expect(hits).toEqual(['3,1']);
  });
});

describe('L3 魔力只在動作生效時扣除', () => {
  const seat1 = (overrides) => player('a', 'warrior', { seat: 1, ...overrides });
  const seat2 = (overrides) => player('b', 'rogue', { seat: 2, position: { x: 4, y: 2 }, ...overrides });
  const run = (a, b, selections) => resolveRound(match([a, b]), selections, 0).state.players;

  test('MATRIX-MANA-01 出界的移動不扣魔力', () => {
    const players = run(seat1({ position: { x: 0, y: 0 }, mana: 30 }), seat2(), { a: ['move_left_1', 'move_backward_1'], b: ['move_left_1'] });
    expect(players.a.position).toEqual({ x: 0, y: 0 });
    expect(players.a.mana).toBe(30 + 40);
  });

  test('MATRIX-MANA-02 走進對手所在格的移動不扣魔力', () => {
    const players = run(seat1({ position: { x: 3, y: 2 }, mana: 30 }), seat2(), { a: ['move_forward_1'], b: ['move_left_1'] });
    expect(players.a.position).toEqual({ x: 3, y: 2 });
    expect(players.a.mana).toBe(70);
  });

  test('MATRIX-MANA-03 範圍全在棋盤外的攻擊不扣魔力；有範圍但沒打中仍扣', () => {
    const players = run(
      seat1({ position: { x: 4, y: 0 }, mana: 30 }),
      seat2({ position: { x: 0, y: 4 }, mana: 60 }),
      { a: ['attack_bash'], b: ['attack_backstab', 'attack_fan_of_knives'] }
    );
    expect(players.a.mana).toBe(30 + 40);
    // 背刺打 (−1,4) 出界不扣；刀扇範圍只有 (0,3) 在棋盤內，沒打中仍扣 35
    expect(players.b.mana).toBe(60 - 35 + 50);
  });
});

// 帶種子的隨機對局：每回合雙方隨機出合法牌
const randomGames = (count, seed, onRound) => {
  const random = seededRandom(seed);
  const ids = ['warrior', 'mage', 'rogue'];
  const pick = (list) => list[Math.floor(random() * list.length)];
  for (let g = 0; g < count; g++) {
    let game = match([
      player('a', pick(ids), { seat: 1, position: { x: 0, y: 2 }, isReady: false }),
      player('b', pick(ids), { seat: 2, position: { x: 4, y: 2 }, isReady: false })
    ]);
    for (let round = 0; round < 60 && game.status !== 'finished'; round++) {
      const selections = { a: pick(legalSelections(game.players.a)), b: pick(legalSelections(game.players.b)) };
      const result = resolveRound(game, selections, round);
      onRound(game, selections, result);
      game = result.state;
    }
  }
};

describe('L1 隨機對局的結算不變量', () => {
  test('INV-01 不改動輸入、同輸入同輸出、生命魔力有上下界、位置在棋盤內且不重疊、結束條件一致', () => {
    let rounds = 0;
    randomGames(150, 7, (game, selections, result) => {
      rounds += 1;
      const before = JSON.stringify(game);
      expect(JSON.stringify(resolveRound(game, selections, 0).state)).toBe(JSON.stringify(resolveRound(game, selections, 0).state));
      expect(JSON.stringify(game)).toBe(before);
      const { players } = result.state;
      Object.values(players).forEach((p) => {
        const base = getCharacterById(p.character);
        expect(p.health).toBeGreaterThanOrEqual(0);
        expect(p.health).toBeLessThanOrEqual(game.players[p.id].health);
        expect(p.mana).toBeGreaterThanOrEqual(0);
        expect(p.mana).toBeLessThanOrEqual(base.mana);
        expect(inBoard(p.position)).toBe(true);
      });
      expect(key(players.a.position)).not.toBe(key(players.b.position));
      const anyDown = players.a.health === 0 || players.b.health === 0;
      expect(result.isGameOver).toBe(anyDown);
      expect(result.state.status).toBe(anyDown ? 'finished' : 'ready');
      if (anyDown) {
        const alive = ['a', 'b'].filter((id) => players[id].health > 0);
        if (alive.length === 1) {
          expect(result.winner).toBe(alive[0]);
        } else {
          // 雙方歸零：比本回合各自造成的傷害
          const dealt = { a: 0, b: 0 };
          result.state.moveHistory.at(-1).actions
            .filter((a) => a.type === 'attack')
            .forEach((a) => {
              const card = AllCards[a.cardId];
              dealt[a.playerId] += a.affectedPositions.filter((p) => p.hit).length * card.damage;
            });
          const expected = dealt.a === dealt.b ? null : dealt.a > dealt.b ? 'a' : 'b';
          expect(result.winner).toBe(expected);
        }
      }
      expect(result.state.moveHistory).toHaveLength(result.round);
    });
    expect(rounds).toBeGreaterThan(500);
  });
});

describe('L1 座位對稱', () => {
  // 把整局 180° 旋轉並交換座位：a 改坐座位 2、b 改坐座位 1
  const mirrorGame = (game) => match([
    { ...game.players.a, seat: 2, position: reflect(game.players.a.position) },
    { ...game.players.b, seat: 1, position: reflect(game.players.b.position) }
  ], { currentRound: game.currentRound });

  // 只看自己的移動卡、忽略對手時會經過的格子（含起點）
  const pathOf = (p, cardIds, seat) => {
    const cells = [p.position];
    cardIds.map((id) => AllCards[id]).filter((c) => c.type === 'movement').forEach((card) => {
      const next = calculateNewPosition(cells[cells.length - 1], card, seat);
      if (next) cells.push(next);
    });
    return cells.map(key);
  };

  test('SYM-01 雙方移動路徑不交會時，鏡像局面的結算互為鏡像', () => {
    let compared = 0;
    let crossing = 0;
    randomGames(150, 11, (game, selections, result) => {
      const pathA = pathOf(game.players.a, selections.a, 1);
      const pathB = pathOf(game.players.b, selections.b, 2);
      if (pathA.some((cell) => pathB.includes(cell))) {
        crossing += 1;
        return;
      }
      compared += 1;
      const mirrored = resolveRound(mirrorGame(game), selections, 0);
      ['a', 'b'].forEach((id) => {
        const original = result.state.players[id];
        const other = mirrored.state.players[id];
        expect(other.position).toEqual(reflect(original.position));
        expect({ health: other.health, mana: other.mana }).toEqual({ health: original.health, mana: original.mana });
      });
      expect(mirrored.winner).toBe(result.winner);
    });
    expect(compared).toBeGreaterThan(500);
    expect(crossing / (compared + crossing)).toBeLessThan(0.2);
  });

  test('SYM-02 雙方搶同一格時座位 1 先走，座位 2 的移動不生效也不扣魔力', () => {
    const game = match([
      player('a', 'warrior', { seat: 1, position: { x: 1, y: 2 }, mana: 30 }),
      player('b', 'rogue', { seat: 2, position: { x: 3, y: 2 }, mana: 30 })
    ]);
    const { players } = resolveRound(game, { a: ['move_forward_1'], b: ['move_forward_1'] }, 0).state;
    expect(players.a.position).toEqual({ x: 2, y: 2 });
    expect(players.b.position).toEqual({ x: 3, y: 2 });
    expect(players.a.mana).toBe(30 - 10 + 40);
    expect(players.b.mana).toBe(30 + 50);
  });
});

describe('L3 同回合雙方歸零：比該回合造成的總傷害', () => {
  // 面對面相鄰：座位 1 在 (1,2) 面向 +x，座位 2 在 (2,2) 面向 −x，彼此都在對方正前方
  const duel = (healthA, healthB) => match([
    player('a', 'warrior', { seat: 1, position: { x: 1, y: 2 }, health: healthA, mana: 200 }),
    player('b', 'rogue', { seat: 2, position: { x: 2, y: 2 }, health: healthB, mana: 200 })
  ]);
  const damageOf = (id) => AllCards[id].damage;

  test('TIE-01 雙方歸零且 a 造成的傷害較多，a 勝', () => {
    const a = ['attack_bash'];
    const b = ['attack_backstab'];
    expect(damageOf('attack_bash')).not.toBe(damageOf('attack_backstab'));
    const result = resolveRound(duel(1, 1), { a, b }, 0);
    expect(result.state.players.a.health).toBe(0);
    expect(result.state.players.b.health).toBe(0);
    const more = damageOf('attack_bash') > damageOf('attack_backstab') ? 'a' : 'b';
    expect(result.isGameOver).toBe(true);
    expect(result.winner).toBe(more);
    expect(result.state.winner).toBe(more);
  });

  test('TIE-02 雙方歸零且造成的傷害相同，平手', () => {
    const game = match([
      player('a', 'warrior', { seat: 1, position: { x: 1, y: 2 }, health: 1, mana: 200 }),
      player('b', 'warrior', { seat: 2, position: { x: 2, y: 2 }, health: 1, mana: 200 })
    ]);
    const result = resolveRound(game, { a: ['attack_bash'], b: ['attack_bash'] }, 0);
    expect(result.isGameOver).toBe(true);
    expect(result.winner).toBeNull();
    expect(result.state.winner).toBeNull();
  });

  test('TIE-03 比的是造成的傷害，不是剩餘生命：生命多扣得多的一方仍可能勝', () => {
    const big = damageOf('attack_bash') > damageOf('attack_backstab') ? 'a' : 'b';
    const result = resolveRound(duel(1, 1), { a: ['attack_bash'], b: ['attack_backstab'] }, 0);
    expect(result.winner).toBe(big);
  });

  test('TIE-04 只有一方歸零時照常由存活者勝，不看傷害', () => {
    const result = resolveRound(duel(500, 1), { a: ['attack_bash'], b: ['attack_backstab'] }, 0);
    expect(result.winner).toBe('a');
  });
});
