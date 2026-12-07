import React, { createContext, useContext, useState, useEffect } from 'react';
import { auth } from '../firebase/config';
import { signInAnonymously, signInWithCustomToken, signOut } from 'firebase/auth';
import { exchangeLobbyTicket } from '../services/gameService';
import { isLobbyUid, lobbyLogout, lobbyTicket } from '../services/lobby';

const GameContext = createContext();
const STORAGE_KEY = 'gameUser';

export const useGame = () => useContext(GameContext);

const readStoredProfile = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const storePlayer = (player) => localStorage.setItem(STORAGE_KEY, JSON.stringify(player));

export const GameProvider = ({ children }) => {
  const [currentGame, setCurrentGame] = useState(null);
  const [currentPlayer, setCurrentPlayer] = useState(null);
  const [selectedCharacter, setSelectedCharacter] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // 玩家 ID 一律取自 Firebase Auth 的 uid，資料庫規則以 auth.uid 判斷房間成員
  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged(async (user) => {
      if (user) {
        // localStorage 只保留名稱與角色；id 以登入身分為準。大廳帳號的名稱由伺服器寫在 displayName
        const isLobby = isLobbyUid(user.uid);
        const stored = readStoredProfile();
        const player = {
          ...stored,
          ...(isLobby && user.displayName ? { name: user.displayName } : {}),
          id: user.uid,
          isAnonymous: user.isAnonymous,
          isLobby
        };
        setCurrentPlayer(player);
        storePlayer(player);
        setError(null);
        setLoading(false);
        return;
      }

      setCurrentPlayer(null);
      try {
        await signInAnonymously(auth);
      } catch (signInError) {
        console.error('身份驗證錯誤:', signInError);
        setError('身份驗證失敗。請刷新頁面重試。');
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  // 向大廳要票證、由伺服器驗證後換成 Firebase 自訂 token 登入；回傳大廳暱稱
  const signInWithLobby = async () => {
    const { token, name } = await exchangeLobbyTicket(await lobbyTicket());
    const { user } = await signInWithCustomToken(auth, token);
    const player = { ...readStoredProfile(), name, id: user.uid, isAnonymous: false, isLobby: true };
    setCurrentPlayer(player);
    storePlayer(player);
    return name;
  };

  // 登出大廳與本遊戲；之後 onAuthStateChanged 會以新的訪客身分登入
  const signOutLobby = async () => {
    try {
      await lobbyLogout();
    } catch (logoutError) {
      console.warn('大廳登出失敗，仍登出本遊戲', logoutError);
    }
    localStorage.removeItem(STORAGE_KEY);
    resetGame();
    await signOut(auth);
  };

  const updatePlayerName = (name) => {
    if (!currentPlayer) return;
    const updatedPlayer = { ...currentPlayer, name };
    setCurrentPlayer(updatedPlayer);
    storePlayer(updatedPlayer);
  };

  const selectCharacter = (character) => {
    setSelectedCharacter(character);
    if (!currentPlayer) return;
    const updatedPlayer = { ...currentPlayer, character };
    setCurrentPlayer(updatedPlayer);
    storePlayer(updatedPlayer);
  };

  const resetGame = () => {
    setCurrentGame(null);
    setSelectedCharacter(null);
  };

  const value = {
    currentGame,
    setCurrentGame,
    currentPlayer,
    setCurrentPlayer,
    selectedCharacter,
    setSelectedCharacter,
    loading,
    error,
    updatePlayerName,
    signInWithLobby,
    signOutLobby,
    selectCharacter,
    resetGame
  };

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
};
