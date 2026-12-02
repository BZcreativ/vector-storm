export class ObjectPool<T extends object> {
  private readonly items: T[];
  private readonly itemIndices = new Map<T, number>();
  private readonly activeFlags: Uint8Array;
  private readonly freeIndices: Uint32Array;
  private freeCount: number;
  private activeItems = 0;

  constructor(capacity: number, factory: (index: number) => T) {
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new Error('Pool capacity must be a positive integer');
    }

    this.items = new Array<T>(capacity);
    this.activeFlags = new Uint8Array(capacity);
    this.freeIndices = new Uint32Array(capacity);
    this.freeCount = capacity;

    for (let index = 0; index < capacity; index += 1) {
      const item = factory(index);
      this.items[index] = item;
      this.itemIndices.set(item, index);
      this.freeIndices[index] = capacity - index - 1;
    }
  }

  get activeCount(): number {
    return this.activeItems;
  }

  acquire(): T | undefined {
    if (this.freeCount === 0) {
      return undefined;
    }

    const index = this.freeIndices[--this.freeCount];
    this.activeFlags[index] = 1;
    this.activeItems += 1;
    return this.items[index];
  }

  release(item: T): void {
    const index = this.itemIndices.get(item);
    if (index === undefined || this.activeFlags[index] === 0) {
      return;
    }

    this.activeFlags[index] = 0;
    this.freeIndices[this.freeCount] = index;
    this.freeCount += 1;
    this.activeItems -= 1;
  }

  reset(): void {
    this.activeFlags.fill(0);
    this.activeItems = 0;
    this.freeCount = this.items.length;
    for (let index = 0; index < this.items.length; index += 1) {
      this.freeIndices[index] = this.items.length - index - 1;
    }
  }

  forEachActive(callback: (item: T) => void): void;
  forEachActive<C>(callback: (item: T, context: C) => void, context: C): void;
  forEachActive<C>(callback: (item: T, context?: C) => void, context?: C): void {
    for (let index = 0; index < this.items.length; index += 1) {
      if (this.activeFlags[index] === 1) {
        callback(this.items[index], context);
      }
    }
  }
}