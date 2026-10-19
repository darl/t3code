import { it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { expect } from "vite-plus/test";
import { make } from "./TerminalInputSource.ts";

it.effect("restores the original source once and ignores a stale terminal blur", () =>
  Effect.gen(function* () {
    const selections: string[] = [];
    yield* Effect.scoped(
      Effect.gen(function* () {
        const source = yield* make((id) =>
          Effect.sync(() => {
            selections.push(id);
            return "russian";
          }),
        );
        yield* source.focus("one", true);
        yield* source.focus("one", true);
        yield* source.focus("two", true);
        yield* source.focus("one", false);
        expect(selections).toEqual([""]);
        yield* source.focus("two", false);
        yield* source.focus("two", false);
        expect(selections).toEqual(["", "russian"]);
      }),
    );
    expect(selections).toEqual(["", "russian"]);
  }),
);

it.effect("restores an active terminal on shutdown and saves a fresh source on reentry", () =>
  Effect.gen(function* () {
    const selections: string[] = [];
    yield* Effect.scoped(
      Effect.gen(function* () {
        let previous = "russian";
        const source = yield* make((id) =>
          Effect.sync(() => {
            selections.push(id);
            return previous;
          }),
        );
        yield* source.focus("one", true);
        yield* source.focus("one", false);
        previous = "german";
        yield* source.focus("one", true);
      }),
    );
    expect(selections).toEqual(["", "russian", "", "german"]);
  }),
);
