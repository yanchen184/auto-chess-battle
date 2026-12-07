import React from 'react';
import styled from 'styled-components';
import { useGame } from '../contexts/GameContext';
import LobbyAccountPanel from './LobbyAccountPanel';

const Gate = styled.div`
  max-width: 480px;
  margin: 48px auto;
  padding: 0 16px;
`;

/** 選角、對局與紀錄頁只給已用大廳帳號登入的玩家；其餘情況顯示大廳帳號面板。 */
const RequireLobbyPlayer = ({ children }) => {
  const { currentPlayer } = useGame();
  if (currentPlayer) return children;
  return (
    <Gate data-testid="lobby-gate">
      <LobbyAccountPanel />
    </Gate>
  );
};

export default RequireLobbyPlayer;
