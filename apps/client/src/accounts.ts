import "./accounts.css";
import { equippedIcon, showCosmetics } from "./cosmetics";
import type { SpectatorInvite } from "./spectator-api";
import type { ShopState } from "./cosmetic-api";
import {
  accountApi,
  accountError,
  isExpiredAccount,
  validateAlias,
  validateRegistration,
  whenResolved,
  type Profile,
  type Access,
} from "./account-api";
import { arenaDisplay, clockText } from "./controls";
import { escapeText as escape, fighter, TEAM } from "./identity";

type Section = "history" | "friends" | "ranking" | "cosmetics" | "spectator";
const sections: Record<Section, string> = {
  history: "Historial",
  friends: "Amigos",
  ranking: "Clasificación",
  cosmetics: "Cosméticos",
  spectator: "Espectador",
};
const date = (s: string) => {
  const t = Date.parse(s);
  return Number.isNaN(t)
    ? "Fecha desconocida"
    : new Intl.DateTimeFormat("es-ES", { dateStyle: "medium" }).format(t);
};
const api = accountApi();

export async function playAccess() {
  return api.access().catch(() => null);
}
export function openAccounts(
  initialNotice = "",
  knownAccess: Access | null = null,
  onSessionEnd = () => {},
  onSpectator?: (venue: SpectatorInvite) => void,
  resumeJoin?: () => void,
) {
  // Guests never need to open this dialog or request private account data.
  if (document.querySelector(".account-panel[open]")) return;
  const element = document.createElement("dialog");
  element.className = "account-panel";
  element.setAttribute("aria-labelledby", "account-title");
  element.innerHTML =
    '<header><div><span class="eyebrow">ARCHIVO DE LA LIZA</span><h2 id="account-title">Mi cuenta</h2></div><button type="button" class="close-account" aria-label="Cerrar mi cuenta">×</button></header><div id="account-content"></div><p class="notice" role="status" id="account-notice" hidden></p>';
  document.body.append(element);
  const content = element.querySelector<HTMLElement>("#account-content")!;
  const notice = element.querySelector<HTMLElement>("#account-notice")!;
  let profile: Profile | null = null;
  let access = knownAccess;
  let tab: Section = "history";
  let ticket = 0;
  let alive = true;
  let iconVersion = 0;
  let iconOwner = "";
  let icon: string | null = null;
  function paintIcon() {
    const node = content.querySelector<HTMLElement>(".account-monogram");
    if (!node || !profile || !icon || iconOwner !== profile.id) return;
    const image = document.createElement("img");
    image.alt = "";
    image.src = icon;
    image.onerror = () => {
      if (node.isConnected && profile)
        node.textContent = profile.alias.slice(0, 2).toUpperCase();
    };
    node.replaceChildren(image);
  }
  function updateIcon(state: ShopState, owner: string) {
    if (!alive || profile?.id !== owner) return;
    iconOwner = owner;
    icon = equippedIcon(state);
    if (!icon) {
      const node = content.querySelector<HTMLElement>(".account-monogram");
      if (node) node.textContent = profile.alias.slice(0, 2).toUpperCase();
      return;
    }
    paintIcon();
  }

  function tell(s: string) {
    notice.textContent = s;
    notice.hidden = !s;
  }
  function close() {
    element.close();
  }
  element.addEventListener(
    "close",
    () => {
      alive = false;
      ++ticket;
      element.remove();
    },
    { once: true },
  );
  element.querySelector<HTMLButtonElement>(".close-account")!.onclick = close;
  element.showModal();
  function task<T>(
    promise: Promise<T>,
    render: (value: T) => void,
    failed: (error: unknown) => void,
  ) {
    return whenResolved(
      promise,
      ++ticket,
      // Native close removes the open state immediately; the close event is queued.
      () => (alive && element.open ? ticket : -1),
      render,
      failed,
    );
  }
  const guestPolicy = () => (access ? !access.requireAccount : null);
  function recoverSession(e: unknown) {
    if (!isExpiredAccount(e)) return false;
    profile = null;
    ++iconVersion;
    iconOwner = "";
    icon = null;
    onSessionEnd();
    auth(false, "La sesión ha caducado. Vuelve a entrar.", "alias");
    return true;
  }
  function error(
    error: unknown,
    operation: "auth" | "load" | "friend" = "load",
  ) {
    tell(accountError(error, operation, guestPolicy()));
  }
  function probe() {
    content.innerHTML =
      '<p class="account-loading" role="status">Abriendo el archivo…</p>';
    tell("");
    void task(
      (async () => {
        access ??= await playAccess();
        return api.current();
      })(),
      (value) => {
        profile = value;
        if (value) authenticated("history");
        else auth(false, initialNotice, "alias");
      },
      (e) => {
        content.innerHTML =
          '<div class="account-empty"><p>No se pudo abrir la sección de cuentas.</p><button id="account-retry">Reintentar</button><button class="link" id="account-guest">' +
          (guestPolicy() ? "Seguir como invitado" : "Volver") +
          "</button></div>";
        element.querySelector<HTMLButtonElement>("#account-guest")!.onclick =
          close;
        element.querySelector<HTMLButtonElement>("#account-retry")!.onclick =
          probe;
        error(e);
      },
    );
  }
  function auth(
    register: boolean,
    message = "",
    focus?: "alias" | "join-tab" | "login-tab",
  ) {
    content.innerHTML =
      '<div class="account-auth"><aside><h3>' +
      (register ? "Tu alias en la arena" : "Vuelve a la arena") +
      "</h3><p>Elige un alias para jugar. No uses tu nombre real ni compartas tu contraseña con nadie.</p>" +
      (resumeJoin
        ? "<p>La sala está guardada. Entrarás en ella al iniciar sesión.</p>"
        : "<p>Tu historial se vincula a la cuenta cuando entras en una sala después de iniciar sesión.</p>") +
      '</aside><div><div class="account-tabs"><button id="account-login-tab" type="button" aria-pressed="' +
      !register +
      '">Entrar</button><button id="account-join-tab" type="button" aria-pressed="' +
      register +
      '">Crear cuenta</button></div><form id="account-auth"><label for="account-alias">Alias de jugador</label><input id="account-alias" name="username" autocomplete="username" minlength="3" maxlength="24" autocapitalize="none" spellcheck="false" placeholder="Ej. salitre_27" required><label for="account-password">Contraseña</label><input id="account-password" name="password" type="password" autocomplete="' +
      (register ? "new-password" : "current-password") +
      '" maxlength="128" ' +
      (register ? 'minlength="12"' : "") +
      " required>" +
      (register
        ? '<label for="account-repeat">Repite la contraseña</label><input id="account-repeat" name="repeat" type="password" minlength="12" maxlength="128" autocomplete="new-password" required><small>Entre 3 y 24 caracteres. Empieza por una letra sin tilde o un número; puedes usar guiones.</small>'
        : "") +
      (register && (access?.requireInvite || access === null)
        ? '<label for="account-invite">Código de acceso a la versión privada</label><input id="account-invite" name="invite" type="password" maxlength="512" autocomplete="off" ' +
          (access?.requireInvite ? "required" : "") +
          ">"
        : "") +
      '<button class="primary" type="submit">' +
      (register ? "Crear mi cuenta" : "Entrar con mi alias") +
      " <span>→</span></button></form></div></div>";
    tell(message);
    const form = element.querySelector<HTMLFormElement>("#account-auth")!;
    const input = (id: string) =>
      element.querySelector<HTMLInputElement>("#account-" + id)!;
    if (focus) element.querySelector<HTMLElement>("#account-" + focus)?.focus();
    element.querySelector<HTMLButtonElement>("#account-login-tab")!.onclick =
      () => auth(false, "", "login-tab");
    element.querySelector<HTMLButtonElement>("#account-join-tab")!.onclick =
      () => auth(true, "", "join-tab");
    form.onsubmit = (e) => {
      e.preventDefault();
      const alias = validateAlias(input("alias").value),
        password = input("password").value;
      if (!alias)
        return tell(
          "El alias debe empezar por una letra sin tilde o un número y tener entre 3 y 24 caracteres.",
        );
      if (register) {
        const problem = validateRegistration(password, input("repeat").value);
        if (problem) return tell(problem);
      }
      const buttons = element.querySelectorAll<HTMLButtonElement>(
        ".account-tabs button,#account-auth button",
      );
      buttons.forEach((b) => (b.disabled = true));
      tell(register ? "Creando cuenta…" : "Entrando…");
      // Passwords are never written to browser storage. Clear the fields as soon as the request starts.
      input("password").value = "";
      if (register) input("repeat").value = "";
      const invite = element.querySelector<HTMLInputElement>("#account-invite");
      const inviteCode = invite?.value.trim();
      if (invite) invite.value = "";
      void task(
        register
          ? api.register(alias, password, inviteCode)
          : api.login(alias, password),
        (value) => {
          if (resumeJoin) {
            close();
            resumeJoin();
            return;
          }
          profile = value.profile;
          authenticated("history", "", "#account-section");
        },
        (e) => {
          buttons.forEach((b) => (b.disabled = false));
          error(e, "auth");
          input("password").focus();
        },
      );
    };
  }
  function authenticated(section: Section, message = "", focus?: string) {
    if (!profile) {
      auth(false, "Vuelve a iniciar sesión.", "alias");
      return;
    }
    const viewTicket = ++ticket;
    const active = () => alive && element.open && viewTicket === ticket;
    tab = section;
    const me = profile;
    const alias = escape(me.alias);
    content.innerHTML =
      '<div class="account-profile"><div class="account-monogram" aria-hidden="true">' +
      escape(me.alias.slice(0, 2).toUpperCase()) +
      '</div><div><span class="eyebrow">PERFIL PRIVADO</span><h3>' +
      alias +
      '</h3></div><button type="button" id="account-logout" class="link">Cerrar sesión</button></div><nav class="account-tabs" aria-label="Secciones de tu cuenta">' +
      Object.entries(sections)
        .filter(([k]) => k !== "spectator" || !!onSpectator)
        .map(
          ([k, label]) =>
            '<button type="button" data-account-section="' +
            k +
            '" aria-pressed="' +
            (k === section) +
            '">' +
            label +
            "</button>",
        )
        .join("") +
      '</nav><section id="account-section" tabindex="-1" aria-label="' +
      sections[section] +
      '"><p class="account-loading" role="status">Cargando ' +
      sections[section].toLowerCase() +
      "…</p></section>";
    const screen = element.querySelector<HTMLElement>("#account-section")!;
    tell(message);
    if (focus) element.querySelector<HTMLElement>(focus)?.focus();
    element
      .querySelectorAll<HTMLButtonElement>("[data-account-section]")
      .forEach(
        (b) =>
          (b.onclick = () =>
            authenticated(
              b.dataset.accountSection as Section,
              "",
              `[data-account-section="${b.dataset.accountSection}"]`,
            )),
      );
    element.querySelector<HTMLButtonElement>("#account-logout")!.onclick =
      () => {
        ++iconVersion;
        screen.innerHTML = '<p class="account-loading">Cerrando sesión…</p>';
        element
          .querySelectorAll<HTMLButtonElement>("button:not(.close-account)")
          .forEach((b) => (b.disabled = true));
        void task(
          api.logout(),
          () => {
            profile = null;
            iconOwner = "";
            icon = null;
            onSessionEnd();
            auth(
              false,
              guestPolicy()
                ? "Sesión cerrada. Puedes seguir jugando como invitado."
                : "Sesión cerrada.",
              "alias",
            );
          },
          (e) => {
            if (!recoverSession(e))
              authenticated(
                tab,
                accountError(e, "load", guestPolicy()),
                "#account-logout",
              );
          },
        );
      };
    const failed = (e: unknown) => {
      if (recoverSession(e)) return;
      screen.innerHTML =
        '<p class="account-empty">No se pudo cargar esta sección. <button class="link" data-account-retry>Reintentar</button></p>';
      screen.querySelector<HTMLButtonElement>("button")!.onclick = () =>
        authenticated(tab, "", "#account-section");
      error(e);
    };
    paintIcon();
    if (iconOwner !== me.id && section !== "cosmetics") {
      const loadingIcon = ++iconVersion;
      void api
        .shop()
        .then((state) => {
          if (loadingIcon === iconVersion) updateIcon(state, me.id);
        })
        .catch(() => {});
    }
    if (section === "cosmetics") {
      ++iconVersion;
      void showCosmetics(screen, {
        profile: me,
        api,
        guestPolicy,
        active,
        onExpired: recoverSession,
        onIcon: (state) => updateIcon(state, me.id),
        notify: tell,
      });
      return;
    }
    if (section === "spectator") {
      void task(
        api.spectatorInvites(),
        ({ invites }) => {
          const caption = document.createElement("p");
          caption.className = "account-caption";
          caption.textContent =
            "Solo invitaciones de amistades. La emisión va con retraso y no puedes intervenir.";
          screen.replaceChildren(caption);
          if (!invites.length) {
            const empty = document.createElement("p");
            empty.className = "account-empty";
            empty.textContent =
              "No tienes invitaciones de espectador ahora mismo.";
            screen.append(empty);
          } else {
            const list = document.createElement("ul");
            list.className = "watch-invites";
            for (const invite of invites) {
              const row = document.createElement("li"),
                title = document.createElement("div"),
                meta = document.createElement("small");
              title.textContent =
                arenaDisplay(invite.mode) + " · " + invite.mode;
              meta.textContent =
                "Bando " +
                TEAM[invite.team] +
                " · " +
                invite.delaySeconds +
                " s de retraso · Grada " +
                invite.code.slice(-4);
              title.append(meta);
              const watch = document.createElement("button");
              watch.type = "button";
              watch.textContent = "Ver partida";
              watch.onclick = () => {
                close();
                onSpectator?.(invite);
              };
              const decline = document.createElement("button");
              decline.type = "button";
              decline.textContent = "Rechazar";
              decline.onclick = () => {
                watch.disabled = decline.disabled = true;
                void task(
                  api.declineSpectator(invite.code),
                  () =>
                    authenticated(
                      "spectator",
                      "Invitación rechazada.",
                      '[data-account-section="spectator"]',
                    ),
                  (e) => {
                    if (!recoverSession(e)) {
                      watch.disabled = decline.disabled = false;
                      error(e);
                    }
                  },
                );
              };
              row.append(title, watch, decline);
              list.append(row);
            }
            screen.append(list);
          }
          const refresh = document.createElement("button");
          refresh.type = "button";
          refresh.className = "link";
          refresh.textContent = "Buscar invitaciones";
          refresh.onclick = () =>
            authenticated(
              "spectator",
              "",
              '[data-account-section="spectator"]',
            );
          screen.append(refresh);
        },
        failed,
      );
      return;
    }
    if (section === "history")
      void task(
        api.history(),
        ({ stats, matches }) => {
          const tiles = [
            ["Partidas", stats.played],
            ["Victorias", stats.wins],
            ["Bajas", stats.kills],
            ["Muertes", stats.deaths],
          ];
          screen.innerHTML =
            '<div class="account-totals">' +
            tiles
              .map(
                ([k, v]) => "<div><span>" + k + "</span><b>" + v + "</b></div>",
              )
              .join("") +
            "</div>" +
            (!matches.length
              ? '<div class="account-empty"><h4>Aún no hay partidas guardadas.</h4><p>Completa una partida con la cuenta iniciada para ver aquí el resultado.</p></div>'
              : '<ul class="account-records">' +
                matches
                  .map(
                    (m) =>
                      '<li><span class="account-badge ' +
                      (m.team === m.winner ? "won" : "lost") +
                      '">' +
                      (m.team === m.winner ? "Victoria" : "Derrota") +
                      "</span><span><b>" +
                      fighter(m.hero).name +
                      "</b><small>" +
                      arenaDisplay(m.mode) +
                      " · " +
                      m.mode +
                      "</small></span><span><b>" +
                      m.kills +
                      " / " +
                      m.deaths +
                      "</b><small>" +
                      clockText(m.seconds * 20) +
                      " · " +
                      date(m.endedAt) +
                      "</small></span></li>",
                  )
                  .join("") +
                "</ul>");
        },
        failed,
      );
    else if (section === "ranking")
      void task(
        api.leaderboard(),
        ({ ranking }) => {
          screen.innerHTML =
            '<p class="account-caption">Solo tú y tus amistades aceptadas. No es una clasificación pública.</p>' +
            (!ranking.length
              ? '<p class="account-empty">Todavía no hay resultados para mostrar.</p>'
              : '<div class="account-table"><table><thead><tr><th>#</th><th>Alias</th><th>Victorias</th><th>Jugadas</th></tr></thead><tbody>' +
                ranking
                  .map(
                    (p, i) =>
                      "<tr><td>" +
                      (i + 1) +
                      '</td><th scope="row">' +
                      escape(p.alias) +
                      (p.id === me.id ? " <small>(tú)</small>" : "") +
                      "</th><td>" +
                      p.wins +
                      "</td><td>" +
                      p.played +
                      "</td></tr>",
                  )
                  .join("") +
                "</tbody></table></div>");
        },
        failed,
      );
    else
      void task(
        api.friends(),
        ({ friends, incoming, outgoing }) => {
          screen.innerHTML =
            '<p class="account-caption">Invita usando un alias exacto. No hay un directorio público.</p><form id="friend-invite"><label class="sr" for="friend-alias">Alias de tu amistad</label><input id="friend-alias" name="alias" maxlength="24" autocomplete="off" spellcheck="false" placeholder="Alias exacto" required><button>Invitar ↗</button></form>';
          const triplets = [
            ["Invitaciones recibidas", incoming, "incoming"],
            ["Invitaciones enviadas", outgoing, "outgoing"],
            ["Amistades", friends, "friends"],
          ] as const;
          for (const [name, entries, kind] of triplets) {
            const block = document.createElement("section");
            const heading = document.createElement("h4");
            heading.textContent = name;
            block.append(heading);
            screen.append(block);
            if (!entries.length) {
              const p = document.createElement("p");
              p.className = "account-muted";
              p.textContent = "Ninguna";
              block.append(p);
              continue;
            }
            const list = document.createElement("ul");
            list.className = "account-friends";
            block.append(list);
            for (const entry of entries) {
              const li = document.createElement("li");
              const name = document.createElement("b");
              name.textContent = entry.alias;
              li.append(name);
              list.append(li);
              const makeButton = (
                label: string,
                action: () => Promise<void>,
                message: string,
              ) => {
                const b = document.createElement("button");
                b.type = "button";
                b.textContent = label;
                b.onclick = () => friendMutation(action, message);
                li.append(b);
              };
              if (kind === "incoming")
                makeButton(
                  "Aceptar",
                  () => api.acceptFriend(entry.id),
                  "Invitación aceptada.",
                );
              makeButton(
                kind === "incoming"
                  ? "Rechazar"
                  : kind === "outgoing"
                    ? "Cancelar"
                    : "Quitar",
                () => api.removeFriend(entry.id),
                kind === "friends"
                  ? "Amistad retirada."
                  : "Invitación retirada.",
              );
            }
          }
          const form = screen.querySelector<HTMLFormElement>("#friend-invite")!;
          form.onsubmit = (e) => {
            e.preventDefault();
            const alias = validateAlias(
              screen.querySelector<HTMLInputElement>("#friend-alias")!.value,
            );
            if (!alias)
              return tell("Introduce un alias válido de 3 a 24 caracteres.");
            friendMutation(
              () => api.requestFriend(alias),
              "Invitación enviada.",
            );
          };
          function friendMutation(run: () => Promise<void>, message: string) {
            const buttons =
              screen.querySelectorAll<HTMLButtonElement>("button");
            buttons.forEach((b) => (b.disabled = true));
            tell("Un momento…");
            void task(
              run(),
              () => authenticated("friends", message, "#account-section"),
              (e) => {
                if (recoverSession(e)) return;
                buttons.forEach((b) => (b.disabled = false));
                error(e, "friend");
              },
            );
          }
        },
        failed,
      );
  }
  probe();
}
