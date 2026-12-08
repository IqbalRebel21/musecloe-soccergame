// EMBER CUP — the match itself: players, ball physics, AI, rules and set pieces.
// Everything here runs on a fixed 1/60 s step and only on the seeded random
// source, so the same seed replays the same match. Rendering and input live
// elsewhere; this file only knows the state and how it changes.
//
// One match, 5-a-side (a keeper plus four outfield players each), two real
// minutes. Ember FC attacks the right-hand goal, Azure Rovers the left.

import {
  BALL, GOAL, GOAL_BOTTOM, GOAL_TOP, MATCH_SECONDS,
  PITCH, PITCH_CX, PITCH_CY, PLAYER, TEAMS, TIMING,
} from './config.js';
import { clamp, distance, lerp } from './random.js';

export const EVENT_NONE = 0;
export const EVENT_KICK = 1;
export const EVENT_PASS = 2;
export const EVENT_SHOT = 4;
export const EVENT_GOAL = 8;
export const EVENT_SAVE = 16;
export const EVENT_POST = 32;
export const EVENT_BOUNCE = 64;
export const EVENT_TACKLE = 128;
export const EVENT_WHISTLE = 256;
export const EVENT_OVER = 512;
export const EVENT_SETPIECE = 1024;

/** Which goal a team attacks: team 0 attacks right (x grows), team 1 left. */
export function attackSign(team) {
  return team === 0 ? 1 : -1;
}

/** The roster/kit definition for in-world team 0 (Ember) or 1 (this tie's opponent). */
export function teamDef(world, team) {
  return TEAMS[team === 0 ? 0 : world.tie.opponent];
}

export function goalX(team) {
  return team === 0 ? PITCH.right : PITCH.left;
}

export function ownGoalX(team) {
  return team === 0 ? PITCH.left : PITCH.right;
}

function makePlayer(team, index, def, home) {
  return {
    team,
    index,
    name: def.name,
    role: def.role,
    isKeeper: def.role === 'GK',
    homeX: home[0],
    homeY: home[1],
    x: home[0],
    y: home[1],
    vx: 0,
    vy: 0,
    face: team === 0 ? 0 : Math.PI,
    stamina: PLAYER.staminaMax,
    sprinting: false,
    think: 0,
    tackleCd: 0,
    charge: 0,
    diveT: 0,
    diveX: 0,
    diveY: 0,
    // AI writes these each think; the step applies them.
    moveX: 0,
    moveY: 0,
    wantSprint: false,
  };
}

export function createWorld(random, tie = null) {
  // tie: { opponent, round, theme } for a cup tie; null is a plain match
  // (team 0 Ember FC against team 1 Azure Rovers, no extra time).
  const opponent = tie ? tie.opponent : 1;
  const world = {
    rng: random,
    time: 0,
    score: [0, 0],
    phase: 'kickoff', // kickoff | play | goal | setpiece | over
    phaseT: 0,
    kickoffTeam: 0,
    setPiece: null, // { kind, team, x, y, taker, t }
    banner: '',
    bannerSub: '',
    scorers: [],
    crowd: 0.25,
    shake: 0,
    players: [],
    ball: { x: PITCH_CX, y: PITCH_CY, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: -1 },
    particles: [],
    controlled: null,
    switchT: 0,
    lastScorer: null,
    lastGoalTeam: -1,
    shotsOnTarget: [0, 0],
    // Cup state: which tie this world is, and how it ended.
    tie: tie || { opponent: 1, round: null, theme: 0 },
    cupMode: !!tie,
    roundName: tie ? tie.round : null,
    themeIdx: tie ? tie.theme : 0,
    oppStrength: TEAMS[opponent].strength || 1,
    extraTime: false,
    goldenGoal: false,
    cupOutcome: null, // advance | champion | out
    tiebreak: null,
  };
  for (let t = 0; t < 2; t += 1) {
    const teamIdx = t === 0 ? 0 : opponent;
    for (let i = 0; i < TEAMS[teamIdx].players.length; i += 1) {
      world.players.push(makePlayer(t, i, TEAMS[teamIdx].players[i], TEAMS[teamIdx].home[i]));
    }
  }
  resetPositions(world, 0);
  world.controlled = nearestOutfield(world, 0);
  return world;
}

