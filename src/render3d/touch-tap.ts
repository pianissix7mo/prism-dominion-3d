type TouchSample = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY'>;
type PointerId = Pick<PointerEvent, 'pointerId'>;

// Camera gestures remain OrbitControls' responsibility. This tracker only
// decides whether a completed single-finger gesture can click the board.
export class TouchTapTracker {
  private active = new Map<number, { x: number; y: number }>();
  private blocked = false;

  down(e: TouchSample): void {
    this.active.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.active.size > 1) this.blocked = true;
  }

  move(e: TouchSample): void {
    const start = this.active.get(e.pointerId);
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 12) {
      this.blocked = true;
    }
  }

  up(e: TouchSample): boolean {
    if (!this.active.has(e.pointerId)) return false;
    this.move(e);
    const tap = !this.blocked && this.active.size === 1;
    this.active.delete(e.pointerId);
    if (!this.active.size) this.blocked = false;
    return tap;
  }

  cancel(e: PointerId): void {
    if (!this.active.delete(e.pointerId)) return;
    // Do not allow a remaining finger to become a tap after cancellation.
    this.blocked = this.active.size > 0;
  }
}
