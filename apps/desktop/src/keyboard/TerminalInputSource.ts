import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Layer from "effect/Layer";
import * as SynchronizedRef from "effect/SynchronizedRef";
import * as DesktopEnvironment from "../app/DesktopEnvironment.ts";
import { selectInputSource } from "./MacInputSource.ts";

export class InputSourceError extends Schema.TaggedError<InputSourceError>()("InputSourceError", {
  cause: Schema.Defect(),
}) {}

export const make = Effect.fn("TerminalInputSource.make")(function* (
  select: (id: string) => Effect.Effect<string, InputSourceError>,
) {
  const state = yield* SynchronizedRef.make<{ id: string; previous: string } | null>(null);
  const focus = Effect.fn("TerminalInputSource.focus")((id: string, focused: boolean) =>
    SynchronizedRef.updateEffect(state, (current) =>
      Effect.gen(function* () {
        if (focused) {
          if (current) return { ...current, id };
          const previous = yield* select("");
          return previous ? { id, previous } : null;
        }
        if (!current || current.id !== id) return current;
        yield* select(current.previous);
        return null;
      }),
    ).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("Could not switch terminal input source", cause),
      ),
    ),
  );
  yield* Effect.addFinalizer(() =>
    SynchronizedRef.get(state).pipe(
      Effect.flatMap((current) => (current ? focus(current.id, false) : Effect.void)),
    ),
  );
  return { focus };
});

export class TerminalInputSource extends Context.Service<
  TerminalInputSource,
  {
    readonly focus: (id: string, focused: boolean) => Effect.Effect<void>;
  }
>()("@t3tools/desktop/keyboard/TerminalInputSource") {}

export const layer = Layer.effect(
  TerminalInputSource,
  Effect.gen(function* () {
    const environment = yield* DesktopEnvironment.DesktopEnvironment;
    if (environment.platform !== "darwin") return { focus: () => Effect.void };
    return yield* make((id) =>
      Effect.tryPromise({
        try: () => selectInputSource(id),
        catch: (cause) => new InputSourceError({ cause }),
      }),
    );
  }),
);
