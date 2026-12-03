// Servidor do Quiz com salas — sem dependências externas.
// Rodar: node server.js  →  http://localhost:3000
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, "public");
const REVEAL_MS = 4000; // tempo mostrando a resposta certa entre perguntas

const rooms = new Map();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
};/* ---------- utilidades ---------- */
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1e6) {
        reject(new HttpError(413, "Requisição grande demais."));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new HttpError(400, "JSON inválido."));
      }
    });
  });
}

const normCode = (s) => String(s || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
const cleanText = (s, max) => String(s ?? "").trim().slice(0, max);
const toInt = (v, min, max, label) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new HttpError(400, `${label} deve ser um número inteiro entre ${min} e ${max}.`);
  }
  return n;
};
const newId = () => crypto.randomBytes(8).toString("hex");

function getRoom(code) {
  const room = rooms.get(normCode(code));
  if (!room) throw new HttpError(404, "Sala não encontrada.");
  room.last = Date.now();
  return room;
}

function getPlayer(room, pid) {
  const player = room.players.get(pid);
  if (!player) throw new HttpError(403, "Jogador não encontrado nesta sala.");
  return player;
}/* ---------- visão do jogo enviada aos clientes ---------- */
function ranking(room) {
  const list = [...room.players.values()].sort(
    (a, b) => b.score - a.score || a.name.localeCompare(b.name)
  );
  let rank = 0;
  return list.map((p, i) => {
    if (i === 0 || p.score !== list[i - 1].score) rank = i + 1;
    return { id: p.id, name: p.name, score: p.score, rank, gain: p.gain };
  });
}

function view(room, pid) {
  const me = room.players.get(pid);
  const v = {
    code: room.code,
    status: room.status,
    maxPlayers: room.maxPlayers,
    time: room.time,
    total: room.questions.length,
    youId: pid,
    isHost: pid === room.hostId,
    players: [...room.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.id === room.hostId,
    })),
  };

  if (room.status === "question" || room.status === "reveal") {
    const q = room.questions[room.qIndex];
    v.q = { index: room.qIndex, text: q.text, options: q.options, points: q.points };
    v.yourAnswer = me.answer;
    v.answered = [...room.players.values()].filter((p) => p.answer !== null).length;
    v.remainingMs = Math.max(0, room.qEnd - Date.now());
    if (room.status === "reveal") {
      v.correct = q.correct; // só é revelado depois do tempo
      v.yourGain = me.gain;
    }
  }
  if (room.status !== "lobby") v.ranking = ranking(room);
  return v;
}

function broadcast(room) {
  for (const [pid, res] of room.clients) {
    res.write(`data: ${JSON.stringify(view(room, pid))}\n\n`);
  }
}/* ---------- fluxo do jogo ---------- */
function startQuestion(room) {
  room.status = "question";
  room.qEnd = Date.now() + room.time * 1000;
  for (const p of room.players.values()) {
    p.answer = null;
    p.gain = 0;
  }
  clearTimeout(room.timer);
  room.timer = setTimeout(() => reveal(room), room.time * 1000 + 300);
  broadcast(room);
}

function reveal(room) {
  if (room.status !== "question") return;
  clearTimeout(room.timer);
  const q = room.questions[room.qIndex];
  for (const p of room.players.values()) {
    p.gain = p.answer === q.correct ? q.points : 0;
    p.score += p.gain;
  }
  room.status = "reveal";
  room.qEnd = Date.now() + REVEAL_MS;
  room.timer = setTimeout(() => nextQuestion(room), REVEAL_MS);
  broadcast(room);
}

