// Paints the match on a canvas: the striped pitch, lines, goals, players,
// ball and the scoreboard, plus the title, pause, goal and full-time screens.
// The canvas is a fixed 1280x720 logical area scaled to the window.
import { FONT, PALETTE, PITCH, TEAMS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const W = PITCH.width;
const H = PITCH.height;
const LEFT = PITCH.margin;
const RIGHT = PITCH.width - PITCH.margin;
const TOP = PITCH.margin;
const BOTTOM = PITCH.height - PITCH.margin;

function clockText(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function fit() {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.width = Math.round(W * scale * window.devicePixelRatio);
    canvas.height = Math.round(H * scale * window.devicePixelRatio);
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  }
  fit();
  window.addEventListener('resize', fit);

  function pitch() {
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, W, H);
    const stripes = 10;
    const stripeW = (RIGHT - LEFT) / stripes;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? PALETTE.stripeA : PALETTE.stripeB;
      ctx.fillRect(LEFT + i * stripeW, TOP, stripeW + 1, BOTTOM - TOP);
    }
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 3;
    ctx.strokeRect(LEFT, TOP, RIGHT - LEFT, BOTTOM - TOP);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(W / 2, TOP);
    ctx.lineTo(W / 2, BOTTOM);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 70, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.line;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 5, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes and six-yard boxes, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? LEFT : RIGHT;
      const dir = side === 0 ? 1 : -1;
      ctx.strokeRect(Math.min(x0, x0 + dir * 150), H / 2 - 130, 150, 260);
      ctx.strokeRect(Math.min(x0, x0 + dir * 60), H / 2 - 70, 60, 140);
      ctx.beginPath();
      ctx.arc(x0 + dir * 105, H / 2, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Goals: white frames standing off the line, nets behind them.
    for (const side of [0, 1]) {
      const gx = side === 0 ? LEFT : RIGHT;
      const outward = side === 0 ? -1 : 1;
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(Math.min(gx, gx + outward * PITCH.goalDepth), H / 2 - PITCH.goalHalf, PITCH.goalDepth, PITCH.goalHalf * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(gx, H / 2 - PITCH.goalHalf);
      ctx.lineTo(gx + outward * PITCH.goalDepth, H / 2 - PITCH.goalHalf);
      ctx.lineTo(gx + outward * PITCH.goalDepth, H / 2 + PITCH.goalHalf);
      ctx.lineTo(gx, H / 2 + PITCH.goalHalf);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 5; i += 1) {
        ctx.beginPath();
        ctx.moveTo(gx + outward * (PITCH.goalDepth * i / 5), H / 2 - PITCH.goalHalf);
        ctx.lineTo(gx + outward * (PITCH.goalDepth * i / 5), H / 2 + PITCH.goalHalf);
        ctx.stroke();
      }
    }
  }

  function playerShape(player, controlled) {
    const team = TEAMS[player.team];
    const shirt = player.keeper ? team.keeper : team.shirt;
    // Shadow.
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(player.x + 3, player.y + 12, 15, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Ring under the player you control.
    if (controlled) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(player.x, player.y, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(player.x, player.y - 32);
      ctx.lineTo(player.x - 7, player.y - 42);
      ctx.lineTo(player.x + 7, player.y - 42);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = shirt;
    ctx.beginPath();
    ctx.arc(player.x, player.y, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = player.keeper ? '#12210f' : '#ffffff';
    ctx.font = `bold 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(player.number), player.x, player.y + 1);
  }

  function ballShape(ball) {
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(ball.x + 3, ball.y + 7, 10, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.ball;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(ball.x - 2, ball.y - 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  function scoreboard(state) {
    const bw = 520;
    const bx = (W - bw) / 2;
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.roundRect(bx, 6, bw, 52, 10);
    ctx.fill();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.font = `bold 24px ${FONT}`;
    ctx.fillStyle = TEAMS.blue.shirt;
    ctx.fillText('BLU', bx + 58, 32);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${state.score.blue}  –  ${state.score.red}`, bx + bw / 2 - 28, 32);
    ctx.fillStyle = TEAMS.red.shirt;
    ctx.fillText('RED', bx + bw - 118, 32);
    ctx.fillStyle = '#ffd94d';
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText(clockText(state.clock), bx + bw - 48, 32);
  }

  function hintBar() {
    ctx.fillStyle = 'rgba(10,20,14,0.72)';
    ctx.beginPath();
    ctx.roundRect(10, H - 34, 640, 24, 8);
    ctx.fill();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `14px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('WASD / arrows move · Space shoot · Click pitch to shoot there · Shift sprint · Q switch player · P pause', 20, H - 22);
  }

  function banner(text, sub) {
    ctx.fillStyle = 'rgba(8, 16, 10, 0.55)';
    ctx.fillRect(0, H / 2 - 90, W, 180);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.banner;
    ctx.font = `bold 64px ${FONT}`;
    ctx.fillText(text, W / 2, H / 2 - 28);
    if (sub) {
      ctx.fillStyle = PALETTE.text;
      ctx.font = `24px ${FONT}`;
      ctx.fillText(sub, W / 2, H / 2 + 34);
    }
  }

  function panel(title, lines, footer) {
    ctx.fillStyle = 'rgba(8, 16, 10, 0.62)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.roundRect(W / 2 - 330, H / 2 - 190, 660, 380, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.banner;
    ctx.font = `bold 52px ${FONT}`;
    ctx.fillText(title, W / 2, H / 2 - 130);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `21px ${FONT}`;
    lines.forEach((line, i) => {
      ctx.fillText(line, W / 2, H / 2 - 62 + i * 34);
    });
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `18px ${FONT}`;
    ctx.fillText(footer, W / 2, H / 2 + 140);
  }

  function draw(state, screen, best) {
    pitch();
    for (const player of state.players) {
      playerShape(player, screen === SCREEN_PLAY && player.team === 'blue' && player.index === state.controlled);
    }
    ballShape(state.ball);
    scoreboard(state);
    if (screen === SCREEN_PLAY) {
      hintBar();
      if (state.phase === 'goal') {
        banner('GOAL!', state.lastGoal ? `${state.lastGoal.scorer} — ${state.score.blue} : ${state.score.red}` : '');
      }
    } else if (screen === SCREEN_TITLE) {
      panel('HARBOR CUP', [
        'Harbor Blues vs Ember Reds — 5-a-side, 2-minute match.',
        'Steer the ringed player. Chase the ball, shoot with Space',
        'or click the pitch to shoot there. Most goals wins.',
        `Best winning margin: ${best} goal${best === 1 ? '' : 's'}`,
      ], 'Press Space or click to kick off');
    } else if (screen === SCREEN_PAUSED) {
      panel('PAUSED', ['Take a breather — the clock is stopped.'], 'Press P or Space to play on');
    } else if (screen === SCREEN_OVER) {
      const winner = state.score.blue === state.score.red ? 'A DRAW' : state.score.blue > state.score.red ? 'BLUES WIN!' : 'REDS WIN!';
      panel('FULL TIME', [
        `${TEAMS.blue.name} ${state.score.blue}  –  ${state.score.red} ${TEAMS.red.name}`,
        winner,
        `Shots: Blues ${state.kicks.blue} · Reds ${state.kicks.red}    Saves: Blues ${state.saves.blue} · Reds ${state.saves.red}`,
      ], 'Press Space to play again');
    }
  }

  return { draw, fit };
}
