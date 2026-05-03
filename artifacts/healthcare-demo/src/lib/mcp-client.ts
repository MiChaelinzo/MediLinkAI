let requestId = 1;

export interface McpToolResult {
  text: string;
}

export interface SharpContext {
  patientId?: string;
  fhirBaseUrl?: string;
  fhirToken?: string;
}

async function callMcp(
  method: string,
  params: object,
  ctx: SharpContext = {},
): Promise<McpToolResult> {
  const id = requestId++;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Accept": "application/json, text/event-stream",
  };
  if (ctx.patientId) headers["x-sharp-patient-id"] = ctx.patientId;
  if (ctx.fhirBaseUrl) headers["x-sharp-fhir-base-url"] = ctx.fhirBaseUrl;
  if (ctx.fhirToken) headers["x-sharp-fhir-token"] = ctx.fhirToken;

  const res = await fetch("/api/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });

  if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);

  const text = await res.text();

  const dataLine = text
    .split("\n")
    .find((l) => l.startsWith("data: "));

  if (!dataLine) throw new Error("No data in MCP response");

  const json = JSON.parse(dataLine.replace(/^data: /, ""));

  if (json.error) throw new Error(json.error.message ?? "MCP error");

  const content = json.result?.content;
  if (Array.isArray(content) && content.length > 0) {
    return { text: content[0].text ?? "" };
  }

  return { text: JSON.stringify(json.result, null, 2) };
}

export async function listTools(ctx: SharpContext = {}) {
  return callMcp("tools/list", {}, ctx);
}

export async function callTool(
  name: string,
  args: Record<string, unknown>,
  ctx: SharpContext = {},
): Promise<McpToolResult> {
  return callMcp("tools/call", { name, arguments: args }, ctx);
}
