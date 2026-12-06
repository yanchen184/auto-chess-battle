import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { useGame } from '../contexts/GameContext';
import { describeLobbyError, goToLobbyLogin, lobbySession } from '../services/lobby';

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
 * 遊戲王大廳帳號：已登入大廳時一鍵進入；未登入時轉到大廳登入頁；連不上大廳時提示用訪客名稱進行
 */
const LobbyAccountPanel = () => {
  const { currentPlayer, signInWithLobby, signOutLobby } = useGame();
  const [status, setStatus] = useState('checking'); // checking | signed-in | signed-out | unreachable
  const [lobbyUser, setLobbyUser] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const signedInWithLobby = Boolean(currentPlayer?.isLobby);

  useEffect(() => {
    if (signedInWithLobby) return undefined;
    let active = true;
    setStatus('checking');
    lobbySession()
      .then((user) => {
        if (!active) return;
        setLobbyUser(user);
        setStatus(user ? 'signed-in' : 'signed-out');
      })
      .catch((err) => {
        console.warn('無法取得大廳登入狀態', err);
        if (active) setStatus('unreachable');
      });
    return () => {
      active = false;
    };
  }, [signedInWithLobby]);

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

  if (signedInWithLobby) {
    return (
      <Panel data-testid="lobby-account-panel" data-status="lobby-player">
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
    <Panel data-testid="lobby-account-panel" data-status={status}>
      <Hint>遊戲王大廳帳號：用大廳暱稱對戰，身分跨裝置保留</Hint>
      {status === 'checking' && <Hint role="status">正在確認大廳登入狀態…</Hint>}
      {status === 'signed-in' && (
        <PanelButton type="button" data-testid="lobby-enter-button" disabled={busy} onClick={() => run(signInWithLobby)}>
          {busy ? '登入中…' : `以大廳帳號「${lobbyUser.name}」進入`}
        </PanelButton>
      )}
      {status === 'signed-out' && (
        <PanelButton type="button" data-testid="lobby-login-button" disabled={busy} onClick={() => run(goToLobbyLogin)}>
          登入遊戲王大廳
        </PanelButton>
      )}
      {status === 'unreachable' && (
        <Hint data-testid="lobby-unreachable">暫時連不到遊戲王大廳，可以先輸入名稱以訪客身分進行。</Hint>
      )}
      {error && <Alert role="alert" data-testid="lobby-error">{error}</Alert>}
    </Panel>
  );
};

export default LobbyAccountPanel;
