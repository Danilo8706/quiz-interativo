/* Quiz em salas — cliente */
const $ = (id) => document.getElementById(id);
const TELAS = ["home", "criar", "entrar", "lobby", "jogo", "final"];
const FORMAS = ["▲", "◆", "●", "■", "★", "✚"];
const LETRAS = ["A", "B", "C", "D"];

let sessao = null;
let fonte = null;
let estado = null;
let fimLocal = 0;
let relogio = null;

/* ---------- utilidades ---------- */
function mostrar(nome) {
  TELAS.forEach((t) =>
    $("tela-" + t).classList.toggle("hidden", t !== nome)
  );
}

let toastTimer;

function aviso(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("mostrar");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(
    () => el.classList.remove("mostrar"),
    3500
  );
}

async function api(rota, corpo) {
  const r = await fetch("/api/" + rota, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
  });

  const dados = await r.json().catch(() => ({}));

  if (!r.ok) throw new Error(dados.error || "Algo deu errado.");

  return dados;
}

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

/* ---------- navegação inicial ---------- */
$("btn-ir-criar").onclick = () => {
  if (!$("c-codigo").value) {
    $("c-codigo").value = gerarCodigo();
  }

  ajustarPerguntas();
  mostrar("criar");
};

$("btn-ir-entrar").onclick = () => mostrar("entrar");

document.querySelectorAll("[data-voltar]").forEach(
  (b) => (b.onclick = () => mostrar("home"))
);

function gerarCodigo() {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let c = "";

  for (let i = 0; i < 5; i++) {
    c += letras[Math.floor(Math.random() * letras.length)];
  }

  return c;
}

$("btn-gerar").onclick = () =>
  ($("c-codigo").value = gerarCodigo());