// EMBER CUP — everything the eye sees, drawn on one canvas from the world state.
// The pitch sits below a slim scoreboard bar, the stands around it are full of
// crowd dots, and no panel ever covers the play: the title and full-time cards
// are compact and leave the pitch visible around them.
//
// Layout (logical 1280x720): scoreboard bar y 0..54; stands fill the frame
// around the pitch (x 100..1180, y 100..640); HUD boxes live on the stands,
// never on the grass.

import {
  BALL, BOX, CENTRE_CIRCLE, CROWD_SEED, FONT, GOAL, GOAL_BOTTOM, GOAL_TOP, PALETTE,
  PENALTY_SPOT, PITCH, PITCH_CX, PITCH_CY, PLAYER, SIX_YARD, TEAMS, VIEW,
} from './config.js';
import { clamp } from './random.js';
import { createRandom } from './random.js';
import { clockText, resultText } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const CROWD_COLOURS = ['#e8dcc8', '#d94f4f', '#4f7fd9', '#f2c94c', '#7ec8e3', '#c9a0dc', '#8fd07a', '#f0f0f0'];
const BOARD_ADS = [
  'EMBER COLA', 'MANAS ENERGY', 'GOAL!', 'SUNSET SPORTS', 'KICK & CO',
  'EMBER CUP', 'TOP BIN TEA', 'AZURE AIR', 'STRIKER SOCKS', '90 MINUTES',
];

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW.width;
  canvas.height = VIEW.height;

  // Crowd dots, laid out once from a fixed seed so every render agrees.
  const crowd = [];
  const rng = createRandom(CROWD_SEED);
  function fillBand(x0, y0, x1, y1, step) {
    for (let y = y0; y < y1; y += step) {
      for (let x = x0; x < x1; x += step) {
        if (rng.next() < 0.18) continue; // aisles and empty seats
        crowd.push({
          x: x + rng.range(-3, 3),
          y: y + rng.range(-3, 3),
          r: 2.4 + rng.next() * 1.6,
          color: CROWD_COLOURS[Math.floor(rng.next() * CROWD_COLOURS.length)],
          phase: rng.next() * Math.PI * 2,
        });
      }
    }
  }
  fillBand(8, 60, 94, 640, 11);
  fillBand(1186, 60, 1272, 640, 11);
  fillBand(100, 60, 1180, 94, 11);
  fillBand(100, 646, 1180, 714, 11);

  function drawStands(t, excitement) {
    ctx.fillStyle = PALETTE.stand;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    // Stand shading: darker at the edges.
    ctx.fillStyle = PALETTE.standEdge;
    ctx.fillRect(0, 54, VIEW.width, 4);
    for (const dot of crowd) {
      const bounce = Math.abs(Math.sin(t * 3.2 + dot.phase)) * excitement * 6;
      ctx.fillStyle = dot.color;
      ctx.beginPath();
      ctx.arc(dot.x, dot.y - bounce, dot.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBoards() {
    ctx.save();
    ctx.font = 'bold 12px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 10; i += 1) {
      const x = PITCH.left + 8 + i * 108;
      const top = i % 2 === 0;
      const y = top ? 78 : 646;
      ctx.fillStyle = i % 2 === 0 ? '#f5f0e6' : '#20293a';
      ctx.fillRect(x, y, 100, 16);
      ctx.fillStyle = i % 2 === 0 ? '#20293a' : '#f5f0e6';
      ctx.fillText(BOARD_ADS[i], x + 50, y + 8.5);
    }
    ctx.restore();
  }

  function drawPitch() {
    const { left, top, right, bottom } = PITCH;
    // Mowed stripes.
    const stripeW = (right - left) / 12;
    for (let i = 0; i < 12; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      ctx.fillRect(left + i * stripeW, top, stripeW + 1, bottom - top);
    }
    ctx.strokeStyle = PALETTE.line;
    ctx.fillStyle = PALETTE.line;
    ctx.lineWidth = 2.5;
    // Boundary.
    ctx.strokeRect(left, top, right - left, bottom - top);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(PITCH_CX, top);
    ctx.lineTo(PITCH_CX, bottom);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PITCH_CX, PITCH_CY, CENTRE_CIRCLE, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PITCH_CX, PITCH_CY, 4, 0, Math.PI * 2);
    ctx.fill();
    // Boxes, six-yard areas, spots and arcs, both ends.
    for (const s of [1, -1]) {
      const gx = s === 1 ? left : right;
      const dir = s;
      ctx.strokeRect(
        s === 1 ? left : right - BOX.depth,
        PITCH_CY - BOX.halfHeight, BOX.depth, BOX.halfHeight * 2,
      );
      ctx.strokeRect(
        s === 1 ? left : right - SIX_YARD.depth,
        PITCH_CY - SIX_YARD.halfHeight, SIX_YARD.depth, SIX_YARD.halfHeight * 2,
      );
      const sx = s === 1 ? left + PENALTY_SPOT : right - PENALTY_SPOT;
      ctx.beginPath();
      ctx.arc(sx, PITCH_CY, 3.5, 0, Math.PI * 2);
      ctx.fill();
      // Penalty arc, clipped to outside the box.
      ctx.beginPath();
      ctx.arc(sx, PITCH_CY, 62, s === 1 ? -Math.PI / 3.2 : Math.PI - Math.PI / 3.2, s === 1 ? Math.PI / 3.2 : Math.PI + Math.PI / 3.2);
      ctx.stroke();
      void dir;
      // Corner arcs: only the quarter inside the pitch.
      const corners = [
        { cx: left, cy: top, a0: 0, a1: Math.PI / 2 },
        { cx: right, cy: top, a0: Math.PI / 2, a1: Math.PI },
        { cx: left, cy: bottom, a0: -Math.PI / 2, a1: 0 },
        { cx: right, cy: bottom, a0: Math.PI, a1: Math.PI * 1.5 },
      ];
      for (const c of corners) {
        ctx.beginPath();
        ctx.arc(c.cx, c.cy, 12, c.a0, c.a1);
        ctx.stroke();
      }
    }
  }

  function drawGoals() {
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#f5f0e6';
    for (const s of [0, 1]) {
      const gx = s === 0 ? PITCH.left : PITCH.right;
      const ox = s === 0 ? -GOAL.depth : GOAL.depth;
      // Net: translucent panel with a mesh.
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(Math.min(gx, gx + ox), GOAL_TOP, GOAL.depth, GOAL_BOTTOM - GOAL_TOP);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1;
      for (let y = GOAL_TOP + 10; y < GOAL_BOTTOM; y += 12) {
        ctx.beginPath();
        ctx.moveTo(Math.min(gx, gx + ox), y);
        ctx.lineTo(Math.max(gx, gx + ox), y);
        ctx.stroke();
      }
      for (let x = Math.min(gx, gx + ox) + 8; x < Math.max(gx, gx + ox); x += 10) {
        ctx.beginPath();
        ctx.moveTo(x, GOAL_TOP);
        ctx.lineTo(x, GOAL_BOTTOM);
        ctx.stroke();
      }
      // Posts and crossbar.
      ctx.strokeStyle = '#f5f0e6';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(gx + ox, GOAL_TOP);
      ctx.lineTo(gx, GOAL_TOP);
      ctx.lineTo(gx, GOAL_BOTTOM);
      ctx.lineTo(gx + ox, GOAL_BOTTOM);
      ctx.stroke();
    }
  }

  function drawPlayer(p, t, isControlled) {
    const team = TEAMS[p.team];
    // Shadow.
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + PLAYER.radius * 0.75, PLAYER.radius * 0.95, PLAYER.radius * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    // Controlled marker: ring, arrow and name.
    if (isControlled) {
      ctx.strokeStyle = PALETTE.accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = PALETTE.accent;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - PLAYER.radius - 16);
      ctx.lineTo(p.x - 6, p.y - PLAYER.radius - 26);
      ctx.lineTo(p.x + 6, p.y - PLAYER.radius - 26);
      ctx.closePath();
      ctx.fill();
      ctx.font = 'bold 11px ' + FONT;
      const label = p.name.toUpperCase();
      const w = ctx.measureText(label).width + 12;
      ctx.fillStyle = 'rgba(16,22,35,0.85)';
      roundRect(ctx, p.x - w / 2, p.y - PLAYER.radius - 44, w, 16, 8);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, p.x, p.y - PLAYER.radius - 35.5);
    }
    // Body: shirt circle, darker rim, number.
    const shirt = p.isKeeper ? team.keeperShirt : team.shirt;
    const rim = p.isKeeper ? '#8a6d1f' : team.shirtDark;
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shirt;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius - 2.5, 0, Math.PI * 2);
    ctx.fill();
    // Facing tick.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + Math.cos(p.face) * (PLAYER.radius - 1), p.y + Math.sin(p.face) * (PLAYER.radius - 1));
    ctx.stroke();
    // Shirt number.
    ctx.fillStyle = p.isKeeper ? '#20293a' : '#ffffff';
    ctx.font = 'bold 11px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.index + 1), p.x, p.y + 0.5);
    // Shot-charge ring while winding up.
    if (p.charge > 0) {
      ctx.strokeStyle = PALETTE.accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.radius + 9, -Math.PI / 2, -Math.PI / 2 + p.charge * Math.PI * 2);
      ctx.stroke();
    }
    // Dive stretch.
    if (p.diveT > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + p.diveX * 0.4, p.y + p.diveY * 0.4);
      ctx.stroke();
    }
  }

  function drawBall(world) {
    const ball = world.ball;
    const speed = Math.hypot(ball.vx, ball.vy);
    // Motion trail when it travels.
    if (speed > 320) {
      for (let i = 1; i <= 2; i += 1) {
        const k = i * 0.022;
        ctx.fillStyle = `rgba(255,255,255,${0.22 - i * 0.08})`;
        ctx.beginPath();
        ctx.arc(ball.x - ball.vx * k, ball.y - ball.vy * k, BALL.radius - i, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Ground shadow stays on the grass; the ball rises above it.
    const shadowScale = clamp(1 - ball.z / 220, 0.4, 1);
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(ball.x, ball.y + 3, BALL.radius * shadowScale + 2, (BALL.radius * shadowScale + 2) * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    const by = ball.y - ball.z;
    const rot = (ball.x + ball.y) * 0.045;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#20293a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ball.x, by, BALL.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#20293a';
    for (let i = 0; i < 3; i += 1) {
      const a = rot + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(ball.x + Math.cos(a) * 3.4, by + Math.sin(a) * 3.4, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawParticles(world) {
    for (const pt of world.particles) {
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      const y = pt.y - pt.z;
      if (pt.kind === 'confetti') {
        ctx.fillRect(pt.x - pt.size / 2, y - pt.size / 2, pt.size, pt.size * 0.6);
      } else {
        ctx.beginPath();
        ctx.arc(pt.x, y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawScoreboard(world) {
    ctx.fillStyle = PALETTE.hud;
    ctx.fillRect(0, 0, VIEW.width, 54);
    ctx.fillStyle = PALETTE.hudEdge;
    ctx.fillRect(0, 54, VIEW.width, 2);
    ctx.textBaseline = 'middle';
    // Left: Ember FC + score.
    ctx.textAlign = 'left';
    ctx.font = 'bold 21px ' + FONT;
    ctx.fillStyle = TEAMS[0].shirt;
    ctx.fillText('●', 18, 28);
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(TEAMS[0].name, 44, 28);
    ctx.font = 'bold 30px ' + FONT;
    ctx.fillText(String(world.score[0]), 268, 29);
    // Right: score + Azure Rovers.
    ctx.textAlign = 'right';
    ctx.font = 'bold 30px ' + FONT;
    ctx.fillText(String(world.score[1]), 1012, 29);
    ctx.font = 'bold 21px ' + FONT;
    ctx.fillStyle = TEAMS[1].shirt;
    ctx.fillText('●', 1036, 28);
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(TEAMS[1].name, 1262, 28);
    // Centre: clock in its own box.
    const clock = clockText(world);
    ctx.font = 'bold 26px ' + FONT;
    const cw = ctx.measureText(clock).width + 36;
    ctx.fillStyle = '#1d2839';
    roundRect(ctx, VIEW.width / 2 - cw / 2, 8, cw, 38, 8);
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = world.phase === 'over' ? PALETTE.danger : PALETTE.text;
    ctx.textAlign = 'center';
    ctx.fillText(clock, VIEW.width / 2, 28);
  }

  function drawBottomHud(world, ui) {
    const controlled = world.controlled;
    // Stamina box, bottom left, fully inside the stands.
    ctx.fillStyle = 'rgba(16,22,35,0.88)';
    roundRect(ctx, 14, 664, 216, 42, 8);
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudEdge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 11px ' + FONT;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('SPRINT', 26, 678);
    if (controlled) {
      ctx.fillStyle = PALETTE.text;
      ctx.fillText(controlled.name.toUpperCase(), 84, 678);
    }
    const frac = controlled ? controlled.stamina / 100 : 1;
    ctx.fillStyle = '#2a3648';
    roundRect(ctx, 26, 690, 192, 8, 4);
    ctx.fill();
    ctx.fillStyle = frac > 0.26 ? '#37c978' : PALETTE.danger;
    if (frac > 0) {
      roundRect(ctx, 26, 690, 192 * frac, 8, 4);
      ctx.fill();
    }
    // Controls hint, bottom right.
    const hint = 'WASD / ARROWS move · SPACE pass · X shoot (hold) · SHIFT sprint · P pause · M mute';
    ctx.font = '11px ' + FONT;
    const hw = ctx.measureText(hint).width + 24;
    ctx.fillStyle = 'rgba(16,22,35,0.88)';
    roundRect(ctx, VIEW.width - 14 - hw, 664, hw, 42, 8);
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudEdge;
    ctx.stroke();
    ctx.fillStyle = ui.muted ? PALETTE.danger : PALETTE.muted;
    ctx.textAlign = 'center';
    ctx.fillText(ui.muted ? hint + '   ·   MUTED' : hint, VIEW.width - 14 - hw / 2, 686);
  }

  function drawPhasePill(world) {
    let text = '';
    if (world.phase === 'kickoff') text = 'KICK-OFF';
    else if (world.phase === 'setpiece' && world.setPiece) {
      const sp = world.setPiece;
      const kind = sp.kind === 'throw' ? 'THROW-IN' : sp.kind === 'corner' ? 'CORNER' : 'GOAL KICK';
      text = `${kind} — ${TEAMS[sp.team].name}`;
    } else return;
    ctx.font = 'bold 13px ' + FONT;
    const w = ctx.measureText(text).width + 28;
    ctx.fillStyle = 'rgba(16,22,35,0.88)';
    roundRect(ctx, VIEW.width / 2 - w / 2, 106, w, 24, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, VIEW.width / 2, 118.5);
  }

  function drawGoalBanner(world) {
    if (world.phase !== 'goal') return;
    const w = 460;
    const h = 108;
    const x = VIEW.width / 2 - w / 2;
    const y = 168;
    ctx.fillStyle = 'rgba(16,22,35,0.92)';
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 56px ' + FONT;
    ctx.fillText(world.banner, VIEW.width / 2, y + 40);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 17px ' + FONT;
    ctx.fillText(world.bannerSub, VIEW.width / 2, y + 84);
  }

  function drawPanel(x, y, w, h) {
    ctx.fillStyle = 'rgba(13,18,29,0.93)';
    roundRect(ctx, x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = PALETTE.accent;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawTitle(world, ui) {
    // Compact card: the match keeps playing behind it.
    const w = 560;
    const h = 330;
    const x = VIEW.width / 2 - w / 2;
    const y = 150;
    drawPanel(x, y, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 15px ' + FONT;
    ctx.fillText('MAKE.FUN PRESENTS', VIEW.width / 2, y + 30);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 54px ' + FONT;
    ctx.fillText('EMBER CUP', VIEW.width / 2, y + 76);
    ctx.font = '17px ' + FONT;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('Five-a-side sunset soccer · 2:00 on the clock', VIEW.width / 2, y + 116);
    ctx.font = 'bold 22px ' + FONT;
    ctx.fillStyle = TEAMS[0].shirt;
    ctx.fillText('EMBER FC', VIEW.width / 2 - 130, y + 158);
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('vs', VIEW.width / 2, y + 158);
    ctx.fillStyle = TEAMS[1].shirt;
    ctx.fillText('AZURE ROVERS', VIEW.width / 2 + 130, y + 158);
    ctx.font = '14px ' + FONT;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('You play Ember, in red. Chase the ball, pass, shoot.', VIEW.width / 2, y + 198);
    ctx.fillText('WASD move · SPACE pass · hold X to charge a shot', VIEW.width / 2, y + 222);
    ctx.fillText('SHIFT sprint — watch the stamina bar', VIEW.width / 2, y + 246);
    const blink = Math.floor(ui.animT * 1.6) % 2 === 0;
    if (blink) {
      ctx.fillStyle = PALETTE.accent;
      ctx.font = 'bold 18px ' + FONT;
      ctx.fillText('PRESS SPACE OR CLICK TO KICK OFF', VIEW.width / 2, y + 292);
    }
    if (ui.best) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '13px ' + FONT;
      ctx.fillText(ui.best, VIEW.width / 2, y + h + 22);
    }
  }

  function drawPaused() {
    const w = 380;
    const h = 110;
    const x = VIEW.width / 2 - w / 2;
    const y = 260;
    drawPanel(x, y, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 34px ' + FONT;
    ctx.fillText('PAUSED', VIEW.width / 2, y + 40);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '15px ' + FONT;
    ctx.fillText('Press P or Space to resume', VIEW.width / 2, y + 78);
  }

  function drawFullTime(world, ui) {
    const w = 620;
    const h = 300;
    const x = VIEW.width / 2 - w / 2;
    const y = 165;
    drawPanel(x, y, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 44px ' + FONT;
    ctx.fillText('FULL TIME', VIEW.width / 2, y + 44);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 40px ' + FONT;
    ctx.fillText(
      `${TEAMS[0].short} ${world.score[0]} – ${world.score[1]} ${TEAMS[1].short}`,
      VIEW.width / 2, y + 102,
    );
    ctx.fillStyle = world.score[0] >= world.score[1] ? '#37c978' : PALETTE.danger;
    ctx.font = 'bold 19px ' + FONT;
    ctx.fillText(resultText(world), VIEW.width / 2, y + 142);
    // Scorers, one line each — never more than fits the card.
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '14px ' + FONT;
    const lines = world.scorers.length === 0
      ? ['No goals — a goalless sunset.']
      : world.scorers.slice(0, 4).map((s) => `${s.name} (${TEAMS[s.team].short}) ${s.minute}'`);
    lines.forEach((line, i) => {
      ctx.fillText(line, VIEW.width / 2, y + 176 + i * 22);
    });
    const blink = Math.floor(ui.animT * 1.6) % 2 === 0;
    if (blink) {
      ctx.fillStyle = PALETTE.accent;
      ctx.font = 'bold 17px ' + FONT;
      ctx.fillText('PRESS SPACE FOR A REMATCH', VIEW.width / 2, y + h - 26);
    }
  }

  function draw(world, screen, ui) {
    const t = ui.animT || 0;
    const excitement = world.crowd;
    ctx.save();
    // Screen shake: small, decaying, only around big moments.
    if (world.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake);
    }
    drawStands(t, excitement);
    drawPitch();
    drawGoals();
    drawBoards();
    // Players sorted by y so lower ones overlap upper ones.
    const sorted = [...world.players].sort((a, b) => a.y - b.y);
    for (const p of sorted) drawPlayer(p, t, screen === SCREEN_PLAY && p === world.controlled);
    drawBall(world);
    drawParticles(world);
    ctx.restore();
    drawScoreboard(world);
    drawBottomHud(world, ui);
    drawPhasePill(world);
    drawGoalBanner(world);
    if (screen === SCREEN_TITLE) drawTitle(world, ui);
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawFullTime(world, ui);
  }

  return { draw };
}
