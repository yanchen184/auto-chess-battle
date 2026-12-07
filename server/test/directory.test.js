import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDirectory } from '../src/directory.js';
import { memorySql } from './sqlite.js';

const summary = (overrides) => ({
  id: 'g1',
  creatorId: 'alice',
  creatorName: 'Alice',
  creatorCharacter: 'warrior',
  opponentId: null,
  opponentName: null,
  opponentCharacter: null,
  status: 'waiting',
  winner: null,
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});

describe('Directory', () => {
  it('每個 jti 只能用一次；過期的紀錄會清掉', () => {
    const directory = createDirectory(memorySql());
    assert.equal(directory.consumeTicket('j1', 1000, 900), true);
    assert.equal(directory.consumeTicket('j1', 1000, 900), false);
    assert.equal(directory.consumeTicket('j1', 1000, 2000), true);
  });

  it('對局索引：建立者與加入者都查得到，新的在前', () => {
    const directory = createDirectory(memorySql());
    directory.recordGame(summary({ id: 'g1', createdAt: 1 }));
    directory.recordGame(summary({ id: 'g2', createdAt: 2 }));
    directory.recordGame(summary({ id: 'g1', opponentId: 'bob', opponentName: 'Bob', opponentCharacter: 'mage', status: 'ready', updatedAt: 3 }));
    assert.deepEqual(directory.gamesOf('alice').map((g) => g.id), ['g2', 'g1']);
    assert.deepEqual(directory.gamesOf('bob').map((g) => [g.id, g.opponentCharacter, g.status]), [['g1', 'mage', 'ready']]);
    assert.deepEqual(directory.gamesOf('carol'), []);
  });

  it('角色勝率只算已結束的對局', () => {
    const directory = createDirectory(memorySql());
    directory.recordGame(summary({ id: 'g1', opponentId: 'bob', opponentCharacter: 'mage', status: 'finished', winner: 'alice' }));
    directory.recordGame(summary({ id: 'g2', opponentId: 'bob', opponentCharacter: 'mage', status: 'ready' }));
    const stats = Object.fromEntries(directory.characterStats().map((s) => [s.id, s]));
    assert.deepEqual([stats.warrior.wins, stats.warrior.losses, stats.warrior.winRate], [1, 0, 100]);
    assert.deepEqual([stats.mage.wins, stats.mage.losses], [0, 1]);
  });
});
