"""
Learn Pillar — Live quizzes
What it does: Runs quizzes with friends by invite, and checks the answers on the server.
Branch: pillar/learn (merges to main)
Connects to: server.py, pillars/learn/lessons.json, pillars/learn/sessions.js
"""
import json
import random
import re
import secrets
import time
from pathlib import Path

from api_validation import ApiError, text

LIBRARY = Path(__file__).resolve().parents[1] / "pillars" / "learn" / "lessons.json"
CAPACITIES = (1, 2, 4, 6, 8)
QUESTION_COUNT = 5

SCHEMA = """
CREATE TABLE IF NOT EXISTS learning_sessions (
    id TEXT PRIMARY KEY, host TEXT NOT NULL, capacity INTEGER NOT NULL,
    mode TEXT NOT NULL, speed INTEGER NOT NULL, invite TEXT UNIQUE,
    questions TEXT NOT NULL, started INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS learning_players (
    game TEXT NOT NULL, user TEXT NOT NULL, opened_at INTEGER,
    PRIMARY KEY (game, user)
);
CREATE INDEX IF NOT EXISTS learning_players_user ON learning_players (user);
CREATE TABLE IF NOT EXISTS learning_answers (
    game TEXT NOT NULL, user TEXT NOT NULL, position INTEGER NOT NULL,
    choice INTEGER NOT NULL, correct INTEGER NOT NULL, duration INTEGER NOT NULL,
    PRIMARY KEY (game, user, position)
);
CREATE TABLE IF NOT EXISTS learning_themes (
    game TEXT PRIMARY KEY REFERENCES learning_sessions(id) ON DELETE CASCADE,
    palette TEXT NOT NULL
);
"""


def now_ms():
    return time.time_ns() // 1_000_000


def questions_from_library(level="easy"):
    if level not in ("easy", "medium", "hard"):
        raise ApiError(400, "Choose an available difficulty.")
    lessons = json.loads(LIBRARY.read_text(encoding="utf-8"))
    questions = []
    for lesson in random.sample(lessons, min(QUESTION_COUNT, len(lessons))):
        item = lesson if level == "easy" else lesson["levels"][level]
        questions.append({
            "subject": lesson["subject"], "level": level, "prompt": item["prompt"],
            "choices": item["choices"], "correct": item["correct"],
        })
    return questions


def numeric_option(data, key, options):
    value = data.get(key)
    if type(value) is not int or value not in options:
        raise ApiError(400, f"Invalid {key}.")
    return value


def access(db, user, data):
    game_id = text(data, "game", 60)
    game = db.execute("""
        SELECT g.*, p.opened_at, th.palette
        FROM learning_sessions g JOIN learning_players p ON g.id = p.game
        LEFT JOIN learning_themes th ON th.game = g.id
        WHERE g.id = ? AND p.user = ?
    """, (game_id, user)).fetchone()
    if game is None:
        raise ApiError(404, "This session is unavailable.")
    return game


def only_host(game, user):
    if game["host"] != user:
        raise ApiError(403, "Only the host can change the lobby.")


def list_games(db, user, data):
    rows = db.execute("""
        SELECT g.id, g.mode, g.capacity, g.started, s.name AS host, g.questions, g.host = p.user AS owned
        FROM learning_sessions g
        JOIN learning_players p ON g.id = p.game AND p.user = ?
        JOIN sessions s ON s.id = g.host
        ORDER BY g.rowid DESC
    """, (user,))
    sessions = []
    for row in rows:
        session = dict(row)
        session["level"] = json.loads(session.pop("questions"))[0].get("level", "easy")
        sessions.append(session)
    return {"sessions": sessions}


def rank_players(players, use_speed):
    ranked = sorted(players, key=lambda player: (-player["correct"], player["time"] if use_speed else 0))
    previous = None
    rank = 0
    for number, player in enumerate(ranked, start=1):
        key = (player["correct"], player["time"] if use_speed else 0)
        if key != previous:
            rank = number
        player["rank"] = rank
        previous = key
    return ranked


