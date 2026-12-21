import React from 'react';
import styled from 'styled-components';
import PropTypes from 'prop-types';
import { cardIconForSeat } from '../../utils/facingDisplay';

const Panel = styled.section`
  background: #141b29;
  border: 1px solid #2a3448;
  border-radius: 12px;
  padding: 14px 18px 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;

  @media (max-width: 900px) {
    gap: 8px;
    padding: 10px 10px 0;
    border-radius: 12px;
  }
`;

const Header = styled.div`
  order: -2;
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
`;

const Title = styled.h3`
  margin: 0;
  font-size: 1.625rem;
  font-weight: 800;

  @media (max-width: 900px) {
    font-size: 0.9375rem;
  }
`;

const ManaLeft = styled.span`
  font-size: 1.5rem;
  font-weight: 800;
  color: #4dabf7;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;

  @media (max-width: 900px) {
    font-size: 0.875rem;
  }
`;

const SubTitle = styled.h4`
  margin: -6px 0 0;
  font-size: 1.25rem;
  font-weight: 700;
  color: #f2c14e;
  text-align: left;

  @media (max-width: 900px) {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.2;
  }
`;

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 900px) {
    gap: 8px;
  }
`;

const Card = styled.button`
  position: relative;
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr);
  align-items: center;
  align-content: center;
  gap: 8px 10px;
  min-height: 96px;
  padding: 10px 14px;
  text-align: left;
  color: #f1f3f5;
  background: ${({ selected }) => (selected ? '#16263d' : '#1a2232')};
  border: 2px solid ${({ selected }) => (selected ? '#339af0' : '#2f3a50')};
  border-radius: 10px;
  cursor: pointer;
  font: inherit;
  transition: border-color 0.15s ease, background 0.15s ease, transform 0.1s ease;

  &:hover:not(:disabled) {
    border-color: ${({ selected }) => (selected ? '#74c0fc' : '#4a5468')};
  }

  &:active:not(:disabled) {
    transform: scale(0.98);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.45;
  }

  &:focus-visible {
    outline: 2px solid #a5d8ff;
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }

  @media (max-width: 900px) {
    grid-template-columns: 24px minmax(0, 1fr);
    gap: 4px 6px;
    min-height: 60px;
    padding: 6px 8px;
  }
`;

const Icon = styled.span`
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: #1f3a5f;
  font-size: 1.375rem;
  line-height: 1;

  @media (max-width: 900px) {
    width: 24px;
    height: 24px;
    font-size: 0.875rem;
  }
`;

const Name = styled.span`
  font-size: 1.375rem;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;

  @media (max-width: 900px) {
    font-size: 0.9375rem;
  }
`;

const Meta = styled.span`
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font-size: 0.875rem;

  @media (max-width: 900px) {
    gap: 4px;
    font-size: 0.6875rem;
  }
`;

const Pill = styled.span`
  padding: 2px 8px;
  border-radius: 6px;
  background: ${({ bg }) => bg};
  color: ${({ fg }) => fg};
  font-weight: ${({ strong }) => (strong ? 700 : 400)};
  white-space: nowrap;

  @media (max-width: 900px) {
    padding: 1px 5px;
  }
`;

const Badge = styled.span`
  position: absolute;
  top: 6px;
  right: 6px;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: #4dabf7;
  color: #0b1a2b;
  font-size: 0.75rem;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
`;

const Confirm = styled.button`
  width: 100%;
  margin-top: auto;
  min-height: 66px;
  border: 1px solid ${({ disabled }) => (disabled ? '#4a5468' : '#228be6')};
  border-radius: 10px;
  background: ${({ disabled }) => (disabled ? '#2a3242' : '#228be6')};
  color: ${({ disabled }) => (disabled ? '#8a93a6' : '#ffffff')};
  font-size: 1.5rem;
  font-weight: 700;
  cursor: ${({ disabled }) => (disabled ? 'not-allowed' : 'pointer')};

  &:hover:not(:disabled) {
    background: #1c7ed6;
  }

  &:focus-visible {
    outline: 2px solid #a5d8ff;
    outline-offset: 2px;
  }

  @media (max-width: 900px) {
    min-height: 50px;
    font-size: 1.25rem;
  }
