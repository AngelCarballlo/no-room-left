import "./style.css";
import "./match-report.css";
import { matchReportMarkup } from "./match-report";
import type { PlayerFrame } from "../../../packages/sim/src/match-report";
import { openAccounts, playAccess } from "./accounts";
import {
  inviteSpectatorDialog,
  closeSpectatorInvitation,
  mountSpectator,
} from "./spectator";
import type { SpectatorInvite } from "./spectator-api";
import type { Access } from "./account-api";
import { unlockArtAudio } from "./art/sound";
import { createMenuScore } from "./menu-score";
import { gestureMarkup, resultGesture } from "./result-gesture";
import { Client, type Room } from "colyseus.js";
import {
  HEROES,
  ITEMS,
  type Slot,
  type Item,
} from "../../../packages/sim/src/balance";
import type { Snapshot, Command } from "../../../packages/sim/src/index";
import { getArena } from "../../../packages/maps/index.mjs";
import {
  arenaDisplay,
  roomCode,
  connectionUrl,
  clockText,
  expiredRoom,
  solo3v3Practice,
} from "./controls";
import {
  FIGHTERS,
  IDS,
  TEAM,
  fighter,
  portrait,
  escapeText as esc,
  type LaunchHero,
} from "./identity";
import type { ArenaView } from "./view";
type Mode = "2v2" | "3v3";
type Player = {
  id: string;
  team: 0 | 1;
  hero: LaunchHero;
  ready: boolean;
  bot: boolean;
  connected: boolean;
};
type Lobby = {
  code: string;
  mode: Mode;
  phase: "lobby" | "playing" | "ended";
  host: string;
  queued?: boolean;
  players: Player[];
};
const app = document.querySelector<HTMLElement>("#app")!,
  slots: Slot[] = ["Q", "W", "E", "R"];
const logo =
  '<svg width="35" height="35" viewBox="0 0 64 64" aria-hidden="true"><path fill="currentColor" d="M6 48 31 5l25 43H44L31 26l-8 15h11l7 12H6z"/></svg>';
const endpoint = connectionUrl(
  import.meta.env.VITE_GAME_SERVER_URL || "",
  location,
  import.meta.env.DEV,
);
const client = endpoint ? new Client(endpoint) : undefined;
let mode: Mode = "2v2",
  hero: LaunchHero = "roller",
  team: 0 | 1 = 0,
  room: Room | null = null,
  lobby: Lobby | null = null,
  snapshot: Snapshot | null = null,
  view: ArenaView | null = null;
let stage: "home" | "lobby" | "game" | "end" | "spectator" = "home",
  busy = false,
  inGameLoad = 0,
  lastPaint = -1,
  shop = false,
  volume = 0.35,
  armed: Slot | undefined;
let reconnecting = false,
  manualLeave = false;
const music = createMenuScore({
  source: import.meta.env.BASE_URL + "art/arena-theme.ogg",
  update: paintMusic,
});
const musicButton =
  '<button type="button" class="link music-toggle" data-menu-music aria-label="Música de menú" aria-pressed="false">♫ Música</button>';
function paintMusic() {
  const button = app.querySelector<HTMLButtonElement>("[data-menu-music]");
  if (button) button.setAttribute("aria-pressed", String(music.playing()));
  const slider = app.querySelector<HTMLInputElement>("[data-menu-volume]");
  if (slider) slider.value = String(Math.round(music.gain() * 100));
}
function setupMusic() {
  const button = app.querySelector<HTMLButtonElement>("[data-menu-music]");
  if (button) button.onclick = () => music.toggle();
  const slider = app.querySelector<HTMLInputElement>("[data-menu-volume]");
  if (slider) slider.oninput = () => music.setGain(Number(slider.value) / 100);
  paintMusic();
}
window.addEventListener("pagehide", music.stop);

