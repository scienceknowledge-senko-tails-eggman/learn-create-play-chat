CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    expires INTEGER NOT NULL
);

CREATE TABLE rooms (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('shared', 'individual')),
    owner TEXT REFERENCES sessions(id)
);
INSERT INTO rooms (id, name, kind) VALUES
    ('general', 'General', 'shared'),
    ('learning', 'Learning together', 'shared'),
    ('daily-life', 'Daily life', 'shared');

CREATE TABLE room_members (
    room TEXT NOT NULL REFERENCES rooms(id),
    session_id TEXT NOT NULL REFERENCES sessions(id),
    after_id INTEGER NOT NULL,
    PRIMARY KEY (room, session_id)
);
CREATE INDEX room_members_by_session ON room_members(session_id, room);

CREATE TABLE messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room TEXT NOT NULL REFERENCES rooms(id),
    author TEXT NOT NULL,
    body TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('person', 'helper')),
    created INTEGER NOT NULL
);
CREATE INDEX messages_by_room ON messages(room, id);

CREATE TABLE hidden_rooms (
    room TEXT NOT NULL REFERENCES rooms(id),
    session_id TEXT NOT NULL REFERENCES sessions(id),
    PRIMARY KEY (session_id, room)
);

CREATE TABLE invites (
    code TEXT PRIMARY KEY,
    room TEXT NOT NULL REFERENCES rooms(id),
    expires INTEGER NOT NULL,
    claim_id TEXT UNIQUE
);

CREATE TABLE lesson_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lesson TEXT NOT NULL,
    author TEXT NOT NULL REFERENCES sessions(id),
    body TEXT NOT NULL,
    created INTEGER NOT NULL
);
CREATE INDEX comments_by_lesson ON lesson_comments(lesson, id DESC);
CREATE INDEX comments_by_author ON lesson_comments(author, created);

CREATE TABLE ai_counters (
    bucket TEXT PRIMARY KEY,
    uses INTEGER NOT NULL,
    expires INTEGER NOT NULL
);
CREATE INDEX ai_counters_by_expiry ON ai_counters(expires);
