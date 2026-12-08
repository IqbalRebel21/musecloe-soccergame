// EMBER CUP — tuning numbers, pitch geometry, teams and palette in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match lasts two real minutes; the clock counts up to it. */
export const MATCH_SECONDS = 120;

/** Logical canvas size. */
export const VIEW = { width: 1280, height: 720 };

/** The pitch rectangle, inside the crowd stands. */
export const PITCH = { left: 100, top: 100, right: 1180, bottom: 640 };
export const PITCH_CX = (PITCH.left + PITCH.right) / 2; // 640
export const PITCH_CY = (PITCH.top + PITCH.bottom) / 2; // 370

/** Goal mouth: centred on the pitch's middle line. */
export const GOAL = { halfHeight: 64, depth: 26 };
export const GOAL_TOP = PITCH_CY - GOAL.halfHeight; // 306
export const GOAL_BOTTOM = PITCH_CY + GOAL.halfHeight; // 434

/** Penalty box / goal area, measured in from each goal line. */
export const BOX = { depth: 112, halfHeight: 130 };
export const SIX_YARD = { depth: 48, halfHeight: 76 };
export const PENALTY_SPOT = 150;
export const CENTRE_CIRCLE = 82;

/** How far a shot must travel before it counts as a real attempt (for the crowd). */
export const SHOOT_RANGE = 300;

export const PLAYER = {
  radius: 16,
  /** Base running speed, px/s. */
  speed: 172,
  /** Sprint multiplier on top of base speed. */
  sprintMult: 1.38,
  /** Goalkeeper base speed. */
  keeperSpeed: 188,
  /** How fast velocity chases its target (per second). */
  accel: 11,
  /** Stamina: 0..100. Sprint drains, rest restores. */
  staminaMax: 100,
  sprintDrain: 26,
  staminaRegen: 15,
  /** Below this stamina a player runs tired. */
  tiredBelow: 26,
  tiredMult: 0.78,
};

export const BALL = {
  radius: 8.5,
  /** Rolling friction: velocity decays by this factor per second. */
  friction: 1.15,
  /** Air drag while the ball is up. */
  airDrag: 0.35,
  gravity: 950,
  /** A pass travels this fast; a shot adds power on top. */
  passSpeed: 540,
  shotBase: 580,
  shotPower: 300,
  /** Ball height a full-power shot reaches. */
  shotRise: 150,
  /** A free ball slower than this can be trapped on first touch. */
  trapSpeed: 640,
  /** How close a player must be to collect a slow free ball. */
  collectRadius: 20,
  /** A tackle pokes the ball loose when a defender gets this close. */
  tackleRadius: 24,
  tackleCooldown: 0.65,
  /** Chance a close defender wins the ball on a tackle tick. */
  tackleChance: 0.6,
};

/** Set pieces and celebrations, in seconds. */
export const TIMING = {
  goalBanner: 2.4,
  kickoffFreeze: 0.9,
  setPieceWait: 1.25,
  whistleBlow: 1.6,
};

