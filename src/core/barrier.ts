/** Waits for `count` arrivals (or `timeoutMs` after the first), then resolves every caller with all arrivals so far. */
export class Barrier<T> {
  private readonly arrivals = new Map<number, T>();
  private readonly waiters: Array<(m: Map<number, T>) => void> = [];
  private timer: NodeJS.Timeout | null = null;
  private done = false;

  constructor(
    private count: number,
    private readonly timeoutMs: number,
  ) {}

  arrive(id: number, value: T): Promise<Map<number, T>> {
    if (this.done) return Promise.resolve(new Map(this.arrivals));
    this.arrivals.set(id, value);
    const p = new Promise<Map<number, T>>((r) => this.waiters.push(r));
    if (this.arrivals.size >= this.count) this.release();
    else if (!this.timer) {
      this.timer = setTimeout(() => this.release(), this.timeoutMs);
      this.timer.unref();
    }
    return p;
  }

  /** A branch that fails before arriving must still let the others through. */
  withdraw(): void {
    if (this.done) return;
    this.count--;
    if (this.arrivals.size >= this.count) this.release();
  }

  private release(): void {
    if (this.done) return;
    this.done = true;
    if (this.timer) clearTimeout(this.timer);
    const snapshot = new Map(this.arrivals);
    for (const w of this.waiters.splice(0)) w(snapshot);
  }
}
