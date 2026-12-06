import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { signInAnonymously, signInWithCustomToken, signOut } from 'firebase/auth';
import { getDocs } from 'firebase/firestore';
import App from '../App';
import {
  createGame,
  exchangeLobbyTicket,
  drawCardsForPlayer,
  getGame,
  subscribeToGame
} from '../services/gameService';
import { getCardById } from '../models/cards';
import { getAllCharacters } from '../models/characters';
import { recoverMana } from '../services/roundEngine';
import { goToLobbyLogin, lobbyLogout, lobbySession, lobbyTicket } from '../services/lobby';
import { match, player } from '../testSupport/gameFixtures';

// 登入狀態由 mockAuthUser 決定；null 代表尚未登入
let mockAuthUser = { uid: 'alice', isAnonymous: true };
jest.mock('../firebase/config', () => ({
  db: {},
  realtimeDb: {},
  auth: {
    onAuthStateChanged: (onChange) => {
      onChange(mockAuthUser);
      return () => {};
    }
  }
}));
jest.mock('firebase/auth', () => ({
  signInAnonymously: jest.fn(),
  signInWithCustomToken: jest.fn(),
  signOut: jest.fn()
}));
jest.mock('firebase/firestore');
jest.mock('firebase/database');
jest.mock('../services/lobby', () => ({
  ...jest.requireActual('../services/lobby'),
  lobbySession: jest.fn(),
  lobbyTicket: jest.fn(),
  lobbyLogout: jest.fn(),
  goToLobbyLogin: jest.fn()
}));
jest.mock('../services/gameService', () => ({
  ...jest.requireActual('../services/gameService'),
  exchangeLobbyTicket: jest.fn(),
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
  mockAuthUser = { uid: 'alice', isAnonymous: true };
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  localStorage.setItem('gameUser', JSON.stringify({ id: 'alice', name: 'Alice' }));
  lobbySession.mockResolvedValue(null);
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

  test('FLOW-06 玩家 ID 取自登入身分，不取 localStorage 舊值', async () => {
    localStorage.setItem('gameUser', JSON.stringify({ id: 'stale-id', name: 'Alice' }));
    openAt('/');
    await waitFor(() => expect(screen.getByLabelText('玩家名稱')).toHaveValue('Alice'));
    expect(JSON.parse(localStorage.getItem('gameUser'))).toMatchObject({ id: 'alice', name: 'Alice' });
  });

  test('FLOW-07 首頁輸入的遊戲 ID 帶到選角頁（原 FLOW-G1）', async () => {
    openAt('/');
    await waitFor(() => expect(screen.getByLabelText('玩家名稱')).toHaveValue('Alice'));
    fireEvent.change(screen.getByLabelText('遊戲ID'), { target: { value: 'game-1' } });
    fireEvent.click(screen.getByRole('button', { name: '加入遊戲' }));
    expect(await screen.findByPlaceholderText('輸入遊戲ID加入現有遊戲')).toHaveValue('game-1');
  });

  test('FLOW-08 匿名登入失敗時首頁顯示提示（原 FLOW-G2）', async () => {
    mockAuthUser = null;
    signInAnonymously.mockRejectedValue(new Error('offline'));
    openAt('/');
    expect(await screen.findByRole('alert')).toHaveTextContent('身份驗證失敗。請刷新頁面重試。');
    expect(console.error).toHaveBeenCalledWith('身份驗證錯誤:', expect.any(Error));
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

  test('FLOW-09 選牌檢查魔力總和（原 FLOW-G3）', async () => {
    await openGame([alice({ mana: 30 }), bob()]);
    fireEvent.click(availableCard('橫掃'));
    fireEvent.click(availableCard('猛擊'));
    expect(screen.getByText('已選擇卡牌 (1/3)')).toBeInTheDocument();
    fireEvent.click(availableCard('橫掃'));
    fireEvent.click(availableCard('猛擊'));
    fireEvent.click(availableCard('前進1格'));
    expect(screen.getByText('已選擇卡牌 (2/3)')).toBeInTheDocument();
  });

  test('FLOW-12 每回合開始的魔力都付得起卡池最便宜的卡（原 FLOW-G4）', async () => {
    // 回合結束後魔力至少是初始魔力的一半（魔力用光再回復）
    getAllCharacters().forEach((character) => {
      const lowest = recoverMana({ character: character.id, mana: 0 });
      const cheapest = Math.min(...character.cardPool.map((id) => getCardById(id).manaCost));
      expect(lowest).toBeGreaterThanOrEqual(cheapest);
    });
    await openGame([alice({ mana: 40 }), bob()]);
    fireEvent.click(availableCard('前進1格'));
    expect(screen.getByText('已選擇卡牌 (1/3)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '確認選擇' })).toBeEnabled();
  });

  test('FLOW-13 雙方同時歸零時顯示平手', async () => {
    await openGame([alice({ health: 0 }), bob({ health: 0 })]);
    expect(await screen.findByRole('heading', { name: '平手！' })).toBeInTheDocument();
    expect(screen.getAllByText('雙方同時倒下，平手！').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: '再玩一次' }));
    expect(window.location.hash).toBe('#/select');
  });

  test('FLOW-10 結束後按再玩一次回到選角頁（原 FLOW-G5）', async () => {
    await openGame([alice(), bob({ health: 0 })]);
    fireEvent.click(await screen.findByRole('button', { name: '再玩一次' }));
    expect(window.location.hash).toBe('#/select');
    expect(await screen.findByPlaceholderText('輸入遊戲ID加入現有遊戲')).toBeInTheDocument();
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

describe('遊戲王大廳帳號', () => {
  const lobbyUser = { uid: 'lobby-u1', isAnonymous: false, displayName: '大廳阿明' };

  test('LOBBY-01 已登入大廳時一鍵進入，名稱改用大廳暱稱且不可修改', async () => {
    lobbySession.mockResolvedValue({ id: 'u1', name: '大廳阿明' });
    lobbyTicket.mockResolvedValue('ticket-1');
    exchangeLobbyTicket.mockResolvedValue({ token: 'custom-token', uid: 'lobby-u1', name: '大廳阿明' });
    signInWithCustomToken.mockResolvedValue({ user: { uid: 'lobby-u1' } });
    openAt('/');
    fireEvent.click(await screen.findByRole('button', { name: '以大廳帳號「大廳阿明」進入' }));
    expect(await screen.findByTestId('lobby-player-name')).toHaveTextContent('大廳阿明');
    expect(exchangeLobbyTicket).toHaveBeenCalledWith('ticket-1');
    expect(signInWithCustomToken).toHaveBeenCalledWith(expect.anything(), 'custom-token');
    const nameInput = screen.getByLabelText('玩家名稱（使用大廳暱稱）');
    await waitFor(() => expect(nameInput).toHaveValue('大廳阿明'));
    expect(nameInput).toBeDisabled();
    expect(JSON.parse(localStorage.getItem('gameUser'))).toMatchObject({ id: 'lobby-u1', isLobby: true });
  });

  test('LOBBY-02 尚未登入大廳時顯示前往大廳登入', async () => {
    openAt('/');
    fireEvent.click(await screen.findByRole('button', { name: '登入遊戲王大廳' }));
    expect(goToLobbyLogin).toHaveBeenCalledTimes(1);
  });

  test('LOBBY-03 連不到大廳時仍可用訪客名稱進行', async () => {
    lobbySession.mockRejectedValue(new Error('network'));
    openAt('/');
    expect(await screen.findByTestId('lobby-unreachable')).toBeInTheDocument();
    expect(screen.getByLabelText('玩家名稱')).toBeEnabled();
  });

  test('LOBBY-04 伺服器拒絕票證時顯示原因，維持訪客身分', async () => {
    lobbySession.mockResolvedValue({ id: 'u1', name: '大廳阿明' });
    lobbyTicket.mockResolvedValue('bad');
    exchangeLobbyTicket.mockRejectedValue(
      Object.assign(new Error('票證不是給這款遊戲的 [401]'), { code: 'functions/unauthenticated' })
    );
    openAt('/');
    fireEvent.click(await screen.findByTestId('lobby-enter-button'));
    expect(await screen.findByTestId('lobby-error')).toHaveTextContent(/^票證不是給這款遊戲的$/);
    expect(signInWithCustomToken).not.toHaveBeenCalled();
    expect(screen.getByLabelText('玩家名稱')).toBeEnabled();
  });

  test('LOBBY-05 大廳帳號登出時一併登出大廳與本遊戲並清掉本機資料', async () => {
    mockAuthUser = lobbyUser;
    lobbyLogout.mockResolvedValue(undefined);
    signOut.mockResolvedValue(undefined);
    openAt('/');
    expect(await screen.findByTestId('lobby-player-name')).toHaveTextContent('大廳阿明');
    fireEvent.click(screen.getByTestId('lobby-logout-button'));
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
    expect(lobbyLogout).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('gameUser')).toBeNull();
  });

  test('LOBBY-06 大廳登出失敗仍登出本遊戲', async () => {
    mockAuthUser = lobbyUser;
    lobbyLogout.mockRejectedValue(new Error('offline'));
    signOut.mockResolvedValue(undefined);
    openAt('/');
    fireEvent.click(await screen.findByTestId('lobby-logout-button'));
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
    expect(console.warn).toHaveBeenCalledWith('大廳登出失敗，仍登出本遊戲', expect.any(Error));
  });
});

describe('管理頁', () => {
  test('FLOW-11 角色勝率取自已結束對局（原 FLOW-G7）', async () => {
    const finished = [
      { creatorId: 'alice', creatorCharacter: 'warrior', opponentId: 'bob', opponentCharacter: 'mage', winner: 'alice' },
      { creatorId: 'carol', creatorCharacter: 'warrior', opponentId: 'bob', opponentCharacter: 'rogue', winner: 'bob' }
    ];
    getDocs.mockResolvedValue({ docs: finished.map((data) => ({ id: 'g', data: () => data })), forEach: () => {} });
    openAt('/admin');
    fireEvent.click(await screen.findByRole('button', { name: '角色數據' }));
    const row = (name) => screen.getAllByText(name).map((cell) => cell.closest('tr')).find(Boolean);
    expect(await screen.findByText('50.0%')).toBeInTheDocument();
    expect(row('法師')).toHaveTextContent('010.0%');
    expect(row('盜賊')).toHaveTextContent('10100.0%');
  });
});