/** One team: name, kit colours, players (goalkeeper first, then outfield). */
export const TEAMS = [
  {
    name: 'EMBER FC',
    short: 'EMB',
    shirt: '#e5484d',
    shirtDark: '#a92e33',
    shorts: '#f5f0e6',
    socks: '#e5484d',
    keeperShirt: '#f2c94c',
    strength: 1.0,
    players: [
      { name: 'Slamet', role: 'GK' },
      { name: 'Raka', role: 'DF' },
      { name: 'Bimo', role: 'DF' },
      { name: 'Dimas', role: 'MF' },
      { name: 'Fajar', role: 'FW' },
    ],
    // Home spots when attacking the right-hand goal (x grows toward it).
    home: [
      [132, 370],
      [332, 252],
      [332, 488],
      [562, 370],
      [786, 370],
    ],
  },
  {
    name: 'AZURE ROVERS',
    short: 'AZU',
    shirt: '#2f6fed',
    shirtDark: '#1d4cb0',
    shorts: '#ffffff',
    socks: '#2f6fed',
    keeperShirt: '#37c978',
    strength: 1.0,
    players: [
      { name: 'Finn', role: 'GK' },
      { name: 'Liam', role: 'DF' },
      { name: 'Milo', role: 'DF' },
      { name: 'Noah', role: 'MF' },
      { name: 'Owen', role: 'FW' },
    ],
    home: [
      [1148, 370],
      [948, 252],
      [948, 488],
      [718, 370],
      [494, 370],
    ],
  },
  {
    name: 'CORAL STRIKERS',
    short: 'COR',
    shirt: '#ff6b4a',
    shirtDark: '#c7432a',
    shorts: '#ffffff',
    socks: '#ff6b4a',
    keeperShirt: '#8a5cf6',
    strength: 1.06,
    players: [
      { name: 'Rian', role: 'GK' },
      { name: 'Arka', role: 'DF' },
      { name: 'Sena', role: 'DF' },
      { name: 'Gilang', role: 'MF' },
      { name: 'Bara', role: 'FW' },
    ],
    home: [
      [1148, 370],
      [948, 252],
      [948, 488],
      [718, 370],
      [494, 370],
    ],
  },
  {
    name: 'JADE UNITED',
    short: 'JAD',
    shirt: '#17a398',
    shirtDark: '#0e6b64',
    shorts: '#ffffff',
    socks: '#17a398',
    keeperShirt: '#ffb020',
    strength: 1.12,
    players: [
      { name: 'Kenji', role: 'GK' },
      { name: 'Hugo', role: 'DF' },
      { name: 'Theo', role: 'DF' },
      { name: 'Rafa', role: 'MF' },
      { name: 'Leo', role: 'FW' },
    ],
    home: [
      [1148, 370],
      [948, 252],
      [948, 488],
      [718, 370],
      [494, 370],
    ],
  },
];

/** The cup: three knock-out ties, each harder, each in its own stadium. */
export const CUP_TIES = [
  { label: 'QUARTER-FINAL', short: 'QF', round: 'QF', opponent: 1, theme: 0 },
  { label: 'SEMI-FINAL', short: 'SF', round: 'SF', opponent: 2, theme: 1 },
  { label: 'THE FINAL', short: 'F', round: 'F', opponent: 3, theme: 2 },
];

/** One stadium per cup round: sunset, floodlights, then the gold cup final. */
export const THEMES = [
  {
    name: 'Sunset',
    grassA: '#3d9e4d', grassB: '#379147',
    stand: '#1a2233', standEdge: '#232f47',
    accent: '#f2c94c', crowd: 1.0,
  },
  {
    name: 'Floodlights',
    grassA: '#2f8f43', grassB: '#2a833d',
    stand: '#0e1420', standEdge: '#1c2942',
    accent: '#8fd0ff', crowd: 1.15,
  },
  {
    name: 'Cup Final',
    grassA: '#43a854', grassB: '#3d9e4d',
    stand: '#241a2e', standEdge: '#3a2a4a',
    accent: '#f2c94c', crowd: 1.3,
  },
];

export const PALETTE = {
  backdrop: '#101623',
  stand: '#1a2233',
  standEdge: '#232f47',
  grassA: '#3d9e4d',
  grassB: '#379147',
  line: 'rgba(255,255,255,0.92)',
  lineSoft: 'rgba(255,255,255,0.55)',
  net: 'rgba(255,255,255,0.85)',
  hud: '#101623',
  hudEdge: '#2a3648',
  text: '#f4f1e8',
  muted: '#9aa7ba',
  accent: '#f2c94c',
  danger: '#ff6b5e',
  ball: '#ffffff',
  shadow: 'rgba(0,0,0,0.35)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'ember-cup.best';

/** Crowd dots are laid out once from this seed, so every render agrees. */
export const CROWD_SEED = 20261207;
