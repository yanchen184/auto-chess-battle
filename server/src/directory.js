/**
 * 全域紀錄：用過的票證 jti（每張票證只能用一次）與對局索引（我的對局、角色勝率）。
 * sql 是 Durable Object 的 ctx.storage.sql；exec(query, ...bindings) 回傳可 toArray() 的游標。
 */
import { computeCharacterStats } from '../../src/services/characterStats.js';

const MY_GAMES_LIMIT = 20;

export function createDirectory(sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS used_tickets (jti TEXT PRIMARY KEY, exp INTEGER NOT NULL)');
  sql.exec(`CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    creator_name TEXT NOT NULL,
    creator_character TEXT NOT NULL,
    opponent_id TEXT,
    opponent_name TEXT,
    opponent_character TEXT,
    status TEXT NOT NULL,
    winner TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);
  sql.exec('CREATE INDEX IF NOT EXISTS games_creator ON games (creator_id, created_at)');
  sql.exec('CREATE INDEX IF NOT EXISTS games_opponent ON games (opponent_id, created_at)');

  const rows = (query, ...bindings) => sql.exec(query, ...bindings).toArray();

  return {
    /** 第一次用回 true；用過回 false。過期的 jti 驗票時就會被拒，所以順便清掉。 */
    consumeTicket(jti, exp, nowSeconds = Math.floor(Date.now() / 1000)) {
      sql.exec('DELETE FROM used_tickets WHERE exp < ?', nowSeconds - 60);
      if (rows('SELECT jti FROM used_tickets WHERE jti = ?', jti).length > 0) return false;
      sql.exec('INSERT INTO used_tickets (jti, exp) VALUES (?, ?)', jti, exp);
      return true;
    },

    recordGame(summary) {
      sql.exec(
        `INSERT INTO games (id, creator_id, creator_name, creator_character, opponent_id, opponent_name, opponent_character, status, winner, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           opponent_id = excluded.opponent_id, opponent_name = excluded.opponent_name, opponent_character = excluded.opponent_character,
           status = excluded.status, winner = excluded.winner, updated_at = excluded.updated_at`,
        summary.id,
        summary.creatorId,
        summary.creatorName,
        summary.creatorCharacter,
        summary.opponentId,
        summary.opponentName,
        summary.opponentCharacter,
        summary.status,
        summary.winner,
        summary.createdAt,
        summary.updatedAt,
      );
    },

    /** 這個帳號建立或加入的對局，新的在前。 */
    gamesOf(playerId) {
      return rows(
        'SELECT * FROM games WHERE creator_id = ? OR opponent_id = ? ORDER BY created_at DESC LIMIT ?',
        playerId,
        playerId,
        MY_GAMES_LIMIT,
      ).map(toSummary);
    },

    characterStats() {
      return computeCharacterStats(rows("SELECT * FROM games WHERE status = 'finished'").map(toSummary));
    },
  };
}

const toSummary = (row) => ({
  id: row.id,
  creatorId: row.creator_id,
  creatorName: row.creator_name,
  creatorCharacter: row.creator_character,
  opponentId: row.opponent_id,
  opponentName: row.opponent_name,
  opponentCharacter: row.opponent_character,
  status: row.status,
  winner: row.winner,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});
