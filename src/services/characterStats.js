import { getAllCharacters } from '../models/characters.js';

/**
 * 依已結束對局的 Firestore 文件統計每個角色的勝敗。
 * 沒有勝者或勝者不是建立者／對手的對局不計入。
 * @param {Array<{creatorId: string, creatorCharacter: string, opponentId: string, opponentCharacter: string, winner: string|null}>} finishedGames
 * @returns {Array<{id: string, name: string, wins: number, losses: number, winRate: number|null}>}
 */
export const computeCharacterStats = (finishedGames) => {
  const tally = Object.fromEntries(getAllCharacters().map((character) => [character.id, { wins: 0, losses: 0 }]));
  const record = (characterId, field) => {
    if (tally[characterId]) {
      tally[characterId] = { ...tally[characterId], [field]: tally[characterId][field] + 1 };
    }
  };

  finishedGames.forEach((game) => {
    const sides = [
      [game.creatorId, game.creatorCharacter],
      [game.opponentId, game.opponentCharacter]
    ];
    if (!sides.some(([playerId]) => playerId && playerId === game.winner)) return;
    sides.forEach(([playerId, characterId]) => record(characterId, playerId === game.winner ? 'wins' : 'losses'));
  });

  return getAllCharacters().map(({ id, name }) => {
    const { wins, losses } = tally[id];
    const total = wins + losses;
    return { id, name, wins, losses, winRate: total ? (wins / total) * 100 : null };
  });
};
