import { GoogleGenerativeAI } from "@google/generative-ai";
import { Source } from "../types";

const MODEL = "gemini-3-flash-preview";

interface StreamCallbacks {
  onStart?: () => void;
  onToken?: (token: string) => void;
  onComplete?: (fullText: string) => void;
  onError?: (error: Error) => void;
}

export async function streamChatCompletion(
  userMessage: string,
  sources: Source[],
  callbacks: StreamCallbacks
): Promise<void> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    const error = new Error(
      "Gemini API key is missing. Please set GEMINI_API_KEY in your .env.local file."
    );
    callbacks.onError?.(error);
    throw error;
  }

  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: MODEL });

  const sourcesContext = sources
    .map((source, index) => {
      const body = source.content ?? source.text ?? "";
      return `[Source ${index + 1}: ${source.title ?? source.url}]\nURL: ${
        source.url
      }\n\n${body}\n\n---\n`;
    })
    .join("\n");

  const systemPrompt = `You are a helpful AI assistant analyzing documents provided by the user.

The user has provided ${sources.length} source document(s). When answering questions:
1. Base your answers on the provided sources
2. Include inline citations using the format (Source N) where N is the source number
3. If the answer cannot be found in the sources, say so clearly
4. Be concise and accurate
5. When citing, place the citation immediately after the relevant statement

Here are the sources:

${sourcesContext}`;

  try {
    callbacks.onStart?.();

    const fullPrompt = `${systemPrompt}\n\nUser: ${userMessage}`;

    const result = await model.generateContentStream(fullPrompt);

    let fullText = "";

    for await (const chunk of result.stream) {
      const text = chunk.text();
      if (text) {
        fullText += text;
        callbacks.onToken?.(text);
      }
    }

    callbacks.onComplete?.(fullText);
  } catch (error) {
    const err =
      error instanceof Error ? error : new Error("Unknown error occurred");
    callbacks.onError?.(err);
    throw err;
  }
}
