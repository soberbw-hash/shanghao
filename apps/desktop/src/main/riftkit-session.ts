export interface ManagedRiftKit {
  isRunning: () => boolean;
  close: () => Promise<void>;
}

export interface RiftKitLaunchScope {
  stillWanted: () => boolean;
  adopt: (process: ManagedRiftKit) => Promise<void>;
}

/** Tracks only the RiftKit process launched for a signed-in ShangHao session. */
export class RiftKitSession {
  private account?: string;
  private enabled = false;
  private league = false;
  private attempted = false;
  private generation = 0;
  private changed = false;
  private process?: ManagedRiftKit;
  private processGeneration?: number;
  private pending?: Promise<void>;
  private manualLaunch?: { generation: number; done: Promise<void> };
  private stopping = false;

  constructor(
    private readonly launch: (stillWanted: () => boolean) => Promise<ManagedRiftKit | undefined>,
  ) {}

  get hasWork(): boolean {
    return Boolean(this.pending || this.manualLaunch || this.process?.isRunning());
  }

  sync(account: string | undefined, enabled: boolean, league: boolean): Promise<void> {
    const sessionChanged = this.account !== account || this.enabled !== enabled;
    if (!sessionChanged && this.league === league) return this.pending ?? Promise.resolve();
    if (sessionChanged) this.generation++;
    if (sessionChanged || league) this.attempted = false;
    this.account = account;
    this.enabled = enabled;
    this.league = league;
    return this.reconcile();
  }

  installed(): void {
    this.attempted = false;
    void this.reconcile();
  }

  async open<T>(open: (scope?: RiftKitLaunchScope) => Promise<T>): Promise<T> {
    if (this.stopping || !this.enabled || !this.account) return open();
    if (this.manualLaunch) throw new Error("riftkit_operation_in_progress");
    const generation = this.generation;
    const stillWanted = () => this.generation === generation;
    const work = open({
      stillWanted,
      adopt: (process) => this.adopt(process, generation, stillWanted),
    });
    this.manualLaunch = {
      generation,
      done: work.then(
        () => undefined,
        () => undefined,
      ),
    };
    try {
      return await work;
    } finally {
      this.manualLaunch = undefined;
      if (stillWanted()) void this.reconcile();
    }
  }

  stop(): Promise<void> {
    this.stopping = true;
    this.generation++;
    return this.reconcile();
  }

  private reconcile(): Promise<void> {
    this.changed = true;
    this.pending ??= Promise.resolve().then(async () => {
      try {
        while (this.changed) {
          this.changed = false;
          await this.reconcileOnce().catch(() => undefined);
        }
      } finally {
        this.pending = undefined;
      }
    });
    return this.pending;
  }

  private async reconcileOnce(): Promise<void> {
    if (this.manualLaunch && this.manualLaunch.generation !== this.generation)
      await this.manualLaunch.done;
    if (this.process && this.processGeneration !== this.generation) {
      const process = this.process;
      this.process = undefined;
      this.processGeneration = undefined;
      await process.close();
    }
    if (
      this.stopping ||
      !this.enabled ||
      !this.account ||
      !this.league ||
      this.attempted ||
      this.manualLaunch ||
      this.process?.isRunning()
    )
      return;
    this.attempted = true;
    const generation = this.generation;
    const wanted = () => this.generation === generation && this.league;
    const process = await this.launch(wanted);
    if (!process) return;
    await this.adopt(process, generation, wanted);
  }

  private async adopt(process: ManagedRiftKit, generation: number, wanted: () => boolean) {
    if (!wanted() || this.process?.isRunning()) await process.close();
    else {
      this.process = process;
      this.processGeneration = generation;
    }
  }
}
