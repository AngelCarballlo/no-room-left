import "./spectator.css";
import { accountApi, accountError, accountProblem } from "./account-api";
import { arenaDisplay, clockText } from "./controls";
import { TEAM } from "./identity";
import { newSpectatorTick, type SpectatorInvite } from "./spectator-api";
import type { Snapshot } from "../../../packages/sim/src/index";
import type { ArenaView } from "./view";

const api = accountApi();
const fallbackNotice = "WebGL no está disponible. Mostrando el mapa del bando.";
export function inviteSpectatorDialog(code: string) {
  if (document.querySelector(".spectator-invite")) return;
  const dialog = document.createElement("dialog");
  dialog.className = "account-panel spectator-invite";
  dialog.setAttribute("aria-labelledby", "host-watch-title");
  dialog.innerHTML =
    '<header><div><span class="eyebrow">GRADA PRIVADA</span><h2 id="host-watch-title">Invitar espectador</h2></div><button id="host-watch-close" aria-label="Cerrar invitación">×</button></header><p class="account-caption">Solo amistades aceptadas. Verán tu bando con 45 segundos de retraso y no ocuparán una plaza.</p><form hidden><label for="host-watch-friend">Amistad</label><select required id="host-watch-friend"><option value="">Elige un alias</option></select><button class="primary" type="submit">Enviar invitación →</button></form><p id="host-watch-note" class="notice" role="status">Cargando amistades…</p>';
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.querySelector<HTMLButtonElement>("#host-watch-close")!.onclick = () =>
    dialog.close();
  dialog.showModal();
  const form = dialog.querySelector<HTMLFormElement>("form")!,
    picker = form.querySelector("select")!,
    submit = form.querySelector("button")!;
  const note = dialog.querySelector<HTMLElement>("#host-watch-note")!;
  const inform = (s: string) => {
    if (dialog.open) note.textContent = s;
  };
  void api
    .friends()
    .then(({ friends }) => {
      if (!dialog.open) return;
      if (!friends.length) {
        inform("Todavía no tienes amistades aceptadas para invitar.");
        return;
      }
      for (const f of friends) picker.append(new Option(f.alias, f.id));
      form.hidden = false;
      picker.focus();
      inform("");
    })
    .catch((e) =>
      inform(
        accountProblem(e).status === 401
          ? "Inicia sesión con una cuenta para invitar espectadores."
          : accountError(e, "load", null),
      ),
    );
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!picker.value || submit.disabled) return;
    const to = picker.value;
    submit.disabled = true;
    void api
      .inviteSpectator(code, to)
      .then(() =>
        inform(
          "Invitación enviada. Tu amistad la verá en Mi cuenta → Espectador.",
        ),
      )
      .catch((e) => {
        const { status, code } = accountProblem(e);
        if (code === "spectator_limit") {
          inform("Ya hay cuatro espectadores invitados en esta sala.");
          return;
        }
        if (code === "already_playing") {
          inform(
            "Esa amistad ya juega en esta sala y no puede verla como espectador.",
          );
          return;
        }
        inform(
          status === 404
            ? "Ya no puedes invitar desde esta sala o esa amistad no está disponible."
            : status === 403
              ? "Solo el anfitrión de la sala puede invitar a una amistad aceptada."
              : accountError(e, "friend", null),
        );
      })
      .finally(() => {
        if (dialog.open) submit.disabled = false;
      });
  };
}
export function closeSpectatorInvitation() {
  document.querySelector<HTMLDialogElement>(".spectator-invite")?.close();
}

