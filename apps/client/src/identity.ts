import type { HeroId } from "../../../packages/sim/src/index";
export const IDS = [
  "roller",
  "boar",
  "scout",
  "smith",
  "tide",
  "spark",
] as const;
export type LaunchHero = (typeof IDS)[number];
export const FIGHTERS: Record<
  LaunchHero,
  { name: string; role: string; style: string; ink: string; motto: string }
> = {
  roller: {
    name: "Rodel",
    role: "Tanque",
    style: "Cuerpo a cuerpo",
    ink: "#dbab61",
    motto: "El primero en entrar. El último en caer.",
  },
  boar: {
    name: "Colmillo",
    role: "Luchador",
    style: "Cuerpo a cuerpo",
    ink: "#da846a",
    motto: "A corta distancia, la paciencia se acaba.",
  },
  scout: {
    name: "Zarza",
    role: "Tirador",
    style: "A distancia",
    ink: "#a7c477",
    motto: "Deja que te persigan. Era el plan.",
  },
  tide: {
    name: "Jonquera",
    role: "Apoyo",
    style: "A distancia",
    ink: "#8dc4c4",
    motto: "La marea siempre vuelve.",
  },
  spark: {
    name: "Candil",
    role: "Escaramuzador",
    style: "Cuerpo a cuerpo",
    ink: "#e9be6b",
    motto: "Una chispa es suficiente.",
  },
  smith: {
    name: "Fragua",
    role: "Artillero",
    style: "A distancia",
    ink: "#9dc6d2",
    motto: "Un buen golpe se prepara de antemano.",
  },
};
export const fighter = (id?: HeroId | string) =>
  FIGHTERS[id as LaunchHero] ?? {
    name: "Guardián",
    role: "Combatiente",
    style: "",
    ink: "#ccb98d",
    motto: "",
  };
export const portrait = (id: string) =>
  import.meta.env.BASE_URL + "art/" + id + ".webp";
export const escapeText = (s: unknown) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export const TEAM = ["Marea", "Brasa"];
