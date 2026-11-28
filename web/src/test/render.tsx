import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { defaultConfig, initialRuntime } from "@/domain/bench/model";
import { useAnalyzerStore } from "@/features/analyzer/analyzerStore";
import { sampleFrame } from "@/features/analyzer/samples";
import { useBenchStore } from "@/store/benchStore";
import { useLiveStore } from "@/store/liveStore";
import { DEFAULT_PREFERENCES, type Preferences, usePreferences } from "@/store/preferences";

/** Puts every singleton store back to its first-load state. */
export function resetStores(preferences: Partial<Preferences> = {}): void {
  // Tests read English text; Russian is covered by the language-switch test.
  usePreferences.setState({
    ...DEFAULT_PREFERENCES,
    locale: "en",
    ...preferences,
    gridOpen: false,
  });
  useBenchStore.setState({ config: defaultConfig(), runtime: initialRuntime(Date.now()) });
  useLiveStore.getState().reset();
  useAnalyzerStore.setState({
    input: sampleFrame("sampleRequest", "sum"),
    stream: "",
    mode: "sum",
    builder: { address: 1, commandId: 1, response: false },
  });
}

export function renderWithUser(ui: ReactElement) {
  return { user: userEvent.setup(), ...render(ui) };
}
