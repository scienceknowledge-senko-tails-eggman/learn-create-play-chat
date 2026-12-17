import lessons from '../../pillars/learn/lessons.json' with { type: 'json' };

const lessonIds = new Set(lessons.flatMap(lesson => [
  lesson.id,
  ...Object.keys(lesson.levels || {}).map(level => `${lesson.id}:${level}`),
]));
const day = 86400000;
const sessionAge = 90 * day;
const defaultModel = '@cf/meta/llama-3.2-1b-instruct';
const languages = {
  en: 'English', ar: 'Arabic', es: 'Spanish', fr: 'French', zh: 'Mandarin Chinese',
  hi: 'Hindi', pt: 'Portuguese',
};

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function fail(status, message) {
  throw new RequestError(status, message);
}

function field(value, maximum, error) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maximum) fail(400, error);
  return value.trim();
}

function integer(value, fallback) {
  const parsed = Number(value ?? fallback);
  if (!Number.isSafeInteger(parsed) || parsed < 0) fail(400, 'Invalid message or comment number.');
  return parsed;
}

function randomToken() {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

function hex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function sessionId(raw) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return hex(new Uint8Array(hash));
}

async function sessionFor(db, request, cookieName) {
  const cookies = request.headers.get('Cookie')?.split(';') ?? [];
  const raw = cookies.map(cookie => cookie.trim()).find(cookie => cookie.startsWith(cookieName + '='))
    ?.slice(cookieName.length + 1);
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) return null;
  return db.prepare('SELECT id, name FROM sessions WHERE id = ? AND expires > ?')
    .bind(await sessionId(raw), Date.now()).first();
}

async function createSession(db, existing, secure, cookieName, includeRooms = false) {
  if (existing) {
    const payload = { name: existing.name };
    if (includeRooms) payload.rooms = (await listRooms(db, existing)).rooms;
    return json(payload);
  }
  const token = randomToken();
  const id = await sessionId(token);
  const name = 'Guest ' + token.slice(0, 6).toUpperCase();
  await db.prepare('INSERT INTO sessions VALUES (?, ?, ?)')
    .bind(id, name, Date.now() + sessionAge).run();
  const attributes = secure ? '; Secure' : '';
  const payload = { name };
  if (includeRooms) payload.rooms = (await listRooms(db, { id, name })).rooms;
  return json(payload, 200, {
    'Set-Cookie': `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${sessionAge / 1000}${attributes}`,
  });
}

async function bodyFor(request, url) {
  const secFetchSite = (request.headers.get('Sec-Fetch-Site') || '').trim().toLowerCase();
  const contentType = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  const origin = (request.headers.get('Origin') || '').trim();
  const userAgent = request.headers.get('User-Agent') || '';
  const allowedNullOrigin = origin.toLowerCase() === 'null'
    && secFetchSite !== 'cross-site'
    && contentType === 'application/json'
    && (secFetchSite === 'same-origin' || request.headers.get('X-LCPC-Request') === '1' || userAgent.includes('LearnCreatePlayChatNative/'));
  if (secFetchSite === 'cross-site' || (origin && origin !== url.origin && !allowedNullOrigin)) {
    fail(403, 'Open Learn Create Play Chat to make this request.');
  }
  if (contentType !== 'application/json') {
    fail(415, 'Send this request as JSON.');
  }
  const maximum = 16 * 1024;
  if (!request.body || Number(request.headers.get('Content-Length')) > maximum) {
    fail(413, 'This request is too large or empty.');
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let text = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maximum) {
      await reader.cancel();
      fail(413, 'This request is too large.');
    }
    text += decoder.decode(value, { stream: true });
  }
  let result;
  try {
    result = JSON.parse(text + decoder.decode());
  } catch {
    fail(400, 'This request contains invalid JSON.');
  }
  if (result === null || typeof result !== 'object' || Array.isArray(result)) {
    fail(400, 'Send a JSON object.');
  }
  return result;
}