function nextQuestion(room) {
  room.qIndex++;
  if (room.qIndex >= room.questions.length) {
    room.status = "finished";
    broadcast(room);
  } else {
    startQuestion(room);
  }
}/* ---------- API ---------- */
const handlers = {
  create(b) {
    const code = normCode(b.code);
    if (code.length < 3 || code.length > 10) {
      throw new HttpError(400, "O código deve ter de 3 a 10 letras ou números.");
    }
    if (rooms.has(code)) throw new HttpError(409, "Já existe uma sala com esse código.");

    const name = cleanText(b.name, 20);
    if (!name) throw new HttpError(400, "Informe o seu nome.");
    const maxPlayers = toInt(b.maxPlayers, 1, 50, "A quantidade de jogadores");
    const time = toInt(b.time, 5, 300, "O tempo por pergunta");

    if (!Array.isArray(b.questions) || b.questions.length < 1 || b.questions.length > 50) {
      throw new HttpError(400, "Crie de 1 a 50 perguntas.");
    }
    const questions = b.questions.map((q, i) => {
      const n = i + 1;
      const text = cleanText(q.text, 200);
      if (!text) throw new HttpError(400, `Pergunta ${n}: escreva o enunciado.`);
      if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 6) {
        throw new HttpError(400, `Pergunta ${n}: use de 2 a 6 respostas.`);
      }
      const options = q.options.map((o) => cleanText(o, 100));
      if (options.some((o) => !o)) throw new HttpError(400, `Pergunta ${n}: há resposta vazia.`);
      const correct = toInt(q.correct, 0, options.length - 1, `Pergunta ${n}: a resposta certa`);
      const points = toInt(q.points, 0, 10000, `Pergunta ${n}: os pontos`);
      return { text, options, correct, points };
    });

    const hostId = newId();
    const room = {
      code,
      hostId,
      maxPlayers,
      time,
      questions,
      status: "lobby",
      qIndex: 0,
      qEnd: 0,
      timer: null,
      last: Date.now(),
      clients: new Map(),
      players: new Map(),
    };
    room.players.set(hostId, { id: hostId, name, score: 0, answer: null, gain: 0 });
    rooms.set(code, room);
    return { code, pid: hostId };
  },

  join(b) {
    const room = getRoom(b.code);
    if (room.status !== "lobby") throw new HttpError(409, "O jogo desta sala já começou.");
    if (room.players.size >= room.maxPlayers) throw new HttpError(409, "A sala está cheia.");
    const name = cleanText(b.name, 20);
    if (!name) throw new HttpError(400, "Escolha um nome.");
    const taken = [...room.players.values()].some(
      (p) => p.name.toLowerCase() === name.toLowerCase()
    );
    if (taken) throw new HttpError(409, "Esse nome já está em uso na sala.");

    const pid = newId();
    room.players.set(pid, { id: pid, name, score: 0, answer: null, gain: 0 });
    broadcast(room);
    return { code: room.code, pid };
  },

  start(b) {
    const room = getRoom(b.code);
    getPlayer(room, b.pid);
    if (b.pid !== room.hostId) throw new HttpError(403, "Só o criador pode iniciar o jogo.");
    if (room.status !== "lobby") throw new HttpError(409, "O jogo já começou.");
    startQuestion(room);
    return { ok: true };
  },

  answer(b) {
    const room = getRoom(b.code);
    const player = getPlayer(room, b.pid);
    if (room.status !== "question" || Date.now() > room.qEnd + 500) {
      throw new HttpError(409, "O tempo desta pergunta acabou.");
    }
    if (player.answer !== null) throw new HttpError(409, "Você já respondeu.");
    const q = room.questions[room.qIndex];
    const choice = toInt(b.choice, 0, q.options.length - 1, "A resposta");
    player.answer = choice;

    const everyone = [...room.players.values()].every((p) => p.answer !== null);
    if (everyone) reveal(room);
    else broadcast(room);
    return { ok: true };
  },
};function openEvents(req, res, url) {
  const room = getRoom(url.searchParams.get("code"));
  const pid = url.searchParams.get("pid");
  getPlayer(room, pid);

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.write("retry: 2000\n\n");

  const old = room.clients.get(pid);
  if (old) old.end();
  room.clients.set(pid, res);
  res.write(`data: ${JSON.stringify(view(room, pid))}\n\n`);

  req.on("close", () => {
    if (room.clients.get(pid) === res) room.clients.delete(pid);
  });
}/* ---------- servidor HTTP ---------- */
function serveStatic(res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === "/") rel = "/index.html";
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC)) return sendJson(res, 403, { error: "Acesso negado." });
  fs.readFile(file, (err, content) => {
    if (err) return sendJson(res, 404, { error: "Não encontrado." });
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file)] || "application/octet-stream",
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  try {
    if (req.method === "GET" && url.pathname === "/api/events") {
      return openEvents(req, res, url);
    }
    if (req.method === "POST" && url.pathname.startsWith("/api/")) {
      const action = url.pathname.slice(5);
      if (!Object.hasOwn(handlers, action)) throw new HttpError(404, "Rota inexistente.");
      const body = await readBody(req);
      return sendJson(res, 200, handlers[action](body));
    }
    if (req.method === "GET") return serveStatic(res, url.pathname);
    throw new HttpError(405, "Método não permitido.");
  } catch (err) {
    if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message });
    console.error(err);
    sendJson(res, 500, { error: "Erro interno do servidor." });
  }
});// Mantém as conexões vivas e apaga salas abandonadas
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    for (const res of room.clients.values()) res.write(": ping\n\n");
    const limit = room.status === "finished" ? 10 * 60 * 1000 : 2 * 60 * 60 * 1000;
    if (now - room.last > limit) {
      clearTimeout(room.timer);
      for (const res of room.clients.values()) res.end();
      rooms.delete(code);
    }
  }
}, 20000);

server.listen(PORT, () => console.log(`Quiz rodando em http://localhost:${PORT}`));