export function mountSpectator(
  app: HTMLElement,
  venue: SpectatorInvite,
  exit: (message?: string) => void,
) {
  const request = new AbortController();
  let timer: number | undefined,
    view: ArenaView | undefined,
    cache: Snapshot | undefined,
    drawnTick = -1,
    render: "loading" | "3d" | "map" = "loading",
    initializing = false,
    closed = false;
  app.className = "match spectator-match";
  app.innerHTML =
    '<canvas id="watch-field" aria-label="Vista tridimensional de espectador" hidden></canvas><canvas id="watch-map" aria-label="Mapa del bando autorizado" width="640" height="360" hidden></canvas><header class="watch-head"><div class="watch-badge"><span>GRADA PRIVADA</span><b id="watch-mode"></b><small id="watch-policy"></small></div><time id="watch-clock" hidden></time><button id="watch-exit" type="button">Salir de espectador</button></header><div id="watch-wall" class="watch-wall"><div><span class="eyebrow">GRADA &nbsp; / &nbsp; SOLO LECTURA</span><h2>Esperando la señal</h2><p>El encuentro aparecerá cuando pueda emitirse con el retraso de seguridad.</p></div></div><p id="watch-note" class="notice watch-note" role="status"></p>';
  const q = <T extends HTMLElement>(id: string) =>
    app.querySelector<T>("#watch-" + id)!;
  const canvas = q<HTMLCanvasElement>("field"),
    map = q<HTMLCanvasElement>("map"),
    wall = q("wall"),
    clock = q("clock"),
    note = q("note"),
    back = q<HTMLButtonElement>("exit");
  q("mode").textContent = arenaDisplay(venue.mode) + " · " + venue.mode;
  q("policy").textContent =
    "Bando " + TEAM[venue.team] + " · " + venue.delaySeconds + " s de retraso";
  const notify = (s: string) => (note.textContent = s);
  const stop = () => {
    closed = true;
    request.abort();
    window.clearTimeout(timer);
    view?.dispose();
    view = undefined;
  };
  const leave = (message?: string) => {
    stop();
    exit(message);
  };
  back.onclick = () => leave();
  back.focus();
  function mapFrame(s: Snapshot) {
    const ctx = map.getContext("2d");
    if (!ctx) return;
    const w = map.width,
      h = map.height,
      xmax = venue.mode === "2v2" ? 48 : 63,
      zmax = venue.mode === "2v2" ? 24 : 32;
    const at = (x: number, z: number) =>
      [((x + xmax) * w) / (xmax * 2), ((zmax - z) * h) / (zmax * 2)] as const;
    ctx.fillStyle = "#192e29";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#6f7663";
    ctx.lineWidth = 2;
    for (const z of venue.mode === "2v2" ? [0] : [-13, 13]) {
      ctx.beginPath();
      ctx.moveTo(...at(-xmax + 7, 0));
      ctx.lineTo(...at(-xmax * 0.48, z));
      ctx.lineTo(...at(xmax * 0.48, z));
      ctx.lineTo(...at(xmax - 7, 0));
      ctx.stroke();
    }
    ctx.font = "14px system-ui";
    for (const u of s.units) {
      if (u.hp <= 0) continue;
      const [x, y] = at(u.x, u.z);
      ctx.beginPath();
      ctx.fillStyle =
        u.team === 2
          ? "#e4bf70"
          : u.team === venue.team
            ? "#81dacf"
            : "#e68971";
      const radius =
        u.kind === "hero"
          ? 6
          : u.kind === "core"
            ? 8
            : u.kind === "tower"
              ? 4
              : 2;
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#e7e0c3";
    ctx.fillText(
      "Vista parcial · unidades visibles para " + TEAM[venue.team],
      14,
      h - 16,
    );
  }
  function showFallback() {
    if (closed) return;
    render = "map";
    canvas.hidden = true;
    map.hidden = false;
    wall.hidden = true;
    notify(fallbackNotice);
    if (cache) mapFrame(cache);
  }
  async function start3d() {
    if (initializing || closed) return;
    initializing = true;
    canvas.hidden = false;
    wall.querySelector("h2")!.textContent = "Preparando la vista";
    wall.querySelector("p")!.textContent =
      "La señal con retraso ya está disponible. Cargando el campo en tres dimensiones.";
    try {
      const { ArenaView } = await import("./view");
      if (closed || render !== "loading") return;
      view = new ArenaView(
        canvas,
        venue.mode,
        "",
        () => {},
        () => undefined,
        () => {},
        () => {},
        venue.team,
      );
      if (cache) view.update(cache);
      const until = performance.now() + 9000;
      while (!closed && !view.ready() && performance.now() < until)
        await new Promise((resolve) => window.setTimeout(resolve, 100));
      if (closed) return;
      if (!view.ready()) {
        view.dispose();
        view = undefined;
        showFallback();
        return;
      }
      // Let the first ready frame reach the compositor before uncovering the canvas.
      await new Promise((resolve) => window.setTimeout(resolve, 180));
      if (closed) return;
      render = "3d";
      canvas.dataset.ready = "1";
      wall.hidden = true;
      if (cache) view.update(cache);
    } catch {
      view?.dispose();
      view = undefined;
      showFallback();
    }
  }
  function end(winner: 0 | 1) {
    stop();
    canvas.hidden = true;
    map.hidden = true;
    wall.hidden = false;
    wall.querySelector("h2")!.textContent = "Partida terminada";
    wall.querySelector("p")!.textContent =
      TEAM[winner] +
      " controla el crisol. Resultado de la emisión con retraso.";
    notify("");
  }
  async function check() {
    try {
      const frame = await api.spectatorFrame(venue.code, request.signal);
      if (closed) return;
      if (
        frame.mode !== venue.mode ||
        frame.team !== venue.team ||
        frame.delaySeconds !== venue.delaySeconds
      ) {
        leave(
          "La invitación ya no coincide con esta sala. Vuelve a abrirla desde Mi cuenta.",
        );
        return;
      }
      notify(render === "map" ? fallbackNotice : "");
      if (frame.snapshot) {
        if (newSpectatorTick(drawnTick, frame.snapshot.tick)) {
          drawnTick = frame.snapshot.tick;
          cache = frame.snapshot;
          clock.hidden = false;
          clock.textContent = clockText(drawnTick);
          if (render === "3d") view?.update(frame.snapshot);
          if (render === "map") mapFrame(frame.snapshot);
          if (render === "loading" && frame.phase === "playing") void start3d();
        }
        if (frame.phase === "ended" && frame.snapshot.winner !== null) {
          end(frame.snapshot.winner);
          return;
        }
      }
    } catch (e) {
      if (closed) return;
      const { status } = accountProblem(e);
      if ([401, 403, 404, 410].includes(status)) {
        leave(
          status === 401
            ? "Inicia sesión de nuevo para abrir tus invitaciones."
            : "La invitación de espectador ya no está disponible.",
        );
        return;
      }
      notify("Se interrumpió la señal. Reconectando a la emisión con retraso…");
    }
    if (!closed) timer = window.setTimeout(() => void check(), 1000);
  }
  void check();
  return stop;
}
