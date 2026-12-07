// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the real
// rules forward from a fresh match for a fixed number of steps, steered by a
// simple autopilot (chase the ball, dribble upfield, shoot when close to the
// goal), so the frame is what a short game really looks like and the same seed
// always gives the same frame. The goal scene sets up a shot on goal and lets
// it go in; the end scene plays a whole match through to full time; the play
// scene stops on a moment of open play, never mid-celebration.
import { PITCH, STEP } from './config.js';
import { EVENT_GOAL, EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const PLAY_MIN_SECONDS = 25;
const PLAY_MAX_SECONDS = 60;
const MATCH_LIMIT_SECONDS = 150;
const SAMPLE = STEP;

/** Steer the controlled player at the ball; dribble upfield with it, shoot
 * only once close to the goal. */
function autopilot(state, world) {
  const controlled = state.players.find((p) => p.team === 'blue' && p.index === state.controlled);
  const ball = state.ball;
  const dx = ball.x - controlled.x;
  const dy = ball.y - controlled.y;
  const d = Math.hypot(dx, dy) || 1;
  const inRange = d < 40;
  const nearGoal = controlled.x > PITCH.width - PITCH.margin - 260;
  if (inRange && !nearGoal) {
    // Dribble: run at the goal, steering firmly toward the middle when near
    // a touchline so the ball is never carried into a corner.
    const steer = Math.max(-1, Math.min(1, (PITCH.height / 2 - controlled.y) / 150));
    const len = Math.hypot(1, steer) || 1;
    return {
      dir: { x: 1 / len, y: steer / len },
      sprint: true,
      shoot: false,
      shootTarget: null,
      switchPlayer: false,
      autoSwitch: true,
      runTarget: null,
    };
  }
  return {
    dir: inRange ? { x: 0, y: 0 } : { x: dx / d, y: dy / d },
    sprint: d > 160,
    shoot: inRange && nearGoal,
    shootTarget: { x: PITCH.width - PITCH.margin, y: PITCH.height / 2 + (dy > 0 ? -75 : 75) },
    switchPlayer: false,
    autoSwitch: true,
    runTarget: null,
  };
}

const IDLE = {
  dir: { x: 0, y: 0 }, sprint: false, shoot: false, shootTarget: null,
  switchPlayer: false, autoSwitch: false, runTarget: null,
};

/**
 * Set `world` to the named scene (start, play, goal or end; any other name is
 * start) and return the screen to draw over it and the best margin to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'goal' && name !== 'end') {
    // The title screen idles over the kick-off formation: nothing has moved yet.
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'goal') {
    // A tap-in: the ball sits a stride from the red goal, a Blue runs onto it.
    const ball = world.state.ball;
    ball.x = PITCH.width - PITCH.margin - 100;
    ball.y = PITCH.height / 2 + 20;
    ball.vx = 0;
    ball.vy = 0;
    const shooter = world.state.players.find((p) => p.team === 'blue' && p.index === 3);
    shooter.x = ball.x - 34;
    shooter.y = ball.y;
    world.state.controlled = 3;
    let events = 0;
    for (let i = 0; i < Math.round(6 / SAMPLE); i += 1) {
      events = world.step(SAMPLE, autopilot(world.state, world));
      if (events & EVENT_GOAL) break;
    }
    // A few frames into the celebration so the GOAL! banner is up.
    for (let i = 0; i < 30; i += 1) {
      world.step(SAMPLE, IDLE);
      if (world.state.phase !== 'goal') break;
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'end') {
    // Play the whole match through: keep stepping past goals until the clock ends.
    for (let i = 0; i < Math.round(MATCH_LIMIT_SECONDS / SAMPLE); i += 1) {
      const events = world.step(SAMPLE, autopilot(world.state, world));
      if (events & EVENT_OVER) break;
    }
    const margin = Math.abs(world.state.score.blue - world.state.score.red);
    return { screen: SCREEN_OVER, best: margin };
  }
  // Play: stop on a moment of open play — at least 15 seconds in, the ball in
  // the middle third, no celebration running.
  let elapsed = 0;
  for (let i = 0; i < Math.round(PLAY_MAX_SECONDS / SAMPLE); i += 1) {
    world.step(SAMPLE, autopilot(world.state, world));
    elapsed += SAMPLE;
    const ball = world.state.ball;
    if (elapsed > PLAY_MIN_SECONDS && world.state.phase === 'play' && ball.x > 400 && ball.x < 880) break;
  }
  return { screen: SCREEN_PLAY, best: 0 };
}
