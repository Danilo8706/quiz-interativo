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
}