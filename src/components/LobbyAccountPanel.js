import React, { useState } from 'react';
import styled from 'styled-components';
import { useGame } from '../contexts/GameContext';
import { describeLobbyError, goToLobbyLogin } from '../services/lobby';

const Panel = styled.section`
  background-color: rgba(97, 218, 251, 0.08);
  border: 1px solid rgba(97, 218, 251, 0.35);
  border-radius: 10px;
  padding: 16px;
  margin-bottom: 20px;
`;

const Hint = styled.p`
  margin: 0 0 12px;
  color: #b3e0ff;
  font-size: 0.9rem;
`;

const Row = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
`;

const Tag = styled.span`
  padding: 2px 8px;
  border-radius: 999px;
  background-color: #61dafb;
  color: #282c34;
  font-size: 0.8rem;
  font-weight: bold;
`;

const Name = styled.strong`
  color: #ffffff;
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
`;

const PanelButton = styled.button`
  width: 100%;
  padding: 12px;
  border: none;
  border-radius: 5px;
  background-color: #61dafb;
  color: #282c34;
  font-size: 1rem;
  font-weight: bold;
  cursor: pointer;
  transition: transform 100ms ease-out, background-color 0.2s;

  &:hover {
    background-color: #4db8e5;
  }

  &:active {
    transform: scale(0.97);
  }

  &:disabled {
    background-color: #4a4a4a;
    cursor: not-allowed;
  }
`;

const LinkButton = styled.button`
  padding: 6px 12px;
  border: 1px solid #ff6b6b;
  border-radius: 5px;
  background: transparent;
  color: #ff6b6b;
  cursor: pointer;

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
`;

const Alert = styled.p`
  margin: 10px 0 0;
  color: #ff6b6b;
`;

/**
 * 遊戲王大廳帳號：自走棋只用大廳帳號進行。顯示目前身分與登出；未登入時轉到大廳登入頁。
 */
const LobbyAccountPanel = () => {
  const { currentPlayer, authStatus, lobbyError, retryLobby, signOutLobby } = useGame();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      console.error('大廳帳號操作失敗', err);
      setError(describeLobbyError(err));
    } finally {
      setBusy(false);
    }
  };

  if (currentPlayer) {
    return (
      <Panel data-testid="lobby-account-panel" data-status="signed-in">
        <Row>
          <Tag>大廳帳號</Tag>
          <Name data-testid="lobby-player-name">{currentPlayer.name}</Name>
          <LinkButton type="button" data-testid="lobby-logout-button" disabled={busy} onClick={() => run(signOutLobby)}>
            登出
          </LinkButton>
        </Row>
        {error && <Alert role="alert" data-testid="lobby-error">{error}</Alert>}
      </Panel>
    );
  }

  return (
    <Panel data-testid="lobby-account-panel" data-status={authStatus}>
      {authStatus === 'checking' && <Hint role="status">正在確認遊戲王大廳登入狀態…</Hint>}
      {authStatus === 'signed-out' && (
        <>
          <Hint>自走棋使用遊戲王大廳帳號對戰，登入後回到這裡。</Hint>
          <PanelButton type="button" data-testid="lobby-login-button" disabled={busy} onClick={() => run(goToLobbyLogin)}>
            登入遊戲王大廳
          </PanelButton>
        </>
      )}
      {(authStatus === 'unreachable' || authStatus === 'failed') && (
        <>
          <Alert role="alert" data-testid="lobby-error">
            {authStatus === 'unreachable' ? '暫時連不到遊戲王大廳，請稍後再試' : lobbyError}
          </Alert>
          <PanelButton type="button" data-testid="lobby-retry-button" disabled={busy} onClick={() => run(retryLobby)}>
            重試
          </PanelButton>
        </>
      )}
      {error && <Alert role="alert" data-testid="lobby-error">{error}</Alert>}
    </Panel>
  );
};

export default LobbyAccountPanel;
