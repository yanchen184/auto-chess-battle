import React from 'react';
import styled, { keyframes } from 'styled-components';
import PropTypes from 'prop-types';
import { BOARD_SIZE } from '../../services/roundEngine';
import { getCharacterById } from '../../models/characters';

const CELL = 'var(--cell)';

const Grid = styled.div`
  --cell: 82px;
  position: relative;
  display: grid;
  grid-template-columns: repeat(${BOARD_SIZE}, ${CELL});
  grid-template-rows: repeat(${BOARD_SIZE}, ${CELL});
  gap: 10px;
  padding: 6px;
  background: #1b1d23;
  border: 1px solid #343a46;
  border-radius: 12px;
  width: max-content;
  margin: 0 auto;

  @media (max-width: 900px) {
    --cell: 50px;
    gap: 4px;
    padding: 0;
    background: transparent;
    border: none;
  }
`;

const Cell = styled.div`
  position: relative;
  border-radius: 8px;
  background: ${({ trail }) => (trail ? '#2f3a4d' : '#2b2f38')};
  outline: ${({ trail }) => (trail ? '1px dashed #74c0fc' : 'none')};
  outline-offset: -4px;
  display: flex;
  align-items: center;
  justify-content: center;

  @media (max-width: 900px) {
    background: ${({ trail }) => (trail ? '#22344d' : '#132337')};
    box-shadow: inset 0 0 0 1px #2f455d;
  }
`;

const flash = keyframes`
  0% { opacity: 0.85; }
  100% { opacity: 0.35; }
`;

const AttackMark = styled.div`
  position: absolute;
  inset: 0;
  border-radius: 8px;
  background: ${({ hit }) => (hit ? 'rgba(255, 107, 107, 0.55)' : 'rgba(255, 107, 107, 0.18)')};
  border: 2px solid ${({ hit }) => (hit ? '#ff6b6b' : 'rgba(255, 107, 107, 0.45)')};
  animation: ${flash} 0.9s ease-out forwards;
  pointer-events: none;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
    opacity: 0.5;
  }
`;

const Damage = styled.span`
  position: absolute;
  top: 4px;
  right: 6px;
  font-size: 0.75rem;
  font-weight: 700;
  color: #ffe3e3;
`;

const Token = styled.div`
  position: relative;
  z-index: 1;
  width: 76%;
  height: 76%;
  border-radius: 50%;
  background: ${({ color }) => color};
  box-shadow: 0 0 0 3px ${({ ring }) => ring}, 0 4px 10px rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: calc(${CELL} * 0.36);
`;

const Facing = styled.span`
  position: absolute;
  ${({ side }) => side}: -10px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 0.7rem;
  color: ${({ ring }) => ring};
`;

const Caption = styled.p`
  margin: 6px 0 0;
  text-align: center;
  font-size: 0.75rem;
  color: #868e96;
`;

const RING = { self: '#4dabf7', foe: '#ff6b6b' };

const keyOf = (x, y) => `${x},${y}`;

/**
 * 5×5 棋盤：雙方棋子、朝向，以及上一回合的移動路徑與攻擊範圍
 * lastActions 為 moveHistory 最後一筆的 actions
 */
const GameBoard = ({ self, opponent, lastActions }) => {
  const trail = new Set();
  const attacks = new Map();
  (lastActions || []).forEach((action) => {
    if (action.type === 'move') {
      trail.add(keyOf(action.from.x, action.from.y));
    }
    if (action.type === 'attack') {
      action.affectedPositions.forEach((p) => {
        const k = keyOf(p.x, p.y);
        const prev = attacks.get(k);
        attacks.set(k, { hit: p.hit || prev?.hit, damage: (prev?.damage || 0) + (p.hit ? p.damage : 0) });
      });
    }
  });

  const pieces = [
    { player: self, ring: RING.self },
    { player: opponent, ring: RING.foe }
  ].filter(({ player }) => player?.position);

  const pieceAt = (x, y) => pieces.find(({ player }) => player.position.x === x && player.position.y === y);

  const cells = [];
  for (let y = 0; y < BOARD_SIZE; y++) {
    for (let x = 0; x < BOARD_SIZE; x++) {
      const k = keyOf(x, y);
      const piece = pieceAt(x, y);
      const attack = attacks.get(k);
      const character = piece && getCharacterById(piece.player.character);
      const seat = piece?.player.seat || 1;
      cells.push(
        <Cell key={k} trail={trail.has(k) && !piece} data-testid={`cell-${k}`}>
          {attack && (
            <AttackMark hit={attack.hit}>
              {attack.damage > 0 && <Damage>-{attack.damage}</Damage>}
            </AttackMark>
          )}
          {piece && (
            <Token color={character?.color || '#868e96'} ring={piece.ring} aria-label={`${piece.player.name}（${character?.name}）`}>
              <span aria-hidden="true">{character?.avatar}</span>
              <Facing side={seat === 1 ? 'right' : 'left'} ring={piece.ring} aria-hidden="true">
                {seat === 1 ? '▶' : '◀'}
              </Facing>
            </Token>
          )}
        </Cell>
      );
    }
  }

  return (
    <div>
      <Grid role="grid" aria-label="棋盤">{cells}</Grid>
      {lastActions?.length > 0 && <Caption>虛線格：上回合起點　紅格：上回合攻擊範圍</Caption>}
    </div>
  );
};

GameBoard.propTypes = {
  self: PropTypes.object,
  opponent: PropTypes.object,
  lastActions: PropTypes.arrayOf(PropTypes.object)
};

export default GameBoard;
