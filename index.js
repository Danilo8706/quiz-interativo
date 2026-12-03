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

/* ---------- criar sala: editor de perguntas ---------- */
function criarBlocoPergunta(n) {
  const card = el("div", "card-pergunta");
  card.appendChild(el("h3", "", `Pergunta ${n}`));

  const lblTexto = el("label", "", "Enunciado");
  const texto = el("input");
  texto.className = "q-texto";
  texto.maxLength = 200;

  lblTexto.appendChild(texto);
  card.appendChild(lblTexto);

  card.appendChild(
    el(
      "p",
      "dica",
      "Escreva as respostas e marque a certa. Deixe em branco as que não usar (mínimo 2)."
    )
  );

  for (let i = 0; i < 4; i++) {
    const linha = el("div", "linha-op");

    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "certa-" + n;
    radio.title = "Marcar como resposta certa";
    radio.setAttribute(
      "aria-label",
      `Resposta ${LETRAS[i]} é a certa`
    );

    const campo = el("input");
    campo.className = "q-op";
    campo.maxLength = 100;
    campo.placeholder = `Resposta ${LETRAS[i]}`;

    linha.append(radio, campo);
    card.appendChild(linha);
  }

  const lblPts = el("label", "pontos-campo", "Pontos por acerto");
  const pts = document.createElement("input");

  pts.type = "number";
  pts.className = "q-pontos";
  pts.min = 0;
  pts.max = 10000;
  pts.value = 100;

  lblPts.appendChild(pts);
  card.appendChild(lblPts);

  return card;
}

function ajustarPerguntas() {
  const lista = $("lista-perguntas");
  let qtd = parseInt($("c-qtd").value, 10);

  if (!Number.isInteger(qtd)) return;

  qtd = Math.max(1, Math.min(50, qtd));

  while (lista.children.length < qtd) {
    lista.appendChild(
      criarBlocoPergunta(lista.children.length + 1)
    );
  }

  while (lista.children.length > qtd) {
    lista.removeChild(lista.lastChild);
  }
}

$("c-qtd").addEventListener("input", ajustarPerguntas);

function coletarPerguntas() {
  const blocos = [...$("lista-perguntas").children];

  return blocos.map((bloco, idx) => {
    const n = idx + 1;
    const texto = bloco.querySelector(".q-texto").value.trim();

    if (!texto) {
      throw new Error(`Pergunta ${n}: escreva o enunciado.`);
    }

    const linhas = [...bloco.querySelectorAll(".linha-op")];
    const options = [];
    let correct = -1;

    for (const linha of linhas) {
      const valor = linha.querySelector(".q-op").value.trim();
      const marcada = linha.querySelector("input[type=radio]").checked;

      if (valor) {
        options.push(valor);

        if (marcada) correct = options.length - 1;
      } else if (marcada) {
        throw new Error(
          `Pergunta ${n}: a resposta marcada como certa está vazia.`
        );
      }
    }

    if (options.length < 2) {
      throw new Error(`Pergunta ${n}: preencha pelo menos 2 respostas.`);
    }

    if (correct < 0) {
      throw new Error(`Pergunta ${n}: marque qual resposta é a certa.`);
    }

    const points = parseInt(
      bloco.querySelector(".q-pontos").value,
      10
    );

    return {
      text: texto,
      options,
      correct,
      points: Number.isInteger(points) ? points : 100,
    };
  });
}
$("form-criar").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("erro-criar").textContent = "";

  try {
    const corpo = {
      name: $("c-nome").value,
      code: $("c-codigo").value,
      maxPlayers: Number($("c-max").value),
      time: Number($("c-tempo").value),
      questions: coletarPerguntas(),
    };

    const r = await api("create", corpo);
    entrarNaSala(r.code, r.pid);

  } catch (err) {
    $("erro-criar").textContent = err.message;
  }
});

/* ---------- entrar em sala ---------- */
$("form-entrar").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("erro-entrar").textContent = "";

  try {
    const r = await api("join", {
      code: $("e-codigo").value,
      name: $("e-nome").value,
    });

    entrarNaSala(r.code, r.pid);

  } catch (err) {
    $("erro-entrar").textContent = err.message;
  }
});

