import { ASSISTANT_TOOLS, runTool, type ToolContext } from "@/lib/assistant/tools";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface ProviderResult {
  text: string;
  toolsUsed: string[];
}

const MAX_STEPS = 6;
const MAX_TOOL_RESULT_CHARS = 12_000;
const REQUEST_TIMEOUT_MS = 30_000;

/** The tool's answer, or a short note when it is too large to hand to a model. Always valid JSON. */
function toolResult(name: string, args: unknown, context: ToolContext): unknown {
  const result = runTool(name, args, context);
  const json = JSON.stringify(result);
  return json.length > MAX_TOOL_RESULT_CHARS ? { truncated: true, note: "The result was too large. Ask again with narrower filters.", preview: json.slice(0, 6000) } : result;
}

function asToolOutput(name: string, args: unknown, context: ToolContext): string {
  return JSON.stringify(toolResult(name, args, context));
}

function parseArgs(raw: unknown): unknown {
  if (typeof raw !== "string") return raw ?? {};
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
}

interface Common {
  system: string;
  history: ChatTurn[];
  context: ToolContext;
  fetchImpl?: typeof fetch;
}

// ─── OpenAI ─────────────────────────────────────────────────────
export async function runOpenAi({ apiKey, model, baseUrl, system, history, context, fetchImpl = fetch }: Common & { apiKey: string; model: string; baseUrl: string }): Promise<ProviderResult> {
  const messages: Record<string, unknown>[] = [{ role: "system", content: system }, ...history.map((turn) => ({ role: turn.role, content: turn.content }))];
  const tools = ASSISTANT_TOOLS.map((tool) => ({ type: "function", function: { name: tool.name, description: tool.description, parameters: tool.parameters } }));
  const used: string[] = [];

  for (let step = 0; step < MAX_STEPS; step += 1) {
    const response = await fetchImpl(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages, tools, tool_choice: "auto", temperature: 0.2 }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`OpenAI request failed with status ${response.status}`);
    const data = (await response.json()) as { choices?: { message?: { content?: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[] };
    const message = data.choices?.[0]?.message;
    if (!message) throw new Error("OpenAI returned no message");

    if (message.tool_calls?.length) {
      messages.push(message as Record<string, unknown>);
      for (const call of message.tool_calls) {
        used.push(call.function.name);
        messages.push({ role: "tool", tool_call_id: call.id, content: asToolOutput(call.function.name, parseArgs(call.function.arguments), context) });
      }
      continue;
    }
    return { text: (message.content ?? "").trim(), toolsUsed: [...new Set(used)] };
  }
  throw new Error("The assistant used too many steps");
}

// ─── Gemini ─────────────────────────────────────────────────────
type GeminiPart = { text?: string; functionCall?: { name: string; args?: unknown }; functionResponse?: { name: string; response: unknown } };

export async function runGemini({ apiKey, model, baseUrl, system, history, context, fetchImpl = fetch }: Common & { apiKey: string; model: string; baseUrl: string }): Promise<ProviderResult> {
  const contents: { role: "user" | "model"; parts: GeminiPart[] }[] = history.map((turn) => ({ role: turn.role === "user" ? "user" : "model", parts: [{ text: turn.content }] }));
  const declarations = ASSISTANT_TOOLS.map((tool) => ({ name: tool.name, description: tool.description, parameters: tool.parameters }));
  const used: string[] = [];

  for (let step = 0; step < MAX_STEPS; step += 1) {
    const response = await fetchImpl(`${baseUrl}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        tools: [{ functionDeclarations: declarations }],
        generationConfig: { temperature: 0.2 },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Gemini request failed with status ${response.status}`);
    const data = (await response.json()) as { candidates?: { content?: { parts?: GeminiPart[] } }[] };
    const parts = data.candidates?.[0]?.content?.parts;
    if (!parts) throw new Error("Gemini returned no content");

    const calls = parts.filter((part) => part.functionCall);
    if (calls.length) {
      contents.push({ role: "model", parts });
      contents.push({
        role: "user",
        parts: calls.map((part) => {
          const call = part.functionCall!;
          used.push(call.name);
          return { functionResponse: { name: call.name, response: { result: toolResult(call.name, call.args ?? {}, context) } } };
        }),
      });
      continue;
    }
    return { text: parts.map((part) => part.text ?? "").join("").trim(), toolsUsed: [...new Set(used)] };
  }
  throw new Error("The assistant used too many steps");
}
