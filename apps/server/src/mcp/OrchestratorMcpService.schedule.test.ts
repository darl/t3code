import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  EnvironmentId,
  IsoDateTime,
  ProjectId,
  ScheduledTaskId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { GitCommandError } from "@t3tools/contracts/git";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { type OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import { type ScheduledTask } from "@t3tools/contracts/scheduledTask";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ServerConfig from "../config.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ProviderAdapterRegistry from "../orchestration-v2/ProviderAdapterRegistry.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as RemoteDelegation from "../peer/RemoteDelegation.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as SecretRequests from "../secrets/SecretRequests.ts";
import * as ScheduledTaskService from "../scheduledTasks/ScheduledTaskService.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import type { McpInvocationScope } from "./McpInvocationContext.ts";
import { liveThreadShell } from "./McpToolAccess.testkit.ts";
import * as OrchestratorMcpService from "./OrchestratorMcpService.ts";

const projectId = ProjectId.make("project:schedule");
const threadId = ThreadId.make("thread:schedule");
const timestamp = IsoDateTime.make("2026-10-03T09:00:00.000Z");
const modelSelection = { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" };
const scope: McpInvocationScope = {
  environmentId: EnvironmentId.make("environment:schedule"),
  requestNamespace: "session:schedule",
  thread: {
    threadId,
    providerSessionId: "session:schedule",
    providerInstanceId: modelSelection.instanceId,
  },
  client: undefined,
  capabilities: new Set(["orchestration"]),
  issuedAt: 1,
};

function makeHarness(defaultBranch: string | null) {
  let stored: ScheduledTask | undefined;
  const dependencies = Layer.mergeAll(
    NodeServices.layer,
    SqlitePersistence.layerMemory.pipe(Layer.provide(NodeServices.layer)),
    NodeCrypto.layer,
    ServerConfig.layerTest(process.cwd(), { prefix: "t3-mcp-schedule-" }).pipe(
      Layer.provide(NodeServices.layer),
    ),
    ServerSettings.layerTest(),
    Layer.mock(SecretRequests.SecretRequests)({}),
    Layer.mock(RemoteDelegation.RemoteDelegation)({}),
    Layer.mock(ThreadLaunchService.ThreadLaunchService)({}),
    Layer.mock(ThreadManagementService.ThreadManagementService)({
      getThreadShell: () => Effect.succeed({ ...liveThreadShell(threadId), projectId }),
      getThreadRecords: () =>
        Effect.succeed({
          thread: {
            archivedAt: null,
            id: threadId,
            projectId,
            modelSelection,
            runtimeMode: "full-access",
            interactionMode: "default",
          },
          runs: [],
        } as unknown as OrchestrationV2ThreadProjection),
    }),
    Layer.mock(ProviderRegistry.ProviderRegistry)({}),
    Layer.mock(ProviderAdapterRegistry.ProviderAdapterRegistryV2)({}),
    Layer.mock(ProjectService.ProjectService)({
      getById: () =>
        Effect.succeedSome({
          id: projectId,
          title: "Project",
          workspaceRoot: "/repo/apps/service",
          defaultModelSelection: null,
          scripts: [],
          createdAt: timestamp,
          updatedAt: timestamp,
          deletedAt: null,
        }),
    }),
    Layer.mock(GitVcsDriver.GitVcsDriver)({
      resolvePrimaryRemoteName: () => Effect.succeed("origin"),
      resolveCommit: ({ revision }) =>
        revision === `refs/remotes/origin/${defaultBranch}`
          ? Effect.succeed({ commitSha: "abc123" })
          : Effect.fail(
              new GitCommandError({
                operation: "test",
                command: "git",
                cwd: "/repo/apps/service",
                detail: "Unknown revision",
              }),
            ),
      resolveDefaultBranchName: (cwd, remote) =>
        Effect.sync(() => {
          assert.equal(cwd, "/repo/apps/service");
          assert.equal(remote, "origin");
          return defaultBranch;
        }),
    }),
    Layer.mock(ScheduledTaskService.ScheduledTaskService)({
      list: () => Effect.sync(() => ({ tasks: stored ? [stored] : [] })),
      upsert: (input) =>
        Effect.sync(() => {
          if (input.schedule.type === "webhook") throw new Error("Unexpected webhook schedule");
          stored = {
            ...input,
            sendMode: input.sendMode ?? "queue",
            gateScript: input.gateScript ?? undefined,
            schedule: input.schedule,
            id: input.id ?? ScheduledTaskId.make("schedule:task"),
            threadId: input.threadId ?? null,
            createdBy: input.createdBy ?? "agent",
            creationSource: input.creationSource ?? "mcp",
            createdAt: timestamp,
            updatedAt: timestamp,
            nextRunAt: null,
            lastRunAt: null,
            lastRunStatus: "never",
            lastRunError: null,
            runCount: 0,
          };
          return { task: stored };
        }),
    }),
  );
  return {
    layer: OrchestratorMcpService.layer.pipe(Layer.provide(dependencies)),
    task: () => stored,
  };
}

it.effect.each(["main", "master", "trunk"])(
  "uses %s for unbound schedules and rebinding",
  (baseRef) =>
    Effect.gen(function* () {
      const harness = makeHarness(baseRef);
      yield* Effect.gen(function* () {
        const service = yield* OrchestratorMcpService.OrchestratorMcpService;
        const created = yield* service.scheduleTask(scope, {
          prompt: "Review changes",
          schedule: { type: "interval", everyMs: 60_000 },
          bindToCurrentThread: false,
        });
        assert.deepEqual(harness.task()?.workspaceStrategy, {
          type: "worktree",
          baseRef: `origin/${baseRef}`,
          startFromOrigin: true,
        });
        assert.isNull(created.boundThreadId);
        yield* service.updateScheduledTask(scope, {
          scheduledTaskId: created.scheduledTaskId,
          bindToCurrentThread: true,
        });
        assert.deepEqual(harness.task()?.workspaceStrategy, { type: "root" });
        yield* service.updateScheduledTask(scope, {
          scheduledTaskId: created.scheduledTaskId,
          bindToCurrentThread: false,
        });
        assert.deepEqual(harness.task()?.workspaceStrategy, {
          type: "worktree",
          baseRef: `origin/${baseRef}`,
          startFromOrigin: true,
        });
      }).pipe(Effect.provide(harness.layer));
    }),
);

it.effect("keeps bound schedules usable without a default branch and rejects unbinding", () =>
  Effect.gen(function* () {
    const harness = makeHarness(null);
    yield* Effect.gen(function* () {
      const service = yield* OrchestratorMcpService.OrchestratorMcpService;
      const input = {
        prompt: "Review changes",
        schedule: { type: "interval", everyMs: 60_000 },
      } as const;
      const created = yield* service.scheduleTask(scope, input);
      assert.equal(created.boundThreadId, threadId);
      const failure = yield* service
        .scheduleTask(scope, { ...input, bindToCurrentThread: false })
        .pipe(Effect.flip);
      assert.equal(failure.code, "invalid_request");
      assert.include(failure.message, "default branch");
      const rebindFailure = yield* service
        .updateScheduledTask(scope, {
          scheduledTaskId: created.scheduledTaskId,
          bindToCurrentThread: false,
        })
        .pipe(Effect.flip);
      assert.equal(rebindFailure.code, "invalid_request");
      assert.equal(harness.task()?.threadId, threadId);
    }).pipe(Effect.provide(harness.layer));
  }),
);
