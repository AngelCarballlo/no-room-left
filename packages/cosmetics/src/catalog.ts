export const KINDS = ["skin", "emote", "dance", "icon", "victory-effect"] as const;
export type CosmeticKind = (typeof KINDS)[number];
const HEROES = ["roller", "boar", "scout", "smith", "tide", "spark"] as const;
type Hero = (typeof HEROES)[number];

type Product = Readonly<{
  id: string;
  name: string;
  description: string;
  artKey: string;
  price: number;
}>;
export type Cosmetic = Product & Readonly<
  {kind: "skin"; hero: Hero} | {kind: Exclude<CosmeticKind, "skin">; hero?: never}
>;

export const PRICE_LIMITS = Object.freeze({ minPrice: 40, maxPrice: 300 });
const KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
export const skuKey = (v: unknown): v is string =>
  typeof v === "string" && v.length <= 64 && v.trim() === v && KEY.test(v);
const cleanText = (v: unknown, limit: number): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= limit &&
  v.trim() === v && !/[<>\u0000-\u001f\u007f]/u.test(v);
const own = Object.hasOwn;

export function plainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function validateCatalog(input: unknown): readonly Cosmetic[] {
  if (!Array.isArray(input) || input.length === 0 || input.length > 128) {
    throw new TypeError("Invalid catalog size");
  }
  const ids = new Set<string>(), assets = new Set<string>();
  const entries = Array.from(input, (r): Cosmetic => {
    if (!plainRecord(r)) throw new TypeError("Invalid catalog row");
    const isSkin = Object.getOwnPropertyDescriptor(r,"kind")?.value === "skin";
    const keys = ["id", "kind", "name", "description", "artKey", "price"];
    if (isSkin) keys.push("hero");
    if (Reflect.ownKeys(r).length !== keys.length || keys.some(k => {
      const descriptor = Object.getOwnPropertyDescriptor(r, k);
      return !descriptor?.enumerable || !own(descriptor,"value");
    }) ||
      !(KINDS as readonly unknown[]).includes(r.kind) ||
      !skuKey(r.id) || !skuKey(r.artKey) ||
      !cleanText(r.name, 52) || !cleanText(r.description, 120) ||
      typeof r.price !== "number" || !Number.isSafeInteger(r.price) ||
      r.price < PRICE_LIMITS.minPrice || r.price > PRICE_LIMITS.maxPrice ||
      (isSkin && !(HEROES as readonly unknown[]).includes(r.hero)) ||
      ids.has(r.id) || assets.has(r.artKey)) {
      throw new TypeError("Invalid or duplicate cosmetic");
    }
    ids.add(r.id); assets.add(r.artKey);
    return Object.freeze({ ...r }) as Cosmetic;
  });
  return Object.freeze(entries);
}

/** Asset keys are entitlements, never claims that an asset already ships. */
export const CATALOG = validateCatalog([
  { id: "rodel-guardamuelle", kind: "skin", hero: "roller", name: "Rodel Guardamuelle", description: "Metal azul y remaches color sal en la armadura.", artKey: "skin-rodel-guardamuelle", price: 240 },
  { id: "colmillo-bruma", kind: "skin", hero: "boar", name: "Colmillo de Bruma", description: "Cuero ceniza con costuras de color cobre.", artKey: "skin-colmillo-bruma", price: 240 },
  { id: "zarza-bajamar", kind: "skin", hero: "scout", name: "Zarza de Bajamar", description: "Verde mar y cuerda blanqueada por el sol.", artKey: "skin-zarza-bajamar", price: 240 },
  { id: "fragua-acero-viejo", kind: "skin", hero: "smith", name: "Fragua Acero Viejo", description: "Pátina gris y cinta color granate.", artKey: "skin-fragua-acero-viejo", price: 240 },
  { id: "jonquera-cobre-verde", kind: "skin", hero: "tide", name: "Jonquera Cobre Verde", description: "Broches verdosos sobre lino de marea.", artKey: "skin-jonquera-cobre-verde", price: 240 },
  { id: "candil-aceite-azul", kind: "skin", hero: "spark", name: "Candil Aceite Azul", description: "Esmalte oscuro y cordones color ámbar.", artKey: "skin-candil-aceite-azul", price: 240 },
  { id: "seal-saltwheel", kind: "icon", name: "Sello de la Rueda", description: "La rueda de las Salinas en tu perfil.", artKey: "icon-saltwheel", price: 40 },
  { id: "seal-campanero", kind: "icon", name: "Sello del Campanero", description: "El cangrejo de campana en tu perfil.", artKey: "icon-campanero", price: 50 },
  { id: "saludo-de-piloto", kind: "emote", name: "Saludo de Piloto", description: "Un saludo breve para el vestíbulo o la pantalla final.", artKey: "emote-piloto", price: 70 },
  { id: "paso-de-marea", kind: "dance", name: "Paso de Marea", description: "Tres pasos de marinero para tu celebración final.", artKey: "dance-marea", price: 110 },
  { id: "polvo-de-sal", kind: "victory-effect", name: "Polvo de Sal", description: "Cristales luminosos alrededor del retrato al acabar.", artKey: "effect-polvo-sal", price: 135 },
  { id: "oro-de-estuario", kind: "victory-effect", name: "Oro de Estuario", description: "Una estela dorada en el panel de victoria.", artKey: "effect-oro-estuario", price: 160 },
]);
const byId = new Map(CATALOG.map(item => [item.id, item]));
export const getCosmetic = (id: unknown): Cosmetic | undefined =>
  skuKey(id) ? byId.get(id) : undefined;
