// The match itself: players, ball, goals, the clock, and the AI for both sides.
// Blue (left) is the player's team; red (right) is the computer. The player
// steers the blue outfield player nearest the ball; Q/Tab switches to another.
// A goal stops play for a short celebration, then the conceding team kicks off.
// The clock runs only while the ball is in play; at 0:00 the match is over.
import { BALL, CELEBRATION_SECONDS, FORMATION, GOALKEEPER, MATCH_SECONDS, PITCH, PLAYER, STEP, TEAMS } from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_OVER = 2;
export const EVENT_KICK = 4;
export const EVENT_SAVE = 8;

const TOP = PITCH.margin;
const BOTTOM = PITCH.height - PITCH.margin;
const LEFT = PITCH.margin;
const RIGHT = PITCH.width - PITCH.margin;
const GOAL_TOP = PITCH.height / 2 - PITCH.goalHalf;
const GOAL_BOTTOM = PITCH.height / 2 + PITCH.goalHalf;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Where a player stands at kick-off: their formation spot, mirrored for red. */
function formationSpot(index, team) {
  const spot = FORMATION[index];
  const fx = team === 'blue' ? spot.x : 1 - spot.x;
  return {
    x: LEFT + fx * (RIGHT - LEFT),
    y: TOP + spot.y * (BOTTOM - TOP),
  };
}

function makePlayer(team, index) {
  const spot = formationSpot(index, team);
  return {
    team,
    index,
    number: index + 1,
    keeper: FORMATION[index].keeper === true,
    homeX: spot.x,
    homeY: spot.y,
    x: spot.x,
    y: spot.y,
    vx: 0,
    vy: 0,
    kickCooldown: 0,
    hasBall: false,
    /** How far the keeper's dive guess is off the shot's line, in px. */
    diveError: 0,
    /** Whether the keeper is mid-dive, and the guess locked in when it began. */
    diving: false,
    diveLock: 0,
  };
}

