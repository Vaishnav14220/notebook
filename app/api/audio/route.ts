import { NextRequest, NextResponse } from "next/server";

function parsePcmRateFromMimeType(mimeType: string): number | null {
  // Example: "audio/L16;codec=pcm;rate=24000"
  const match = /rate=(\d+)/i.exec(mimeType);
  if (!match) return null;
  const rate = Number(match[1]);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

function pcm16ToWav(pcm16le: Buffer, sampleRate: number, numChannels = 1): Buffer {
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = pcm16le.length;

  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // Audio format: PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcm16le]);
}

export async function POST(request: NextRequest) {
  try {
    const { text, voiceName, model: requestedModel, mode, language: requestedLanguage } = await request.json();

    if (!text) {
      return NextResponse.json(
        { error: "Text is required" },
        { status: 400 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error("[Audio] Gemini API key is missing");
      return NextResponse.json(
        { error: "Gemini API key is missing" },
        { status: 500 }
      );
    }

    const voice =
      (typeof voiceName === "string" && voiceName.trim().length > 0 ? voiceName.trim() : null) ||
      process.env.GEMINI_TTS_VOICE ||
      "Kore";

    const languageRaw = typeof requestedLanguage === "string" ? requestedLanguage.trim() : "";
    const language = ((): "en" | "hi" | "de" | "it" => {
      const l = languageRaw.toLowerCase();
      if (l === "hi" || l === "hi-in" || l === "hindi") return "hi";
      if (l === "de" || l === "de-de" || l === "german") return "de";
      if (l === "it" || l === "it-it" || l === "italian") return "it";
      return "en";
    })();

    const languageInstruction = ((): string => {
      switch (language) {
        case "hi":
          return "Hindi (use Devanagari script, BCP-47: hi-IN)";
        case "de":
          return "German (BCP-47: de-DE)";
        case "it":
          return "Italian (BCP-47: it-IT)";
        default:
          return "English (BCP-47: en-US)";
      }
    })();

    const isPodcast = mode === "podcast";

    // Use Gemini TTS models (flash first for narration, pro first for podcast)
    const modelCandidates = (
      isPodcast
        ? [
            (typeof requestedModel === "string" && requestedModel.trim().length > 0
              ? requestedModel.trim()
              : null) ||
              process.env.GEMINI_PODCAST_TTS_MODEL ||
              "gemini-2.5-pro-preview-tts",
            process.env.GEMINI_PODCAST_TTS_FALLBACK_MODEL || "gemini-2.5-flash-preview-tts",
          ]
        : [
            (typeof requestedModel === "string" && requestedModel.trim().length > 0
              ? requestedModel.trim()
              : null) || process.env.GEMINI_TTS_MODEL || "gemini-2.5-flash-preview-tts",
            process.env.GEMINI_TTS_FALLBACK_MODEL || "gemini-2.5-pro-preview-tts",
          ]
    ).filter((m, i, arr) => m && arr.indexOf(m) === i);

    let data: any = null;
    let lastError: { status: number; message: string } | null = null;

    let ttsInputText = String(text);
    let speechConfig: any = {
      voiceConfig: {
        prebuiltVoiceConfig: {
          voiceName: voice,
        },
      },
    };

    // For non-English narration, translate/rewrite into a natural spoken version in the target language.
    if (!isPodcast && language !== "en") {
      const narrationModel = process.env.GEMINI_AUDIO_TEXT_MODEL || "gemini-3-pro-preview";
      const narrationUrl = `https://generativelanguage.googleapis.com/v1beta/models/${narrationModel}:generateContent?key=${apiKey}`;

      const narrationPrompt = [
        `Rewrite the content below into a natural spoken narration in ${languageInstruction}.`,
        "Rules:",
        "- Output plain text only (no Markdown, no bullets, no citations).",
        "- Keep proper nouns, equations, and acronyms accurate; translate only when appropriate.",
        "- Keep it concise and pleasant to listen to.",
        "",
        "CONTENT:",
        String(text),
      ].join("\n");

      const narrationRes = await fetch(narrationUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: narrationPrompt }] }],
        }),
      });

      if (!narrationRes.ok) {
        const errorText = await narrationRes.text();
        return NextResponse.json(
          { error: errorText || "Failed to generate narration text" },
          { status: narrationRes.status }
        );
      }

      const narrationData: any = await narrationRes.json();
      const narrationParts: Array<{ text?: string }> = narrationData.candidates?.[0]?.content?.parts ?? [];
      const narrationText = narrationParts.map((p) => p.text || "").join("").trim();
      if (narrationText) ttsInputText = narrationText;
    }

    if (isPodcast) {
      const hostName = "Host";
      const guestName = "Guest";
      const hostVoice = process.env.GEMINI_PODCAST_HOST_VOICE || "Kore";
      const guestVoice = process.env.GEMINI_PODCAST_GUEST_VOICE || "Puck";

      // First, rewrite the provided text into a short multi-speaker podcast script (no markdown, no citations).
      const scriptModel = process.env.GEMINI_PODCAST_SCRIPT_MODEL || "gemini-3-pro-preview";
      const scriptUrl = `https://generativelanguage.googleapis.com/v1beta/models/${scriptModel}:generateContent?key=${apiKey}`;

      const scriptPrompt = [
        "Write a short 2-person podcast-style conversation based on the content below.",
        `Language: ${languageInstruction}. Write all dialogue content in this language.`,
        `Speakers are exactly: ${hostName} and ${guestName}.`,
        `Output must be plain text with each line formatted exactly as '${hostName}: ...' or '${guestName}: ...'.`,
        "No markdown, no bullet points, no citations, no timestamps.",
        "Aim for ~60-120 seconds of spoken audio.",
        "",
        "CONTENT:",
        String(text),
      ].join("\n");

      const scriptRes = await fetch(scriptUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: scriptPrompt }] }],
        }),
      });

      if (!scriptRes.ok) {
        const errorText = await scriptRes.text();
        return NextResponse.json(
          { error: errorText || "Failed to generate podcast script" },
          { status: scriptRes.status }
        );
      }

      const scriptData: any = await scriptRes.json();
      const scriptParts: Array<{ text?: string }> = scriptData.candidates?.[0]?.content?.parts ?? [];
      const scriptText = scriptParts.map((p) => p.text || "").join("").trim();

      if (scriptText) {
        // Wrap in the same pattern used in the docs.
        ttsInputText = `TTS the following conversation between ${hostName} and ${guestName}:\n${scriptText}`;
      }

      // Multi-speaker TTS config per docs: speechConfig.multiSpeakerVoiceConfig.speakerVoiceConfigs[].
      speechConfig = {
        multiSpeakerVoiceConfig: {
          speakerVoiceConfigs: [
            {
              speaker: hostName,
              voiceConfig: { prebuiltVoiceConfig: { voiceName: hostVoice } },
            },
            {
              speaker: guestName,
              voiceConfig: { prebuiltVoiceConfig: { voiceName: guestVoice } },
            },
          ],
        },
      };
    }

    const requestBody = {
      contents: [{ role: "user", parts: [{ text: ttsInputText }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig,
      },
    };

    for (const model of modelCandidates) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

      for (let attempt = 0; attempt < 2; attempt += 1) {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(requestBody),
        });

        if (!response.ok) {
          const errorText = await response.text();
          lastError = { status: response.status, message: errorText || "Failed to generate audio" };

          // Retry transient server errors once per model.
          if (response.status >= 500 && attempt === 0) {
            await new Promise((r) => setTimeout(r, 300));
            continue;
          }

          break;
        }

        data = await response.json();
        break;
      }

      if (data) break;
    }

    if (!data) {
      return NextResponse.json(
        { error: lastError?.message || "Failed to generate audio" },
        { status: lastError?.status || 500 }
      );
    }
    
    // Extract audio from response:
    // candidates[0].content.parts[*].inlineData.data
    const parts: Array<any> = data.candidates?.[0]?.content?.parts ?? [];
    const part = parts.find((p) => p?.inlineData?.data);
    
    if (!part?.inlineData?.data) {
      return NextResponse.json({ error: "No audio data generated" }, { status: 500 });
    }

    const audioBase64 = part.inlineData.data;
    const rawMimeType = (part.inlineData.mimeType as string | undefined) || "application/octet-stream";
    const mimeType = rawMimeType.trim();
    const audioBuffer = Buffer.from(audioBase64, "base64");

    // Browsers generally can't play raw PCM returned as audio/L16. Wrap it in a WAV container.
    // Per Gemini docs, decode as s16le at the reported sample rate (commonly 24000 Hz).
    const mimeTypeBase = mimeType.split(";")[0]?.toLowerCase();
    if (mimeTypeBase === "audio/l16") {
      const sampleRate = parsePcmRateFromMimeType(mimeType) ?? 24000;
      const wav = pcm16ToWav(audioBuffer, sampleRate, 1);
      const wavBody = new Uint8Array(wav);

      return new NextResponse(wavBody, {
        headers: {
          "Content-Type": "audio/wav",
          "Content-Length": wav.byteLength.toString(),
          "Cache-Control": "no-store",
        },
      });
    }

    const audioBody = new Uint8Array(audioBuffer);

    return new NextResponse(audioBody, {
      headers: {
        "Content-Type": mimeType,
        "Content-Length": audioBuffer.byteLength.toString(),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[Audio] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
