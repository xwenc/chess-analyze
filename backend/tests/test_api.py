import os
import tempfile
os.environ['DATABASE_URL'] = 'sqlite:///' + tempfile.mktemp(suffix='.db')
import chess
from fastapi.testclient import TestClient
from app.main import app


def test_save_and_read_game():
    with TestClient(app) as client:
        response = client.post('/api/games', json={'title': '测试棋局', 'pgn': '1. e4 e5 2. Nf3 *'})
        assert response.status_code == 201
        games = client.get('/api/games').json()
        assert games[0]['title'] == '测试棋局'
        assert 'e4' in games[0]['pgn']


def test_invalid_position_and_limits():
    with TestClient(app) as client:
        assert client.post('/api/analyze', json={'fen': 'invalid'}).status_code == 422
        assert client.post('/api/analyze', json={'fen': chess.STARTING_FEN, 'depth': 99}).status_code == 422
        assert client.post('/api/games', json={'title': 'bad', 'pgn': '1. e5'}).status_code == 422


def test_terminal_position_without_engine():
    with TestClient(app) as client:
        board = chess.Board()
        for move in ['f3', 'e5', 'g4', 'Qh4#']:
            board.push_san(move)
        response = client.post('/api/analyze', json={'fen': board.fen()})
        assert response.status_code == 200
        assert response.json() == {'lines': [], 'terminal': '0-1'}


def test_coach_grades():
    from app.main import grade_move
    assert grade_move(0, True)[0] == 'best'
    assert grade_move(20, False)[0] == 'good'
    assert grade_move(50, False)[0] == 'inaccuracy'
    assert grade_move(100, False)[0] == 'mistake'
    assert grade_move(200, False)[0] == 'blunder'


def test_coach_reviews_both_colors(monkeypatch):
    import chess.engine
    from app.main import review_move, ReviewInput

    class Engine:
        def __enter__(self): return self
        def __exit__(self, *args): pass
        def configure(self, config): pass
        def analyse(self, board, limit, root_moves=None):
            best = chess.Move.from_uci('d2d4' if board.turn else 'c7c5')
            return {'score': chess.engine.PovScore(chess.engine.Cp(-250 if root_moves else 30), board.turn),
                    'pv': root_moves or [best], 'depth': 16}

    monkeypatch.setattr(chess.engine.SimpleEngine, 'popen_uci', lambda path: Engine())
    for board, move, expected in [(chess.Board(), 'e2e4', ('d2', 'd4')),
                                  (chess.Board(), 'e7e5', ('c7', 'c5'))]:
        if move == 'e7e5': board.push_san('e4')
        result = review_move(ReviewInput(fen=board.fen(), move=move))
        assert result['loss_cp'] == 280
        assert result['grade'] == 'blunder'
        assert (result['suggestion']['from'], result['suggestion']['to']) == expected
        best = expected[0] + expected[1]
        result = review_move(ReviewInput(fen=board.fen(), move=best))
        assert result['grade'] == 'best' and result['suggestion'] is None


def test_coach_rejects_illegal_move():
    with TestClient(app) as client:
        assert client.post('/api/review', json={'fen': chess.STARTING_FEN, 'move': 'e2e5'}).status_code == 422


def test_bot_move_uses_skill_and_returns_legal_move(monkeypatch):
    import chess.engine
    from app.main import bot_move, BotInput
    options = {}
    class Engine:
        def __enter__(self): return self
        def __exit__(self, *args): pass
        def configure(self, config): options.update(config)
        def play(self, board, limit):
            return chess.engine.PlayResult(next(iter(board.legal_moves)), None)
    monkeypatch.setattr(chess.engine.SimpleEngine, 'popen_uci', lambda path: Engine())
    result = bot_move(BotInput(fen=chess.STARTING_FEN, skill=12))
    assert chess.Move.from_uci(result['move']) in chess.Board().legal_moves
    assert options['Skill Level'] == 12


def test_bot_terminal_and_invalid_history():
    with TestClient(app) as client:
        b = chess.Board()
        for san in ['f3','e5','g4','Qh4#']: b.push_san(san)
        assert client.post('/api/bot/move',json={'fen':b.fen()}).json() == {'move':None,'result':'0-1'}
        assert client.post('/api/bot/move',json={'fen':chess.STARTING_FEN,'skill':21}).status_code == 422
        assert client.post('/api/bot/move',json={'fen':chess.STARTING_FEN,'moves':['e4']}).status_code == 422