`;

const ConfirmBar = styled.div`
  display: contents;

  @media (max-width: 900px) {
    display: flex;
    flex-direction: column;
    gap: 8px;
    position: ${({ $confirmed }) => ($confirmed ? 'static' : 'sticky')};
    bottom: 0;
    margin: 0 -10px;
    padding: 8px 10px calc(8px + env(safe-area-inset-bottom));
    background: rgba(20, 26, 38, 0.94);
    backdrop-filter: blur(8px);
    border-top: 1px solid #2e3647;
    z-index: 5;
  }
`;

const BarHint = styled.p`
  order: -1;
  margin: -8px 0 0;
  font-size: 1.0625rem;
  font-weight: 600;
  color: ${({ color }) => color};
  text-align: left;

  @media (max-width: 900px) {
    order: 0;
    margin: 0;
    font-size: 1rem;
    font-weight: 400;
    text-align: center;
  }
`;

const TYPE_LABEL = { movement: '移動', attack: '攻擊' };

/**
 * 選牌面板：卡池依固定順序排列，點卡片切換選取，徽章標示出牌順序
 */
const CardSelection = ({
  availableCards,
  selectedCards,
  onSelectCard,
  onConfirmSelection,
  selectionConfirmed,
  player,
  seat,
  maxSelections,
  hint,
  hintColor
}) => {
  const selectedCost = selectedCards.reduce((sum, card) => sum + card.manaCost, 0);
  const mana = player?.mana ?? 0;
  const orderOf = (card) => selectedCards.findIndex((c) => c.id === card.id);

  const canToggle = (card) => {
    if (selectionConfirmed || !player) return false;
    if (orderOf(card) >= 0) return true;
    return selectedCards.length < maxSelections && mana >= selectedCost + card.manaCost;
  };

  return (
    <Panel aria-label="選牌" data-testid="pm-cards">
      <Header>
        <Title>已選擇卡牌 ({selectedCards.length}/{maxSelections})</Title>
        <ManaLeft>魔力 {mana - selectedCost} / {mana}</ManaLeft>
      </Header>
      <SubTitle>可用卡牌</SubTitle>
      <Grid>
        {availableCards.map((card) => {
          const order = orderOf(card);
          return (
            <Card
              key={card.id}
              type="button"
              selected={order >= 0}
              aria-pressed={order >= 0}
              disabled={!canToggle(card)}
              onClick={() => onSelectCard(card)}
              title={card.description}
            >
              <Icon aria-hidden="true">{cardIconForSeat(card, seat)}</Icon>
              <Name>{card.name}</Name>
              <Meta>
                <Pill bg="#1c64c8" fg="#fff" strong>魔力 {card.manaCost}</Pill>
                <Pill bg="#343c4f" fg="#ced4da">{TYPE_LABEL[card.type] || card.type}</Pill>
                {card.type === 'attack' && <Pill bg="#5c1f2b" fg="#ff8fa3" strong>傷害 {card.damage}</Pill>}
              </Meta>
              {order >= 0 && <Badge aria-label={`第 ${order + 1} 張`}>{order + 1}</Badge>}
            </Card>
          );
        })}
      </Grid>
      <ConfirmBar $confirmed={selectionConfirmed} data-testid="pm-confirm-bar">
        {hint && <BarHint color={hintColor} role="status">{hint}</BarHint>}
        <Confirm
          type="button"
          data-testid="pm-confirm"
          onClick={onConfirmSelection}
          disabled={selectedCards.length === 0 || selectionConfirmed}
        >
          {selectionConfirmed ? '已確認' : '確認選擇'}
        </Confirm>
      </ConfirmBar>
    </Panel>
  );
};

CardSelection.propTypes = {
  availableCards: PropTypes.arrayOf(PropTypes.object).isRequired,
  selectedCards: PropTypes.arrayOf(PropTypes.object).isRequired,
  onSelectCard: PropTypes.func.isRequired,
  onConfirmSelection: PropTypes.func.isRequired,
  selectionConfirmed: PropTypes.bool,
  player: PropTypes.object,
  seat: PropTypes.number,
  maxSelections: PropTypes.number,
  hint: PropTypes.string,
  hintColor: PropTypes.string
};

CardSelection.defaultProps = {
  selectionConfirmed: false,
  player: null,
  seat: 1,
  maxSelections: 3,
  hint: '',
  hintColor: '#4dabf7'
};

export default CardSelection;
