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
}