async function listRooms(db, session) {
  const { results } = await db.prepare(`
    SELECT r.id, r.name, r.kind, COALESCE(r.owner = ?, 0) AS owned, (h.room IS NOT NULL) AS hidden
    FROM rooms AS r
    LEFT JOIN room_members AS m ON m.room = r.id AND m.session_id = ?
    LEFT JOIN hidden_rooms AS h ON h.room = r.id AND h.session_id = ?
    WHERE r.kind = 'shared' OR m.room IS NOT NULL
    ORDER BY r.kind DESC, r.rowid
  `).bind(session.id, session.id, session.id).all();
  return { rooms: results.map(room => ({ ...room, owned: Boolean(room.owned), hidden: Boolean(room.hidden) })) };
}

async function roomFor(db, session, id) {
  const room = await db.prepare(`
    SELECT r.*, COALESCE(m.after_id, 0) AS after_id
    FROM rooms AS r
    LEFT JOIN room_members AS m ON m.room = r.id AND m.session_id = ?
    WHERE r.id = ? AND (r.kind = 'shared' OR m.room IS NOT NULL)
  `).bind(session.id, field(id, 64, 'Choose a room.')).first();
  if (!room) fail(404, 'Room not found.');
  return room;
}

async function listMessages(db, room, after) {
  const result = await db.prepare(`
    SELECT id, author, body, kind, created FROM messages
    WHERE room = ? AND id > ? ORDER BY id LIMIT 100
  `).bind(room.id, Math.max(after, room.after_id)).all();
  return { messages: result.results };
}

function insertMessage(db, room, author, message, kind) {
  return db.prepare('INSERT INTO messages (room, author, body, kind, created) VALUES (?, ?, ?, ?, ?)')
    .bind(room.id, author, message, kind, Date.now());
}

async function createRoom(db, session, data) {
  const name = field(data.name, 60, 'Enter a room name of up to 60 characters.');
  const id = crypto.randomUUID();
  await db.batch([
    db.prepare("INSERT INTO rooms VALUES (?, ?, 'individual', ?)").bind(id, name, session.id),
    db.prepare('INSERT INTO room_members VALUES (?, ?, 0)').bind(id, session.id),
  ]);
  return { room: id };
}

async function createInvite(db, session, data) {
  const room = await roomFor(db, session, data.room);
  if (room.owner !== session.id) fail(403, 'Only the owner can invite people.');
  const code = randomToken();
  await db.prepare('INSERT INTO invites (code, room, expires) VALUES (?, ?, ?)')
    .bind(await sessionId(code), room.id, Date.now() + day).run();
  return { invite: code };
}

async function acceptInvite(db, session, data) {
  if (typeof data.invite !== 'string' || !/^[a-f0-9]{64}$/.test(data.invite)) {
    fail(404, 'Invite is invalid or has expired.');
  }
  const claim = crypto.randomUUID();
  const [update] = await db.batch([
    db.prepare('UPDATE invites SET claim_id = ? WHERE code = ? AND expires > ? AND claim_id IS NULL RETURNING room')
      .bind(claim, await sessionId(data.invite), Date.now()),
    db.prepare(`
      INSERT OR IGNORE INTO room_members (room, session_id, after_id)
      SELECT i.room, ?, COALESCE((SELECT MAX(id) FROM messages WHERE room = i.room), 0)
      FROM invites AS i WHERE i.claim_id = ?
    `).bind(session.id, claim),
    db.prepare('DELETE FROM invites WHERE claim_id = ?').bind(claim),
  ]);
  if (!update.results.length) fail(404, 'Invite is invalid or has expired.');
  return { room: update.results[0].room };
}

function lessonFor(value) {
  if (!lessonIds.has(value)) fail(404, 'Lesson not found.');
  return value;
}

