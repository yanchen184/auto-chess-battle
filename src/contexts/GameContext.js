import React, { createContext, useContext, useState, useEffect } from 'react';
import { auth } from '../firebase/config';
import { signInAnonymously } from 'firebase/auth';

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
        // localStorage 只保留名稱與角色；id 以登入身分為準
        const player = { ...readStoredProfile(), id: user.uid, isAnonymous: user.isAnonymous };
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
    selectCharacter,
    resetGame
  };

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
};
