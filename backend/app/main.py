import asyncio
import io
import os
from contextlib import asynccontextmanager
from datetime import datetime

import chess
import chess.engine
import chess.pgn
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import create_engine, String, Text, DateTime, select
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker


class Base(DeclarativeBase):
    pass


class Game(Base):
    __tablename__ = 'games'
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(160))
    pgn: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


db = create_engine(os.getenv('DATABASE_URL', 'sqlite:///./games.db'), pool_pre_ping=True)
Session = sessionmaker(db)
engine_lock = asyncio.Semaphore(2)


@asynccontextmanager
async def lifespan(app):
    Base.metadata.create_all(db)
    yield


app = FastAPI(title='Knightlab API', lifespan=lifespan)


class AnalysisInput(BaseModel):
    fen: str = Field(max_length=120)
    depth: int = Field(default=16, ge=8, le=22)
    multipv: int = Field(default=3, ge=1, le=3)


class GameInput(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    pgn: str = Field(min_length=1, max_length=100000)


def valid_board(fen):
    try:
        board = chess.Board(fen)
        if not board.is_valid():
            raise ValueError()
        return board
    except ValueError:
        raise HTTPException(422, '无效的 FEN 局面')


def analyse(data):
    board = valid_board(data.fen)
    if board.is_game_over():
        return {'lines': [], 'terminal': board.result()}
    try:
        with chess.engine.SimpleEngine.popen_uci(os.getenv('STOCKFISH_PATH', '/usr/games/stockfish')) as engine:
            engine.configure({'Threads': 1, 'Hash': 64})
            results = engine.analyse(board, chess.engine.Limit(depth=data.depth, time=4), multipv=data.multipv)
            lines = []
            for info in results:
                position = board.copy()
                san = []
                for move in info.get('pv', [])[:12]:
                    san.append(position.san(move))
                    position.push(move)
                score = info['score'].white()
                lines.append({'score': score.score(), 'mate': score.mate(), 'depth': info.get('depth'),
                              'moves': san, 'bestmove': info['pv'][0].uci() if info.get('pv') else None})
            return {'lines': lines, 'terminal': None}
    except (FileNotFoundError, chess.engine.EngineError, OSError):
        raise HTTPException(503, 'Stockfish 引擎不可用，请检查服务配置')


@app.get('/api/health')
def health():
    with db.connect() as connection:
        from sqlalchemy import text
        connection.execute(text('SELECT 1'))
    return {'status': 'ok', 'engine_available': os.path.isfile(os.getenv('STOCKFISH_PATH', '/usr/games/stockfish'))}


@app.post('/api/analyze')
async def analyze(data: AnalysisInput):
    valid_board(data.fen)
    async with engine_lock:
        return await asyncio.to_thread(analyse, data)


@app.get('/api/games')
def games():
    with Session() as session:
        return [{'id': g.id, 'title': g.title, 'pgn': g.pgn, 'created_at': g.created_at.isoformat()}
                for g in session.scalars(select(Game).order_by(Game.id.desc()).limit(100))]


@app.post('/api/games', status_code=201)
def save_game(data: GameInput):
    try:
        game = chess.pgn.read_game(io.StringIO(data.pgn))
        if game is None or game.errors or not game.board().is_valid():
            raise ValueError()
    except (ValueError, IndexError):
        raise HTTPException(422, '无效的 PGN 棋局')
    with Session() as session:
        record = Game(title=data.title.strip() or '未命名棋局', pgn=data.pgn)
        session.add(record)
        session.commit()
        return {'id': record.id}


class ReviewInput(BaseModel):
    fen: str = Field(max_length=120)
    move: str = Field(min_length=4, max_length=5)


def grade_move(loss, is_best):
    if is_best:
        return 'best', '最佳着法'
    if loss >= 200:
        return 'blunder', '严重失误'
    if loss >= 100:
        return 'mistake', '失误'
    if loss >= 50:
        return 'inaccuracy', '不够精确'
    return 'good', '好棋'


def review_move(data):
    board = valid_board(data.fen)
    try:
        move = chess.Move.from_uci(data.move)
        if move not in board.legal_moves:
            raise ValueError()
    except ValueError:
        raise HTTPException(422, '无法评价非法走法')
    san = board.san(move)
    mover = board.turn
    after = board.copy()
    after.push(move)
    try:
        with chess.engine.SimpleEngine.popen_uci(os.getenv('STOCKFISH_PATH', '/usr/games/stockfish')) as engine:
            engine.configure({'Threads': 1, 'Hash': 64})
            limit = chess.engine.Limit(depth=16, time=1.5)
            best = engine.analyse(board, limit)
            best_move = best['pv'][0]
            # Search the played move from the same root and side-to-move.
            played = best if move == best_move else engine.analyse(board, limit, root_moves=[move])
            best_cp = best['score'].pov(mover).score(mate_score=100000)
            played_cp = played['score'].pov(mover).score(mate_score=100000)
            loss = max(0, best_cp - played_cp)
            grade, label = grade_move(loss, move == best_move)
            suggestion = None
            if loss >= 50 and move != best_move:
                suggestion = {'from': chess.square_name(best_move.from_square),
                              'to': chess.square_name(best_move.to_square),
                              'promotion': chess.piece_symbol(best_move.promotion) if best_move.promotion else None,
                              'san': board.san(best_move)}
            if after.is_checkmate():
                message = f'{san}，将死！你用这一步结束了棋局。'
            elif after.is_stalemate():
                message = f'{san} 后形成逼和，棋局结束。'
            elif loss >= 50:
                best_mate = best['score'].pov(mover).mate()
                played_mate = played['score'].pov(mover).mate()
                if played_mate is not None and played_mate < 0 and (best_mate is None or best_mate >= 0):
                    loss_text = '让对手获得了强制将杀机会'
                elif best_mate is not None and best_mate > 0 and (played_mate is None or played_mate <= 0):
                    loss_text = '错过了强制将杀机会'
                else:
                    loss_text = f'相对最佳走法损失约 {loss / 100:.2f} 兵的评价'
                message = f'{san} {loss_text}。建议在走棋前的局面尝试 {board.san(best_move)}。'
            elif move == best_move:
                message = f'{san} 是本次搜索的首选，保持了当前局面的最佳机会。'
            else:
                message = f'{san} 相对最佳走法仅损失约 {loss / 100:.2f} 兵的评价，局面保持得不错。'
            return {'move': san, 'grade': grade, 'label': label,
                    'rating': max(0, round(100 - loss / 3)), 'loss_cp': loss,
                    'message': message, 'suggestion': suggestion,
                    'depth': min(best.get('depth', 0), played.get('depth', 0))}
    except (FileNotFoundError, chess.engine.EngineError, OSError):
        raise HTTPException(503, '教练暂时无法连接 Stockfish，请稍后重试')


@app.post('/api/review')
async def review(data: ReviewInput):
    async with engine_lock:
        return await asyncio.to_thread(review_move, data)


class BotInput(BaseModel):
    fen: str = Field(max_length=120)
    skill: int = Field(default=5, ge=0, le=20)
    moves: list[str] = Field(default_factory=list, max_length=1000)


def bot_move(data):
    board = valid_board(data.fen)
    if data.moves:
        history = chess.Board()
        try:
            for san in data.moves:
                history.push_san(san)
            if history.fen() != board.fen():
                raise ValueError()
        except ValueError:
            raise HTTPException(422, '对局历史与当前局面不一致')
        board = history
    if board.is_game_over(claim_draw=True):
        return {'move': None, 'result': board.result(claim_draw=True)}
    try:
        with chess.engine.SimpleEngine.popen_uci(os.getenv('STOCKFISH_PATH', '/usr/games/stockfish')) as engine:
            engine.configure({'Threads': 1, 'Hash': 32, 'Skill Level': data.skill})
            result = engine.play(board, chess.engine.Limit(time=0.35 if data.skill < 10 else 1))
            if result.move is None:
                raise chess.engine.EngineError('No legal move returned')
            return {'move': result.move.uci(), 'result': None}
    except (FileNotFoundError, chess.engine.EngineError, OSError):
        raise HTTPException(503, '机器人暂时无法连接，请重试')


@app.post('/api/bot/move')
async def play_bot(data: BotInput):
    async with engine_lock:
        return await asyncio.to_thread(bot_move, data)
