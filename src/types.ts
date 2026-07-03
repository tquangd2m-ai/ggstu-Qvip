export type StepStatus = "idle" | "running" | "completed" | "failed";

export interface PromptStep {
  id: string;
  title: string;
  prompt: string;
  status: StepStatus;
  result: string;
}

export interface Preset {
  id: string;
  name: string;
  description: string;
  steps: PromptStep[];
}

export interface OAuthTokens {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope: string;
  token_type: string;
}

export interface UserProfile {
  email: string;
  name: string;
  picture?: string;
}

class SafeMemoryStorage {
  private store: Record<string, string> = {};

  getItem(key: string): string | null {
    return Object.prototype.hasOwnProperty.call(this.store, key) ? this.store[key] : null;
  }

  setItem(key: string, value: string): void {
    this.store[key] = String(value);
  }

  removeItem(key: string): void {
    delete this.store[key];
  }

  clear(): void {
    this.store = {};
  }

  get length(): number {
    return Object.keys(this.store).length;
  }

  key(index: number): string | null {
    const keys = Object.keys(this.store);
    return index >= 0 && index < keys.length ? keys[index] : null;
  }
}

let storage: Storage;
try {
  const testKey = "__storage_test__";
  window.localStorage.setItem(testKey, testKey);
  window.localStorage.removeItem(testKey);
  storage = window.localStorage;
} catch (e) {
  console.warn("localStorage is not accessible in this environment. Falling back to in-memory storage.");
  storage = new SafeMemoryStorage() as any;
}

export const safeStorage = storage;
