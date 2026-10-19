import { describe, expect, it } from "vite-plus/test";

import { buildPrContentPrompt } from "./textGenerationPrompts.ts";
import { normalizeCliError } from "./textGenerationUtils.ts";
import { buildReviewGuidePrompt } from "./textGenerationPrompts.ts";

describe("buildReviewGuidePrompt", () => {
  const input = {
    number: 42,
    title: "Add search",
    description: "",
    baseBranch: "main",
    baseCommit: "abc123",
    settledReview: "",
  };

  it("uses prepared evidence without asking the sandbox to retrieve Git data", () => {
    const { prompt } = buildReviewGuidePrompt({
      ...input,
      preparedChange: {
        patchPath: "/tmp/review evidence/change.patch",
        filesPath: "/tmp/review evidence/files.json",
      },
      stack: [
        { number: 41, title: "Index", headSha: "aaa111", state: "merged" },
        { number: 42, title: "Search", headSha: "bbb222", state: "open" },
      ],
    });
    expect(prompt).toContain('"/tmp/review evidence/change.patch"');
    expect(prompt).toContain('"/tmp/review evidence/files.json"');
    expect(prompt).toContain("old/new hunk headers for excerpt coordinates");
    expect(prompt).toContain("every changed file");
    expect(prompt).not.toContain("git diff");
    expect(prompt).not.toContain("git log");
    expect(prompt).not.toContain("git show");
  });
});

describe("normalizeCliError", () => {
  it("does not expose CLI failure details in the public error message", () => {
    const result = normalizeCliError(
      "codex",
      "generateCommitMessage",
      new Error("request failed with access_token=secret-token"),
      "Failed to generate a commit message",
    );

    expect(result.detail).toBe("Failed to generate a commit message");
    expect(result.message).not.toContain("secret-token");
  });
});

describe("buildPrContentPrompt", () => {
  const change = {
    baseBranch: "main",
    headBranch: "feature/subtract",
    commitSummary: "Add subtract helper",
    diffSummary: "math.ts | 4 ++++",
    diffPatch: "+export function subtract(a: number, b: number) {",
  };
  const requiredHeadings =
    "body must be markdown and include headings '## Summary' and '## Testing'";

  it("lets custom instructions replace the default body format", () => {
    const { prompt } = buildPrContentPrompt({
      ...change,
      policy: {
        kind: "custom",
        inferRepositoryConventions: false,
        changeRequestInstructions:
          "Always leave the PR/MR description completely empty. Do not include headings, summaries, testing notes, or attribution.",
      },
    });
    expect(prompt).toContain("Always leave the PR/MR description completely empty.");
    expect(prompt).not.toContain(requiredHeadings);
  });
});
