// Keyboard and pointer input, mapped to actions — the game logic only ever sees
// actions ("move", "pass", "shoot", "sprint"), never key codes, so the autopilot
// can drive the same game with the same shape of input.
//
// Keys: WASD / arrows to move, Space to pass, X (hold to charge, release to
// shoot), Shift to sprint, P / Esc to pause, M to mute, Enter / Space to confirm.
// Pointer: hold to steer the controlled player toward the cursor; click while
// carrying the ball to pass toward the click.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const PASS = new Set(['Space']);
const SHOOT = new Set(['KeyX', 'KeyK']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  // One-shot edges, consumed once by the loop.
  let passPressed = false;
  let shootPressed = false;
  let shootReleased = false;
  let pointerDown = false;
  let pointerX = 0;
  let pointerY = 0;
  let pointerClicked = false;

  function toLogical(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * 1280,
      y: ((event.clientY - rect.top) / rect.height) * 720,
    };
  }

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code) || DOWN.has(event.code) || LEFT.has(event.code) || RIGHT.has(event.code)) {
      held.add(event.code);
      event.preventDefault();
    } else if (PASS.has(event.code)) {
      if (!event.repeat) passPressed = true;
      event.preventDefault();
    } else if (SHOOT.has(event.code)) {
      if (!event.repeat) shootPressed = true;
      held.add(event.code);
      event.preventDefault();
    } else if (SPRINT.has(event.code)) {
      held.add(event.code);
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else {
      return;
    }
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
    if (SHOOT.has(event.code)) shootReleased = true;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything.
  window.addEventListener('blur', () => {
    held.clear();
    pointerDown = false;
  });

  canvas.addEventListener('pointerdown', (event) => {
    const p = toLogical(event);
    pointerX = p.x;
    pointerY = p.y;
    pointerDown = true;
    pointerClicked = true;
    actions |= ACTION_CONFIRM;
    event.preventDefault();
  });
  window.addEventListener('pointermove', (event) => {
    const p = toLogical(event);
    pointerX = p.x;
    pointerY = p.y;
  });
  window.addEventListener('pointerup', () => {
    pointerDown = false;
  });

  function axis(neg, pos) {
    let hasNeg = false;
    let hasPos = false;
    for (const code of held) {
      if (neg.has(code)) hasNeg = true;
      if (pos.has(code)) hasPos = true;
    }
    return (hasPos ? 1 : 0) - (hasNeg ? 1 : 0);
  }

  return {
    /** Steering from keys (-1..1 each axis), normalised. */
    moveVector() {
      const x = axis(LEFT, RIGHT);
      const y = axis(UP, DOWN);
      if (x === 0 && y === 0) return { x: 0, y: 0 };
      const len = Math.hypot(x, y);
      return { x: x / len, y: y / len };
    },
    isSprinting() {
      for (const code of held) if (SPRINT.has(code)) return true;
      return false;
    },
    isShootHeld() {
      for (const code of held) if (SHOOT.has(code)) return true;
      return false;
    },
    pointer() {
      return { down: pointerDown, x: pointerX, y: pointerY, clicked: pointerClicked };
    },
    /** One-shot presses since the last call; each is reported once. */
    takePresses() {
      const out = {
        pass: passPressed,
        shootPressed,
        shootReleased,
        pointerClicked,
        actions,
      };
      passPressed = false;
      shootPressed = false;
      shootReleased = false;
      pointerClicked = false;
      actions = 0;
      return out;
    },
  };
}
