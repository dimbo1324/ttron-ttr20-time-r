import { create } from "zustand";
import type { ChecksumMode } from "@/domain/ft12";
import { type BuilderInput, sampleFrame } from "./samples";

/** Analyzer inputs live outside the card so flipping away does not lose them. */
interface AnalyzerState {
  input: string;
  stream: string;
  mode: ChecksumMode;
  builder: BuilderInput;
  setInput: (input: string) => void;
  setStream: (stream: string) => void;
  setMode: (mode: ChecksumMode) => void;
  patchBuilder: (patch: Partial<BuilderInput>) => void;
}

export const useAnalyzerStore = create<AnalyzerState>()((set) => ({
  input: sampleFrame("sampleRequest", "sum"),
  stream: "",
  mode: "sum",
  builder: { address: 1, commandId: 1, response: false },
  setInput: (input) => set({ input }),
  setStream: (stream) => set({ stream }),
  setMode: (mode) => set({ mode }),
  patchBuilder: (patch) => set((s) => ({ builder: { ...s.builder, ...patch } })),
}));
