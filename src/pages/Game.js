import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import { useGame } from '../contexts/GameContext';
import GameBoard from '../components/game/GameBoard';
import PlayerStatus from '../components/game/PlayerStatus';
import CardSelection from '../components/game/CardSelection';
import BattleLog from '../components/game/BattleLog';
import { connectGame } from '../services/gameService';
import { describeLobbyError } from '../services/lobby';
import { getCardById, getCharacterCards } from '../models/cards';
import { getCharacterById } from '../models/characters';

const MOBILE = '(max-width: 900px)';
const DRAW_MESSAGE = '雙方同時倒下，平手！';
const COPIED_MS = 2000;

const Page = styled.div`
  width: 100%;
  flex: 1;
  align-self: stretch;
  box-sizing: border-box;
  max-width: 1440px;
  margin: 0 auto;
  padding: 14px 5px 8px;
  color: #f1f3f5;

  @media ${MOBILE} {
    padding: 4px 12px 12px;
  }
`;

const TopBar = styled.header`
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 16px;
  margin-bottom: 24px;
  padding: 12px 20px;
  background: #141b29;
  border: 1px solid #2a3448;
  border-radius: 12px;

  @media ${MOBILE} {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 10px;
    padding: 8px 10px;
    border-radius: 10px;
  }
`;

const Title = styled.h1`
  margin: 0;
  justify-self: start;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 2.0625rem;
  font-weight: 800;
  color: #f2c14e;
  white-space: nowrap;

  @media ${MOBILE} {
    gap: 6px;
    font-size: 1.25rem;
  }
`;

const TitleSuffix = styled.span`
  @media ${MOBILE} {
    display: none;
  }
`;

const RoundPill = styled.span`
  padding: 6px 28px;
  border-radius: 999px;
  background: #f2c14e;
  color: #1a1408;
  font-size: 1.625rem;
  font-weight: 800;
  white-space: nowrap;

  @media ${MOBILE} {
    padding: 4px 12px;
    font-size: 0.9375rem;
  }
`;

const GameCode = styled.div`
  justify-self: end;
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  font-size: 1.125rem;
  color: #c1c7d0;

  @media ${MOBILE} {
    display: grid;
    grid-template-columns: auto 32px;
    grid-template-areas: 'label copy' 'code copy';
    column-gap: 8px;
    row-gap: 0;
    font-size: 0.75rem;
    text-align: center;
  }
`;

const CodeLabel = styled.span`
  @media ${MOBILE} {
    grid-area: label;
  }
`;

const Code = styled.code`
  min-width: 0;
  padding: 8px 16px;
  border: 1px solid #3a4560;
  border-radius: 10px;
  background: #141a26;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #f1f3f5;
  font-size: 1.25rem;
  font-weight: 700;
  letter-spacing: 0.06em;

  @media ${MOBILE} {
    grid-area: code;
    max-width: 96px;
    padding: 0;
    border: none;
    background: none;
    font-size: 0.875rem;
    letter-spacing: 0.02em;
  }
`;

const CopyButton = styled.button`
  flex: none;
  min-width: 72px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid ${({ copied }) => (copied ? '#51cf66' : '#4a5468')};
  border-radius: 10px;
  background: ${({ copied }) => (copied ? 'rgba(43, 138, 62, 0.25)' : '#1f2838')};
  color: ${({ copied }) => (copied ? '#8ce99a' : '#e9ecef')};
  font: inherit;
  font-size: 1.25rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s ease;

  &:focus-visible {
    outline: 2px solid #a5d8ff;
    outline-offset: 2px;
  }

  @media ${MOBILE} {
    position: relative;
    grid-area: copy;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    min-width: 32px;
    height: 32px;
    min-height: 32px;
    padding: 0;
    border-radius: 8px;

    /* 觸控熱區擴到 44×44 */
    &::before {
      content: '';
      position: absolute;
      inset: -6px;
    }
  }
`;

const CopyText = styled.span`
  @media ${MOBILE} {
    display: none;
  }
`;

const CopyIcon = styled.svg`
  display: none;

  @media ${MOBILE} {
    display: block;
  }
`;

