import React, { useState } from 'react';
import styled from 'styled-components';
import PropTypes from 'prop-types';
import { getCardById } from '../../models/cards';

const Panel = styled.section`
  background: #141b29;
  border: 1px solid #2a3448;
  border-radius: 12px;
  padding: 4px 18px;
`;

const Toggle = styled.button`
  width: 100%;
  min-height: 44px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: none;
  border: none;
  color: #f2c14e;
  font: inherit;
  font-size: 1.375rem;
  font-weight: 800;
  cursor: pointer;
  padding: 0;

  &:focus-visible {
    outline: 2px solid #a5d8ff;
    outline-offset: 2px;
  }
`;

const RoundNote = styled.span`
  margin-left: 6px;
  font-size: 1rem;
  font-weight: 600;
  color: #adb5bd;
`;

const Chevron = styled.span`
  color: #868e96;
  transition: transform 0.15s ease;
  transform: rotate(${({ open }) => (open ? '180deg' : '0deg')});
`;

const List = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0 0 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 1.0625rem;
`;

const Line = styled.li`
  display: flex;
  gap: 8px;
  align-items: baseline;
`;

const Who = styled.span`
  flex: none;
  font-weight: 700;
  color: ${({ self }) => (self ? '#74c0fc' : '#ff8787')};
`;

const Result = styled.span`
  color: ${({ tone }) => ({ hit: '#ffa8a8', miss: '#868e96' }[tone] || '#ced4da')};
`;

const Empty = styled.p`
  margin: 0;
  padding: 0 0 12px;
  font-size: 1rem;
  color: #868e96;
`;

const describe = (action, selfId) => {
  const self = action.playerId === selfId;
  const card = getCardById(action.cardId);
  const name = card?.name || action.cardId;
  if (action.type === 'move') {
    return { self, text: name, tone: 'move' };
  }
  const damage = (action.affectedPositions || []).filter((p) => p.hit).reduce((sum, p) => sum + p.damage, 0);
  if (damage > 0) {
    return { self, text: `${name} → 命中${self ? '對手' : '你'} −${damage}`, tone: 'hit' };
  }
  return { self, text: `${name} 未命中`, tone: 'miss' };
};

/**
 * 上回合紀錄：依結算順序列出雙方移動與攻擊結果
 */
const BattleLog = ({ round, actions, selfId, defaultOpen }) => {
  const [open, setOpen] = useState(defaultOpen);
  const lines = (actions || []).map((action) => describe(action, selfId));

  return (
    <Panel aria-label="上回合紀錄" data-testid="pm-log">
      <Toggle type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span>戰鬥紀錄{round > 0 && <RoundNote>第 {round} 回合</RoundNote>}</span>
        <Chevron open={open} aria-hidden="true">⌄</Chevron>
      </Toggle>
      {open && (lines.length > 0 ? (
        <List>
          {lines.map((line, i) => (
            <Line key={i}>
              <Who self={line.self}>{line.self ? '你' : '對手'}</Who>
              <Result tone={line.tone}>{line.text}</Result>
            </Line>
          ))}
        </List>
      ) : (
        <Empty>{round > 0 ? '雙方都沒有出手' : '第一回合結算後會顯示在這裡'}</Empty>
      ))}
    </Panel>
  );
};

BattleLog.propTypes = {
  round: PropTypes.number,
  actions: PropTypes.arrayOf(PropTypes.object),
  selfId: PropTypes.string,
  defaultOpen: PropTypes.bool
};

BattleLog.defaultProps = {
  round: 0,
  actions: [],
  selfId: null,
  defaultOpen: true
};

export default BattleLog;