/** Put everyone on their home spots; the kicking-off forward takes the ball. */
function resetPositions(world, kickoffTeam) {
  for (const p of world.players) {
    p.x = p.homeX;
    p.y = p.homeY;
    p.vx = 0;
    p.vy = 0;
    p.stamina = PLAYER.staminaMax;
    p.charge = 0;
    p.tackleCd = 0;
    p.diveT = 0;
    p.face = p.team === 0 ? 0 : Math.PI;
  }
  const taker = world.players.find((p) => p.team === kickoffTeam && p.role === 'FW');
  taker.x = PITCH_CX - attackSign(kickoffTeam) * 26;
  taker.y = PITCH_CY;
  const mate = world.players.find((p) => p.team === kickoffTeam && p.role === 'MF');
  mate.x = PITCH_CX - attackSign(kickoffTeam) * 60;
  mate.y = PITCH_CY + 30;
  world.ball.x = PITCH_CX;
  world.ball.y = PITCH_CY;
  world.ball.z = 0;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.vz = 0;
  world.ball.owner = taker;
  world.ball.lastTouch = kickoffTeam;
  world.kickoffTeam = kickoffTeam;
  world.phase = 'kickoff';
  world.phaseT = 0;
}

export function nearestOutfield(world, team) {
  let best = null;
  let bestD = Infinity;
  for (const p of world.players) {
    if (p.team !== team || p.isKeeper) continue;
    const d = distance(p.x, p.y, world.ball.x, world.ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function nearestPlayer(world, team, x, y, includeKeeper = true) {
  let best = null;
  let bestD = Infinity;
  for (const p of world.players) {
    if (p.team !== team || (!includeKeeper && p.isKeeper)) continue;
    const d = distance(p.x, p.y, x, y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

function nearestOpponent(world, player) {
  let best = null;
  let bestD = Infinity;
  for (const p of world.players) {
    if (p.team === player.team) continue;
    const d = distance(p.x, p.y, player.x, player.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return { player: best, dist: bestD };
}

function ballSpeed(ball) {
  return Math.hypot(ball.vx, ball.vy);
}

function matchMinute(world) {
  return Math.min(90, Math.floor((world.time / MATCH_SECONDS) * 90) + 1);
}

/** Pick the best team-mate to pass to; `dir` (optional) favours that direction. */
export function choosePassTarget(world, passer, dir) {
  const sign = attackSign(passer.team);
  let best = null;
  let bestScore = -Infinity;
  for (const p of world.players) {
    if (p.team !== passer.team || p === passer) continue;
    const dx = p.x - passer.x;
    const dy = p.y - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 30) continue;
    const forward = (dx * sign) / Math.max(1, dist); // 1 = straight at their goal
    const near = nearestOpponent(world, p);
    const openness = clamp((near.dist - 20) / 120, 0, 1);
    let score = 46 * forward + 34 * openness - 0.05 * dist;
    if (p.role === 'FW') score += 8;
    if (p.isKeeper) score -= 40;
    if (dir && (dir.x !== 0 || dir.y !== 0)) {
      score += 55 * ((dx * dir.x + dy * dir.y) / Math.max(1, dist));
    }
    // A team-mate already in shooting range is a gift.
    const goalDist = distance(p.x, p.y, goalX(p.team), PITCH_CY);
    if (goalDist < 260) score += 14;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

function goalMouthY(world, shooter, aim) {
  // aim -1..1 nudges the shot toward the top or bottom post.
  const target = PITCH_CY + aim * (GOAL.halfHeight - 16);
  return clamp(target, GOAL_TOP + 10, GOAL_BOTTOM - 10);
}

function kickBall(world, player, tx, ty, speed, rise) {
  const ball = world.ball;
  const dx = tx - ball.x;
  const dy = ty - ball.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  ball.vx = (dx / len) * speed;
  ball.vy = (dy / len) * speed;
  ball.vz = rise;
  ball.owner = null;
  ball.lastTouch = player.team;
  player.face = Math.atan2(dy, dx);
  player.charge = 0;
}

function doPass(world, passer, dir) {
  const target = choosePassTarget(world, passer, dir);
  if (!target) return EVENT_NONE;
  const travel = distance(passer.x, passer.y, target.x, target.y) / BALL.passSpeed;
  const tx = target.x + target.vx * travel * 0.6;
  const ty = target.y + target.vy * travel * 0.6;
  kickBall(world, passer, tx, ty, BALL.passSpeed, 26);
  spawnDust(world, passer.x, passer.y, 4);
  return EVENT_PASS;
}

function doShoot(world, shooter, power, aim) {
  const team = shooter.team;
  const gx = goalX(team);
  const gy = goalMouthY(world, shooter, aim);
  const dist = distance(shooter.x, shooter.y, gx, gy);
  const speed = BALL.shotBase + BALL.shotPower * power;
  const rise = BALL.shotRise * power * (0.7 + world.rng.next() * 0.3);
  kickBall(world, shooter, gx, gy, speed, rise);
  world.shotsOnTarget[team] += 1;
  world.crowd = Math.min(1, world.crowd + 0.18);
  world.shake = Math.max(world.shake, 2.5);
  spawnDust(world, shooter.x, shooter.y, 7);
  return EVENT_SHOT;
}

function spawnDust(world, x, y, n) {
  for (let i = 0; i < n; i += 1) {
    if (world.particles.length > 240) return;
    const a = world.rng.next() * Math.PI * 2;
    const s = 30 + world.rng.next() * 70;
    world.particles.push({
      kind: 'dust', x, y, z: 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: 20 + world.rng.next() * 40,
      life: 0.45 + world.rng.next() * 0.3, maxLife: 0.75, size: 2 + world.rng.next() * 2, color: '#d8e8c8',
    });
  }
}

function spawnConfetti(world, x, y, n) {
  const colours = ['#f2c94c', '#e5484d', '#ffffff', '#2f6fed', '#37c978'];
  for (let i = 0; i < n; i += 1) {
    if (world.particles.length > 240) return;
    const a = -Math.PI / 2 + (world.rng.next() - 0.5) * 2.2;
    const s = 120 + world.rng.next() * 260;
    world.particles.push({
      kind: 'confetti', x, y, z: 30, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: 120 + world.rng.next() * 160,
      life: 1.2 + world.rng.next() * 0.8, maxLife: 2, size: 3 + world.rng.next() * 3,
      color: colours[Math.floor(world.rng.next() * colours.length)],
    });
  }
}

function awardGoal(world, team, scorer) {
  world.score[team] += 1;
  const minute = matchMinute(world);
  world.scorers.push({ name: scorer.name, team, minute });
  world.lastScorer = scorer;
  world.lastGoalTeam = team;
  world.banner = 'GOAL!';
  world.bannerSub = `${scorer.name} scores for ${teamDef(world, team).name} · ${minute}'`;
  world.phase = 'goal';
  world.phaseT = 0;
  if (world.extraTime) world.goldenGoal = true; // a goal in extra time ends the tie
  world.crowd = 1;
  world.shake = 8;
  spawnConfetti(world, goalX(team), PITCH_CY, 140);
  return EVENT_GOAL;
}

function startSetPiece(world, kind, team, x, y) {
  const taker = nearestPlayer(world, team, x, y);
  world.setPiece = { kind, team, x, y, taker, t: 0 };
  world.ball.x = x;
  world.ball.y = y;
  world.ball.z = 0;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.vz = 0;
  world.ball.owner = null;
  world.ball.lastTouch = team;
  world.phase = 'setpiece';
  world.phaseT = 0;
  return EVENT_SETPIECE;
}

function executeSetPiece(world) {
  const sp = world.setPiece;
  if (!sp) return EVENT_NONE;
  const taker = sp.taker;
  taker.x = sp.x;
  taker.y = sp.y;
  if (sp.kind === 'throw') {
    return doPass(world, taker, null);
  }
  if (sp.kind === 'corner') {
    const gx = goalX(sp.team);
    const tx = gx - attackSign(sp.team) * 190;
    const ty = PITCH_CY + (world.rng.next() - 0.5) * 130;
    kickBall(world, taker, tx, ty, 470, 190);
    return EVENT_KICK;
  }
  // Goal kick: roll it out to a defender.
  return doPass(world, taker, null);
}

/** A shot crossing the line: post, keeper save, or goal. Returns the event. */
function resolveGoalLine(world, side) {
  const ball = world.ball;
  const scoringTeam = side === 'right' ? 0 : 1;
  const defendingTeam = 1 - scoringTeam;
  const gx = side === 'right' ? PITCH.right : PITCH.left;
  // Over the bar: too high to count, play on out the back.
  if (ball.z > 46) return EVENT_NONE;
  const nearTop = Math.abs(ball.y - GOAL_TOP) < 7;
  const nearBottom = Math.abs(ball.y - GOAL_BOTTOM) < 7;
  if (nearTop || nearBottom) {
    ball.x = gx - (side === 'right' ? 2 : -2);
    ball.vx = -ball.vx * 0.45;
    ball.vy += (world.rng.next() - 0.5) * 120;
    ball.vz = 90;
    world.shake = Math.max(world.shake, 4);
    world.crowd = Math.min(1, world.crowd + 0.3);
    return EVENT_POST;
  }
  const keeper = world.players.find((p) => p.team === defendingTeam && p.isKeeper);
  const dist = distance(keeper.x, keeper.y, ball.x, ball.y);
  const reach = 54;
  const power = clamp(ballSpeed(ball) / 850, 0, 1);
  let saveChance = 0.62 - power * 0.3;
  if (dist < 130) saveChance -= 0.22; // point-blank is hard to stop
  if (dist < reach + 30 && world.rng.chance(saveChance)) {
    keeper.diveT = 0.45;
    keeper.diveX = (ball.x - keeper.x) * 0.6;
    keeper.diveY = (ball.y - keeper.y) * 0.6;
    ball.vx = -ball.vx * 0.5;
    ball.vy = (world.rng.next() - 0.5) * 320;
    ball.vz = 130;
    ball.x = gx - (side === 'right' ? 4 : -4);
    ball.lastTouch = defendingTeam;
    world.shake = Math.max(world.shake, 3.5);
    world.crowd = Math.min(1, world.crowd + 0.35);
    return EVENT_SAVE;
  }
  const scorer = world.players.find((p) => p.team === scoringTeam && ball.lastTouch === scoringTeam && p.role === 'FW')
    || world.players.find((p) => p.team === scoringTeam && p.role === 'FW');
  return awardGoal(world, scoringTeam, scorer || world.players[4]);
}

/** Decide what one AI player wants to do this think. Writes moveX/moveY/wantSprint. */
function thinkPlayer(world, p) {
  const ball = world.ball;
  const sign = attackSign(p.team);
  const oppGoalX = goalX(p.team);
  const ownGX = ownGoalX(p.team);
  const hasBall = ball.owner === p;
  const myTeamHasBall = ball.owner && ball.owner.team === p.team;
  const loose = !ball.owner;

  const goTo = (x, y, sprint = false) => {
    const dx = x - p.x;
    const dy = y - p.y;
    const len = Math.hypot(dx, dy);
    if (len < 6) {
      p.moveX = 0;
      p.moveY = 0;
    } else {
      p.moveX = dx / len;
      p.moveY = dy / len;
    }
    p.wantSprint = sprint;
  };

  if (p.isKeeper) {
    if (hasBall) {
      // Distribute: wait a beat, then pass out.
      p.think = 0.5;
      if (world.rng.chance(0.5)) doPass(world, p, null);
      return;
    }
    if (loose && distance(ball.x, ball.y, ownGX, PITCH_CY) < 170) {
      const near = nearestPlayer(world, p.team, ball.x, ball.y);
      if (near === p) {
        goTo(ball.x, ball.y, true);
        return;
      }
    }
    // Hold the line between the ball and the middle of the goal.
    const t = clamp((ball.x - ownGX) / (PITCH.right - PITCH.left), 0, 1);
    const gy = lerp(PITCH_CY, clamp(ball.y, GOAL_TOP + 8, GOAL_BOTTOM - 8), 0.55 + t * 0.2);
    goTo(ownGX + sign * 16, gy);
    return;
  }

  if (hasBall) {
    const goalDist = distance(p.x, p.y, oppGoalX, PITCH_CY);
    const press = nearestOpponent(world, p);
    const inRange = goalDist < 300;
    if (inRange && (press.dist > 30 || goalDist < 175 || world.rng.chance(0.3))) {
      const power = clamp(goalDist / 430, 0.35, 1);
      doShoot(world, p, power, world.rng.range(-0.7, 0.7));
      p.think = 0.3;
      return;
    }
    if (press.dist < 34 && world.rng.chance(0.75)) {
      doPass(world, p, null);
      p.think = 0.2;
      return;
    }
    // Dribble at goal, steering around the nearest opponent.
    let tx = oppGoalX - sign * 60;
    let ty = PITCH_CY + (p.y - PITCH_CY) * 0.4;
    if (press.dist < 70) {
      const away = Math.atan2(p.y - press.player.y, p.x - press.player.x);
      tx += Math.cos(away) * 60;
      ty += Math.sin(away) * 60;
    }
    goTo(tx, ty, press.dist < 60);
    return;
  }

  if (myTeamHasBall) {
    const carrier = ball.owner;
    if (loose) {
      // A pass is coming: move to meet it if I am its likely target.
      const t = clamp(distance(p.x, p.y, ball.x, ball.y) / Math.max(1, ballSpeed(ball)), 0, 0.6);
      goTo(ball.x + ball.vx * t, ball.y + ball.vy * t, false);
      return;
    }
    // Support: hold a shifted home spot; the forward pushes up.
    const shiftX = (ball.x - PITCH_CX) * 0.32;
    const shiftY = (ball.y - PITCH_CY) * 0.3;
    let hx = p.homeX + shiftX;
    let hy = p.homeY + shiftY;
    if (p.role === 'FW') {
      hx = Math.max(hx, carrier.x + sign * 130);
      hy = lerp(hy, PITCH_CY + (carrier.y - PITCH_CY) * 0.5, 0.5);
    }
    if (p.role === 'MF') hx = lerp(hx, carrier.x + sign * 60, 0.35);
    goTo(clamp(hx, PITCH.left + 20, PITCH.right - 20), clamp(hy, PITCH.top + 20, PITCH.bottom - 20));
    return;
  }

  // Defending (or loose ball): chase, contain, or mark.
  const carrier = ball.owner;
  const myDist = distance(p.x, p.y, ball.x, ball.y);
  const nearestMate = nearestPlayer(world, p.team, ball.x, ball.y, false);
  if (loose) {
    if (nearestMate === p) {
      goTo(ball.x + ball.vx * 0.12, ball.y + ball.vy * 0.12, true);
    } else {
      goTo(p.homeX + (ball.x - PITCH_CX) * 0.3, p.homeY + (ball.y - PITCH_CY) * 0.3);
    }
    return;
  }
  if (nearestMate === p) {
    // Press the carrier, aiming slightly ahead of them.
    goTo(carrier.x + carrier.vx * 0.14, carrier.y + carrier.vy * 0.14, true);
    return;
  }
  const second = world.players
    .filter((q) => q.team === p.team && !q.isKeeper && q !== nearestMate)
    .sort((a, b) => distance(a.x, a.y, ball.x, ball.y) - distance(b.x, b.y, ball.x, ball.y))[0];
  if (second === p) {
    // Contain: stay goal-side of the ball.
    goTo(lerp(ball.x, ownGX, 0.45), lerp(ball.y, PITCH_CY, 0.45));
    return;
  }
  // Mark the nearest opponent.
  let mark = null;
  let markD = Infinity;
  for (const q of world.players) {
    if (q.team === p.team || q.isKeeper) continue;
    const d = distance(p.x, p.y, q.x, q.y);
    if (d < markD) {
      markD = d;
      mark = q;
    }
  }
  if (mark) goTo(lerp(mark.x, ownGX, 0.25), lerp(mark.y, PITCH_CY, 0.25));
  else goTo(p.homeX, p.homeY);
}

function updateControlled(world) {
  const ball = world.ball;
  let target = null;
  if (ball.owner && ball.owner.team === 0 && !ball.owner.isKeeper) {
    target = ball.owner;
  } else if (ball.owner && ball.owner.team === 0 && ball.owner.isKeeper) {
    target = nearestOutfield(world, 0);
  } else {
    target = nearestOutfield(world, 0);
  }
  world.controlled = target;
}

function movePlayer(world, p, dt) {
  const tired = p.stamina < PLAYER.tiredBelow;
  let speed = p.isKeeper ? PLAYER.keeperSpeed : PLAYER.speed;
  if (p.team === 1) speed *= world.oppStrength; // later cup rounds are faster
  if (world.ball.owner === p) speed *= 0.92; // dribbling is slower than running free
  if (p.sprinting && p.stamina > 0) speed *= PLAYER.sprintMult;
  if (tired) speed *= PLAYER.tiredMult;
  const tx = p.moveX * speed;
  const ty = p.moveY * speed;
  const k = Math.min(1, PLAYER.accel * dt);
  p.vx += (tx - p.vx) * k;
  p.vy += (ty - p.vy) * k;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  // Keep everyone on the pitch.
  p.x = clamp(p.x, PITCH.left, PITCH.right);
  p.y = clamp(p.y, PITCH.top, PITCH.bottom);
  if (Math.hypot(p.vx, p.vy) > 12) p.face = Math.atan2(p.vy, p.vx);
  if (p.sprinting && p.stamina > 0) {
    p.stamina = Math.max(0, p.stamina - PLAYER.sprintDrain * dt);
  } else {
    p.stamina = Math.min(PLAYER.staminaMax, p.stamina + PLAYER.staminaRegen * dt);
  }
  if (p.tackleCd > 0) p.tackleCd -= dt;
  if (p.diveT > 0) {
    p.diveT -= dt;
    p.x += p.diveX * dt * 3;
    p.y += p.diveY * dt * 3;
  }
}

function stepBall(world, dt) {
  const ball = world.ball;
  if (ball.owner) {
    const o = ball.owner;
    const ahead = o.sprinting ? 22 : 17;
    ball.x = o.x + Math.cos(o.face) * ahead;
    ball.y = o.y + Math.sin(o.face) * ahead;
    ball.z = Math.max(0, ball.z - 260 * dt);
    ball.vx = 0;
    ball.vy = 0;
    return EVENT_NONE;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  const drag = ball.z > 0 ? BALL.airDrag : BALL.friction;
  const damp = Math.exp(-drag * dt);
  ball.vx *= damp;
  ball.vy *= damp;
  if (ball.z > 0) {
    ball.vz -= BALL.gravity * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = -ball.vz * 0.45;
      if (Math.abs(ball.vz) < 50) ball.vz = 0;
      if (ballSpeed(ball) > 120) return EVENT_BOUNCE;
    }
  }
  return EVENT_NONE;
}

function tryCollect(world) {
  const ball = world.ball;
  if (ball.owner) return EVENT_NONE;
  let event = EVENT_NONE;
  for (const p of world.players) {
    const d = distance(p.x, p.y, ball.x, ball.y);
    const reach = BALL.collectRadius + (p.isKeeper ? 5 : 0);
    if (d > reach || ball.z > 30) continue;
    const speed = ballSpeed(ball);
    const trap = BALL.trapSpeed + (p.isKeeper ? 130 : 0);
    if (speed < trap) {
      ball.owner = p;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      ball.z = 0;
      if (p.team === 0) updateControlled(world);
      return EVENT_NONE;
    }
    // Too hot to trap: it deflects off the player instead.
    const nx = (ball.x - p.x) / Math.max(1, d);
    const ny = (ball.y - p.y) / Math.max(1, d);
    const dot = ball.vx * nx + ball.vy * ny;
    ball.vx = (ball.vx - 2 * dot * nx) * 0.5;
    ball.vy = (ball.vy - 2 * dot * ny) * 0.5;
    ball.vz = Math.max(ball.vz, 60);
    ball.lastTouch = p.team;
    event = EVENT_BOUNCE;
  }
  return event;
}

function tryTackles(world) {
  const ball = world.ball;
  if (!ball.owner) return EVENT_NONE;
  const carrier = ball.owner;
  for (const p of world.players) {
    if (p.team === carrier.team || p.tackleCd > 0) continue;
    if (distance(p.x, p.y, carrier.x, carrier.y) > BALL.tackleRadius) continue;
    p.tackleCd = BALL.tackleCooldown;
    let chance = BALL.tackleChance;
    if (p === world.controlled) chance *= 1.15;
    if (carrier.sprinting) chance *= 1.15;
    if (!world.rng.chance(chance)) continue;
    // Poke it loose, away from the carrier.
    const a = Math.atan2(p.y - carrier.y, p.x - carrier.x) + world.rng.range(-0.6, 0.6);
    ball.owner = null;
    ball.vx = Math.cos(a) * 210;
    ball.vy = Math.sin(a) * 210;
    ball.vz = 50;
    ball.lastTouch = p.team;
    carrier.vx *= 0.3;
    carrier.vy *= 0.3;
    return EVENT_TACKLE;
  }
  return EVENT_NONE;
}

function checkBounds(world) {
  const ball = world.ball;
  if (ball.owner) return EVENT_NONE;
  // In the mouth and low enough to count: a ball over the bar (z > 46) is out.
  const inMouth = ball.y > GOAL_TOP && ball.y < GOAL_BOTTOM && ball.z <= 46;
  if (ball.x > PITCH.right) {
    if (inMouth) return resolveGoalLine(world, 'right');
    // Behind the goal: corner if the defence touched it last, else a goal kick.
    if (ball.lastTouch === 1) {
      const cy = ball.y < PITCH_CY ? PITCH.top : PITCH.bottom;
      return startSetPiece(world, 'corner', 0, PITCH.right - 4, cy);
    }
    return startSetPiece(world, 'goalkick', 1, PITCH.right - 90, PITCH_CY);
  }
  if (ball.x < PITCH.left) {
    if (inMouth) return resolveGoalLine(world, 'left');
    if (ball.lastTouch === 0) {
      const cy = ball.y < PITCH_CY ? PITCH.top : PITCH.bottom;
      return startSetPiece(world, 'corner', 1, PITCH.left + 4, cy);
    }
    return startSetPiece(world, 'goalkick', 0, PITCH.left + 90, PITCH_CY);
  }
  if (ball.y < PITCH.top || ball.y > PITCH.bottom) {
    const team = ball.lastTouch === 0 ? 1 : 0;
    const y = ball.y < PITCH_CY ? PITCH.top + 2 : PITCH.bottom - 2;
    const x = clamp(ball.x, PITCH.left + 30, PITCH.right - 30);
    return startSetPiece(world, 'throw', team, x, y);
  }
  return EVENT_NONE;
}

function updateParticles(world, dt) {
  const list = world.particles;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const pt = list[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      list[i] = list[list.length - 1];
      list.pop();
      continue;
    }
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.z += pt.vz * dt;
    if (pt.kind === 'confetti') {
      pt.vz -= 260 * dt;
      pt.vx *= 0.985;
      pt.vy *= 0.985;
    } else {
      pt.vz -= 300 * dt;
    }
    if (pt.z < 0) {
      pt.z = 0;
      pt.vz = 0;
    }
  }
}

/** Decide how the cup tie ended; plain matches leave cupOutcome null. */
function finishCup(world, tiebreakEmberThrough = null) {
  if (!world.cupMode) {
    world.cupOutcome = null;
    return;
  }
  const emberThrough = tiebreakEmberThrough !== null
    ? tiebreakEmberThrough
    : world.score[0] > world.score[1];
  if (emberThrough) {
    world.cupOutcome = world.roundName === 'F' ? 'champion' : 'advance';
  } else {
    world.cupOutcome = 'out';
  }
}

/**
 * Advance the match one fixed step.
 * `input` is the human input for the controlled player (or null); when
 * `autoControl` is true the controlled player is driven by the AI instead,
 * which is how the title screen demo and the screenshot scenes play.
 */
export function step(world, dt, input, autoControl = false) {
  let events = EVENT_NONE;
  world.crowd = Math.max(0.15, world.crowd - 0.1 * dt);
  world.shake = Math.max(0, world.shake - 22 * dt);
  updateParticles(world, dt);

  if (world.phase === 'goal') {
    world.phaseT += dt;
    // Players drift back toward their spots during the celebration.
    for (const p of world.players) {
      p.think -= dt;
      if (p.think <= 0) {
        p.think = 0.25;
        thinkPlayer(world, p);
      }
      p.sprinting = p.wantSprint;
      movePlayer(world, p, dt);
    }
    if (world.phaseT >= TIMING.goalBanner) {
      if (world.extraTime) {
        // Golden goal: the tie ends here, no kick-off after it.
        world.phase = 'over';
        world.phaseT = 0;
        world.banner = 'FULL TIME';
        world.bannerSub = `${teamDef(world, 0).name} ${world.score[0]} – ${world.score[1]} ${teamDef(world, 1).name}`;
        finishCup(world);
        return EVENT_WHISTLE | EVENT_OVER;
      }
      resetPositions(world, 1 - world.lastGoalTeam);
    }
    return events;
  }

  if (world.phase === 'kickoff') {
    world.phaseT += dt;
    if (world.phaseT >= TIMING.kickoffFreeze) {
      world.phase = 'play';
      world.phaseT = 0;
      events |= EVENT_WHISTLE;
    }
    return events;
  }

  if (world.phase === 'setpiece') {
    const sp = world.setPiece;
    sp.t += dt;
    world.phaseT += dt;
    // Everyone jogs to shape; the taker walks to the ball.
    for (const p of world.players) {
      if (p === sp.taker) {
        const dx = sp.x - p.x;
        const dy = sp.y - p.y;
        const len = Math.hypot(dx, dy);
        p.moveX = len > 4 ? dx / len : 0;
        p.moveY = len > 4 ? dy / len : 0;
        p.wantSprint = false;
      } else {
        // Hold a shifted home spot instead of chasing the dead ball.
        const hx = clamp(p.homeX + (world.ball.x - PITCH_CX) * 0.25, PITCH.left + 20, PITCH.right - 20);
        const hy = clamp(p.homeY + (world.ball.y - PITCH_CY) * 0.25, PITCH.top + 20, PITCH.bottom - 20);
        const dx = hx - p.x;
        const dy = hy - p.y;
        const len = Math.hypot(dx, dy);
        p.moveX = len > 6 ? dx / len : 0;
        p.moveY = len > 6 ? dy / len : 0;
        p.wantSprint = false;
      }
      p.sprinting = p.wantSprint;
      movePlayer(world, p, dt);
    }
    const takerIsControlled = sp.taker.team === 0 && sp.taker === world.controlled;
    const takerInPlace = distance(sp.taker.x, sp.taker.y, sp.x, sp.y) < 40;
    const humanTakesIt = takerIsControlled && takerInPlace && input && input.pass;
    if (humanTakesIt || sp.t >= TIMING.setPieceWait) {
      const dir = humanTakesIt && input ? { x: input.mx, y: input.my } : null;
      if (sp.kind === 'throw' || sp.kind === 'goalkick') {
        events |= doPass(world, sp.taker, dir);
      } else {
        events |= executeSetPiece(world);
      }
      world.setPiece = null;
      world.phase = 'play';
      world.phaseT = 0;
    }
    return events;
  }

  if (world.phase === 'over') return events;

  // --- phase 'play' ---
  world.time += dt;
  if (world.time >= MATCH_SECONDS) {
    if (world.cupMode && world.score[0] === world.score[1] && !world.extraTime) {
      // Level after two minutes: golden-goal extra time, 30 seconds.
      world.extraTime = true;
      world.banner = 'GOLDEN GOAL';
      world.bannerSub = 'Next goal wins the tie';
      world.phaseT = 0;
    } else if (world.cupMode && world.extraTime && world.time >= MATCH_SECONDS + 30) {
      // Still level: more shots on target wins the tie (Ember on a tie).
      const t = world.shotsOnTarget;
      const emberThrough = t[0] >= t[1];
      world.tiebreak = emberThrough
        ? `Level after extra time — Ember advance ${t[0]}–${t[1]} on shots on target`
        : `Level after extra time — ${teamDef(world, 1).name} advance ${t[1]}–${t[0]} on shots on target`;
      world.time = MATCH_SECONDS + 30;
      world.phase = 'over';
      world.phaseT = 0;
      world.banner = 'FULL TIME';
      world.bannerSub = `${teamDef(world, 0).name} ${world.score[0]} – ${world.score[1]} ${teamDef(world, 1).name}`;
      finishCup(world, emberThrough);
      return EVENT_WHISTLE | EVENT_OVER;
    } else if (!world.extraTime) {
      world.time = MATCH_SECONDS;
      world.phase = 'over';
      world.phaseT = 0;
      world.banner = 'FULL TIME';
      world.bannerSub = `${teamDef(world, 0).name} ${world.score[0]} – ${world.score[1]} ${teamDef(world, 1).name}`;
      finishCup(world);
      return EVENT_WHISTLE | EVENT_OVER;
    }
    // In extra time with a winner already decided, or a goal about to land:
    // keep playing until the golden goal or the 30-second whistle.
  }

  // Controlled-player switching, a few times a second.
  world.switchT -= dt;
  if (world.switchT <= 0) {
    world.switchT = 0.25;
    updateControlled(world);
  }

  for (const p of world.players) {
    const isControlled = p === world.controlled;
    if (isControlled && !autoControl) {
      // Human drive.
      if (input) {
        let mx = input.mx || 0;
        let my = input.my || 0;
        if (input.pointer && input.pointer.down && mx === 0 && my === 0) {
          const dx = input.pointer.x - p.x;
          const dy = input.pointer.y - p.y;
          const len = Math.hypot(dx, dy);
          if (len > 14) {
            mx = dx / len;
            my = dy / len;
          }
        }
        p.moveX = mx;
        p.moveY = my;
        p.sprinting = !!input.sprint;
        p.wantSprint = !!input.sprint;
        if (world.ball.owner === p) {
          if (input.pass) events |= doPass(world, p, { x: mx, y: my });
          else if (input.pointerClicked) {
            events |= doPass(world, p, { x: input.pointer.x - p.x, y: input.pointer.y - p.y });
          }
          if (input.shootPressed) p.charge = 0.01;
          if (input.shootHeld && p.charge > 0) p.charge = Math.min(1, p.charge + dt / 0.9);
          if (input.shootReleased && p.charge > 0) {
            events |= doShoot(world, p, Math.max(0.3, p.charge), clamp(my, -1, 1));
          }
        } else if (input.shootPressed || input.pass) {
          // No ball: a pass press is a call for it, nothing to do.
        }
      }
    } else {
      p.think -= dt;
      if (p.think <= 0) {
        p.think = 0.12 + world.rng.next() * 0.1;
        thinkPlayer(world, p);
      }
      p.sprinting = p.wantSprint;
    }
    movePlayer(world, p, dt);
  }

  events |= stepBall(world, dt);
  events |= tryCollect(world);
  events |= tryTackles(world);
  if (!world.ball.owner) events |= checkBounds(world);
  return events;
}

/** Human-readable clock: 00:00 counting up to 02:00. */
export function clockText(world) {
  const total = Math.floor(world.time);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Result line for the full-time screen. */
export function resultText(world) {
  if (world.cupMode) {
    if (world.cupOutcome === 'champion') return 'EMBER FC WIN THE CUP!';
    if (world.cupOutcome === 'advance') {
      if (world.tiebreak) return 'LEVEL — EMBER ADVANCE ON SHOTS ON TARGET!';
      return world.roundName === 'QF'
        ? 'EMBER FC ARE THROUGH TO THE SEMI-FINAL!'
        : 'EMBER FC ARE THROUGH TO THE FINAL!';
    }
    if (world.cupOutcome === 'out') {
      return world.roundName === 'F'
        ? `${teamDef(world, 1).name} WIN THE CUP.`
        : 'EMBER FC ARE OUT OF THE CUP.';
    }
  }
  if (world.score[0] > world.score[1]) return 'EMBER FC WIN THE CUP!';
  if (world.score[0] < world.score[1]) return 'AZURE ROVERS WIN THE CUP.';
  return 'DEAD LEVEL — HONOURS SHARED.';
}