def session_state(db, user, game):
    game_id = game["id"]
    questions = json.loads(game["questions"])
    players = []
    for row in db.execute("""
        SELECT p.user, s.name, COUNT(a.position) AS answered,
               COALESCE(SUM(a.correct), 0) AS correct,
               COALESCE(SUM(CASE WHEN a.correct = 1 THEN a.duration ELSE 0 END), 0) AS time
        FROM learning_players p
        JOIN sessions s ON p.user = s.id
        LEFT JOIN learning_answers a ON a.game = p.game AND a.user = p.user
        WHERE p.game = ? GROUP BY p.user, s.name ORDER BY p.rowid
    """, (game_id,)):
        info = {field: row[field] for field in ("name", "answered", "correct", "time")}
        info.update(you=row["user"] == user, host=row["user"] == game["host"])
        players.append(info)
    you = next(player for player in players if player["you"])
    position = you["answered"]
    question = None
    if game["opened_at"] is not None and position < len(questions):
        current = questions[position]
        question = {"subject": current["subject"], "prompt": current["prompt"],
                    "choices": [choice[0] for choice in current["choices"]]}

    feedback = None
    if position:
        answer = db.execute("""
            SELECT choice, correct FROM learning_answers WHERE game = ? AND user = ? AND position = ?
        """, (game_id, user, position - 1)).fetchone()
        feedback = {"correct": bool(answer["correct"]),
                    "text": questions[position - 1]["choices"][answer["choice"]][1]}

    competitive = game["mode"] == "competitive"
    started = bool(game["started"])
    leaderboard = rank_players(players, game["speed"]) if competitive and started else []
    for player in leaderboard:
        if not game["speed"]:
            player.pop("time")
    return {
        "level": questions[0].get("level", "easy"),
        "game": game_id, "mode": game["mode"], "capacity": game["capacity"],
        "speed": bool(game["speed"]), "started": started, "host": you["host"],
        "invite": game["invite"] if you["host"] and not started else None,
        "players": [{field: player[field] for field in ("name", "answered", "you", "host")} for player in players],
        "leaderboard": leaderboard, "total": len(questions), "position": position,
        "question": question, "feedback": feedback,
        "theme": json.loads(game["palette"]) if game["palette"] else None,
        "finished": started and all(player["answered"] == len(questions) for player in players),
    }


def state(db, user, data):
    return session_state(db, user, access(db, user, data))