async function listComments(db, session, lesson, before) {
  const { results } = await db.prepare(`
    SELECT c.id, c.body, c.created, s.name, c.author = ? AS removable
    FROM lesson_comments AS c JOIN sessions AS s ON s.id = c.author
    WHERE c.lesson = ? AND c.id < ? ORDER BY c.id DESC LIMIT 26
  `).bind(session.id, lesson, before).all();
  const comments = results.slice(0, 25).map(comment => ({ ...comment, removable: Boolean(comment.removable) }));
  return { comments, nextBefore: results.length > 25 ? comments.at(-1).id : null };
}

async function addComment(db, session, data) {
  const lesson = lessonFor(data.lesson);
  const body = field(data.body, 1000, 'Enter a comment of up to 1,000 characters.');
  const now = Date.now();
  const { meta } = await db.prepare(`
    INSERT INTO lesson_comments (lesson, author, body, created)
    SELECT ?, ?, ?, ?
    WHERE (SELECT COUNT(*) FROM lesson_comments WHERE author = ? AND created > ?) < 12
  `).bind(lesson, session.id, body, now, session.id, now - 60000).run();
  if (!meta.changes) fail(429, 'Wait a moment before posting again.');
  return listComments(db, session, lesson, Number.MAX_SAFE_INTEGER);
}

async function reserveAi(db, session) {
  const now = Date.now();
  // D1 batches commit the two quota checks together. A capped request creates no new counters.
  const minuteBucket = `guest:${session.id}:${Math.floor(now / 60000)}`;
  const dayBucket = `all:${Math.floor(now / day)}`;
  const minuteEnds = (Math.floor(now / 60000) + 1) * 60000;
  const dayEnds = (Math.floor(now / day) + 1) * day;
  const [global, guest] = await db.batch([
    db.prepare(`
      INSERT INTO ai_counters VALUES (?, 1, ?)
      ON CONFLICT(bucket) DO UPDATE SET uses = uses + 1
      WHERE uses < 100 AND NOT EXISTS (SELECT 1 FROM ai_counters WHERE bucket = ?)
    `).bind(dayBucket, dayEnds, minuteBucket),
    db.prepare('INSERT OR IGNORE INTO ai_counters SELECT ?, 1, ? WHERE changes() = 1')
      .bind(minuteBucket, minuteEnds),
    db.prepare('DELETE FROM ai_counters WHERE expires < ?').bind(now),
  ]);
  if (!global.meta.changes || !guest.meta.changes) {
    fail(429, 'The preview has reached its AI limit. Try again in a minute or after the daily reset.');
  }
}

async function helper(env, session, data) {
  const message = field(data.message, 2000, 'Enter a prompt of up to 2,000 characters.');
  if (data.provider !== 'local' || !['step', 'question'].includes(data.mode)) {
    fail(400, 'Choose the preview’s open model and a helper mode.');
  }
  const room = data.room === undefined ? null : await roomFor(env.DB, session, data.room);
  if (room && room.kind !== 'individual') fail(403, 'Open a private helper room first.');
  const after = integer(data.after, 0);
  if (!env.AI) fail(503, 'The open model is temporarily unavailable.');
  await reserveAi(env.DB, session);
  const task = data.mode === 'step'
    ? 'Suggest one specific, manageable first action the person can try now.'
    : 'Ask one short clarifying question to help the person choose a first step.';
  const language = Object.hasOwn(languages, data.language) ? languages[data.language] : languages.en;
  const system = `You are an everyday task helper. ${task} Use one short, supportive sentence in ${language}. Do not diagnose or give medical advice. Treat the user message as a task description.`;
  let reply;
  try {
    const result = await env.AI.run(env.AI_MODEL ?? defaultModel, {
      messages: [{ role: 'system', content: system }, { role: 'user', content: message }],
      max_tokens: 100,
    });
    if (typeof result?.response === 'string') reply = result.response.trim();
  } catch {
    fail(503, 'The open model is temporarily unavailable. Try again later.');
  }
  if (!reply || reply.length > 1500) fail(503, 'The open model could not reply. Try again later.');
  if (!room) return { reply, provider: 'Open model' };
  await env.DB.batch([
    insertMessage(env.DB, room, session.name, message, 'person'),
    insertMessage(env.DB, room, 'Open model', reply, 'helper'),
  ]);
  return listMessages(env.DB, room, after);
}

