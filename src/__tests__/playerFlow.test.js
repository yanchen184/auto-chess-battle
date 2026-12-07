import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../App';
import {
  connectGame,
  createGame,
  drawCardsForPlayer,
  getCharacterStats,
  getMyGames,
  joinGame
} from '../services/gameService';
import { getCardById } from '../models/cards';
import { getAllCharacters } from '../models/characters';
import { recoverMana } from '../services/roundEngine';
import { goToLobbyLogin, lobbyLogout, lobbySession } from '../services/lobby';
import { match, player } from '../testSupport/gameFixtures';

jest.mock('../services/lobby', () => ({
  ...jest.requireActual('../services/lobby'),
  lobbySession: jest.fn(),
  lobbyTicket: jest.fn(),
  lobbyLogout: jest.fn(),
  goToLobbyLogin: jest.fn()
}));
jest.mock('../services/gameService', () => ({
  ...jest.requireActual('../services/gameService'),
  createGame: jest.fn(),
  joinGame: jest.fn(),
  connectGame: jest.fn(),
  drawCardsForPlayer: jest.fn(),
  getMyGames: jest.fn(),
  getCharacterStats: jest.fn()
}));

const { drawCardsForPlayer: drawFromPool, GameApiError } = jest.requireActual('../services/gameService');

const openAt = (path) => {
  window.location.hash = `#${path}`;
  render(<App />);
};

/** connectGame 的替身：push(game, ownSelection) 模擬伺服器推送。 */
function fakeConnection() {
  const connection = { submit: jest.fn().mockResolvedValue({ round: 0 }), execute: jest.fn().mockResolvedValue({}), close: jest.fn() };
  connectGame.mockImplementation((gameId, handlers) => {
    connection.gameId = gameId;
    connection.push = (game, ownSelection = null) => act(() => handlers.onState({ game, ownSelection }));
    connection.fail = (error) => act(() => handlers.onError(error));
    return connection;
  });
  return connection;
}

const openGame = async (players, overrides, ownSelection) => {
  const connection = fakeConnection();
  openAt('/game/game-1');
  await waitFor(() => expect(connectGame).toHaveBeenCalled());
  connection.push(match(players, overrides), ownSelection);
  if (overrides?.status !== 'finished') {
    await screen.findByText('可用卡牌');
    await screen.findAllByText('猛擊');
  }
  return connection;
};

const availableCard = (name) => screen.getAllByText(name).pop();
const alice = (overrides) => player('alice', 'warrior', { isReady: false, ...overrides });
const bob = (overrides) => player('bob', 'mage', { position: { x: 4, y: 2 }, ...overrides });

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  lobbySession.mockResolvedValue({ id: 'alice', name: 'Alice' });
  drawCardsForPlayer.mockImplementation(drawFromPool);
});

describe('大廳登入', () => {
  test('LOBBY-01 已登入大廳時顯示大廳暱稱，可建立遊戲', async () => {
    openAt('/');
    expect(await screen.findByTestId('lobby-player-name')).toHaveTextContent('Alice');
    expect(screen.getByRole('button', { name: '創建新遊戲' })).toBeEnabled();
  });

  test('LOBBY-02 尚未登入大廳時只能前往大廳登入', async () => {
    lobbySession.mockResolvedValue(null);
    openAt('/');
    fireEvent.click(await screen.findByRole('button', { name: '登入遊戲王大廳' }));
    expect(goToLobbyLogin).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: '創建新遊戲' })).toBeDisabled();
  });

  test('LOBBY-03 連不到大廳時顯示提示並可重試', async () => {
    lobbySession.mockRejectedValueOnce(new Error('network'));
    openAt('/');
    expect(await screen.findByTestId('lobby-error')).toHaveTextContent('暫時連不到遊戲王大廳');
    fireEvent.click(screen.getByTestId('lobby-retry-button'));
    expect(await screen.findByTestId('lobby-player-name')).toHaveTextContent('Alice');
  });

  test('LOBBY-04 未登入時選角、對局、紀錄頁都只顯示大廳登入', async () => {
    lobbySession.mockResolvedValue(null);
    for (const path of ['/select', '/game/game-1', '/admin']) {
      const { unmount } = render(<></>);
      unmount();
      window.location.hash = `#${path}`;
      const view = render(<App />);
      expect(await screen.findByTestId('lobby-gate')).toBeInTheDocument();
      view.unmount();
    }
    expect(connectGame).not.toHaveBeenCalled();
  });

  test('LOBBY-05 登出時一併登出大廳', async () => {
    lobbyLogout.mockResolvedValue(undefined);
    openAt('/');
    fireEvent.click(await screen.findByTestId('lobby-logout-button'));
    expect(await screen.findByRole('button', { name: '登入遊戲王大廳' })).toBeInTheDocument();
    expect(lobbyLogout).toHaveBeenCalledTimes(1);
  });

  test('LOBBY-06 大廳登出失敗仍登出本遊戲', async () => {
    lobbyLogout.mockRejectedValue(new Error('offline'));
    openAt('/');
    fireEvent.click(await screen.findByTestId('lobby-logout-button'));
    expect(await screen.findByRole('button', { name: '登入遊戲王大廳' })).toBeInTheDocument();
    expect(console.warn).toHaveBeenCalledWith('大廳登出失敗，仍登出本遊戲', expect.any(Error));
  });
});