/* ---------- conexão em tempo real ---------- */
function entrarNaSala(code, pid) {
  sessao = { code, pid };

  sessionStorage.setItem(
    "quiz-sessao",
    JSON.stringify(sessao)
  );

  conectar();
}

function conectar() {
  if (fonte) fonte.close();

  fonte = new EventSource(
    `/api/events?code=${encodeURIComponent(sessao.code)}&pid=${encodeURIComponent(sessao.pid)}`
  );

  fonte.onmessage = (ev) => {
    estado = JSON.parse(ev.data);
    renderizar();
  };

  fonte.onerror = () => {
    if (fonte.readyState === EventSource.CLOSED) {
      sair("A conexão com a sala foi encerrada.");
    }
  };
}

function sair(mensagem) {
  if (fonte) fonte.close();

  fonte = null;
  sessao = null;
  estado = null;

  clearInterval(relogio);

  sessionStorage.removeItem("quiz-sessao");

  mostrar("home");

  if (mensagem) aviso(mensagem);
}

$("btn-sair").onclick = () => sair();

/* ---------- retomar sessão ao recarregar a página ---------- */
$("e-codigo").addEventListener("input", (e) => {
  e.target.value = e.target.value.toUpperCase();
});

$("c-codigo").addEventListener("input", (e) => {
  e.target.value = e.target.value.toUpperCase();
});

try {
  const salva = JSON.parse(
    sessionStorage.getItem("quiz-sessao") || "null"
  );

  if (salva && salva.code && salva.pid) {
    sessao = salva;
    conectar();
  }

} catch {
  sessionStorage.removeItem("quiz-sessao");
}
/* ---------- renderização ---------- */
function renderizar() {
  const s = estado;

  if (s.status === "lobby") return renderLobby(s);
  if (s.status === "finished") return renderFinal(s);

  renderJogo(s);
}

function renderLobby(s) {
  clearInterval(relogio);
  mostrar("lobby");

  $("l-codigo").textContent = s.code;
  $("l-info").textContent = `${s.total} perguntas · ${s.time}s por pergunta`;
  $("l-contagem").textContent = `(${s.players.length}/${s.maxPlayers})`;

  const ul = $("l-jogadores");
  ul.replaceChildren();

  s.players.forEach((p) => {
    const li = el(
      "li",
      p.isHost ? "dono" : "",
      p.name +
        (p.id === s.youId ? " (você)" : "") +
        (p.isHost ? " · criador" : "")
    );

    ul.appendChild(li);
  });

  $("btn-iniciar").classList.toggle("hidden", !s.isHost);
  $("l-espera").classList.toggle("hidden", s.isHost);
}

$("btn-iniciar").onclick = async () => {
  try {
    await api("start", sessao);
  } catch (err) {
    aviso(err.message);
  }
};

