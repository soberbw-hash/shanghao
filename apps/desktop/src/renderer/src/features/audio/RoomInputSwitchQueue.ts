/** Serialize switches within one room, but never let an old room block a new one. */
export class RoomInputSwitchQueue {
  private generation?: number;
  private tail: Promise<unknown> = Promise.resolve();

  enqueue<T>(generation: number, work: () => Promise<T>): Promise<T> {
    if (this.generation !== generation) {
      this.generation = generation;
      this.tail = Promise.resolve();
    }
    const operation = this.tail.then(work);
    this.tail = operation.catch(() => undefined);
    return operation;
  }
}
