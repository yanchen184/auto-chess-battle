import { GameApiError, connectGame, createGame, joinGame, socketUrl } from '../services/gameService';
import { lobbyTicket } from '../services/lobby';

jest.mock('../services/lobby', () => ({ ...jest.requireActual('../services/lobby'), lobbyTicket: jest.fn() }));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function fakeSocket() {
  const socket = { readyState: 0, sent: [], send: (text) => socket.sent.push(JSON.parse(text)), close: jest.fn() };
  socket.open = () => {
    socket.readyState = 1;
    socket.onopen();
  };
  socket.receive = (message) => socket.onmessage({ data: JSON.stringify(message) });
  return socket;
}

beforeEach(() => {
  let n = 0;
  lobbyTicket.mockImplementation(async () => `ticket-${(n += 1)}`);
  global.fetch = jest.fn();
});

test('建立與加入對局帶新票證，伺服器錯誤轉成 GameApiError', async () => {
  global.fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ gameId: 'G1' }) });
  expect(await createGame({ creatorCharacter: 'warrior' })).toEqual({ gameId: 'G1' });
  expect(global.fetch).toHaveBeenCalledWith('/api/games', {
    method: 'POST',
    headers: { authorization: 'Bearer ticket-1', 'content-type': 'application/json' },
    body: JSON.stringify({ character: 'warrior' })
  });

  global.fetch.mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ error: '遊戲已開始或已結束' }) });
  const error = await joinGame('a b', { playerCharacter: 'mage' }).catch((e) => e);
  expect(error).toBeInstanceOf(GameApiError);
  expect([error.status, error.message]).toEqual([409, '遊戲已開始或已結束']);
  expect(global.fetch.mock.calls[1][0]).toBe('/api/games/a%20b/join');
});

test('socketUrl 依網頁協定換成 ws／wss', () => {
  expect(socketUrl('G1', '', { href: 'https://autochess.example/#/game/G1' })).toBe('wss://autochess.example/api/games/G1/socket');
  expect(socketUrl('G1', 'http://localhost:8787', { href: 'http://localhost:3000/' })).toBe('ws://localhost:8787/api/games/G1/socket');
});

test('connectGame：先送票證驗證，推送畫面，指令依 requestId 回覆', async () => {
  const sockets = [];
  const onState = jest.fn();
  const onError = jest.fn();
  const connection = connectGame('G1', { onState, onError, createSocket: () => sockets[sockets.push(fakeSocket()) - 1] });
  await flush();
  sockets[0].open();
  expect(sockets[0].sent[0]).toEqual({ type: 'auth', ticket: 'ticket-1' });

  sockets[0].receive({ type: 'state', game: { id: 'G1' }, ownSelection: null });
  expect(onState).toHaveBeenCalledWith({ game: { id: 'G1' }, ownSelection: null });

  const submitted = connection.submit(['move_forward_1']);
  expect(sockets[0].sent[1]).toEqual({ type: 'submit', cardIds: ['move_forward_1'], requestId: '1' });
  sockets[0].receive({ type: 'result', requestId: '1', ok: true, result: { round: 0 } });
  await expect(submitted).resolves.toEqual({ round: 0 });

  const executed = connection.execute();
  sockets[0].receive({ type: 'result', requestId: '2', ok: false, status: 409, message: '雙方都確認選牌後才能執行回合' });
  await expect(executed).rejects.toMatchObject({ status: 409, message: '雙方都確認選牌後才能執行回合' });
  connection.close();
  expect(sockets[0].close).toHaveBeenCalled();
});

test('connectGame：斷線用新票證重連，驗票失敗不重連', async () => {
  jest.useFakeTimers();
  try {
    const sockets = [];
    const onError = jest.fn();
    const connection = connectGame('G1', { onState: jest.fn(), onError, createSocket: () => sockets[sockets.push(fakeSocket()) - 1] });
    await Promise.resolve();
    await Promise.resolve();
    sockets[0].open();
    const pending = connection.submit(['move_forward_1']);
    sockets[0].onclose();
    await expect(pending).rejects.toMatchObject({ status: 503 });
    jest.advanceTimersByTime(500);
    await Promise.resolve();
    await Promise.resolve();
    expect(sockets).toHaveLength(2);
    sockets[1].open();
    expect(sockets[1].sent[0]).toEqual({ type: 'auth', ticket: 'ticket-2' });

    sockets[1].receive({ type: 'auth-failed', status: 401, message: '票證已使用過' });
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ status: 401, message: '票證已使用過' }));
    sockets[1].onclose();
    jest.advanceTimersByTime(10000);
    expect(sockets).toHaveLength(2);
    connection.close();
  } finally {
    jest.useRealTimers();
  }
});
