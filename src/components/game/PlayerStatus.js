import React from 'react';
import styled from 'styled-components';
import PropTypes from 'prop-types';
import { getCharacterById } from '../../models/characters';

const SIDE_COLORS = {
  self: { accent: '#4dabf7', band: '#1c5fb8' },
  foe: { accent: '#ff6b6b', band: '#a8323e' }
};

const Hud = styled.section`
  background: #1d2433;
  border: 1px solid ${({ accent }) => accent}55;
  border-radius: 12px;
  overflow: hidden;
  min-width: 0;
`;

const Band = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  background: ${({ band }) => band};
  color: #fff;

  @media (max-width: 900px) {
    padding: 4px 8px;
    line-height: 1.2;
  }
`;

const Side = styled.span`
  font-size: 1.5rem;
  font-weight: 800;
  white-space: nowrap;

  @media (max-width: 900px) {
    font-size: 1rem;
  }
`;

const Avatar = styled.span`
  font-size: 1.25rem;
  line-height: 1;

  @media (max-width: 900px) {
    font-size: 1rem;
  }
`;

const Name = styled.span`
  margin-left: auto;
  min-width: 0;
  font-size: 0.875rem;
  font-weight: 600;
  opacity: 0.9;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  @media (max-width: 900px) {
    display: none;
  }
`;

const Body = styled.div`
  padding: 10px 14px 12px;

  @media (max-width: 900px) {
    padding: 5px 8px 6px;
  }
`;

const Bar = styled.div`
  display: grid;
  grid-template-columns: auto 5.5em 1fr;
  align-items: center;
  gap: 8px;
  font-size: 1rem;
  color: #c1c7d0;
  white-space: nowrap;

  & + & {
    margin-top: 12px;
  }

  @media (max-width: 900px) {
    grid-template-columns: auto auto 1fr;
    gap: 6px;
    font-size: 0.75rem;
    line-height: 1.25;

    & + & {
      margin-top: 3px;
    }
  }
`;

const Track = styled.div`
  height: 14px;
  background: #343b4c;
  border-radius: 7px;
  overflow: hidden;

  @media (max-width: 900px) {
    height: 8px;
    border-radius: 4px;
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
  font-variant-numeric: tabular-nums;
  color: #f1f3f5;
  white-space: nowrap;
`;

const State = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  font-size: 1rem;
  color: ${({ ready }) => (ready ? '#8ce99a' : '#adb5bd')};

  @media (max-width: 900px) {
    gap: 6px;
    margin-top: 3px;
    font-size: 0.75rem;
    line-height: 1.2;
  }
`;

const Dot = styled.span`
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: currentColor;

  @media (max-width: 900px) {
    width: 7px;
    height: 7px;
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
    <Hud accent={colors.accent} aria-label={isCurrentPlayer ? '你的狀態' : '對手狀態'}>
      <Band band={colors.band}>
        <Side>{isCurrentPlayer ? '你' : '對手'} · {base.name}</Side>
        <Avatar aria-hidden="true">{base.avatar}</Avatar>
        <Name title={player.name}>{player.name}</Name>
      </Band>
      <Body>
        <Bar>
          <span>生命</span>
          <Value>{player.health}/{maxHealth}</Value>
          <Track><Fill color="#ff6b6b" percent={percentOf(player.health, maxHealth)} /></Track>
        </Bar>
        <Bar>
          <span>魔力</span>
          <Value>{player.mana}/{maxMana}</Value>
          <Track><Fill color="#4dabf7" percent={percentOf(player.mana, maxMana)} /></Track>
        </Bar>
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
