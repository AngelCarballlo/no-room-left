import "./cosmetics.css";
import {
  accountApi,
  accountError,
  accountProblem,
  type Profile,
} from "./account-api";
import {
  assetKey,
  cosmeticMessage,
  createOrderKeys,
  type ShopItem,
  type ShopState,
} from "./cosmetic-api";

const orders = createOrderKeys();
type ShopApi = ReturnType<typeof accountApi>;
type Callbacks = {
  profile: Profile;
  api: ShopApi;
  guestPolicy: () => boolean | null;
  active: () => boolean;
  onExpired: (e: unknown) => boolean;
  onIcon: (state: ShopState) => void;
  notify: (message: string) => void;
};
const number = (n: number) => new Intl.NumberFormat("es-ES").format(n);
function elt<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  cls?: string,
) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
const button = (text: string, go: () => void, cls?: string) => {
  const b = elt("button", text, cls);
  b.type = "button";
  b.onclick = go;
  return b;
};
export function iconUrl(item: ShopItem | undefined) {
  const key = assetKey(item);
  return key
    ? import.meta.env.BASE_URL + "art/cosmetics/" + key + ".svg"
    : null;
}
export function equippedIcon(state: ShopState) {
  const id = state.equipped.icon;
  return id && state.inventory.includes(id)
    ? iconUrl(state.catalog.find((item) => item.id === id))
    : null;
}
function date(value: string) {
  const d = new Date(value);
  return Number.isFinite(d.getTime())
    ? new Intl.DateTimeFormat("es-ES", { dateStyle: "short" }).format(d)
    : "";
}