const tokenKey = "gherkin-liza/reconnect-v1";
function getToken() {
  try {
    return sessionStorage.getItem(tokenKey);
  } catch {
    return null;
  }
}
function saveToken(value: string | null) {
  try {
    if (value) sessionStorage.setItem(tokenKey, value);
    else sessionStorage.removeItem(tokenKey);
  } catch {
    /* private mode */
  }
}
function clearResume() {
  saveToken(null);
  const button = app.querySelector<HTMLButtonElement>("[data-reconnect]");
  if (button) button.hidden = true;
}
function feedback(message: string) {
  const el = document.querySelector<HTMLElement>("#notice");
  if (el) el.textContent = message;
}
function brand() {
  return (
    '<header class="mast"><a href="./" class="brand">' +
    logo +
    '<span>GHERKIN <b>GAMES</b></span></a><span class="edition"><i></i> ARENA PRIVADA</span></header>'
  );
}
function seal() {
  return '<div class="seal"><span>G</span><i></i><small>GG / ARENAS</small></div>';
}
function label(t: string) {
  return '<span class="eyebrow">' + t + "</span>";
}
let access: Access | null = null;
let stopWatching: (() => void) | undefined;
function showWatch(venue: SpectatorInvite) {
  if (stage !== "home") return;
  stage = "spectator";
  music.stop();
  stopWatching = mountSpectator(app, venue, home);
}
function home(message = "") {
  stopWatching?.();
  stopWatching = undefined;
  closeSpectatorInvitation();
  stage = "home";
  music.stop();
  app.className = "portal";
  app.innerHTML =
    brand() +
    '<section class="spread"><div class="cover">' +
    seal() +
    '<div class="cover-copy">' +
    label("ATLAS DE CAMPO &nbsp; / &nbsp; VOL. 01") +
    '<h1>La <em>Liza</em></h1><p>Dos bandos. Un crisol.</p></div><div class="cover-note">I &nbsp;·&nbsp; SALINAS DE LÚA <span>↗</span></div></div><article class="brief">' +
    label("01 &nbsp; / &nbsp; ACCESO AL CAMPO") +
    '<h2>Sala privada</h2><p class="intro">Reúne a tu equipo o completa la partida con bots.</p><fieldset><legend>FORMATO DE PARTIDA</legend><div class="modes">' +
    (["2v2", "3v3"] as Mode[])
      .map(
        (m, i) =>
          '<button data-mode="' +
          m +
          '" aria-pressed="' +
          (mode === m) +
          '"><strong>' +
          m.replace("v", " <small>vs</small> ") +
          "</strong><span>" +
          ["Una calle", "Dos calles"][i] +
          "</span></button>",
      )
      .join("") +
    '</div></fieldset><button class="primary" data-create>Crear sala <span>→</span></button><button class="queue" data-queue>Buscar rivales <span>↗</span></button><div class="divider">O ENTRA CON CÓDIGO</div><form id="join"><label class="sr" for="code">Código de invitación</label><input id="code" maxlength="16" placeholder="CÓDIGO DE SALA" autocomplete="off" autocapitalize="characters" spellcheck="false" required><button>Entrar ↗</button></form><button class="link reconnect" ' +
    (getToken() ? "" : "hidden") +
    ' data-reconnect>Reconectar con mi partida →</button><p class="notice" id="notice" role="status"></p></article></section><footer>GHERKIN GAMES <span>CUADERNO DEL CRISOL &nbsp; / &nbsp; I</span></footer>';
  const mast = app.querySelector(".mast")!;
  const accountButton = document.createElement("button");
  accountButton.type = "button";
  accountButton.className = "account-open";
  accountButton.textContent = "Mi cuenta";
  accountButton.onclick = () =>
    openAccounts("", access, clearResume, showWatch);
  const detail = app.querySelector(".brief .intro")!;
  function renderAccess() {
    if (access?.requireAccount)
      detail.textContent =
        "Versión privada. Entra con una cuenta autorizada para jugar.";
  }
  renderAccess();
  void playAccess().then((value) => {
    if (value) access = value;
    if (detail.isConnected) renderAccess();
  });
  mast.insertAdjacentHTML("beforeend", musicButton);
  mast.append(accountButton);
  setupMusic();
  feedback(
    message ||
      (!endpoint ? "Este cliente aún no tiene un servidor configurado." : ""),
  );
  document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach(
    (b) =>
      (b.onclick = () => {
        mode = b.dataset.mode as Mode;
        document
          .querySelectorAll("[data-mode]")
          .forEach((e) =>
            e.setAttribute(
              "aria-pressed",
              String((e as HTMLElement).dataset.mode === mode),
            ),
          );
      }),
  );
  document.querySelector<HTMLButtonElement>("[data-create]")!.onclick = () =>
    connect("create", "", true);
  document.querySelector<HTMLButtonElement>("[data-queue]")!.onclick = () =>
    connect("queue", "", true);
  document.querySelector<HTMLButtonElement>("[data-reconnect]")!.onclick = () =>
    connect("resume", "", true);
  document.querySelector<HTMLFormElement>("#join")!.onsubmit = (e) => {
    e.preventDefault();
    const code = roomCode(
      document.querySelector<HTMLInputElement>("#code")!.value,
    );
    if (!code) return feedback("Comprueba el código de la sala.");
    void connect("join", code, true);
  };
}
async function connect(
  method: "join" | "create" | "resume" | "queue",
  code = "",
  fromGesture = false,
) {
  if (busy) return;
  if (!client)
    return feedback("No hay servidor configurado para esta versión.");
  busy = true;
  manualLeave = false;
  if (fromGesture) music.startFromGesture();
  void unlockArtAudio().catch(() => {});
  document
    .querySelectorAll<HTMLButtonElement>("button:not([data-menu-music])")
    .forEach((b) => (b.disabled = true));
  feedback(
    method === "resume" ? "Reconectando…" : "Conectando con el servidor…",
  );
  try {
    const r =
      method === "queue"
        ? await client.joinOrCreate("queue", { mode, hero })
        : method === "join"
          ? await client.joinById(code, { hero })
          : method === "resume"
            ? await client.reconnect(getToken() || "")
            : await client.create("arena", { mode, hero });
    attach(r);
  } catch (error) {
    if (method === "resume" && expiredRoom(error)) {
      saveToken(null);
      home("La sala anterior ya se cerró o tu plaza caducó.");
      return;
    }
    if (
      typeof error === "object" &&
      error &&
      "code" in error &&
      error.code === 4215
    ) {
      const message =
        "Inicia sesión con una cuenta autorizada para jugar en esta versión.";
      home(message);
      if (method === "join")
        document.querySelector<HTMLInputElement>("#code")!.value = code;
      openAccounts(
        message,
        access,
        clearResume,
        showWatch,
        method === "join"
          ? () => {
              // Only resume this explicit join, never create, start, or use another code.
              if (stage === "home") void connect("join", code);
            }
          : undefined,
      );
      return;
    }
    home(
      method === "resume"
        ? "No se pudo reconectar. Si la sala sigue abierta, inténtalo de nuevo."
        : method === "join"
          ? "No se pudo entrar. Comprueba el código y si quedan plazas."
          : "No se pudo crear la sala. Comprueba la conexión con el servidor.",
    );
    if (method === "join") {
      const field = document.querySelector<HTMLInputElement>("#code");
      if (field) {
        field.value = code;
        field.focus();
      }
    }
  } finally {
    busy = false;
  }
}
function attach(r: Room) {
  room = r;
  saveToken(r.reconnectionToken);
  r.onMessage("notice", (n: { message: string }) => feedback(n.message));
  r.onMessage("chat", (m: { sender: string; text: string }) =>
    receiveChat(m.sender, m.text),
  );
  r.onMessage(
    "ping",
    (m: { kind: string; x: number; z: number; sender: string }) => {
      view?.ping(m.x, m.z, m.kind);
      receiveChat(
        m.sender,
        (
          {
            help: "Pide ayuda.",
            danger: "Señala peligro.",
            here: "Señala una posición.",
          } as Record<string, string>
        )[m.kind] || "Señal.",
      );
    },
  );
  r.onMessage("lobby", (l: Lobby) => {
    if (room !== r) return;
    lobby = l;
    mode = l.mode;
    const me = l.players.find((p) => p.id === r.sessionId);
    if (me) {
      hero = me.hero;
      team = me.team;
    }
    if (l.phase === "lobby") showLobby();
    else if (stage !== "end" && stage !== "game") void startGame();
  });
  r.onMessage("snapshot", (s: PlayerFrame) => {
    if (room !== r) return;
    snapshot = s;
    if (!lobby) return;
    if (stage === "lobby" || stage === "home") void startGame();
    if (s.winner != null) {
      if (stage !== "end") finish(s);
      return;
    }
    view?.update(s);
    hud(s);
  });
  r.onError((_c, m) =>
    feedback(m || "El servidor no pudo completar la solicitud."),
  );
  r.onLeave(() => {
    if (room !== r || manualLeave) return;
    const finished = stage === "end";
    room = null;
    disposeView();
    if (finished) {
      saveToken(null);
      return;
    }
    home(
      "Se perdió la conexión. Puedes intentar reconectar mientras la sala conserve tu plaza.",
    );
    if (!reconnecting && getToken()) {
      reconnecting = true;
      void connect("resume").finally(() => {
        reconnecting = false;
      });
    }
  });
  r.send("sync", {});
}
function showLobby() {
  if (!room || !lobby) return;
  stage = "lobby";
  const l = lobby,
    me = l.players.find((p) => p.id === room!.sessionId);
  if (!me) return;
  const host = !l.queued && l.host === room.sessionId;
  app.className = "portal";
  app.innerHTML =
    brand() +
    '<section class="lobby"><div class="lobby-head"><div>' +
    label("02 &nbsp; / &nbsp; VESTÍBULO") +
    "<h2>" +
    arenaDisplay(l.mode) +
    '</h2></div><button id="copy" title="Copiar código de sala"><small>INVITACIÓN</small><b>' +
    esc(l.code) +
    '</b> ⧉</button></div><div class="roster">' +
    ([0, 1] as const)
      .map(
        (t) =>
          '<section class="band t' +
          t +
          '"><div class="bandhead"><h3>' +
          TEAM[t] +
          '</h3><button data-team="' +
          t +
          '" ' +
          (t === team ? "disabled" : "") +
          ">" +
          (t === team ? "Tu bando" : "Cambiar") +
          "</button></div>" +
          Array.from({ length: mode === "2v2" ? 2 : 3 }, (_, i) => {
            const p = l.players.filter((p) => p.team === t)[i];
            return p
              ? '<div class="seat"><i class="' +
                  (p.ready ? "on" : "") +
                  '"></i><strong>' +
                  esc(fighter(p.hero).name) +
                  "</strong><small>" +
                  (p.id === me.id ? "Tú · " : "") +
                  (p.bot
                    ? "Bot"
                    : !p.connected
                      ? "Desconectado"
                      : p.ready
                        ? "Listo"
                        : "Eligiendo") +
                  "</small></div>"
              : '<div class="seat open"><i></i>Plaza libre</div>';
          }).join("") +
          "</section>",
      )
      .join("") +
    '</div><div class="fighter-title">' +
    label("ELIGE COMBATIENTE") +
    "<span>" +
    esc(fighter(hero).style) +
    '</span></div><div class="fighters" data-mode-count="' +
    (mode === "3v3" ? 6 : 4) +
    '">' +
    (mode === "3v3" ? IDS : IDS.slice(0, 4))
      .map(
        (id) =>
          '<button data-hero="' +
          id +
          '" aria-pressed="' +
          (hero === id) +
          '" style="--ink:' +
          FIGHTERS[id].ink +
          '"><img src="' +
          portrait(id) +
          '" alt=""><span><b>' +
          FIGHTERS[id].name +
          "</b><small>" +
          FIGHTERS[id].role +
          "</small></span></button>",
      )
      .join("") +
    '</div><div class="ready"><span class="menu-music-control">' +
    musicButton +
    '<input type="range" min="0" max="100" step="1" data-menu-volume aria-label="Volumen de la música"></span><button class="link" id="leave">Salir</button><button id="ready">' +
    (me.ready ? "Cancelar listo" : "Marcar listo") +
    "</button>" +
    (host
      ? '<button type="button" id="host-spectator">Invitar espectador</button><label><input type="checkbox" id="fill" ' +
        (fillBots ? "checked" : "") +
        '> Completar con bots</label><button class="primary" id="start">Iniciar partida →</button>'
      : "") +
    '</div><p class="notice" id="notice" role="status"></p></section>';
  document
    .querySelectorAll<HTMLButtonElement>("[data-hero]")
    .forEach(
      (b) =>
        (b.onclick = () => select(b.dataset.hero as LaunchHero, team, false)),
    );
  document
    .querySelectorAll<HTMLButtonElement>("[data-team]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          select(hero, Number(b.dataset.team) as 0 | 1, false)),
    );
  document.querySelector<HTMLButtonElement>("#ready")!.onclick = () =>
    select(hero, team, !me.ready);
  setupMusic();
  document.querySelector<HTMLButtonElement>("#copy")!.onclick = async () => {
    try {
      await navigator.clipboard.writeText(l.code);
      feedback("Código copiado.");
    } catch {
      feedback("Código: " + l.code);
    }
  };
  const start = document.querySelector<HTMLButtonElement>("#start");
  if (start) {
    document.querySelector<HTMLButtonElement>("#host-spectator")!.onclick =
      () => inviteSpectatorDialog(l.code);
    document.querySelector<HTMLInputElement>("#fill")!.onchange = (e) =>
      (fillBots = (e.target as HTMLInputElement).checked);
    start.onclick = () => room?.send("start", { fillBots });
  }
  if (l.queued)
    feedback(
      "Cola de " + mode + ": la partida empieza cuando todos estén listos.",
    );
  document.querySelector<HTMLButtonElement>("#leave")!.onclick = exit;
}
let fillBots = true;
function receiveChat(id: string, message: string) {
  if (stage !== "game") return;
  const el = document.querySelector("#teamlog");
  if (!el) return;
  const row = document.createElement("p");
  const name = lobby?.players.find((p) => p.id === id);
  row.textContent =
    (id === room?.sessionId ? "Tú" : fighter(name?.hero).name) + ": " + message;
  el.append(row);
  while (el.childElementCount > 4) el.firstElementChild?.remove();
  row.addEventListener("animationend", () => row.remove(), { once: true });
}

