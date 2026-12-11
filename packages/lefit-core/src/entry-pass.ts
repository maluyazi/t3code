import { timestampDate } from "@bufbuild/protobuf/wkt";
import type { LeFitApi } from "./api";
import { displayError } from "./stores";

export interface EntryPassState {
  token: string;
  expiresAt?: Date;
  error: string;
  loading: boolean;
}

const initialPassState: EntryPassState = {
  token: "",
  error: "",
  loading: false,
};

export class EntryPassController {
  private state: EntryPassState = initialPassState;
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private activeStoreId = "";
  private version = 0;

  constructor(
    private readonly api: Pick<LeFitApi, "createPass">,
    private readonly rotateMs = 45_000,
  ) {}

  getState = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private update(next: EntryPassState) {
    this.state = next;
    this.listeners.forEach((listener) => listener());
  }

  start(storeId: string) {
    this.stop();
    this.activeStoreId = storeId;
    if (!storeId) {
      this.update(initialPassState);
      return;
    }
    void this.refresh();
    this.timer = setInterval(() => {
      void this.refresh();
    }, this.rotateMs);
  }

  stop() {
    this.version += 1;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  async refresh() {
    const storeId = this.activeStoreId;
    if (!storeId) return;
    const currentVersion = ++this.version;
    this.update({ ...this.state, loading: true, error: "" });
    try {
      const pass = await this.api.createPass(storeId);
      if (currentVersion !== this.version) return;
      this.update({
        token: pass.token,
        ...(pass.expiresAt ? { expiresAt: timestampDate(pass.expiresAt) } : {}),
        error: "",
        loading: false,
      });
    } catch (error) {
      if (currentVersion !== this.version) return;
      this.update({
        token: "",
        error: displayError(error),
        loading: false,
      });
    }
  }
}
