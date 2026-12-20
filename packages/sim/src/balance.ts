export type HeroId = "roller" | "boar" | "scout" | "smith" | "tide" | "spark";
export type Slot = "Q" | "W" | "E" | "R";
export const HZ = 20;
const skill = (
  name: string,
  cost: number,
  seconds: number,
  range: number,
  damage: number,
) => ({ name, cost, cd: seconds * HZ, range, damage });
export const HEROES = {
  roller: {
    name: "Rodel",
    maxHp: 760,
    maxMana: 250,
    speed: 5.8,
    range: 2.4,
    attack: 42,
    period: 20,
    skills: {
      Q: skill("Bolazo", 28, 8, 13, 64),
      W: skill("Amortiguador", 32, 12, 0, 0),
      E: skill("Rebote brutal", 34, 11, 7, 56),
      R: skill("Bola de demolición", 64, 36, 16, 112),
    },
  },
  boar: {
    name: "Colmillo",
    maxHp: 690,
    maxMana: 250,
    speed: 6,
    range: 2.7,
    attack: 47,
    period: 19,
    skills: {
      Q: skill("Colmillazo", 25, 6, 4.2, 46),
      W: skill("Banquete", 22, 10, 0, 0),
      E: skill("Agarre porcino", 35, 12, 3.8, 60),
      R: skill("Devoración", 62, 38, 3, 118),
    },
  },
  scout: {
    name: "Zarza",
    maxHp: 460,
    maxMana: 265,
    speed: 7.1,
    range: 9,
    attack: 34,
    period: 15,
    skills: {
      Q: skill("Dardo venenoso", 24, 6, 15, 51),
      W: skill("Liana", 30, 10, 8, 0),
      E: skill("Fruta explosiva", 36, 10, 13, 48),
      R: skill("Festival selvático", 68, 35, 16, 32),
    },
  },
  smith: {
    name: "Fragua",
    maxHp: 510,
    maxMana: 310,
    speed: 5.4,
    range: 8,
    attack: 34,
    period: 20,
    skills: {
      Q: skill("Metralla", 25, 5, 16, 65),
      W: skill("Yunque orbital", 28, 12, 14, 66),
      E: skill("Forja terrestre", 38, 12, 13, 22),
      R: skill("Juicio del herrero", 72, 38, 17, 150),
    },
  },
  tide: {
    name: "Jonquera",
    maxHp: 565,
    maxMana: 310,
    speed: 5.7,
    range: 7.8,
    attack: 30,
    period: 20,
    skills: {
      Q: skill("Campana salina", 25, 6, 13, 48),
      W: skill("Agua dulce", 38, 12, 7, 82),
      E: skill("Juncal", 32, 11, 11, 18),
      R: skill("Pleamar", 66, 36, 12, 78),
    },
  },
  spark: {
    name: "Candil",
    maxHp: 495,
    maxMana: 260,
    speed: 6.7,
    range: 3,
    attack: 40,
    period: 17,
    skills: {
      Q: skill("Mecha viva", 24, 6, 11, 52),
      W: skill("Paso de brasa", 30, 10, 5, 0),
      E: skill("Ascua errante", 32, 10, 10, 57),
      R: skill("Farol de vigilia", 66, 34, 11, 85),
    },
  },
} as const;
export const ITEMS = {
  blade: { name: "Filo de cobre", cost: 120 },
  ward: { name: "Coraza de junco", cost: 140 },
  tonic: { name: "Tónico de savia", cost: 65 },
} as const;
export type Item = keyof typeof ITEMS;