function select(h: LaunchHero, t: 0 | 1, ready: boolean) {
  room?.send("select", { hero: h, team: t, ready });
}
function disposeView() {
  ++inGameLoad;
  view?.dispose();
  view = null;
  shop = false;
  armed = undefined;
}
function exit() {
  closeSpectatorInvitation();
  manualLeave = true;
  music.stop();
  const r = room;
  room = null;
  if (r) void r.leave().catch(() => {});
  saveToken(null);
  disposeView();
  lobby = null;
  snapshot = null;
  lastPaint = -1;
  home();
}
function send(cmd: Command) {
  if (room && stage === "game") room.send("input", cmd);
}
async function startGame() {
  if (!room || !lobby || stage === "game") return;
  stage = "game";
  music.stop();
  const serial = ++inGameLoad;
  const practice = solo3v3Practice(lobby, room.sessionId);
  app.className = practice ? "match practice-3v3" : "match";
  app.innerHTML =
    '<canvas id="field" aria-label="Campo de batalla en tres dimensiones" tabindex="0"></canvas><header class="matchhead"><div class="matchbrand">' +
    logo +
    "<b>" +
    arenaDisplay(mode) +
    '</b></div><time id="clock">00:00</time><button id="sound" aria-label="Silenciar sonido">♫</button></header><aside class="teamchat"><div id="teamlog" role="log" aria-live="polite"></div><form id="say"><label class="sr" for="chat">Mensaje al equipo</label><input id="chat" maxlength="160" placeholder="Chat de equipo" autocomplete="off"><button aria-label="Enviar mensaje al equipo">↵</button></form></aside><aside id="radar"><canvas width="170" height="92" aria-label="Minimapa"></canvas></aside><div class="hint" id="hint">Clic derecho: mover o atacar · Q W E R: lanzar hacia el cursor · Espacio: cámara</div><div class="hud"><div class="vitals" id="vitals"></div><div class="skills" id="skills"></div><button class="market" id="store">Tienda <kbd>B</kbd><b id="gold">0 ◈</b></button></div><aside id="shop" hidden></aside><p class="notice floating" id="notice" role="status">Cargando el campo…</p>';
  if (practice) {
    app.querySelector<HTMLCanvasElement>("#field")!.dataset.practice = "3v3";
    const radar = app.querySelector("#radar")!;
    radar.querySelector("canvas")!.setAttribute("aria-describedby", "practice-objective");
    const objective = document.createElement("p");
    objective.id = "practice-objective";
    objective.innerHTML =
      '<b><span aria-hidden="true">◇</span> Guardián central</b><span>Por el puente central</span>';
    radar.append(objective);
  }
  if (!lobby.queued && lobby.host === room.sessionId) {
    const header = app.querySelector(".matchhead")!;
    const invite = document.createElement("button");
    invite.type = "button";
    invite.id = "match-spectator-invite";
    invite.textContent = "Invitar espectador";
    const code = lobby.code;
    invite.onclick = () => inviteSpectatorDialog(code);
    header.append(invite);
  }
  document.querySelector<HTMLFormElement>("#say")!.onsubmit = (e) => {
    e.preventDefault();
    const f = document.querySelector<HTMLInputElement>("#chat")!;
    if (f.value.trim()) room?.send("chat", { text: f.value.trim() });
    f.value = "";
    document.querySelector<HTMLCanvasElement>("#field")?.focus();
  };
  document.querySelector<HTMLButtonElement>("#store")!.onclick = toggleShop;
  document.querySelector<HTMLButtonElement>("#sound")!.onclick = (e) => {
    volume = volume ? 0 : 0.35;
    (e.currentTarget as HTMLElement).textContent = volume ? "♫" : "×";
    (e.currentTarget as HTMLElement).setAttribute(
      "aria-label",
      volume ? "Silenciar sonido" : "Activar sonido",
    );
    view?.volume(volume);
  };
  // The buttons are not local spell simulators: even cooldown and gold originate in a server snapshot.
  const skillBox = document.querySelector("#skills")!;
  skillBox.innerHTML = slots
    .map(
      (k) =>
        '<button data-key="' +
        k +
        '" title="' +
        esc(HEROES[hero].skills[k].name) +
        '"><kbd>' +
        k +
        "</kbd><span>" +
        esc(HEROES[hero].skills[k].name) +
        "</span><b></b></button>",
    )
    .join("");
  skillBox.querySelectorAll<HTMLButtonElement>("button").forEach(
    (b) =>
      (b.onclick = () => {
        armed = b.dataset.key as Slot;
        feedback("Señala un objetivo para " + HEROES[hero].skills[armed].name);
      }),
  );
  try {
    const { ArenaView } = await import("./view");
    if (serial !== inGameLoad) return;
    view = new ArenaView(
      document.querySelector("#field")!,
      mode,
      room.sessionId,
      send,
      () => {
        const s = armed;
        armed = undefined;
        return s;
      },
      feedback,
      (x, z) => room?.send("ping", { kind: "danger", x, z }),
    );
    view.volume(volume);
    if (snapshot) view.update(snapshot);
    feedback("");
  } catch {
    if (serial !== inGameLoad) return;
    feedback("No se pudo abrir la vista 3D. Comprueba que WebGL está activo.");
    const btn = document.createElement("button");
    btn.textContent = "Salir de la partida";
    btn.onclick = exit;
    document.querySelector("#notice")?.append(btn);
  }
  if (snapshot) hud(snapshot);
}
document.addEventListener("keydown", (e) => {
  if (stage !== "game" || e.repeat || e.target instanceof HTMLInputElement)
    return;
  if (e.code === "Enter") {
    document.querySelector<HTMLInputElement>("#chat")?.focus();
    e.preventDefault();
    return;
  }
  if (e.code === "KeyB") {
    toggleShop();
    e.preventDefault();
  }
  if (e.code === "Escape") {
    armed = undefined;
    if (shop) toggleShop();
    feedback("");
  }
});
function toggleShop() {
  if (stage !== "game") return;
  shop = !shop;
  const el = document.querySelector<HTMLElement>("#shop")!;
  el.hidden = !shop;
  if (!shop) return;
  el.innerHTML =
    label("ORO DE PARTIDA") +
    '<div class="shop-head"><h3>Armería</h3><button aria-label="Cerrar armería">×</button></div><p class="shop-note">Compra junto al punto de reaparición.</p><div id="inventory"></div>' +
    Object.entries(ITEMS)
      .map(
        ([id, it]) =>
          '<button data-item="' +
          id +
          '"><span>' +
          esc(it.name) +
          "</span><b>" +
          it.cost +
          " ◈</b></button>",
      )
      .join("");
  el.querySelector("button")!.onclick = toggleShop;
  el.querySelectorAll<HTMLButtonElement>("[data-item]").forEach(
    (b) =>
      (b.onclick = () =>
        send({ type: "buy", item: b.dataset.item as keyof typeof ITEMS })),
  );
}
function hud(s: Snapshot) {
  if (stage !== "game" || !room || s.tick === lastPaint) return;
  lastPaint = s.tick;
  const me = s.units.find((u) => u.id === room!.sessionId);
  if (!me) return;
  const bag = document.querySelector<HTMLElement>("#inventory");
  const items = (me as typeof me & { items?: Item[] }).items;
  if (bag && items) {
    const names = items.map((k) => ITEMS[k]?.name).filter(Boolean);
    bag.textContent = names.length
      ? "Equipo: " + names.join(" · ")
      : "Equipo: sin objetos";
  }
  const clamp = (n: number) => Math.max(0, Math.min(100, n));
  const hp = clamp((100 * me.hp) / me.maxHp),
    mp = clamp((100 * (me.mana ?? 0)) / Math.max(1, me.maxMana ?? 1));
  document.querySelector("#clock")!.textContent = clockText(s.tick);
  document.querySelector("#gold")!.textContent = (me.gold || 0) + " ◈";
  document.querySelector("#vitals")!.innerHTML =
    "<div><b>" +
    fighter(me.hero).name +
    "</b><small>NV. " +
    (me.level || 1) +
    '</small></div><div class="bar"><i style="width:' +
    hp +
    '%"></i><span>' +
    Math.ceil(me.hp) +
    " / " +
    me.maxHp +
    '</span></div><div class="bar mana"><i style="width:' +
    mp +
    '%"></i><span>' +
    Math.floor(me.mana || 0) +
    " / " +
    (me.maxMana || 0) +
    "</span></div>";
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-key]")) {
    const k = b.dataset.key as Slot,
      n = me.cooldowns?.[k] || 0;
    b.disabled =
      me.hp <= 0 || n > 0 || (me.mana || 0) < HEROES[hero].skills[k].cost;
    b.querySelector("b")!.textContent = n ? String(Math.ceil(n / 20)) : "";
  }
  if (me.hp <= 0)
    document.querySelector("#hint")!.textContent =
      "Regresas en " +
      Math.ceil(Math.max(0, (me.deadUntil || s.tick) - s.tick) / 20) +
      " s";
  else
    document.querySelector("#hint")!.textContent =
      "Clic derecho: mover o atacar · Q W E R: habilidades · Alt+clic: peligro · Espacio: cámara";
  const cv = document.querySelector<HTMLCanvasElement>("#radar canvas")!,
    ctx = cv.getContext("2d");
  if (!ctx) return;
  const w = cv.width,
    h = cv.height,
    bx = mode === "2v2" ? 48 : 63,
    bz = mode === "2v2" ? 24 : 32;
  ctx.fillStyle = "#192b27";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#637063";
  ctx.lineWidth = 2;
  for (const lane of mode === "2v2" ? [0] : [-13, 13]) {
    ctx.beginPath();
    ctx.moveTo(10, h / 2);
    ctx.lineTo(w * 0.25, h / 2 - (lane * h) / (2 * bz));
    ctx.lineTo(w * 0.75, h / 2 - (lane * h) / (2 * bz));
    ctx.lineTo(w - 10, h / 2);
    ctx.stroke();
  }
  if (cv.getAttribute("aria-describedby") === "practice-objective") {
    // Public terrain landmark; draw it without depending on live enemy vision or HP.
    const { x, z } = getArena(mode).camps[0];
    const px = ((x + bx) * w) / (2 * bx), py = ((bz - z) * h) / (2 * bz);
    ctx.strokeStyle = "#ffda84";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, py - 6);
    ctx.lineTo(px + 6, py);
    ctx.lineTo(px, py + 6);
    ctx.lineTo(px - 6, py);
    ctx.closePath();
    ctx.stroke();
  }
  for (const u of s.units) {
    if (u.hp <= 0) continue;
    const x = ((u.x + bx) * w) / (2 * bx),
      y = ((bz - u.z) * h) / (2 * bz),
      r = u.kind === "hero" ? 3 : 1.75;
    ctx.fillStyle =
      u.id === me.id
        ? "#fff"
        : u.team === team
          ? "#74d6bd"
          : u.team === 2
            ? "#e1c66b"
            : "#f18f72";
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
}
function finish(s: PlayerFrame) {
  if (s.winner === null) return;
  closeSpectatorInvitation();
  stage = "end";
  music.stop();
  disposeView();
  saveToken(null);
  const me = s.units.find((u) => u.id === room?.sessionId);
  const owner = s.report?.find((row) => row.you);
  const won = s.winner === team;
  const gesture = won ? resultGesture(me, s.winner) : undefined;
  app.className = "portal";
  app.innerHTML =
    brand() +
    (gesture
      ? '<section class="result result-victory">'
      : '<section class="result">') +
    (gesture ? gestureMarkup(gesture, import.meta.env.BASE_URL) : seal()) +
    label("ACTA DEL ENCUENTRO") +
    "<h1>" +
    (won ? "Victoria" : "Derrota") +
    "</h1><p>El bando " +
    TEAM[s.winner] +
    ' controla el crisol.</p><div class="boxstats"><span>Duración <b>' +
    clockText(s.tick) +
    "</b></span><span>Bajas <b>" +
    (owner?.kills ?? me?.kills ?? "—") +
    "</b></span><span>Muertes <b>" +
    (owner?.deaths ?? me?.deaths ?? "—") +
    "</b></span></div>" +
    matchReportMarkup(s.report, team, s.winner) +
    '<button id="leave" class="primary">Volver al vestíbulo →</button></section>';
  const title = app.querySelector<HTMLElement>(".result h1")!;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
  document.querySelector<HTMLButtonElement>("#leave")!.onclick = exit;
}
home();
