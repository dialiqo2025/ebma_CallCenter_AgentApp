/** Match the web campaign policy; never interpret the string "1" as enabled. */
export function getAutoAnswerAction(options: {
  enabled: boolean;
  mode?: string;
  running: boolean;
  autoCallType?: string;
  ready: boolean;
}): "manual" | "answer" | "reject" {
  if (!options.ready || !options.enabled || !["1", "3"].includes(options.mode ?? "")) return "manual";
  // The web checks presence of X-Autocalltype before rejecting a paused auto call.
  if (!options.running && options.autoCallType) return "reject";
  return "answer";
}