def create(db, user, data):
    capacity = numeric_option(data, "capacity", CAPACITIES)
    mode = data.get("mode")
    if mode not in ("casual", "competitive"):
        raise ApiError(400, "Choose casual or competitive.")
    speed = mode == "competitive" and data.get("speed") is True
    game = secrets.token_urlsafe(15)
    invite = secrets.token_urlsafe(21) if capacity > 1 else None
    db.execute("""
        INSERT INTO learning_sessions (id, host, capacity, mode, speed, invite, questions)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (game, user, capacity, mode, speed, invite, json.dumps(questions_from_library(data.get("level", "easy")))))
    db.execute("INSERT INTO learning_players (game, user) VALUES (?, ?)", (game, user))
    return state(db, user, {"game": game})


def join(db, user, data):
    invite = text(data, "invite", 80)
    game = db.execute("SELECT * FROM learning_sessions WHERE invite = ?", (invite,)).fetchone()
    if game is None:
        raise ApiError(404, "That invite link is unavailable.")
    game_id = game["id"]
    member = db.execute("SELECT 1 FROM learning_players WHERE game = ? AND user = ?", (game_id, user)).fetchone()
    if member:
        return state(db, user, {"game": game_id})
    if game["started"]:
        raise ApiError(409, "This session has already started.")
    count = db.execute("SELECT COUNT(*) FROM learning_players WHERE game = ?", (game_id,)).fetchone()[0]
    if count >= game["capacity"]:
        raise ApiError(409, "This session is full.")
    db.execute("INSERT INTO learning_players (game, user) VALUES (?, ?)", (game_id, user))
    return state(db, user, {"game": game_id})


def delete_session(db, user, data):
    game = access(db, user, data)
    only_host(game, user)
    # The request transaction keeps deletion atomic with joins and answers.
    key = (game["id"],)
    db.execute("DELETE FROM learning_answers WHERE game = ?", key)
    db.execute("DELETE FROM learning_themes WHERE game = ?", key)
    db.execute("DELETE FROM learning_players WHERE game = ?", key)
    db.execute("DELETE FROM learning_sessions WHERE id = ?", key)
    return {"deleted": game["id"]}


def change_speed(db, user, data):
    game = access(db, user, data)
    only_host(game, user)
    if game["started"] or game["mode"] != "competitive":
        raise ApiError(409, "Speed scoring is only configurable in the competitive lobby.")
    if not isinstance(data.get("speed"), bool):
        raise ApiError(400, "Choose whether to count speed.")
    db.execute("UPDATE learning_sessions SET speed = ? WHERE id = ?", (data["speed"], game["id"]))
    return state(db, user, data)


def change_theme(db, user, data):
    game = access(db, user, data)
    only_host(game, user)
    if not game["invite"] or "theme" not in data:
        raise ApiError(400, "Choose a theme for an invited group.")
    theme = data["theme"]
    if theme is None:
        db.execute("DELETE FROM learning_themes WHERE game = ?", (game["id"],))
    else:
        preset = theme.get("id") if isinstance(theme, dict) else None
        if preset in ("original", "ocean", "orchard", "sunset", "midnight"):
            palette = {"id": preset}
        elif preset == "custom":
            name = text(theme, "name", 40)
            palette = {"id": "custom", "name": name}
            for key in ("canvas", "surface", "accent"):
                value = theme.get(key)
                if not isinstance(value, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", value):
                    raise ApiError(400, "Choose valid theme colors.")
                palette[key] = value
            for key in ("secondary", "extra"):
                value = theme.get(key)
                if isinstance(value, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", value):
                    palette[key] = value
        else:
            raise ApiError(400, "Choose a valid theme.")
        db.execute("""
            INSERT INTO learning_themes (game, palette) VALUES (?, ?)
            ON CONFLICT(game) DO UPDATE SET palette = excluded.palette
        """, (game["id"], json.dumps(palette)))
    return state(db, user, data)


def start(db, user, data):
    game = access(db, user, data)
    only_host(game, user)
    db.execute("UPDATE learning_sessions SET started = 1 WHERE id = ?", (game["id"],))
    return state(db, user, data)


def open_question(db, user, data):
    game = access(db, user, data)
    if not game["started"]:
        raise ApiError(409, "The host hasn’t started this session yet.")
    current = session_state(db, user, game)
    if current["position"] == current["total"] or game["opened_at"] is not None:
        return current
    if data.get("position") != current["position"]:
        raise ApiError(409, "Your question has changed. Refresh the session.")
    db.execute("UPDATE learning_players SET opened_at = ? WHERE game = ? AND user = ?",
               (now_ms(), game["id"], user))
    return state(db, user, data)


def answer(db, user, data):
    game = access(db, user, data)
    questions = json.loads(game["questions"])
    position = numeric_option(data, "position", range(len(questions)))
    question = questions[position]
    choice = numeric_option(data, "choice", range(len(question["choices"])))
    existing = db.execute("""
        SELECT choice FROM learning_answers WHERE game = ? AND user = ? AND position = ?
    """, (game["id"], user, position)).fetchone()
    if existing and existing["choice"] == choice:
        return state(db, user, data)
    current = session_state(db, user, game)
    if not game["started"] or game["opened_at"] is None or position != current["position"]:
        raise ApiError(409, "Open this question before answering.")
    duration = max(0, now_ms() - game["opened_at"]) if game["speed"] else 0
    db.execute("INSERT INTO learning_answers VALUES (?, ?, ?, ?, ?, ?)",
               (game["id"], user, position, choice, choice == question["correct"], duration))
    db.execute("UPDATE learning_players SET opened_at = NULL WHERE game = ? AND user = ?", (game["id"], user))
    return state(db, user, data)


GET_ROUTES = {
    "/api/learning/sessions": list_games,
    "/api/learning/state": state,
}
POST_ROUTES = {
    "/api/learning/create": create,
    "/api/learning/delete": delete_session,
    "/api/learning/join": join,
    "/api/learning/speed": change_speed,
    "/api/learning/theme": change_theme,
    "/api/learning/start": start,
    "/api/learning/question": open_question,
    "/api/learning/answer": answer,
}
