import React from 'react';
import styled from 'styled-components';
import PropTypes from 'prop-types';
import { getCharacterById } from '../../models/characters';

const MOBILE = '(max-width: 900px)';

const SIDE_COLORS = {
  self: { accent: '#4dabf7', band: '#1c5fb8' },
  foe: { accent: '#ff6b6b', band: '#a8323e' }
};

const Hud = styled.section`
  background: #161e2d;
  border: 1px solid #2a3448;
  border-radius: 12px;
  overflow: hidden;
  min-width: 0;
`;

const Band = styled.div`
  padding: 6px 16px;
  background: ${({ band }) => band};
  color: #fff;
  font-size: 1.25rem;
  font-weight: 800;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  @media ${MOBILE} {
    padding: 4px 10px;
    font-size: 0.875rem;
  }
`;

const Body = styled.div`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  column-gap: 14px;
  padding: 12px 16px;

  @media ${MOBILE} {
    column-gap: 8px;
    padding: 8px 8px 8px;
  }
`;

const Avatar = styled.span`
  width: 72px;
  height: 72px;
  border: 1px solid #2f3a50;
  border-radius: 10px;
  background: #1f2838;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 2.25rem;
  line-height: 1;

  @media ${MOBILE} {
    width: 40px;
    height: 40px;
    border-radius: 8px;
    font-size: 1.25rem;
  }
`;

const Stats = styled.div`
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;

  @media ${MOBILE} {
    gap: 2px;
  }
`;

const Name = styled.span`
  min-width: 0;
  font-size: 1.25rem;
  font-weight: 700;
  color: #f1f3f5;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  @media ${MOBILE} {
    font-size: 0.875rem;
  }
`;

const Bar = styled.div`
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  font-size: 1rem;
  color: #c1c7d0;
  white-space: nowrap;

  @media ${MOBILE} {
    gap: 4px;
    font-size: 0.6875rem;
  }
`;

const Track = styled.div`
  position: relative;
  height: 20px;
  background: #0f1624;
  border: 1px solid #2a3448;
  border-radius: 10px;
  overflow: hidden;

  @media ${MOBILE} {
    height: 14px;
    border-radius: 7px;
  }
`;

const Fill = styled.div`
  height: 100%;
  width: ${({ percent }) => percent}%;
  background: ${({ color }) => color};
  border-radius: inherit;
  transition: width 0.4s ease;

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
`;

const Value = styled.span`
  position: absolute;
  inset: 0 12px 0 auto;
  display: flex;
  align-items: center;
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
  color: #f1f3f5;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);

  @media ${MOBILE} {
    right: 6px;
    font-size: 0.625rem;
  }
`;

const State = styled.div`
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  font-size: 1.125rem;
  font-weight: 700;
  color: ${({ ready }) => (ready ? '#51cf66' : '#adb5bd')};

  @media ${MOBILE} {
    gap: 6px;
    margin-top: 6px;
    font-size: 0.75rem;
  }
`;

const Dot = styled.span`
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: currentColor;

  @media ${MOBILE} {
    width: 8px;
    height: 8px;
  }
`;

const percentOf = (value, max) => (max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0);

const stateLabel = (player, finished) => {
  if (finished) {
    return player.health > 0 ? '存活' : '已倒下';
  }
  return player.isReady ? '已確認出牌' : '選牌中';
};

/**
 * 對局中一位玩家的狀態：身分、生命、魔力、本回合是否已確認出牌
 */
const PlayerStatus = ({ player, isCurrentPlayer, finished }) => {
  if (!player) {
    return null;
  }
  const base = getCharacterById(player.character) || player.characterData || {};
  const colors = isCurrentPlayer ? SIDE_COLORS.self : SIDE_COLORS.foe;
  const maxHealth = base.health ?? player.health;
  const maxMana = base.mana ?? player.mana;

  return (
    <Hud
      aria-label={isCurrentPlayer ? '你的狀態' : '對手狀態'}
      data-testid={isCurrentPlayer ? 'pm-hud-self' : 'pm-hud-foe'}
    >
      <Band band={colors.band}>{isCurrentPlayer ? '你' : '對手'} · {base.name}</Band>
      <Body>
        <Avatar aria-hidden="true">{base.avatar}</Avatar>
        <Stats>
          <Name title={player.name}>{player.name}</Name>
          <Bar>
            <span>生命</span>
            <Track>
              <Fill color="#f0525e" percent={percentOf(player.health, maxHealth)} />
              <Value>{player.health}/{maxHealth}</Value>
            </Track>
          </Bar>
          <Bar>
            <span>魔力</span>
            <Track>
              <Fill color="#2f80ed" percent={percentOf(player.mana, maxMana)} />
              <Value>{player.mana}/{maxMana}</Value>
            </Track>
          </Bar>
        </Stats>
        <State ready={finished ? player.health > 0 : player.isReady}>
          <Dot aria-hidden="true" />
          {stateLabel(player, finished)}
        </State>
      </Body>
    </Hud>
  );
};

PlayerStatus.propTypes = {
  player: PropTypes.object,
  isCurrentPlayer: PropTypes.bool,
  finished: PropTypes.bool
};

export default PlayerStatus;
