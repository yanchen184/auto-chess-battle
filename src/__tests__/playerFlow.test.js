import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { signInAnonymously } from 'firebase/auth';
import App from '../App';
import {
  createGame,
  drawCardsForPlayer,
  getGame,
  subscribeToGame
} from '../services/gameService';
import { match, player } from '../testSupport/gameFixtures';

jest.mock('../firebase/config', () => ({
  db: {},
  realtimeDb: {},
  auth: { onAuthStateChanged: () => () => {} }
}));
jest.mock('firebase/auth', () => ({ signInAnonymously: jest.fn() }));
jest.mock('firebase/firestore');
jest.mock('firebase/database');
jest.mock('../services/gameService', () => ({
  ...jest.requireActual('../services/gameService'),
  createGame: jest.fn(),
  drawCardsForPlayer: jest.fn(),
  getGame: jest.fn(),
  subscribeToGame: jest.fn()
}));

const { drawCardsForPlayer: drawFromPool } = jest.requireActual('../services/gameService');

const openAt = (path) => {
  window.location.hash = `#${path}`;
  render(<App />);
};

const openGame = async (players, overrides) => {
  subscribeToGame.mockImplementation((gameId, onChange) => {
    onChange(match(players, overrides));
    return () => {};
  });
  openAt('/game/game-1');
  await screen.findByText('可用卡牌');
  await screen.findAllByText('猛擊');
};

const availableCard = (name) => screen.getAllByText(name).pop();
const alice = (overrides) => player('alice', 'warrior', { isReady: false, ...overrides });
const bob = (overrides) => player('bob', 'mage', { position: { x: 4, y: 2 }, ...overrides });

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  localStorage.setItem('gameUser', JSON.stringify({ id: 'alice', name: 'Alice' }));
  drawCardsForPlayer.mockImplementation(drawFromPool);
  getGame.mockResolvedValue({ id: 'game-1', creatorId: 'alice', creatorCharacter: 'warrior' });
});

describe('從首頁到對局', () => {
  test('FLOW-01 輸入名稱、選角色後建立遊戲，進入對局頁', async () => {
    createGame.mockResolvedValue({ id: 'game-1' });
    subscribeToGame.mockReturnValue(() => {});
    openAt('/');
    await waitFor(() => expect(screen.getByLabelText('玩家名稱')).toHaveValue('Alice'));
    fireEvent.click(screen.getByRole('button', { name: '創建新遊戲' }));
    fireEvent.click(await screen.findByText('戰士'));
    fireEvent.click(screen.getByRole('button', { name: '創建新遊戲' }));
    expect(await screen.findByText(/遊戲ID: game-1/)).toBeInTheDocument();
    expect(createGame).toHaveBeenCalledWith({
      creatorId: 'alice',
      creatorName: 'Alice',
      creatorCharacter: 'warrior'
    });
  });

  test('FLOW-G1 缺口：首頁輸入的遊戲 ID 沒有帶到選角頁', async () => {
    openAt('/');
    await waitFor(() => expect(screen.getByLabelText('玩家名稱')).toHaveValue('Alice'));
    fireEvent.change(screen.getByLabelText('遊戲ID'), { target: { value: 'game-1' } });
    fireEvent.click(screen.getByRole('button', { name: '加入遊戲' }));
    expect(await screen.findByPlaceholderText('輸入遊戲ID加入現有遊戲')).toHaveValue('');
  });

  test('FLOW-G2 缺口：匿名登入失敗時首頁沒有提示', async () => {
    localStorage.clear();
    signInAnonymously.mockRejectedValue(new Error('offline'));
    openAt('/');
    await waitFor(() => expect(console.error).toHaveBeenCalledWith('身份驗證錯誤:', expect.any(Error)));
    expect(screen.queryByText(/身份驗證失敗/)).not.toBeInTheDocument();
  });
});

describe('對局畫面', () => {
  test('FLOW-02 最多選 3 張，再點一次可取消', async () => {
    await openGame([alice(), bob()]);
    ['前進1格', '後退1格', '橫掃'].forEach((name) => fireEvent.click(availableCard(name)));
    expect(screen.getByText('已選擇卡牌 (3/3)')).toBeInTheDocument();
    fireEvent.click(availableCard('猛擊'));
    expect(screen.getByText('已選擇卡牌 (3/3)')).toBeInTheDocument();
    fireEvent.click(availableCard('橫掃'));
    expect(screen.getByText('已選擇卡牌 (2/3)')).toBeInTheDocument();
  });

  test('FLOW-04 進入下一回合時清空上一回合的選牌', async () => {
    let push;
    subscribeToGame.mockImplementation((gameId, onChange) => {
      push = onChange;
      onChange(match([alice(), bob()]));
      return () => {};
    });
    openAt('/game/game-1');
    fireEvent.click((await screen.findAllByText('猛擊')).pop());
    expect(screen.getByText('已選擇卡牌 (1/3)')).toBeInTheDocument();
    act(() => push(match([alice(), bob()], { currentRound: 1 })));
    expect(await screen.findByText('已選擇卡牌 (0/3)')).toBeInTheDocument();
  });

  test('FLOW-05 雙方都確認後顯示可以執行回合', async () => {
    await openGame([alice({ isReady: true, selectedCards: ['move_right_1'] }), bob()]);
    expect(screen.getByText('雙方已確認，可以執行回合')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '執行回合' })).toBeInTheDocument();
  });

  test('FLOW-G3 缺口：畫面只檢查單張魔力，不檢查總和', async () => {
    await openGame([alice({ mana: 30 }), bob()]);
    fireEvent.click(availableCard('橫掃'));
    fireEvent.click(availableCard('猛擊'));
    expect(screen.getByText('已選擇卡牌 (2/3)')).toBeInTheDocument();
  });

  test('FLOW-G4 缺口：魔力低於 10 時無卡可選，也不能跳過回合', async () => {
    await openGame([alice({ mana: 5 }), bob()]);
    fireEvent.click(availableCard('前進1格'));
    expect(screen.getByText('已選擇卡牌 (0/3)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '確認選擇' })).toBeDisabled();
  });

  test('FLOW-G5 缺口：結束後按再玩一次會到空白頁', async () => {
    await openGame([alice(), bob({ health: 0 })]);
    fireEvent.click(await screen.findByRole('button', { name: '再玩一次' }));
    expect(window.location.hash).toBe('#/character-select');
    await waitFor(() => expect(screen.getByRole('main')).toBeEmptyDOMElement());
  });

  test('FLOW-03 離開對局頁時取消訂閱', async () => {
    const stop = jest.fn();
    subscribeToGame.mockReturnValue(stop);
    openAt('/game/game-1');
    await screen.findByRole('button', { name: '複製' });
    window.location.hash = '#/';
    await screen.findByLabelText('玩家名稱');
    expect(subscribeToGame).toHaveBeenCalledTimes(1);
    expect(stop).toHaveBeenCalledTimes(1);
  });
});

describe('管理頁', () => {
  test('FLOW-G7 缺口：角色勝率是固定數字，不是對戰紀錄', async () => {
    openAt('/admin');
    fireEvent.click(await screen.findByRole('button', { name: '角色數據' }));
    expect(screen.getByText('65.2%')).toBeInTheDocument();
  });
});
