import { NextRequest, NextResponse } from "next/server";

type ChatSource = {
  title?: string;
  uri?: string;
};

export async function POST(request: NextRequest) {
  try {
    const { messages, context, fileSearchStoreName, sources } = await request.json();

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Gemini API key is missing" },
        { status: 500 }
      );
    }

    const model = process.env.GEMINI_CHAT_MODEL || "gemini-3-flash-preview";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    const sourceList: ChatSource[] = Array.isArray(sources) ? sources : [];
    const citations = sourceList.map((source) => ({
      startIndex: 0,
      endIndex: 0,
      source: {
        title: source.title,
        uri: source.uri,
      },
    }));

    const sourcesBlock =
      sourceList.length > 0
        ? `\n\nSources (cite using [n] where n is the source number):\n${sourceList
            .map((s, i) => `[${i + 1}] ${s.title || "Untitled"}${s.uri ? ` - ${s.uri}` : ""}`)
            .join("\n")}\n`
        : "";

    const systemPrompt = `You are HyperbookLM, an advanced research assistant.
${context ? `You have access to the following source context:\n${context}\n` : ""}
Answer the user's questions based on available context.
Always include inline citations at the end of EVERY non-empty line in your answer using [n] (example: "... sentence. [1] [3]").
Only cite from the provided Sources list.
Be concise, helpful, and professional.

Format your response as GitHub-flavored Markdown. Use headings and bullet lists where helpful. For math, use LaTeX wrapped in $...$ or $$...$$.
${sourcesBlock}`;

    const contents = (messages as Array<{ role: string; content: string }>).map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

    const tools = fileSearchStoreName
      ? [
          {
            fileSearch: {
              fileSearchStoreNames: [fileSearchStoreName],
            },
          },
        ]
      : undefined;

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        tools,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return NextResponse.json({ error: errorText || "Chat failed" }, { status: response.status });
    }

    const data: any = await response.json();
    const parts: Array<{ text?: string }> = data.candidates?.[0]?.content?.parts ?? [];
    const text: string = parts.map((p) => p.text || "").join("");

    // If the model forgets citations, add a conservative default at end of each non-empty line.
    // This ensures the UI can show per-line citation bubbles, even when the model misses them.
    const content =
      citations.length > 0
        ? text
            .split("\n")
            .map((line) => (line.trim().length > 0 && !/\[\d+\]/.test(line) ? `${line} [1]` : line))
            .join("\n")
        : text;

    return NextResponse.json({ content, citations });
  } catch (error) {
    console.error("[Chat] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