describe('從首頁到對局', () => {
  test('FLOW-01 選角色後建立遊戲，進入對局頁', async () => {
    createGame.mockResolvedValue({ gameId: 'NEW1' });
    fakeConnection();
    openAt('/');
    await screen.findByTestId('lobby-player-name');
    fireEvent.click(screen.getByRole('button', { name: '創建新遊戲' }));
    expect(await screen.findByTestId('playing-as')).toHaveTextContent('以大廳帳號「Alice」出戰');
    fireEvent.click(await screen.findByText('戰士'));
    fireEvent.click(screen.getByRole('button', { name: '創建新遊戲' }));
    await waitFor(() => expect(window.location.hash).toBe('#/game/NEW1'));
    expect(createGame).toHaveBeenCalledWith({ creatorCharacter: 'warrior' });
    await waitFor(() => expect(connectGame).toHaveBeenCalledWith('NEW1', expect.any(Object)));
  });

  test('FLOW-07 首頁輸入的遊戲 ID 帶到選角頁並加入', async () => {
    joinGame.mockResolvedValue({ gameId: 'game-1', rejoined: false });
    fakeConnection();
    openAt('/');
    await screen.findByTestId('lobby-player-name');
    fireEvent.change(screen.getByLabelText('遊戲ID'), { target: { value: ' game-1 ' } });
    fireEvent.click(screen.getByRole('button', { name: '加入遊戲' }));
    expect(await screen.findByPlaceholderText('輸入遊戲ID加入現有遊戲')).toHaveValue('game-1');
    fireEvent.click(screen.getByText('法師'));
    fireEvent.click(screen.getByRole('button', { name: '加入遊戲' }));
    await waitFor(() => expect(window.location.hash).toBe('#/game/game-1'));
    expect(joinGame).toHaveBeenCalledWith('game-1', { playerCharacter: 'mage' });
  });

  test('FLOW-08 伺服器拒絕加入時顯示原因', async () => {
    joinGame.mockRejectedValue(new GameApiError(409, '遊戲已開始或已結束'));
    openAt('/select');
    fireEvent.click(await screen.findByText('法師'));
    fireEvent.change(screen.getByPlaceholderText('輸入遊戲ID加入現有遊戲'), { target: { value: 'game-1' } });
    fireEvent.click(screen.getByRole('button', { name: '加入遊戲' }));
    expect(await screen.findByText('加入遊戲失敗：遊戲已開始或已結束')).toBeInTheDocument();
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

  test('FLOW-03 確認選牌與執行回合經由對局連線送出', async () => {
    const connection = await openGame([alice(), bob()]);
    fireEvent.click(availableCard('前進1格'));
    fireEvent.click(screen.getByRole('button', { name: '確認選擇' }));
    await waitFor(() => expect(connection.submit).toHaveBeenCalledWith(['move_forward_1']));
    connection.push(match([alice({ isReady: true }), bob({ isReady: true })]), { round: 0, cards: ['move_forward_1'] });
    fireEvent.click(await screen.findByRole('button', { name: '執行回合' }));
    await waitFor(() => expect(connection.execute).toHaveBeenCalledTimes(1));
  });

  test('FLOW-04 進入下一回合時清空上一回合的選牌', async () => {
    const connection = await openGame([alice(), bob()]);
    fireEvent.click(availableCard('猛擊'));
    expect(screen.getByText('已選擇卡牌 (1/3)')).toBeInTheDocument();
    connection.push(match([alice(), bob()], { currentRound: 1 }));
    expect(await screen.findByText('已選擇卡牌 (0/3)')).toBeInTheDocument();
  });

  test('FLOW-05 雙方都確認後顯示可以執行回合；重新整理後還原本人出牌', async () => {
    await openGame([alice({ isReady: true }), bob()], {}, { round: 0, cards: ['move_right_1'] });
    expect(screen.getByText('雙方已確認，可以執行回合')).toBeInTheDocument();
    expect(screen.getByText('已選擇卡牌 (1/3)')).toBeInTheDocument();
  });

  test('FLOW-06 伺服器拒絕出牌時顯示原因，不離開對局', async () => {
    const connection = await openGame([alice(), bob()]);
    connection.submit.mockRejectedValue(new GameApiError(409, '本回合已確認選牌'));
    fireEvent.click(availableCard('前進1格'));
    fireEvent.click(screen.getByRole('button', { name: '確認選擇' }));
    expect(await screen.findByText('提交卡牌選擇失敗：本回合已確認選牌')).toBeInTheDocument();
    expect(screen.getByText('可用卡牌')).toBeInTheDocument();
  });

  test('FLOW-09 選牌檢查魔力總和', async () => {
    await openGame([alice({ mana: 30 }), bob()]);
    fireEvent.click(availableCard('橫掃'));
    fireEvent.click(availableCard('猛擊'));
    expect(screen.getByText('已選擇卡牌 (1/3)')).toBeInTheDocument();
    fireEvent.click(availableCard('橫掃'));
    fireEvent.click(availableCard('猛擊'));
    fireEvent.click(availableCard('前進1格'));
    expect(screen.getByText('已選擇卡牌 (2/3)')).toBeInTheDocument();
  });

  test('FLOW-12 每回合開始的魔力都付得起卡池最便宜的卡', async () => {
    getAllCharacters().forEach((character) => {
      const lowest = recoverMana({ character: character.id, mana: 0 });
      const cheapest = Math.min(...character.cardPool.map((id) => getCardById(id).manaCost));
      expect(lowest).toBeGreaterThanOrEqual(cheapest);
    });
    await openGame([alice({ mana: 40 }), bob()]);
    fireEvent.click(availableCard('前進1格'));
    expect(screen.getByRole('button', { name: '確認選擇' })).toBeEnabled();
  });

  test('FLOW-13 雙方同時歸零時顯示平手', async () => {
    await openGame([alice({ health: 0 }), bob({ health: 0 })], { status: 'finished', winner: null });
    expect(await screen.findByRole('heading', { name: '平手！' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '再玩一次' }));
    expect(window.location.hash).toBe('#/select');
  });

  test('FLOW-10 結束後按再玩一次回到選角頁', async () => {
    await openGame([alice(), bob({ health: 0 })], { status: 'finished', winner: 'alice' });
    fireEvent.click(await screen.findByRole('button', { name: '再玩一次' }));
    expect(window.location.hash).toBe('#/select');
    expect(await screen.findByPlaceholderText('輸入遊戲ID加入現有遊戲')).toBeInTheDocument();
  });

  test('FLOW-14 驗票失敗顯示原因', async () => {
    const connection = fakeConnection();
    openAt('/game/game-1');
    await waitFor(() => expect(connectGame).toHaveBeenCalled());
    connection.fail(new GameApiError(404, '遊戲不存在'));
    expect(await screen.findByText('遊戲不存在')).toBeInTheDocument();
  });

  test('FLOW-15 離開對局頁時關閉連線', async () => {
    const connection = await openGame([alice(), bob()]);
    window.location.hash = '#/';
    await screen.findByRole('button', { name: '創建新遊戲' });
    expect(connection.close).toHaveBeenCalledTimes(1);
  });
});

describe('紀錄頁', () => {
  test('FLOW-11 我的對局與角色勝率取自對局伺服器', async () => {
    getMyGames.mockResolvedValue([
      { id: 'game-abcdef12', creatorId: 'alice', creatorName: 'Alice', creatorCharacter: 'warrior', opponentId: 'bob', opponentName: 'Bob', opponentCharacter: 'mage', status: 'finished', winner: 'alice', createdAt: 1700000000000 }
    ]);
    getCharacterStats.mockResolvedValue([
      { id: 'warrior', name: '戰士', wins: 1, losses: 1, winRate: 50 },
      { id: 'mage', name: '法師', wins: 0, losses: 1, winRate: 0 },
      { id: 'rogue', name: '盜賊', wins: 1, losses: 0, winRate: 100 }
    ]);
    openAt('/admin');
    expect(await screen.findByText('game-abc...')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '角色數據' }));
    const row = (name) => screen.getAllByText(name).map((cell) => cell.closest('tr')).find(Boolean);
    expect(await screen.findByText('50.0%')).toBeInTheDocument();
    expect(row('法師')).toHaveTextContent('010.0%');
    expect(row('盜賊')).toHaveTextContent('10100.0%');
  });
});
