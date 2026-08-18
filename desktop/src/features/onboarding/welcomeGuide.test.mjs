import assert from "node:assert/strict";
import test from "node:test";

import {
  activateWelcomeTeamPersonasSequentially,
  buildWelcomeStarterCreateInput,
  pickWelcomeGuideAgent,
  pickWelcomeGuideAgentForRelay,
  pickWelcomeTeamStarterAgentForRelay,
  welcomeStarterRuntimeUpdate,
  welcomeTeammateAccessUpdate,
  welcomeTeammateHasExpectedAccess,
  WELCOME_TEAM_ID,
  WELCOME_TEAM_STARTERS,
} from "./welcomeGuide.ts";

const PUB_A = "a".repeat(64);
const PUB_B = "b".repeat(64);
const PUB_C = "c".repeat(64);
const RELAY_A = "ws://localhost:3000";
const RELAY_B = "ws://localhost:3001";

function makeAgent(overrides = {}) {
  return {
    pubkey: PUB_A,
    name: "TestAgent",
    personaId: null,
    relayUrl: RELAY_A,
    acpCommand: "buzz-acp",
    agentCommand: "buzz-agent",
    agentCommandOverride: null,
    agentArgs: [],
    mcpCommand: "buzz-dev-mcp",
    turnTimeoutSeconds: 120,
    idleTimeoutSeconds: null,
    maxTurnDurationSeconds: null,
    parallelism: 1,
    systemPrompt: null,
    model: null,
    provider: null,
    envVars: {},
    status: "stopped",
    pid: null,
    createdAt: "2026-06-11T00:00:00.000Z",
    updatedAt: "2026-06-11T00:00:00.000Z",
    lastStartedAt: null,
    lastStoppedAt: null,
    lastExitCode: null,
    lastError: null,
    logPath: "",
    startOnAppLaunch: false,
    backend: { type: "local" },
    backendAgentId: null,
    respondTo: "owner-only",
    respondToAllowlist: [],
    teamId: WELCOME_TEAM_ID,
    ...overrides,
  };
}

test("pickWelcomeGuideAgent returns null when no agents match", () => {
  const agent = makeAgent({
    name: "RandomAgent",
    pubkey: PUB_A,
    systemPrompt: "Some prompt",
  });

  assert.equal(pickWelcomeGuideAgent([agent]), null);
});

test("pickWelcomeGuideAgent returns null with no matching agents", () => {
  const agent = makeAgent({
    pubkey: PUB_A,
    personaId: "random:persona",
    status: "stopped",
  });

  assert.equal(
    pickWelcomeGuideAgent([agent]),
    null,
  );
});

test("pickWelcomeGuideAgent returns null for non-matching agents", () => {
  const agent1 = makeAgent({
    pubkey: PUB_A,
    name: "Scout",
    systemPrompt: "Some prompt",
  });
  const agent2 = makeAgent({
    pubkey: PUB_C,
    personaId: "random:persona",
  });

  assert.equal(pickWelcomeGuideAgent([agent1, agent2]), null);
});

test("pickWelcomeGuideAgentForRelay returns null with no matching agents", () => {
  const agent = makeAgent({
    pubkey: PUB_A,
    personaId: "random:persona",
    relayUrl: RELAY_A,
    status: "running",
  });

  assert.equal(
    pickWelcomeGuideAgentForRelay([agent], RELAY_B),
    null,
  );
});

test("pickWelcomeGuideAgentForRelay returns null when no agents exist", () => {
  assert.equal(
    pickWelcomeGuideAgentForRelay([], RELAY_B),
    null,
  );
});

test("starter persona activation is serialized to protect the shared store", async () => {
  const calls = [];
  let activeWrites = 0;

  await activateWelcomeTeamPersonasSequentially(
    ["builtin:test1", "builtin:test2"],
    async (personaId) => {
      assert.equal(activeWrites, 0, "activation writes must never overlap");
      activeWrites += 1;
      calls.push(personaId);
      await new Promise((resolve) => setTimeout(resolve, 1));
      activeWrites -= 1;
    },
  );

  assert.deepEqual(calls, ["builtin:test1", "builtin:test2"]);
});