export async function showCosmetics(screen: HTMLElement, c: Callbacks) {
  let state: ShopState;
  let working = false;
  const live = () => screen.isConnected && c.active();
  const report = (message: string) => {
    if (live()) c.notify(message);
  };
  const fail = (e: unknown) => {
    if (live() && !c.onExpired(e))
      report(accountError(e, "load", c.guestPolicy()));
  };
  const refresh = async () => {
    try {
      state = await c.api.shop();
      if (live()) {
        c.onIcon(state);
        draw();
      }
    } catch (e) {
      if (!live() || c.onExpired(e)) return;
      screen.replaceChildren(
        elt("p", "No se pudo abrir la tienda.", "account-empty"),
        button("Reintentar", () => void refresh()),
      );
      fail(e);
    }
  };
  function draw() {
    if (!live()) return;
    const overview = elt("div", undefined, "cosmetic-overview");
    const lead = elt("div");
    lead.append(
      elt("h4", "Sellos de perfil"),
      elt(
        "p",
        "Solo decoración. Se consiguen Marcas en partidas válidas contra otros jugadores; no se compran con dinero.",
      ),
    );
    const wallet = elt("div", undefined, "cosmetic-wallet");
    wallet.append(
      elt("span", "TU SALDO"),
      elt("b", number(state.balance)),
      elt("span", "Marcas de Marea"),
    );
    overview.append(lead, wallet);
    const items = state.catalog.filter(
      (item) =>
        item.kind === "icon" &&
        (!!assetKey(item) || state.inventory.includes(item.id)),
    );
    const catalog = elt("div", undefined, "cosmetic-tiles");
    const details = elt("section", undefined, "cosmetic-confirm");
    details.hidden = true;
    details.setAttribute("aria-label", "Revisar operación");
    const records = elt("details", undefined, "cosmetic-ledger");
    records.append(elt("summary", "Movimientos recientes"));
    if (!state.ledger.length)
      records.append(elt("p", "Todavía no hay movimientos."));
    else {
      const list = elt("ul");
      for (const row of state.ledger) {
        const label =
          row.kind === "match-reward"
            ? "Recompensa de partida"
            : row.kind === "purchase"
              ? "Compra de sello"
              : row.coins < 0
                ? "Regalo enviado"
                : "Regalo recibido";
        const name = state.catalog.find((item) => item.id === row.sku)?.name;
        const li = elt("li");
        li.append(
          elt("span", label + (name ? " · " + name : "")),
          elt("time", date(row.createdAt)),
          elt(
            "b",
            row.coins === 0
              ? ""
              : (row.coins > 0 ? "+" : "") + number(row.coins),
          ),
        );
        list.append(li);
      }
      records.append(list);
    }
    screen.replaceChildren(overview, catalog, details, records);
    if (!items.length) {
      catalog.append(
        elt("p", "No hay sellos disponibles por ahora.", "account-empty"),
      );
      return;
    }
    for (const item of items) {
      const owned = state.inventory.includes(item.id),
        active = state.equipped.icon === item.id;
      const box = elt("article", undefined, "cosmetic-item");
      box.dataset.sku = item.id;
      const img = elt("img");
      img.alt = "";
      img.width = 54;
      img.height = 54;
      const url = iconUrl(item);
      const desc = elt("div");
      desc.append(
        elt("h5", item.name),
        elt("p", item.description),
        elt(
          "span",
          active
            ? "Equipado"
            : owned
              ? "En tu inventario"
              : number(item.price) + " Marcas",
        ),
      );
      const actions = elt("div", undefined, "cosmetic-actions");
      const blocked = elt("small", "Arte no disponible.");
      blocked.hidden = !!url;
      if (owned) {
        actions.append(
          button(
            active ? "Desequipar" : "Equipar",
            () => void equip(active ? null : item.id),
          ),
        );
      } else if (!owned) {
        actions.append(button("Comprar", () => confirm(item, "")));
      }
      if (url) actions.append(button("Regalar", () => void gift(item)));
      if (!url) actions.hidden = true;
      else {
        actions.hidden = true;
        img.onload = () => {
          actions.hidden = false;
        };
        img.onerror = () => {
          actions.hidden = true;
          blocked.hidden = false;
          img.hidden = true;
        };
        img.src = url;
      }
      const first = elt("div", undefined, "cosmetic-art");
      if (url) first.append(img);
      first.append(desc, blocked);
      box.append(first, actions);
      catalog.append(box);
    }
    async function equip(sku: string | null) {
      if (working) return;
      working = true;
      for (const b of screen.querySelectorAll("button")) b.disabled = true;
      try {
        await c.api.equipCosmetic("icon", sku);
        report(sku ? "Sello equipado en tu perfil." : "Sello desequipado.");
        await refresh();
      } catch (e) {
        if (live() && !c.onExpired(e))
          report(accountError(e, "load", c.guestPolicy()));
      } finally {
        working = false;
        if (live())
          for (const b of screen.querySelectorAll("button")) b.disabled = false;
      }
    }
    function review(kind: "gift" | "purchase") {
      details.hidden = false;
      details.replaceChildren(
        elt("h5", kind === "gift" ? "Preparar regalo" : "Revisar compra"),
      );
      details.scrollIntoView({ block: "nearest" });
      return details;
    }
    async function gift(item: ShopItem) {
      if (working) return;
      const panel = review("gift");
      panel.append(elt("p", "Buscando amistades aceptadas…"));
      const requestView = panel.firstElementChild;
      try {
        const { friends } = await c.api.friends();
        if (!live() || requestView !== panel.firstElementChild || panel.hidden)
          return;
        if (!friends.length) {
          panel.append(
            elt("p", "No tienes amistades aceptadas a las que regalar."),
            button("Cancelar", () => (panel.hidden = true)),
          );
          panel.children[1]?.remove();
          return;
        }
        const label = elt("label", "Elige la amistad");
        const picker = elt("select");
        picker.id = "cosmetic-friend";
        label.htmlFor = picker.id;
        picker.append(new Option("Selecciona un alias", ""));
        for (const f of friends) picker.append(new Option(f.alias, f.id));
        const next = button("Revisar regalo", () => {
          const friend = friends.find((f) => f.id === picker.value);
          if (friend) confirm(item, friend.alias, friend.id);
        });
        next.disabled = true;
        picker.onchange = () => (next.disabled = !picker.value);
        panel.replaceChildren(
          elt("h5", "Preparar regalo"),
          label,
          picker,
          next,
          button("Cancelar", () => (panel.hidden = true)),
        );
        picker.focus();
      } catch (e) {
        if (live() && requestView === panel.firstElementChild) {
          panel.hidden = true;
          fail(e);
        }
      }
    }
    function confirm(item: ShopItem, friend: string, to?: string) {
      if (working) return;
      const panel = review(to ? "gift" : "purchase");
      const description = elt(
        "p",
        item.name +
          (friend ? " para " + friend : "") +
          " · " +
          number(item.price) +
          " Marcas. Saldo actual: " +
          number(state.balance) +
          ".",
        "cosmetic-review",
      );
      const confirm = button(
        to ? "Confirmar regalo" : "Confirmar compra",
        () => void order(item, to, confirm),
        "primary",
      );
      confirm.disabled = state.balance < item.price;
      panel.append(description);
      if (confirm.disabled)
        panel.append(elt("p", "No tienes suficientes Marcas de Marea."));
      panel.append(
        confirm,
        button("Cancelar", () => (panel.hidden = true)),
      );
      description.tabIndex = -1;
      description.focus();
    }
    async function order(
      item: ShopItem,
      to: string | undefined,
      confirm: HTMLButtonElement,
    ) {
      if (working || confirm.disabled) return;
      working = true;
      confirm.disabled = true;
      try {
        const key = orders.for(c.profile.id, item.id, to);
        await c.api.buyCosmetic(item.id, key, c.profile.id, to);
        orders.finish(c.profile.id, item.id, to);
        report(to ? "Regalo enviado." : "Sello añadido a tu inventario.");
        await refresh();
      } catch (e) {
        const failure = accountProblem(e);
        if (failure.status < 500 && failure.status !== 429)
          orders.finish(c.profile.id, item.id, to);
        if (live() && !c.onExpired(e))
          report(cosmeticMessage(failure.code, failure.status));
      } finally {
        working = false;
        if (confirm.isConnected) confirm.disabled = false;
      }
    }
  }
  await refresh();
}
