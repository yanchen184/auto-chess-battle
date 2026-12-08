import React from 'react';
import styled, { keyframes } from 'styled-components';
import PropTypes from 'prop-types';
import { BOARD_SIZE } from '../../services/roundEngine';
import { getCharacterById } from '../../models/characters';

const CELL = 'var(--cell)';

const Grid = styled.div`
  --cell: 99px;
  position: relative;
  display: grid;
  grid-template-columns: repeat(${BOARD_SIZE}, ${CELL});
  grid-template-rows: repeat(${BOARD_SIZE}, ${CELL});
  gap: 8px;
  padding: 14px;
  background: #0d1420;
  border: 3px solid #e5b33e;
  border-radius: 14px;
  width: max-content;
  margin: 0 auto;

  @media (max-width: 900px) {
    --cell: 60px;
    gap: 6px;
    padding: 10px;
    border-width: 2px;
    border-radius: 12px;
  }
`;

const Cell = styled.div`
  position: relative;
  border-radius: 6px;
  background: #172033;
  box-shadow: ${({ trail }) => (trail ? 'none' : 'inset 0 0 0 1px #2a3850')};
  outline: ${({ trail }) => (trail ? '2px dashed rgba(241, 243, 245, 0.75)' : 'none')};
  outline-offset: -2px;
  display: flex;
  align-items: center;
  justify-content: center;
`;

const flash = keyframes`
  0% { opacity: 0.6; }
  100% { opacity: 1; }
`;

const AttackMark = styled.div`
  position: absolute;
  inset: 0;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${({ hit }) => (hit ? 'rgba(168, 40, 52, 0.55)' : 'rgba(168, 40, 52, 0.22)')};
  border: 2px solid ${({ hit }) => (hit ? '#e0525e' : 'rgba(224, 82, 94, 0.5)')};
  animation: ${flash} 0.6s ease-out forwards;
  pointer-events: none;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const Damage = styled.span`
  font-size: calc(${CELL} * 0.36);
  font-weight: 800;
  color: #ff6b6b;
  font-variant-numeric: tabular-nums;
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
  margin: 10px 0 0;
  text-align: center;
  font-size: 0.9375rem;
  color: #c1c7d0;
  word-spacing: 0.5em;

  @media (max-width: 900px) {
    font-size: 0.8125rem;
  }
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
    <div data-testid="pm-board">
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
