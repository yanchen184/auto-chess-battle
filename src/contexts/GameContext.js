import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { describeLobbyError, lobbyLogout, lobbySession } from '../services/lobby';

const GameContext = createContext();

export const useGame = () => useContext(GameContext);

/**
 * 只接受遊戲王大廳帳號，登入狀態以大廳為準：大廳已登入就以大廳帳號 { id, name } 為目前玩家，
 * 對局伺服器每個請求再以大廳票證驗證身分。
 * authStatus：checking | signed-in | signed-out | unreachable | failed
 */
export const GameProvider = ({ children }) => {
  const [currentGame, setCurrentGame] = useState(null);
  const [currentPlayer, setCurrentPlayer] = useState(null);
  const [selectedCharacter, setSelectedCharacter] = useState(null);
  const [authStatus, setAuthStatus] = useState('checking');
  const [lobbyError, setLobbyError] = useState('');

  const syncWithLobby = useCallback(async () => {
    setAuthStatus('checking');
    setLobbyError('');
    let session;
    try {
      session = await lobbySession();
    } catch (error) {
      console.warn('無法取得大廳登入狀態', error);
      setCurrentPlayer(null);
      setAuthStatus('unreachable');
      return;
    }
    if (!session) {
      setCurrentPlayer(null);
      setAuthStatus('signed-out');
      return;
    }
    if (typeof session.id !== 'string' || !session.id) {
      setCurrentPlayer(null);
      setLobbyError(describeLobbyError(null));
      setAuthStatus('failed');
      return;
    }
    setCurrentPlayer({ id: session.id, name: session.name, isLobby: true });
    setAuthStatus('signed-in');
  }, []);

  useEffect(() => {
    syncWithLobby();
  }, [syncWithLobby]);

  const resetGame = () => {
    setCurrentGame(null);
    setSelectedCharacter(null);
  };

  // 登出大廳與本遊戲；大廳登出失敗仍登出本遊戲
  const signOutLobby = async () => {
    try {
      await lobbyLogout();
    } catch (logoutError) {
      console.warn('大廳登出失敗，仍登出本遊戲', logoutError);
    }
    resetGame();
    setCurrentPlayer(null);
    setAuthStatus('signed-out');
  };

  const selectCharacter = (character) => {
    setSelectedCharacter(character);
  };

  const value = {
    currentGame,
    setCurrentGame,
    currentPlayer,
    selectedCharacter,
    setSelectedCharacter,
    authStatus,
    lobbyError,
    retryLobby: syncWithLobby,
    signOutLobby,
    selectCharacter,
    resetGame
  };

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
};
