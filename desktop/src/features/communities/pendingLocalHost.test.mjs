import assert from "node:assert/strict";
import test from "node:test";

import {
  clearPendingLocalHost,
  readPendingLocalHost,
  setPendingLocalHost,
} from "./pendingLocalHost.ts";

// 同 machineOnboarding.test.mjs 的注入惯例：挂内存 localStorage 到 window。
function createMemoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    clear: () => values.clear(),
    key: (index) => Array.from(values.keys())[index] ?? null,
    get length() {
      return values.size;
    },
  };
}

function withFakeWindow(initial, fn) {
  const prev = globalThis.window;
  const storage = createMemoryStorage(initial);
  globalThis.window = {
    localStorage: storage,
    location: { href: "http://localhost/" },
  };
  try {
    return fn(storage);
  } finally {
    globalThis.window = prev;
  }
}

const MARKER_KEY = "buzz-pending-local-host.v1";

test("readPendingLocalHost returns null when no marker", () => {
  withFakeWindow({}, () => {
    assert.equal(readPendingLocalHost(), null);
  });
});

test("setPendingLocalHost then read round-trips", () => {
  withFakeWindow({}, () => {
    setPendingLocalHost({ communityName: "我的社区" });
    assert.deepEqual(readPendingLocalHost(), { communityName: "我的社区" });
  });
});

test("clearPendingLocalHost removes the marker", () => {
  withFakeWindow({}, () => {
    setPendingLocalHost({ communityName: "我的社区" });
    clearPendingLocalHost();
    assert.equal(readPendingLocalHost(), null);
  });
});

test("readPendingLocalHost ignores malformed marker", () => {
  withFakeWindow({ [MARKER_KEY]: "not-json{{" }, () => {
    assert.equal(readPendingLocalHost(), null);
  });
});

test("readPendingLocalHost ignores marker missing communityName", () => {
  withFakeWindow({ [MARKER_KEY]: "{}" }, () => {
    assert.equal(readPendingLocalHost(), null);
  });
});
