import React from 'react';
import styled from 'styled-components';
import PropTypes from 'prop-types';

const Panel = styled.section`
  background: #1c2230;
  border: 1px solid #2e3647;
  border-radius: 14px;
  padding: 12px 18px 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;

  @media (max-width: 900px) {
    gap: 6px;
    padding: 12px 0 0;
    background: transparent;
    border: none;
    border-top: 1px solid #2e3647;
    border-radius: 0;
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
  font-size: 1.0625rem;
  color: #a5d8ff;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;

  @media (max-width: 900px) {
    font-size: 0.875rem;
  }
`;

const Divider = styled.hr`
  border: none;
  border-top: 1px solid #2e3647;
  margin: 0;

  @media (max-width: 900px) {
    display: none;
  }
`;

const SubTitle = styled.h4`
  margin: -6px 0 0;
  font-size: 1.25rem;
  font-weight: 700;
  color: #f1f3f5;
  text-align: left;

  @media (max-width: 900px) {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.2;
    color: #74c0fc;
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
  align-content: start;
  gap: 10px;
  min-height: 117px;
  padding: 12px 14px;
  text-align: left;
  color: #f1f3f5;
  background: ${({ selected }) => (selected ? '#1f3550' : '#252c3b')};
  border: 2px solid ${({ selected }) => (selected ? '#4dabf7' : '#343c4f')};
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
    gap: 4px 8px;
    min-height: 0;
    padding: 6px 10px;
  }
`;

const Icon = styled.span`
  font-size: 2.25rem;
  line-height: 1;
  text-align: center;

  @media (max-width: 900px) {
    font-size: 1.375rem;
  }
`;

const Name = styled.span`
  font-size: 1.5rem;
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
  gap: 8px 10px;
  align-items: center;
  font-size: 1rem;

  @media (max-width: 900px) {
    gap: 6px;
    font-size: 0.75rem;
  }
`;

const DamageRow = styled.span`
  grid-column: 1 / -1;
  font-size: 1rem;
  color: #ffa8a8;

  @media (max-width: 900px) {
    font-size: 0.8125rem;
  }
`;

const Pill = styled.span`
  padding: 2px 10px;
  border-radius: 999px;
  background: ${({ bg }) => bg};
  color: ${({ fg }) => fg};
  font-weight: ${({ strong }) => (strong ? 700 : 400)};
  white-space: nowrap;

  @media (max-width: 900px) {
    padding: 1px 8px;
  }
`;

const Badge = styled.span`
  position: absolute;
  top: -8px;
  right: -8px;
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
  min-height: 60px;
  border: none;
  border-radius: 12px;
  background: ${({ disabled }) => (disabled ? '#3a4256' : '#228be6')};
  color: ${({ disabled }) => (disabled ? '#8a93a6' : '#ffffff')};
  font-size: 1.25rem;
  font-weight: 700;
  cursor: ${({ disabled }) => (disabled ? 'not-allowed' : 'pointer')};

  &:hover:not(:disabled) {
    background: #1c7ed6;
  }

  &:focus-visible {
    outline: 2px solid #a5d8ff;
    outline-offset: 2px;
  }
`;

const ConfirmBar = styled.div`
  display: contents;

  @media (max-width: 900px) {
    display: flex;
    flex-direction: column;
    gap: 8px;
    position: sticky;
    bottom: 0;
    margin: 0 -12px;
    padding: 8px 12px calc(8px + env(safe-area-inset-bottom));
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
    <Panel aria-label="選牌">
      <Header>
        <Title>已選擇卡牌 ({selectedCards.length}/{maxSelections})</Title>
        <ManaLeft>魔力 {mana - selectedCost} / {mana}</ManaLeft>
      </Header>
      <Divider />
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
              <Icon aria-hidden="true">{card.icon}</Icon>
              <Name>{card.name}</Name>
              <Meta>
                <Pill bg="#1971c2" fg="#fff" strong>魔力 {card.manaCost}</Pill>
                <Pill bg="#343c4f" fg="#ced4da">{TYPE_LABEL[card.type] || card.type}</Pill>
              </Meta>
              {card.type === 'attack' && <DamageRow>傷害 {card.damage}</DamageRow>}
              {order >= 0 && <Badge aria-label={`第 ${order + 1} 張`}>{order + 1}</Badge>}
            </Card>
          );
        })}
      </Grid>
      <ConfirmBar>
        {hint && <BarHint color={hintColor} role="status">{hint}</BarHint>}
        <Confirm
          type="button"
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
  maxSelections: PropTypes.number,
  hint: PropTypes.string,
  hintColor: PropTypes.string
};

CardSelection.defaultProps = {
  selectionConfirmed: false,
  player: null,
  maxSelections: 3,
  hint: '',
  hintColor: '#4dabf7'
};

export default CardSelection;
