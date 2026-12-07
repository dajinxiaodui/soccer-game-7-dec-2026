// Harbor Cup — tuning numbers and colours in one place. The pitch is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below
// depends on the screen size. A match is 5-a-side: one keeper and four outfield
// players per team, on a 120-second clock.

export const PITCH = { width: 1280, height: 720, margin: 40, goalDepth: 26, goalHalf: 95 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match, in seconds of play. */
export const MATCH_SECONDS = 120;

/** Seconds the GOAL! banner holds play after a goal, before the next kick-off. */
export const CELEBRATION_SECONDS = 2.5;

export const PLAYER = {
  radius: 15,
  walk: 300,
  sprint: 420,
  accel: 2600,
  /** Seconds a player must wait between kicks. */
  kickCooldown: 0.6,
  /** How close the ball must be to be dribbled or kicked. */
  reach: 26,
};

export const BALL = {
  radius: 9,
  /** Velocity kept each second (friction). */
  drag: 0.55,
  /** How hard a dribble nudge pushes the ball. */
  dribble: 90,
  /** Kick speed: a tap shoots toward the goal, a sprint-kick is harder. */
  kick: 620,
  sprintKick: 780,
  /** A loose ball rolls no faster than this after a bounce. */
  maxSpeed: 1100,
};

export const GOALKEEPER = {
  /** How far from the goal line the keeper may step out. */
  roam: 34,
  /** Extra speed when the ball is close and the keeper dives for it. */
  diveSpeed: 520,
  diveRange: 240,
};

export const TEAMS = {
  blue: { name: 'Harbor Blues', short: 'BLU', shirt: '#2f7fe0', shorts: '#ffffff', trim: '#bcd6ff', keeper: '#f2c94c' },
  red: { name: 'Ember Reds', short: 'RED', shirt: '#e05252', shorts: '#1d2733', trim: '#ffc4c4', keeper: '#37c978' },
};

/** Home (left, blue) and away (right, red) formations: keeper + 4 outfield, as
 * fractions of the pitch. Outfield players attack to the right for blue. */
export const FORMATION = [
  { x: 0.06, y: 0.5, keeper: true },
  { x: 0.28, y: 0.22 },
  { x: 0.28, y: 0.78 },
  { x: 0.45, y: 0.35 },
  { x: 0.45, y: 0.65 },
];

export const PALETTE = {
  backdrop: '#0d1a12',
  stripeA: '#2f9e4f',
  stripeB: '#2a8f47',
  line: 'rgba(255,255,255,0.85)',
  panel: 'rgba(10, 20, 14, 0.88)',
  text: '#f4f7f2',
  muted: '#b9c8ba',
  ball: '#ffffff',
  shadow: 'rgba(0,0,0,0.35)',
  banner: '#ffd94d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result (biggest winning margin) is kept between visits. */
export const BEST_KEY = 'harbor-cup.best';