test("all Welcome starters use the onboarding runtime preference", async () => {
  const claude = {
    id: "claude",
    label: "Claude",
    avatarUrl: "https://runtime/claude.png",
    availability: "available",
    command: "claude-code-acp",
    binaryPath: "/bin/claude-code-acp",
    defaultArgs: [],
    mcpCommand: null,
    installHint: "",
    installInstructionsUrl: "",
    canAutoInstall: false,
    underlyingCliPath: "/bin/claude",
  };
  const buzzAgent = {
    ...claude,
    id: "buzz-agent",
    label: "Buzz Agent",
    command: "buzz-agent",
  };

  for (const starter of WELCOME_TEAM_STARTERS) {
    const input = await buildWelcomeStarterCreateInput(
      starter,
      {
        id: starter.personaId,
        displayName: starter.name,
        systemPrompt: `${starter.name} prompt`,
        model: null,
        provider: null,
        runtime: null,
        avatarUrl: null,
        envVars: {},
        isBuiltIn: true,
        isActive: true,
      },
      [buzzAgent, claude],
      "claude",
      RELAY_A,
    );

    assert.equal(input.agentCommand, "claude-code-acp");
    assert.equal(input.harnessOverride, true);
    assert.equal(input.personaId, starter.personaId);
    assert.equal(input.teamId, WELCOME_TEAM_ID);
    assert.equal(input.relayUrl, RELAY_A);
    assert.equal(input.spawnAfterCreate, false);
    assert.equal(input.startOnAppLaunch, false);
  }
});

test("existing Welcome starter rematerializes runtime-specific fields atomically", () => {
  const existing = makeAgent({
    pubkey: PUB_A,
    personaId: "builtin:test",
    agentCommand: "claude-agent-acp",
    agentCommandOverride: "claude-agent-acp",
    agentArgs: ["--old"],
    mcpCommand: "",
    model: "claude-sonnet",
    provider: "anthropic",
  });

  assert.deepEqual(
    welcomeStarterRuntimeUpdate(existing, {
      name: "Fizz",
      agentCommand: "codex-acp",
      agentArgs: ["--new"],
      mcpCommand: "buzz-dev-mcp",
      model: "gpt-5.6-sol",
      provider: null,
    }),
    {
      pubkey: PUB_A,
      agentCommand: "codex-acp",
      harnessOverride: true,
      agentArgs: ["--new"],
      mcpCommand: "buzz-dev-mcp",
      model: "gpt-5.6-sol",
      provider: null,
    },
  );
});

test("existing Welcome starter clears stale model and provider for Claude", () => {
  const existing = makeAgent({
    personaId: "builtin:test",
    agentCommand: "codex-acp",
    agentArgs: [],
    model: "gpt-5.6-sol",
    provider: "openai",
  });

  assert.deepEqual(
    welcomeStarterRuntimeUpdate(existing, {
      name: "Fizz",
      agentCommand: "claude-agent-acp",
      agentArgs: [],
      mcpCommand: "",
    }),
    {
      pubkey: PUB_A,
      agentCommand: "claude-agent-acp",
      harnessOverride: true,
      agentArgs: [],
      mcpCommand: "",
      model: null,
      provider: null,
    },
  );
});

test("existing Welcome starter needs no update when runtime already matches", () => {
  const existing = makeAgent({
    personaId: "builtin:test",
    agentCommand: "codex-acp",
    agentArgs: ["--same"],
  });

  assert.equal(
    welcomeStarterRuntimeUpdate(existing, {
      name: "Fizz",
      agentCommand: "codex-acp",
      agentArgs: ["--same"],
      mcpCommand: "buzz-dev-mcp",
      model: null,
      provider: null,
    }),
    null,
  );
});

test("welcome team starter definitions are empty", () => {
  assert.equal(WELCOME_TEAM_ID, "builtin-team:welcome");
  assert.deepEqual(WELCOME_TEAM_STARTERS, []);
});

test("starter matching ignores user agents with a Welcome persona", () => {
  const starter = { name: "TestStarter", personaId: "builtin:test", role: "teammate" };
  const userAgent = makeAgent({
    personaId: starter.personaId,
    teamId: null,
  });

  assert.equal(
    pickWelcomeTeamStarterAgentForRelay([userAgent], starter, RELAY_A),
    null,
  );
});

test("starter matching uses persona identity rather than display name", () => {
  const starter = { name: "TestStarter", personaId: "builtin:test", role: "teammate" };
  const renamedAgent = makeAgent({
    name: "TestStarter Renamed",
    personaId: starter.personaId,
  });
  const nameOnlyAgent = makeAgent({ name: starter.name, pubkey: PUB_B });

  assert.equal(
    pickWelcomeTeamStarterAgentForRelay(
      [nameOnlyAgent, renamedAgent],
      starter,
      RELAY_A,
    ),
    renamedAgent,
  );
});

