// Langfuse tracing for the Claude Agent SDK (OpenTelemetry + OpenInference instrumentation).
//
// Import this module FIRST in every entry script, and import `query` / `tool` / `createSdkMcpServer`
// from here instead of from "@anthropic-ai/claude-agent-sdk": only the instrumented copies are traced.
// Credentials come from LANGFUSE_PUBLIC_KEY / LANGFUSE_SECRET_KEY / LANGFUSE_BASE_URL, which
// `node --env-file=../../.env` has already loaded by the time this module is evaluated.

import * as ClaudeAgentSDKModule from "@anthropic-ai/claude-agent-sdk";
import { ClaudeAgentSDKInstrumentation } from "@arizeai/openinference-instrumentation-claude-agent-sdk";
import { isDefaultExportSpan, LangfuseSpanProcessor, type MaskFunction } from "@langfuse/otel";
import { trace } from "@opentelemetry/api";
import { NodeSDK } from "@opentelemetry/sdk-node";

const INSTRUMENTATION_SCOPE = "@arizeai/openinference-instrumentation-claude-agent-sdk";

// Secrets must never leave the process inside a trace. Prompts, tool results and error text can all
// contain them (e.g. a tool echoing a connection string), so every exported payload is scrubbed.
const SECRET_PATTERNS: RegExp[] = [
  /sk-ant-[\w-]{10,}/g, // Anthropic API keys
  /sk-lf-[\w-]{10,}/g, // Langfuse secret keys
  /pk-lf-[\w-]{10,}/g, // Langfuse public keys
  /postgres(?:ql)?:\/\/[^\s"'<>]+/g, // connection strings, which carry the password
  /Bearer\s+[\w.~+/-]{16,}=*/g, // Authorization headers
];

function scrub(value: unknown): unknown {
  if (typeof value === "string") return SECRET_PATTERNS.reduce((s, re) => s.replace(re, "[REDACTED]"), value);
  if (Array.isArray(value)) return value.map(scrub);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrub(v)]));
  }
  return value;
}

export const maskSecrets: MaskFunction = ({ data }) => scrub(data);

const sdk = new NodeSDK({
  // By default OpenTelemetry attaches this machine's details to every trace: OS user name, host name, home-directory paths and
  // the full command line (which includes the prompt). None of that belongs in a third-party service, so detection is off.
  autoDetectResources: false,
  spanProcessors: [
    new LangfuseSpanProcessor({
      mask: maskSecrets,
      // Tag every trace so dev runs never mix with production in dashboards and evaluators.
      environment: process.env.LANGFUSE_TRACING_ENVIRONMENT ?? "development",
      // Export Langfuse's own spans plus the Agent SDK instrumentation's. HTTP and other
      // auto-instrumented spans stay out, which keeps the trace tree free of noise.
      shouldExportSpan: ({ otelSpan }) =>
        isDefaultExportSpan(otelSpan) || otelSpan.instrumentationScope.name === INSTRUMENTATION_SCOPE,
    }),
  ],
});
sdk.start();

// Created after sdk.start() so it picks up the registered tracer provider.
const instrumentation = new ClaudeAgentSDKInstrumentation({ tracerProvider: trace.getTracerProvider() });
const instrumented = instrumentation.manuallyInstrument({ ...ClaudeAgentSDKModule });

export const { query, tool, createSdkMcpServer } = instrumented;

/** Flushes buffered spans. Scripts are short-lived: without this the trace is never sent. */
export async function shutdownTracing(): Promise<void> {
  await sdk.shutdown();
}