function renderJogo(s) {
  mostrar("jogo");

  const q = s.q;
  const revelando = s.status === "reveal";

  $("j-progresso").textContent =
    `Pergunta ${q.index + 1} de ${s.total}`;

  $("j-pontos").textContent = `${q.points} pts`;
  $("j-pergunta").textContent = q.text;

  // opções
  const box = $("j-opcoes");
  box.replaceChildren();

  q.options.forEach((texto, i) => {
    const b = el("button", "opcao");

    b.dataset.i = i;
    b.type = "button";

    b.append(
      el("span", "forma", FORMAS[i]),
      el("span", "", texto)
    );

    const respondeu = s.yourAnswer !== null;

    b.disabled = revelando || respondeu;

    if (revelando) {
      if (i === s.correct) {
        b.classList.add("certa");
      } else if (i === s.yourAnswer) {
        b.classList.add("errada");
      } else {
        b.classList.add("apagada");
      }

    } else if (respondeu) {
      b.classList.add(
        i === s.yourAnswer ? "escolhida" : "apagada"
      );
    }

    b.onclick = () => responder(i);
    box.appendChild(b);
  });

  // mensagem de status
  const st = $("j-status");
  st.className = "sub";

  if (revelando) {
    if (s.yourAnswer === null) {
      st.textContent = "Você não respondeu a tempo.";
      st.classList.add("errou");

    } else if (s.yourGain > 0) {
      st.textContent = `Acertou! +${s.yourGain} pontos`;
      st.classList.add("acertou");

    } else {
      st.textContent = "Não foi dessa vez.";
      st.classList.add("errou");
    }

  } else if (s.yourAnswer !== null) {
    st.textContent =
      `Resposta enviada. Aguardando os outros (${s.answered}/${s.players.length}).`;

  } else {
    st.textContent =
      `Responderam: ${s.answered}/${s.players.length}`;
  }

  // placar parcial só na revelação
  const placar = $("j-placar");

  placar.classList.toggle("hidden", !revelando);

  if (revelando) {
    desenharPlacar(
      placar,
      s.ranking.slice(0, 5),
      s.youId,
      true
    );
  }
  /* ---------- renderização ---------- */
function renderizar() {
  const s = estado;

  if (s.status === "lobby") return renderLobby(s);
  if (s.status === "finished") return renderFinal(s);

  renderJogo(s);
}

function renderLobby(s) {
  clearInterval(relogio);
  mostrar("lobby");

  $("l-codigo").textContent = s.code;
  $("l-info").textContent = `${s.total} perguntas · ${s.time}s por pergunta`;
  $("l-contagem").textContent = `(${s.players.length}/${s.maxPlayers})`;

  const ul = $("l-jogadores");
  ul.replaceChildren();

  s.players.forEach((p) => {
    const li = el(
      "li",
      p.isHost ? "dono" : "",
      p.name +
        (p.id === s.youId ? " (você)" : "") +
        (p.isHost ? " · criador" : "")
    );

    ul.appendChild(li);
  });

  $("btn-iniciar").classList.toggle("hidden", !s.isHost);
  $("l-espera").classList.toggle("hidden", s.isHost);
}

$("btn-iniciar").onclick = async () => {
  try {
    await api("start", sessao);
  } catch (err) {
    aviso(err.message);
  }
};

function renderJogo(s) {
  mostrar("jogo");

  const q = s.q;
  const revelando = s.status === "reveal";

  $("j-progresso").textContent =
    `Pergunta ${q.index + 1} de ${s.total}`;

  $("j-pontos").textContent = `${q.points} pts`;
  $("j-pergunta").textContent = q.text;

  // opções
  const box = $("j-opcoes");
  box.replaceChildren();

  q.options.forEach((texto, i) => {
    const b = el("button", "opcao");

    b.dataset.i = i;
    b.type = "button";

    b.append(
      el("span", "forma", FORMAS[i]),
      el("span", "", texto)
    );

    const respondeu = s.yourAnswer !== null;

    b.disabled = revelando || respondeu;

    if (revelando) {
      if (i === s.correct) {
        b.classList.add("certa");
      } else if (i === s.yourAnswer) {
        b.classList.add("errada");
      } else {
        b.classList.add("apagada");
      }

    } else if (respondeu) {
      b.classList.add(
        i === s.yourAnswer ? "escolhida" : "apagada"
      );
    }

    b.onclick = () => responder(i);
    box.appendChild(b);
  });

  // mensagem de status
  const st = $("j-status");
  st.className = "sub";

  if (revelando) {
    if (s.yourAnswer === null) {
      st.textContent = "Você não respondeu a tempo.";
      st.classList.add("errou");

    } else if (s.yourGain > 0) {
      st.textContent = `Acertou! +${s.yourGain} pontos`;
      st.classList.add("acertou");

    } else {
      st.textContent = "Não foi dessa vez.";
      st.classList.add("errou");
    }

  } else if (s.yourAnswer !== null) {
    st.textContent =
      `Resposta enviada. Aguardando os outros (${s.answered}/${s.players.length}).`;

  } else {
    st.textContent =
      `Responderam: ${s.answered}/${s.players.length}`;
  }

  // placar parcial só na revelação
  const placar = $("j-placar");

  placar.classList.toggle("hidden", !revelando);

  if (revelando) {
    desenharPlacar(
      placar,
      s.ranking.slice(0, 5),
      s.youId,
      true
    );
  }