export function createWorld(random) {
  const state = {
    players: [],
    ball: { x: PITCH.width / 2, y: PITCH.height / 2, vx: 0, vy: 0 },
    score: { blue: 0, red: 0 },
    clock: MATCH_SECONDS,
    phase: 'kickoff',
    goalTimer: 0,
    lastGoal: null,
    controlled: 3,
    kicks: { blue: 0, red: 0 },
    saves: { blue: 0, red: 0 },
    message: '',
  };
  for (let index = 0; index < 5; index += 1) {
    state.players.push(makePlayer('blue', index));
    state.players.push(makePlayer('red', index));
  }

  function resetPositions(kickoffTeam) {
    for (const player of state.players) {
      player.x = player.homeX;
      player.y = player.homeY;
      player.vx = 0;
      player.vy = 0;
      player.kickCooldown = 0;
      player.diving = false;
      player.diveLock = 0;
      // A fresh guess for the keeper's next dive, each kick-off.
      if (player.keeper) player.diveError = (random() - 0.5) * 64;
    }
    // The kick-off taker stands beside the ball, far enough out that the
    // other side's nearest player can contest it: a kick-off is a contest,
    // not a free run at goal.
    const taker = state.players.find((p) => p.team === kickoffTeam && p.index === 3);
    taker.x = PITCH.width / 2 + (kickoffTeam === 'blue' ? -70 : 70);
    taker.y = PITCH.height / 2;
    state.ball.x = PITCH.width / 2;
    state.ball.y = PITCH.height / 2;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.controlled = taker.team === 'blue' ? taker.index : nearestBlueToBall();
    state.phase = 'kickoff';
    state.goalTimer = 0;
  }

  function nearestBlueToBall() {
    let best = 3;
    let bestDist = Infinity;
    for (const player of state.players) {
      if (player.team !== 'blue' || player.keeper) continue;
      const d = dist(player.x, player.y, state.ball.x, state.ball.y);
      if (d < bestDist) {
        bestDist = d;
        best = player.index;
      }
    }
    return best;
  }

  function reset() {
    state.score.blue = 0;
    state.score.red = 0;
    state.clock = MATCH_SECONDS;
    state.lastGoal = null;
    state.kicks.blue = 0;
    state.kicks.red = 0;
    state.saves.blue = 0;
    state.saves.red = 0;
    state.message = '';
    resetPositions('blue');
    state.phase = 'play';
  }

  /** Steer a player toward a target point at up to `speed`. */
  function seek(player, tx, ty, speed, dt) {
    const dx = tx - player.x;
    const dy = ty - player.y;
    const d = Math.hypot(dx, dy);
    const want = d > 4 ? speed : 0;
    const ux = d > 0 ? dx / d : 0;
    const uy = d > 0 ? dy / d : 0;
    player.vx += (ux * want - player.vx) * Math.min(1, PLAYER.accel * dt / speed);
    player.vy += (uy * want - player.vy) * Math.min(1, PLAYER.accel * dt / speed);
  }

  /** Where an outfield player holds when not chasing: formation spot, pulled
   * toward the ball so the team shifts as a unit. */
  function supportSpot(player) {
    const pull = 0.3;
    return {
      x: player.homeX + (state.ball.x - player.homeX) * pull * 0.5,
      y: player.homeY + (state.ball.y - player.homeY) * pull,
    };
  }

  function keeperTarget(player) {
    const goalX = player.team === 'blue' ? LEFT : RIGHT;
    const sign = player.team === 'blue' ? 1 : -1;
    // The keeper shades toward the ball but never camps on its line: it holds
    // part-way to the middle, so a shot at the far post can beat it. It may
    // step a little outside the mouth to cut off a ball dribbled in along
    // the edge — a keeper glued to the posts can be walked around.
    const shade = 0.9;
    return {
      x: goalX + sign * 20,
      y: clamp(PITCH.height / 2 + (state.ball.y - PITCH.height / 2) * shade, GOAL_TOP - 45, GOAL_BOTTOM + 45),
    };
  }

  function runAi(player, dt, chaser) {
    const ball = state.ball;
    if (player.keeper) {
      const goalX = player.team === 'blue' ? LEFT : RIGHT;
      const sign = player.team === 'blue' ? 1 : -1;
      const near = dist(player.x, player.y, ball.x, ball.y) < 260;
      if (near) {
        // Close the ball down at full speed: a keeper who only shuffles on
        // its line gets walked around. A dive springs straight at the ball's
        // line with no wind-up. The keeper guesses the shot's line, and the
        // guess is locked in when the dive starts: it must not shrink as the
        // ball closes in, or the keeper would read every shot perfectly by
        // the time it arrives. A guess off by more than a body width lets
        // the shot through; a close one is smothered.
        if (!player.diving) {
          player.diving = true;
          player.diveLock = player.diveError;
        }
        const tx = goalX + sign * 26;
        const ty = clamp(ball.y + player.diveLock, GOAL_TOP - 45, GOAL_BOTTOM + 45);
        const dx = tx - player.x;
        const dy = ty - player.y;
        const d = Math.hypot(dx, dy) || 1;
        const speed = d > 6 ? GOALKEEPER.diveSpeed : 0;
        player.vx = (dx / d) * speed;
        player.vy = (dy / d) * speed;
      } else {
        player.diving = false;
        const target = keeperTarget(player);
        seek(player, target.x, target.y, PLAYER.walk * 0.8, dt);
      }
      return;
    }
    if (chaser) {
      // Chase a point just past the ball so the player runs onto it, not at it.
      // Sprint from far away, ease off up close so a tackle is a contest,
      // not a bulldoze.
      const past = 14;
      const dx = ball.x - player.x;
      const dy = ball.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      const speed = d > 240 ? PLAYER.sprint : PLAYER.walk * 1.15;
      seek(player, ball.x + (dx / d) * past, ball.y + (dy / d) * past, speed, dt);
      return;
    }
    const spot = supportSpot(player);
    seek(player, spot.x, spot.y, PLAYER.walk * 0.85, dt);
  }

  function pickChaser(team) {
    let best = null;
    let bestDist = Infinity;
    for (const player of state.players) {
      if (player.team !== team || player.keeper) continue;
      const d = dist(player.x, player.y, state.ball.x, state.ball.y);
      if (d < bestDist) {
        bestDist = d;
        best = player;
      }
    }
    return best;
  }

  function kickBall(player, tx, ty, power) {
    const ball = state.ball;
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const d = Math.hypot(dx, dy) || 1;
    ball.vx = (dx / d) * power;
    ball.vy = (dy / d) * power;
    player.kickCooldown = PLAYER.kickCooldown;
    state.kicks[player.team] += 1;
  }

  /** The computer shoots when its chaser has the ball near the blue goal. */
  function aiShoot(player) {
    const goalX = LEFT;
    const goalY = PITCH.height / 2 + (random() - 0.5) * PITCH.goalHalf * 1.6;
    kickBall(player, goalX, goalY, BALL.kick * (0.9 + random() * 0.25));
  }

  function stepBall(dt) {
    const ball = state.ball;
    const drag = Math.pow(BALL.drag, dt);
    ball.vx *= drag;
    ball.vy *= drag;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > BALL.maxSpeed) {
      ball.vx = (ball.vx / speed) * BALL.maxSpeed;
      ball.vy = (ball.vy / speed) * BALL.maxSpeed;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    // Top and bottom walls always bounce.
    if (ball.y < TOP + BALL.radius) { ball.y = TOP + BALL.radius; ball.vy = Math.abs(ball.vy) * 0.8; }
    if (ball.y > BOTTOM - BALL.radius) { ball.y = BOTTOM - BALL.radius; ball.vy = -Math.abs(ball.vy) * 0.8; }
    // Goal mouths: a ball inside the mouth crosses the line; outside it, the
    // wall (and the posts) bounce it back.
    if (ball.x < LEFT + BALL.radius) {
      if (ball.y > GOAL_TOP && ball.y < GOAL_BOTTOM) return 'red';
      ball.x = LEFT + BALL.radius;
      ball.vx = Math.abs(ball.vx) * 0.8;
    }
    if (ball.x > RIGHT - BALL.radius) {
      if (ball.y > GOAL_TOP && ball.y < GOAL_BOTTOM) return 'blue';
      ball.x = RIGHT - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * 0.8;
    }
    // A loose ball that comes to rest in a corner pocket is nudged back toward
    // the middle, so play can never stall there.
    const nearCornerX = ball.x < LEFT + 26 || ball.x > RIGHT - 26;
    const nearCornerY = ball.y < TOP + 26 || ball.y > BOTTOM - 26;
    if (nearCornerX && nearCornerY && Math.hypot(ball.vx, ball.vy) < 100) {
      ball.vx += (PITCH.width / 2 - ball.x) * 0.9 * dt;
      ball.vy += (PITCH.height / 2 - ball.y) * 0.9 * dt;
    }
    return null;
  }

  function stepPlayers(dt, control) {
    const blueChaser = pickChaser('blue');
    const redChaser = pickChaser('red');
    const controlledPlayer = state.players.find((p) => p.team === 'blue' && p.index === state.controlled);
    for (const player of state.players) {
      player.kickCooldown = Math.max(0, player.kickCooldown - dt);
      if (player === controlledPlayer) {
        const dir = control.dir;
        const len = Math.hypot(dir.x, dir.y) || 1;
        const speed = control.sprint ? PLAYER.sprint : PLAYER.walk;
        const wantX = len > 0 && (dir.x !== 0 || dir.y !== 0) ? (dir.x / len) * speed : 0;
        const wantY = len > 0 && (dir.x !== 0 || dir.y !== 0) ? (dir.y / len) * speed : 0;
        const blend = Math.min(1, PLAYER.accel * dt / speed);
        player.vx += (wantX - player.vx) * blend;
        player.vy += (wantY - player.vy) * blend;
        // A click sets a run target the player steers to when no key is held.
        if ((dir.x === 0 && dir.y === 0) && control.runTarget) {
          seek(player, control.runTarget.x, control.runTarget.y, speed, dt);
        }
      } else if (player.team === 'blue') {
        runAi(player, dt, player === blueChaser);
      } else {
        runAi(player, dt, player === redChaser);
      }
      player.x = clamp(player.x + player.vx * dt, LEFT + PLAYER.radius, RIGHT - PLAYER.radius);
      player.y = clamp(player.y + player.vy * dt, TOP + PLAYER.radius, BOTTOM - PLAYER.radius);
    }
    return { controlledPlayer, redChaser };
  }

  function stepContacts(dt, events) {
    const ball = state.ball;
    for (const player of state.players) {
      const dx = ball.x - player.x;
      const dy = ball.y - player.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER.radius + BALL.radius;
      if (d >= min || d === 0) continue;
      const nx = dx / d;
      const ny = dy / d;
      // Separate, but never out of the pitch: a ball squeezed between a player
      // and a wall stays in play, and the player gives way instead of the ball
      // being pinned in a corner by a wall that keeps snapping it back.
      let bx = player.x + nx * min;
      let by = player.y + ny * min;
      bx = clamp(bx, LEFT + BALL.radius, RIGHT - BALL.radius);
      by = clamp(by, TOP + BALL.radius, BOTTOM - BALL.radius);
      ball.x = bx;
      ball.y = by;
      const overlap = min - dist(bx, by, player.x, player.y);
      if (overlap > 0) {
        player.x = clamp(player.x - nx * overlap, LEFT + PLAYER.radius, RIGHT - PLAYER.radius);
        player.y = clamp(player.y - ny * overlap, TOP + PLAYER.radius, BOTTOM - PLAYER.radius);
      }
      const push = BALL.dribble + Math.hypot(player.vx, player.vy) * 0.55;
      let px = nx * push;
      let py = ny * push;
      if (ball.x <= LEFT + BALL.radius + 2 && px < 0) px = 0;
      if (ball.x >= RIGHT - BALL.radius - 2 && px > 0) px = 0;
      if (ball.y <= TOP + BALL.radius + 2 && py < 0) py = 0;
      if (ball.y >= BOTTOM - BALL.radius - 2 && py > 0) py = 0;
      if (Math.hypot(px, py) < 1) {
        // Pinned in a corner: launch the ball back toward the middle faster
        // than any player can run, so the pin breaks at once.
        const cx = PITCH.width / 2 - ball.x;
        const cy = PITCH.height / 2 - ball.y;
        const cl = Math.hypot(cx, cy) || 1;
        ball.vx = (cx / cl) * 520;
        ball.vy = (cy / cl) * 520;
      } else {
        ball.vx += px * dt;
        ball.vy += py * dt;
      }
      if (player.keeper) {
        // A keeper meeting a fast ball heading at its goal parries it away
        // into the field — a clearance, not a dribble — so the ball never
        // sticks to the keeper and gets snowploughed up the line.
        const speed = Math.hypot(ball.vx, ball.vy);
        const incoming = (player.team === 'blue' && ball.vx < 0) || (player.team === 'red' && ball.vx > 0);
        if (speed > 380 && incoming) {
          const away = player.team === 'blue' ? 1 : -1;
          ball.vx = away * (340 + random() * 120);
          ball.vy = (random() - 0.5) * 520;
          state.saves[player.team] += 1;
          events |= EVENT_SAVE;
          continue;
        }
      }
    }
    return events;
  }

  function goalScored(team) {
    state.score[team] += 1;
    const scorer = team === 'blue' ? 'Harbor Blues' : 'Ember Reds';
    state.lastGoal = { team, scorer, minute: Math.max(1, Math.ceil((MATCH_SECONDS - state.clock) / 12)) };
    state.message = `GOAL! ${scorer} score!`;
    state.phase = 'goal';
    state.goalTimer = CELEBRATION_SECONDS;
  }

  /**
   * Advance the match by `dt` seconds. `control` carries the player's input for
   * this step ({ dir, sprint, shoot, shootTarget, switchPlayer, autoSwitch }).
   * Returns event flags: EVENT_GOAL, EVENT_OVER, EVENT_KICK, EVENT_SAVE.
   */
  function step(dt, control) {
    let events = 0;
    if (state.phase === 'over') return events;
    if (state.phase === 'goal') {
      state.goalTimer -= dt;
      // The ball rests in the net while the crowd cheers; players jog back.
      for (const player of state.players) {
        const spot = supportSpot(player);
        seek(player, spot.x, spot.y, PLAYER.walk * 0.5, dt);
        player.x = clamp(player.x + player.vx * dt, LEFT + PLAYER.radius, RIGHT - PLAYER.radius);
        player.y = clamp(player.y + player.vy * dt, TOP + PLAYER.radius, BOTTOM - PLAYER.radius);
      }
      if (state.goalTimer <= 0) {
        resetPositions(state.lastGoal.team === 'blue' ? 'red' : 'blue');
        state.phase = 'play';
      }
      return events;
    }
    if (state.phase === 'kickoff') state.phase = 'play';
    state.clock -= dt;
    if (state.clock <= 0) {
      state.clock = 0;
      state.phase = 'over';
      const winner = state.score.blue === state.score.red ? null : state.score.blue > state.score.red ? 'blue' : 'red';
      state.message = winner === null ? 'Full time — a draw!' : `Full time — ${TEAMS[winner].name} win!`;
      return events | EVENT_OVER;
    }

    const { controlledPlayer, redChaser } = stepPlayers(dt, control);
    events = stepContacts(dt, events);

    // The player's shot: toward the click point, else straight at the goal.
    if (control.shoot && controlledPlayer.kickCooldown <= 0) {
      const ball = state.ball;
      if (dist(controlledPlayer.x, controlledPlayer.y, ball.x, ball.y) < PLAYER.reach + BALL.radius + 6) {
        const target = control.shootTarget ?? { x: RIGHT, y: PITCH.height / 2 + (ball.y - PITCH.height / 2) * 0.35 };
        kickBall(controlledPlayer, target.x, target.y, control.sprint ? BALL.sprintKick : BALL.kick);
        events |= EVENT_KICK;
      }
    }
    // The computer shoots when its chaser is close to the blue goal with the ball.
    if (redChaser && redChaser.kickCooldown <= 0) {
      const ball = state.ball;
      if (dist(redChaser.x, redChaser.y, ball.x, ball.y) < PLAYER.reach + BALL.radius + 6 && redChaser.x < LEFT + 260) {
        aiShoot(redChaser);
        events |= EVENT_KICK;
      }
    }
    // A blue teammate with the ball near the red goal takes the shot too.
    const blueChaser = pickChaser('blue');
    if (blueChaser && blueChaser !== controlledPlayer && blueChaser.kickCooldown <= 0) {
      const ball = state.ball;
      if (dist(blueChaser.x, blueChaser.y, ball.x, ball.y) < PLAYER.reach + BALL.radius + 6 && blueChaser.x > RIGHT - 260) {
        kickBall(blueChaser, RIGHT, PITCH.height / 2 + (random() - 0.5) * 120, BALL.kick);
        events |= EVENT_KICK;
      }
    }

    const scorer = stepBall(dt);
    if (scorer) {
      goalScored(scorer);
      return events | EVENT_GOAL;
    }

    // Control follows the ball: switch to the nearest blue outfield player when
    // the ball changes hands, or when the player asks for it.
    if (control.switchPlayer) {
      const candidates = state.players.filter((p) => p.team === 'blue' && !p.keeper && p.index !== state.controlled);
      candidates.sort((a, b) => dist(a.x, a.y, state.ball.x, state.ball.y) - dist(b.x, b.y, state.ball.x, state.ball.y));
      if (candidates.length > 0) state.controlled = candidates[0].index;
    } else if (control.autoSwitch) {
      const nearest = nearestBlueToBall();
      if (nearest !== state.controlled && dist(controlledPlayer.x, controlledPlayer.y, state.ball.x, state.ball.y) > 220) {
        state.controlled = nearest;
      }
    }
    return events;
  }

  return { state, reset, resetPositions, step, nearestBlueToBall };
}

export { STEP };