const Layout = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 565px;
  gap: 22px;
  align-items: start;

  @media ${MOBILE} {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
`;

const Column = styled.div`
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;

  @media ${MOBILE} {
    display: contents;
  }
`;

/* 右欄：選牌面板在上、戰鬥紀錄在下；手機單欄時排在棋盤之後 */
const Side = styled.div`
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;

  @media ${MOBILE} {
    gap: 12px;
  }
`;

const HudRow = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
`;

const BoardWrap = styled.div`
  display: flex;
  justify-content: center;
`;

const StatusLine = styled.p`
  margin: 0;
  text-align: center;
  font-size: 1.375rem;
  font-weight: 700;
  color: ${({ color }) => color};

  @media ${MOBILE} {
    font-size: 1rem;
  }
`;

const ErrorLine = styled.p`
  margin: 0;
  padding: 10px 14px;
  border-radius: 10px;
  background: rgba(240, 62, 62, 0.12);
  border: 1px solid rgba(255, 135, 135, 0.4);
  color: #ffa8a8;
  font-size: 0.875rem;
`;

const Button = styled.button`
  min-height: 48px;
  padding: 0 20px;
  border: none;
  border-radius: 10px;
  background: ${({ tone }) => ({ go: '#2f9e44', muted: '#495063' }[tone] || '#228be6')};
  color: #fff;
  font: inherit;
  font-size: 1rem;
  font-weight: 700;
  cursor: pointer;
  width: ${({ block }) => (block ? '100%' : 'auto')};

  &:hover {
    filter: brightness(1.08);
  }

  &:focus-visible {
    outline: 2px solid #a5d8ff;
    outline-offset: 2px;
  }
`;

const Centered = styled.div`
  padding: 64px 16px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
`;

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(8, 10, 16, 0.78);
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 16px;
  z-index: 100;
`;

const Dialog = styled.div`
  width: 100%;
  max-width: 450px;
  box-sizing: border-box;
  padding: 32px 32px 28px;
  border-radius: 16px;
  background: #141b29;
  border: 2px solid #e5b33e;
  text-align: center;

  @media ${MOBILE} {
    max-width: 272px;
    padding: 22px 20px 20px;
  }
  animation: pop 0.2s ease-out;

  @keyframes pop {
    from { transform: scale(0.96); opacity: 0; }
    to { transform: scale(1); opacity: 1; }
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const DialogTitle = styled.h2`
  margin: 0 0 20px;
  font-size: 3.5rem;
  font-weight: 800;
  line-height: 1.1;
  color: ${({ color }) => color};

  @media ${MOBILE} {
    margin-bottom: 14px;
    font-size: 2.25rem;
  }
`;

const Avatar = styled.div`
  width: 128px;
  height: 128px;
  margin: 0 auto 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: ${({ bg }) => bg};
  box-shadow: 0 0 0 4px #e5b33e;
  font-size: 4rem;
  line-height: 1;

  @media ${MOBILE} {
    width: 80px;
    height: 80px;
    margin-bottom: 14px;
    box-shadow: 0 0 0 3px #e5b33e;
    font-size: 2.5rem;
  }
`;

const Summary = styled.p`
  margin: 0 0 6px;
  font-size: 1.75rem;
  font-weight: 700;
  color: #f1f3f5;

  @media ${MOBILE} {
    font-size: 1.125rem;
  }
`;

const SummaryDetail = styled.p`
  margin: 0 0 24px;
  font-size: 1.25rem;
  color: #adb5bd;

  @media ${MOBILE} {
    margin-bottom: 18px;
    font-size: 0.875rem;
  }
`;

const DialogActions = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`;

const PlayAgain = styled(Button)`
  min-height: 58px;
  background: #f2c14e;
  color: #1a1408;
  font-size: 1.625rem;

  @media ${MOBILE} {
    min-height: 48px;
    font-size: 1.0625rem;
  }
`;

const BackHome = styled(Button)`
  min-height: 58px;
  background: transparent;
  border: 1px solid #4a5468;
  color: #e9ecef;
  font-size: 1.625rem;

  @media ${MOBILE} {
    min-height: 48px;
    font-size: 1.0625rem;
  }
`;

const mobileQuery = () =>
  (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(MOBILE) : null);

const prefersCollapsedLog = () => Boolean(mobileQuery()?.matches);

/** 視窗是否為手機寬度；跟著視窗縮放更新 */
const useIsMobile = () => {
  const [mobile, setMobile] = useState(prefersCollapsedLog);
  useEffect(() => {
    const query = mobileQuery();
    if (!query) return undefined;
    const onChange = (event) => setMobile(event.matches);
    setMobile(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return mobile;
};

/**
 * 對局頁：頂列（回合、遊戲代碼）、雙方狀態、棋盤、選牌面板與戰鬥紀錄
 */
const Game = () => {
  const { gameId } = useParams();
  const navigate = useNavigate();
  const { currentPlayer, setCurrentGame, resetGame } = useGame();

  const [gameState, setGameState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [availableCards, setAvailableCards] = useState([]);
  const [selectedCards, setSelectedCards] = useState([]);
  const [ownSelection, setOwnSelection] = useState(null);
  const [round, setRound] = useState(0);
  const [actionError, setActionError] = useState(null);
  const [copied, setCopied] = useState(false);
  const isMobile = useIsMobile();

  const playerId = currentPlayer?.id;
  const myCharacter = gameState?.players?.[playerId]?.character;

  // 連上對局伺服器；伺服器推送對局狀態與本人這回合已確認的出牌。離開頁面時斷線
  const connectionRef = useRef(null);
  useEffect(() => {
    if (!gameId || !playerId) {
      return undefined;
    }
    setLoading(true);
    setError(null);
    const connection = connectGame(gameId, {
      onState: ({ game, ownSelection: selection }) => {
        setError(null);
        setGameState(game);
        setCurrentGame(game);
        setOwnSelection(selection);
        setRound(game.currentRound || 0);
        setLoading(false);
      },
      onError: (connectionError) => {
        console.error('對局連線錯誤:', connectionError);
        setError(describeLobbyError(connectionError));
        setLoading(false);
      }
    });
    connectionRef.current = connection;
    return () => {
      connection.close();
      connectionRef.current = null;
    };
  }, [gameId, playerId, setCurrentGame]);

  // 手牌固定為角色卡池；每回合清掉上一回合的選擇
  useEffect(() => {
    if (!myCharacter) {
      return;
    }
    setAvailableCards(getCharacterCards(getCharacterById(myCharacter)?.cardPool));
    setSelectedCards([]);
    setActionError(null);
  }, [myCharacter, round]);

  // 已確認的出牌由伺服器只推給本人；重新整理後由此還原
  useEffect(() => {
    if (ownSelection?.round === round && Array.isArray(ownSelection.cards)) {
      setSelectedCards(ownSelection.cards.map(getCardById).filter(Boolean));
    }
  }, [ownSelection, round]);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const handleSelectCard = (card) => {
    if (selectedCards.some((c) => c.id === card.id)) {
      setSelectedCards(selectedCards.filter((c) => c.id !== card.id));
      return;
    }
    if (selectedCards.length >= 3) {
      return;
    }
    setSelectedCards([...selectedCards, card]);
  };

  const handleConfirmSelection = async () => {
    if (!gameState || !currentPlayer || selectedCards.length === 0) {
      return;
    }
    try {
      setActionError(null);
      await connectionRef.current?.submit(selectedCards.map((card) => card.id));
    } catch (submitError) {
      console.error('確認卡牌選擇錯誤:', submitError);
      setActionError(`提交卡牌選擇失敗：${submitError.message}`);
    }
  };

  const handleExecuteRound = async () => {
    if (!gameState) {
      return;
    }
    try {
      setActionError(null);
      await connectionRef.current?.execute();
    } catch (executeError) {
      console.error('執行回合錯誤:', executeError);
      setActionError(`執行回合失敗：${executeError.message}`);
    }
  };

  const handleCopyGameId = () => {
    navigator.clipboard.writeText(gameId)
      .then(() => setCopied(true))
      .catch((copyError) => console.error('複製失敗:', copyError));
  };

  const handleBackToHome = () => navigate('/');

  const handlePlayAgain = () => {
    resetGame();
    navigate('/select');
  };

  if (loading) {
    return (
      <Page>
        <Centered role="status">載入中...</Centered>
      </Page>
    );
  }

  if (error) {
    return (
      <Page>
        <Centered>
          <ErrorLine role="alert">{error}</ErrorLine>
          <Button type="button" onClick={handleBackToHome}>返回首頁</Button>
        </Centered>
      </Page>
    );
  }

  const players = gameState?.players || {};
  const me = playerId ? players[playerId] : null;
  const opponentId = Object.keys(players).find((id) => id !== playerId);
  const opponent = opponentId ? players[opponentId] : null;
  const allReady = Object.values(players).length > 0 && Object.values(players).every((p) => p.isReady);
  const status = gameState?.status;
  const finished = status === 'finished';
  const winnerId = gameState?.winner ?? null;
  const winner = winnerId ? players[winnerId] : null;

  const statusInfo = (() => {
    switch (status) {
      case 'waiting':
        return { message: '等待對手加入...', color: '#adb5bd' };
      case 'ready':
        if (me && !me.isReady) return { message: '請選擇卡牌並確認', color: '#74c0fc' };
        if (allReady) return { message: '雙方已確認，可以執行回合', color: '#51cf66' };
        return { message: '等待對手選擇卡牌...', color: '#4dabf7' };
      case 'executing':
        return { message: '回合執行中...', color: '#fcc419' };
      case 'finished':
        if (!winner) return { message: DRAW_MESSAGE, color: '#adb5bd' };
        if (winnerId === playerId) return { message: '恭喜你贏得了遊戲！', color: '#51cf66' };
        return { message: `${winner.name} 贏得了遊戲！`, color: '#ff8787' };
      default:
        return { message: '載入中...', color: '#adb5bd' };
    }
  })();

  const showCards = Boolean(me) && status === 'ready';
  const lastTurn = gameState?.moveHistory?.at(-1);
  // 狀態訊息只出現一處：手機出牌時放在底部確認列，其餘放在棋盤下方
  const hintInCards = showCards && isMobile;

  const renderGameOver = () => {
    if (!finished) return null;
    const won = winner && winnerId === playerId;
    const title = winner ? (won ? '勝利！' : '失敗！') : '平手！';
    const color = winner ? (won ? '#51cf66' : '#ff8787') : '#ced4da';
    const detail = isMobile || !me ? `第 ${round} 回合結束` : `第 ${round} 回合結束・剩餘生命 ${me.health}`;
    return (
      <Overlay>
        <Dialog role="dialog" aria-modal="true" aria-labelledby="game-over-title" data-testid="pm-result">
          <DialogTitle id="game-over-title" color={color}>{title}</DialogTitle>
          {winner?.characterData?.avatar && (
            <Avatar aria-hidden="true" bg={winner.characterData.color || '#1f2838'} data-testid="pm-result-avatar">
              {winner.characterData.avatar}
            </Avatar>
          )}
          <Summary>{statusInfo.message}</Summary>
          <SummaryDetail>{detail}</SummaryDetail>
          <DialogActions>
            <PlayAgain type="button" onClick={handlePlayAgain} data-testid="pm-play-again">再玩一次</PlayAgain>
            <BackHome type="button" onClick={handleBackToHome} data-testid="pm-back-home">返回首頁</BackHome>
          </DialogActions>
        </Dialog>
      </Overlay>
    );
  };

  return (
    <Page>
      <TopBar data-testid="pm-topbar">
        <Title><span aria-hidden="true">⚔</span><span>自走棋<TitleSuffix>對戰</TitleSuffix></span></Title>
        <RoundPill data-testid="pm-round">第 {round + (finished ? 0 : 1)} 回合</RoundPill>
        <GameCode>
          <CodeLabel>遊戲代碼</CodeLabel>
          <Code title={gameId}>{gameId}</Code>
          <CopyButton
            type="button"
            copied={copied}
            onClick={handleCopyGameId}
            aria-label={copied ? '已複製' : '複製'}
            aria-live="polite"
          >
            <CopyText>{copied ? '已複製' : '複製'}</CopyText>
            <CopyIcon width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              {copied ? <path d="M5 12l5 5 9-10" /> : (
                <>
                  <rect x="8" y="8" width="12" height="12" rx="2" />
                  <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
                </>
              )}
            </CopyIcon>
          </CopyButton>
        </GameCode>
      </TopBar>

      <Layout>
        <Column>
          <HudRow>
            {me && <PlayerStatus player={me} isCurrentPlayer finished={finished} />}
            {opponent && <PlayerStatus player={opponent} isCurrentPlayer={false} finished={finished} />}
          </HudRow>
          <BoardWrap>
            <GameBoard self={me} opponent={opponent} lastActions={lastTurn?.actions} />
          </BoardWrap>
          {!hintInCards && !finished && (
            <StatusLine color={statusInfo.color} role="status" data-testid="pm-status">{statusInfo.message}</StatusLine>
          )}
          {allReady && status === 'ready' && (
            <Button type="button" tone="go" block onClick={handleExecuteRound}>執行回合</Button>
          )}
          {actionError && <ErrorLine role="alert">{actionError}</ErrorLine>}
        </Column>

        <Side>
          {showCards && (
            <CardSelection
              availableCards={availableCards}
              selectedCards={selectedCards}
              onSelectCard={handleSelectCard}
              onConfirmSelection={handleConfirmSelection}
              selectionConfirmed={me.isReady}
              player={me}
              seat={me.seat}
              maxSelections={3}
              hint={hintInCards ? statusInfo.message : ''}
              hintColor={statusInfo.color}
            />
          )}
          <BattleLog
            round={lastTurn?.round || 0}
            actions={lastTurn?.actions}
            selfId={playerId}
            defaultOpen={!prefersCollapsedLog()}
          />
        </Side>
      </Layout>

      {renderGameOver()}
    </Page>
  );
};

export default Game;
