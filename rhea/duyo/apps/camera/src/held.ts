/** How the phone is held: 0 upright, 90, 180 or 270 when it is turned clockwise. */
export type Held = 0 | 90 | 180 | 270;

const SETTLE_MS = 300;

/** What the pull of the earth says, or null where the phone lies flat or is moved about. */
export function heldAs(x: number, y: number, z: number): Held | null {
  if (x * x + y * y + z * z > 110 || Math.abs(z) > 9.2) return null;
  const angle = ((Math.atan2(-x, y) * 180) / Math.PI + 360) % 360;
  return ((Math.floor((angle + 45) / 90) % 4) * 90) as Held;
}

/** Tells how the phone is held, once it stays so for a moment. Returns how to stop. */
export function onHeld(callback: (held: Held) => void): () => void {
  let next: Held | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const moved = ({ accelerationIncludingGravity: pull }: DeviceMotionEvent) => {
    const held = pull && heldAs(pull.x ?? 0, pull.y ?? 0, pull.z ?? 0);
    if (held === null || held === next) return;
    clearTimeout(timer);
    timer = setTimeout(() => callback(held), next === null ? 0 : SETTLE_MS);
    next = held;
  };
  window.addEventListener('devicemotion', moved);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('devicemotion', moved);
  };
}
