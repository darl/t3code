import { SourceControlProviderKind } from "@t3tools/contracts/sourceControl";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { SourceControlProviderError, type ChangeRequest } from "@t3tools/contracts/sourceControl";

import * as ArcanumCli from "./ArcanumCli.ts";
import * as SourceControlProvider from "@t3tools/source-control-core/server/SourceControlProvider";
import {
  providerAuth,
  type SourceControlAuthProbeInput,
  type SourceControlCliDiscoverySpec,
} from "@t3tools/source-control-core/server/discovery";

const ARCANUM_HOST = "a.yandex-team.ru";

function toChangeRequest(summary: ArcanumCli.ArcanumPullRequestSummary): ChangeRequest {
  return {
    provider: SourceControlProviderKind.make("arcanum"),
    number: summary.number,
    title: summary.title,
    url: summary.url,
    baseRefName: summary.baseRefName,
    headRefName: summary.headRefName,
    state: summary.state,
    updatedAt: summary.updatedAt,
  };
}

// arc token show works outside mounts, but its stdout is the secret: expose only token presence and static auth text.
function parseArcanumAuth(input: SourceControlAuthProbeInput) {
  if (input.exitCode === 0 && input.stdout.trim().length > 0) {
    return providerAuth({ status: "authenticated", host: ARCANUM_HOST });
  }

  return providerAuth({
    status: "unauthenticated",
    host: ARCANUM_HOST,
    detail: "Run `arc token store` on the server host to authenticate the arc CLI.",
  });
}

export const discovery = {
  type: "cli",
  kind: SourceControlProviderKind.make("arcanum"),
  label: "Arcanum",
  executable: "arc",
  versionArgs: ["--version"],
  authArgs: ["token", "show"],
  parseAuth: parseArcanumAuth,
  installHint:
    "Install the arc command-line tool and run `arc token store` to authenticate with Arcanum.",
} satisfies SourceControlCliDiscoverySpec;

export const make = Effect.gen(function* () {
  const arcanum = yield* ArcanumCli.ArcanumCli;

  return SourceControlProvider.SourceControlProvider.of({
    kind: SourceControlProviderKind.make("arcanum"),
    listChangeRequests: Effect.fn("ArcanumSourceControlProvider.listChangeRequests")((input) =>
      arcanum
        .listPullRequests({
          cwd: input.cwd,
          headBranch: SourceControlProvider.sourceBranch(input),
          state: input.state,
        })
        .pipe(
          Effect.map((items) => items.map(toChangeRequest)),
          Effect.mapError(
            (error) =>
              new SourceControlProviderError({
                provider: SourceControlProviderKind.make("arcanum"),
                operation: "listChangeRequests",
                command: error.command,
                cwd: input.cwd,
                reference: SourceControlProvider.transportSafeSourceControlErrorValue(
                  input.headSelector,
                ),
                detail: error.detail,
                cause: error,
              }),
          ),
        ),
    ),
    getChangeRequest: Effect.fn("ArcanumSourceControlProvider.getChangeRequest")((input) =>
      arcanum.getPullRequest(input).pipe(
        Effect.map(toChangeRequest),
        Effect.mapError(
          (error) =>
            new SourceControlProviderError({
              provider: SourceControlProviderKind.make("arcanum"),
              operation: "getChangeRequest",
              command: error.command,
              cwd: input.cwd,
              reference: SourceControlProvider.transportSafeSourceControlErrorValue(
                input.reference,
              ),
              detail: error.detail,
              cause: error,
            }),
        ),
      ),
    ),
    createChangeRequest: Effect.fn("ArcanumSourceControlProvider.createChangeRequest")((input) =>
      arcanum
        .createPullRequest({
          cwd: input.cwd,
          baseBranch: input.target?.refName ?? input.baseRefName,
          title: input.title,
          bodyFile: input.bodyFile,
        })
        .pipe(
          Effect.mapError(
            (error) =>
              new SourceControlProviderError({
                provider: SourceControlProviderKind.make("arcanum"),
                operation: "createChangeRequest",
                command: error.command,
                cwd: input.cwd,
                reference: SourceControlProvider.transportSafeSourceControlErrorValue(
                  input.headSelector,
                ),
                detail: error.detail,
                cause: error,
              }),
          ),
        ),
    ),
    // Arcadia is a single monorepo: repositories are never cloned or created
    // through the hosting provider, so both repository operations are
    // permanent, clean unsupported errors.
    getRepositoryCloneUrls: (input) =>
      new SourceControlProviderError({
        provider: SourceControlProviderKind.make("arcanum"),
        operation: "getRepositoryCloneUrls",
        cwd: input.cwd,
        repository: SourceControlProvider.transportSafeSourceControlErrorValue(input.repository),
        detail: "Arcanum does not support repository lookup; Arcadia is mounted via arc.",
      }),
    createRepository: (input) =>
      new SourceControlProviderError({
        provider: SourceControlProviderKind.make("arcanum"),
        operation: "createRepository",
        cwd: input.cwd,
        repository: SourceControlProvider.transportSafeSourceControlErrorValue(input.repository),
        detail: "Arcanum does not support repository creation; Arcadia is mounted via arc.",
      }),
    getDefaultBranch: Effect.fn("ArcanumSourceControlProvider.getDefaultBranch")((input) =>
      arcanum.getDefaultBranch(input).pipe(
        Effect.mapError(
          (error) =>
            new SourceControlProviderError({
              provider: SourceControlProviderKind.make("arcanum"),
              operation: "getDefaultBranch",
              command: error.command,
              cwd: input.cwd,
              detail: error.detail,
              cause: error,
            }),
        ),
      ),
    ),
    checkoutChangeRequest: Effect.fn("ArcanumSourceControlProvider.checkoutChangeRequest")(
      (input) =>
        arcanum.checkoutPullRequest(input).pipe(
          Effect.mapError(
            (error) =>
              new SourceControlProviderError({
                provider: SourceControlProviderKind.make("arcanum"),
                operation: "checkoutChangeRequest",
                command: error.command,
                cwd: input.cwd,
                reference: SourceControlProvider.transportSafeSourceControlErrorValue(
                  input.reference,
                ),
                detail: error.detail,
                cause: error,
              }),
          ),
        ),
    ),
  });
});

export const layer = Layer.effect(SourceControlProvider.SourceControlProvider, make);