test("starter matching is relay scoped and normalizes trailing slashes", () => {
  const starter = { name: "TestStarter", personaId: "builtin:test", role: "teammate" };
  const otherRelay = makeAgent({
    personaId: starter.personaId,
    relayUrl: RELAY_B,
    status: "running",
  });
  const matchingRelay = makeAgent({
    personaId: starter.personaId,
    relayUrl: `${RELAY_A}/`,
    pubkey: PUB_B,
  });

  assert.equal(
    pickWelcomeTeamStarterAgentForRelay(
      [otherRelay, matchingRelay],
      starter,
      RELAY_A,
    ),
    matchingRelay,
  );
});

test("starter matching prefers running, then deployed instances", () => {
  const starter = { name: "TestStarter", personaId: "builtin:test", role: "teammate" };
  const stopped = makeAgent({ personaId: starter.personaId });
  const deployed = makeAgent({
    personaId: starter.personaId,
    pubkey: PUB_B,
    status: "deployed",
  });
  const running = makeAgent({
    personaId: starter.personaId,
    pubkey: PUB_C,
    status: "running",
  });

  assert.equal(
    pickWelcomeTeamStarterAgentForRelay(
      [stopped, deployed, running],
      starter,
      RELAY_A,
    ),
    running,
  );
  assert.equal(
    pickWelcomeTeamStarterAgentForRelay([stopped, deployed], starter, RELAY_A),
    deployed,
  );
});

test("owner-only-access policy accepts local Welcome teammates", () => {
  const teammate = makeAgent({
    respondTo: "owner-only",
    respondToAllowlist: [],
  });
  assert.equal(welcomeTeammateHasExpectedAccess(teammate, PUB_B, true), true);
  assert.equal(welcomeTeammateHasExpectedAccess(teammate, PUB_B, false), false);
});

test("access remediation converges for an upgraded owner-only install", () => {
  // Pre-existing installs allowlisted the lead. An owner-only build must move
  // them to owner-only, and the write it makes must satisfy the predicate, so
  // the next provisioning pass makes no further write.
  const allowlisted = makeAgent({
    respondTo: "allowlist",
    respondToAllowlist: [PUB_B],
  });
  const update = welcomeTeammateAccessUpdate(allowlisted, PUB_B, true);
  assert.deepEqual(update, {
    pubkey: PUB_A,
    respondTo: "owner-only",
    respondToAllowlist: [],
  });
  const remediated = makeAgent({
    respondTo: update.respondTo,
    respondToAllowlist: update.respondToAllowlist,
  });
  assert.equal(welcomeTeammateHasExpectedAccess(remediated, PUB_B, true), true);
  assert.equal(welcomeTeammateAccessUpdate(remediated, PUB_B, true), null);
});

test("access remediation allowlists the lead when the build is not owner-only", () => {
  const ownerOnly = makeAgent({
    respondTo: "owner-only",
    respondToAllowlist: [],
  });
  const update = welcomeTeammateAccessUpdate(ownerOnly, PUB_B, false);
  assert.deepEqual(update, {
    pubkey: PUB_A,
    respondTo: "allowlist",
    respondToAllowlist: [PUB_B],
  });
  const remediated = makeAgent({
    respondTo: update.respondTo,
    respondToAllowlist: update.respondToAllowlist,
  });
  assert.equal(
    welcomeTeammateHasExpectedAccess(remediated, PUB_B, false),
    true,
  );
  assert.equal(welcomeTeammateAccessUpdate(remediated, PUB_B, false), null);
});

test("access remediation skips a teammate that already allows the lead", () => {
  const allowlisted = makeAgent({
    respondTo: "allowlist",
    respondToAllowlist: [PUB_B, PUB_C],
  });
  assert.equal(welcomeTeammateAccessUpdate(allowlisted, PUB_B, false), null);
});

test("owner-only-access policy accepts provider Welcome teammates", () => {
  const teammate = makeAgent({
    backend: { type: "provider", id: "remote", config: {} },
    respondTo: "owner-only",
    respondToAllowlist: [],
  });
  assert.equal(welcomeTeammateHasExpectedAccess(teammate, PUB_B, true), true);
  assert.equal(welcomeTeammateHasExpectedAccess(teammate, PUB_B, false), false);
});
