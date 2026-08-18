import assert from "node:assert/strict";
import test from "node:test";

import {
  DOWNLOAD_PHASES,
  PHASE_LABELS,
  formatBytes,
  progressPercent,
} from "./localHostProgress.ts";

test("PHASE_LABELS covers every LocalHostPhase", () => {
  assert.equal(PHASE_LABELS["postgres-download"], "正在下载 PostgreSQL…");
  assert.equal(PHASE_LABELS["relay-start"], "正在启动 relay…");
  assert.equal(PHASE_LABELS.ready, "正在完成…");
});

test("DOWNLOAD_PHASES includes only the three download phases", () => {
  assert.ok(DOWNLOAD_PHASES.has("postgres-download"));
  assert.ok(DOWNLOAD_PHASES.has("redis-download"));
  assert.ok(DOWNLOAD_PHASES.has("minio-download"));
  assert.ok(!DOWNLOAD_PHASES.has("relay-start"));
  assert.ok(!DOWNLOAD_PHASES.has("ready"));
});

test("formatBytes renders MB with no decimals and KB floor of 1", () => {
  assert.equal(formatBytes(1024 * 1024), "1 MB");
  assert.equal(formatBytes(430 * 1024 * 1024), "430 MB");
  assert.equal(formatBytes(0), "1 KB");
  assert.equal(formatBytes(512), "1 KB");
});

test("progressPercent returns null when phase is not a download", () => {
  assert.equal(
    progressPercent("relay-start", { downloadedBytes: 100, totalBytes: 200 }),
    null,
  );
});

test("progressPercent returns null while totalBytes is unknown", () => {
  assert.equal(
    progressPercent("postgres-download", {
      downloadedBytes: 100,
      totalBytes: null,
    }),
    null,
  );
});

test("progressPercent caps at 100 and rounds", () => {
  assert.equal(
    progressPercent("postgres-download", {
      downloadedBytes: 50,
      totalBytes: 200,
    }),
    25,
  );
  assert.equal(
    progressPercent("postgres-download", {
      downloadedBytes: 200,
      totalBytes: 100,
    }),
    100,
  );
});
