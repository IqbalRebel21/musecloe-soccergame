// EMBER CUP — the autopilot: a bot that plays the player's team through the
// exact same input shape a human uses (move vector, pass edge, shoot hold and
// release, sprint). The title-screen demo, the self-test and the screenshot
// scenes all drive the game through this module, so a bot can always finish
// a match on its own.
//
// Decisions, in priority order: shoot when in range and clear, pass when
// pressed, dribble at goal with space, chase and press without the ball.

import { PITCH, PITCH_CX, PITCH_CY } from './config.js';
import { clamp, distance } from './random.js';
import { attackSign, choosePassTarget, goalX } from './world.js';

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

export function createAutopilot() {
  let charging = false;
  let chargeT = 0;
  let chargeGoal = 0.45;

  function neutral() {
    return {
      mx: 0, my: 0, pass: false, shootPressed: false, shootHeld: false,
      shootReleased: false, sprint: false,
      pointer: { down: false, x: 0, y: 0, clicked: false }, pointerClicked: false,
    };
  }

  function toward(px, py, tx, ty) {
    const dx = tx - px;
    const dy = ty - py;
    const len = Math.hypot(dx, dy);
    if (len < 4) return { x: 0, y: 0 };
    return { x: dx / len, y: dy / len };
  }

  return {
    /** One frame of input for the world's controlled player. */
    input(world, dt) {
      const out = neutral();
      const p = world.controlled;
      if (!p || world.phase !== 'play') return out;
      const ball = world.ball;
      const sign = attackSign(p.team);
      const gx = goalX(p.team);

      if (ball.owner === p) {
        const goalDist = distance(p.x, p.y, gx, PITCH_CY);
        const press = nearestOpponent(world, p);
        if (charging) {
          chargeT += dt;
          out.shootHeld = true;
          const dir = toward(p.x, p.y, gx, PITCH_CY);
          out.mx = dir.x;
          out.my = dir.y;
          if (chargeT >= chargeGoal) {
            out.shootReleased = true;
            out.shootHeld = false;
            charging = false;
          }
          return out;
        }
        const inRange = goalDist < 300;
        if (inRange && (press.dist > 30 || goalDist < 175)) {
          out.shootPressed = true;
          out.shootHeld = true;
          charging = true;
          chargeT = 0;
          chargeGoal = clamp(goalDist / 700, 0.3, 0.62);
          return out;
        }
        if (press.dist < 34) {
          const target = choosePassTarget(world, p, null);
          if (target) {
            const dir = toward(p.x, p.y, target.x, target.y);
            out.mx = dir.x;
            out.my = dir.y;
          }
          out.pass = true;
          return out;
        }
        // Dribble at goal, steering around the nearest opponent.
        let tx = gx - sign * 60;
        let ty = PITCH_CY + (p.y - PITCH_CY) * 0.4;
        if (press.dist < 70 && press.player) {
          const away = Math.atan2(p.y - press.player.y, p.x - press.player.x);
          tx += Math.cos(away) * 60;
          ty += Math.sin(away) * 60;
        }
        const dir = toward(p.x, p.y, tx, ty);
        out.mx = dir.x;
        out.my = dir.y;
        out.sprint = press.dist < 60;
        return out;
      }

      if (ball.owner && ball.owner.team === p.team) {
        // Support run: push up-field of the carrier, toward goal.
        const carrier = ball.owner;
        const tx = clamp(carrier.x + sign * 130, PITCH.left + 20, PITCH.right - 20);
        const ty = clamp(PITCH_CY + (carrier.y - PITCH_CY) * 0.5, PITCH.top + 20, PITCH.bottom - 20);
        const dir = toward(p.x, p.y, tx, ty);
        out.mx = dir.x;
        out.my = dir.y;
        return out;
      }

      // Defending, or chasing a loose ball: cut off where it is going.
      const tx = ball.x + ball.vx * 0.14;
      const ty = ball.y + ball.vy * 0.14;
      const dir = toward(p.x, p.y, tx, ty);
      out.mx = dir.x;
      out.my = dir.y;
      out.sprint = distance(p.x, p.y, ball.x, ball.y) > 130;
      return out;
    },
  };
}