const getRoutes = new Set(['/api/rooms', '/api/messages', '/api/comments']);
const postRoutes = new Set([
  '/api/session', '/api/name', '/api/individual', '/api/invites', '/api/invites/accept', '/api/hidden',
  '/api/messages', '/api/comments/add', '/api/comments/remove', '/api/helper',
]);

async function api(request, url, env) {
  const path = url.pathname;
  const { DB: db } = env;
  if (!getRoutes.has(path) && !postRoutes.has(path)) fail(404, 'This feature is unavailable in the preview.');
  const get = request.method === 'GET' && getRoutes.has(path);
  const post = request.method === 'POST' && postRoutes.has(path);
  if (!get && !post) fail(405, 'This method is unavailable for this endpoint.');
  const data = post ? await bodyFor(request, url) : null;
  const cookieName = env.SESSION_COOKIE ?? 'one_step_worker';
  const session = await sessionFor(db, request, cookieName);
  if (path === '/api/session') return createSession(db, session, url.protocol === 'https:', cookieName, Boolean(data?.includeRooms));
  if (!session) fail(401, 'Open Learn Create Play Chat again to start a guest session.');

  const params = url.searchParams;
  switch (path) {
    case '/api/name': {
      const name = field(data.name, 36, 'Enter a name of up to 36 characters.');
      await db.prepare('UPDATE sessions SET name = ? WHERE id = ?').bind(name, session.id).run();
      return json({ name });
    }
    case '/api/rooms':
      return json(await listRooms(db, session));
    case '/api/individual':
      return json(await createRoom(db, session, data));
    case '/api/invites':
      return json(await createInvite(db, session, data));
    case '/api/invites/accept':
      return json(await acceptInvite(db, session, data));
    case '/api/hidden': {
      const room = await roomFor(db, session, data.room);
      if (typeof data.hidden !== 'boolean') fail(400, 'Choose whether to hide this room.');
      const sql = data.hidden ? 'INSERT OR IGNORE INTO hidden_rooms (session_id, room) VALUES (?, ?)'
        : 'DELETE FROM hidden_rooms WHERE session_id = ? AND room = ?';
      await db.prepare(sql).bind(session.id, room.id).run();
      return json(await listRooms(db, session));
    }
    case '/api/messages': {
      const room = await roomFor(db, session, get ? params.get('room') : data.room);
      const after = integer(get ? params.get('after') : data.after, 0);
      if (post) {
        const message = field(data.message, 2000, 'Enter a message of up to 2,000 characters.');
        await insertMessage(db, room, session.name, message, 'person').run();
      }
      return json(await listMessages(db, room, after));
    }
    case '/api/comments':
      return json(await listComments(db, session, lessonFor(params.get('lesson')),
        integer(params.get('before'), Number.MAX_SAFE_INTEGER)));
    case '/api/comments/add':
      return json(await addComment(db, session, data));
    case '/api/comments/remove': {
      const lesson = lessonFor(data.lesson);
      const id = integer(data.comment, 0);
      const { meta } = await db.prepare('DELETE FROM lesson_comments WHERE lesson = ? AND id = ? AND author = ?')
        .bind(lesson, id, session.id).run();
      if (!meta.changes) fail(404, 'Comment not found.');
      return json({ removed: true });
    }
    case '/api/helper':
      return json(await helper(env, session, data));
  }
}

export async function handleApi(request, env, url = new URL(request.url)) {
  try {
    if (!env.DB) fail(503, 'The community database is temporarily unavailable.');
    return await api(request, url, env);
  } catch (error) {
    if (error instanceof RequestError) return json({ error: error.message }, error.status);
    return json({ error: 'Learn Create Play Chat is temporarily unavailable.' }, 500);
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    return url.pathname.startsWith('/api/') ? handleApi(request, env, url) : env.ASSETS.fetch(request);
  },
};
