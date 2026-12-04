import { getCharacterById } from '../models/characters';

export const emptyBoard = () =>
  Array.from({ length: 5 }, () =>
    Array.from({ length: 5 }, () => ({ playerId: null, entityType: null }))
  );

export const boardWith = (positions) =>
  emptyBoard().map((row, y) =>
    row.map((cell, x) => {
      const entry = Object.entries(positions).find(([, pos]) => pos.x === x && pos.y === y);
      return entry ? { playerId: entry[0], entityType: 'player' } : cell;
    })
  );

export const player = (id, character, overrides = {}) => {
  const characterData = getCharacterById(character);
  return {
    id,
    name: id,
    character,
    characterData,
    position: { x: 0, y: 2 },
    health: characterData.health,
    mana: characterData.mana,
    selectedCards: [],
    isReady: true,
    ...overrides
  };
};

export const match = (players, overrides = {}) => ({
  id: 'game-1',
  status: 'ready',
  players: Object.fromEntries(players.map((p) => [p.id, p])),
  currentRound: 0,
  boardState: emptyBoard(),
  moveHistory: [],
  ...overrides
});
