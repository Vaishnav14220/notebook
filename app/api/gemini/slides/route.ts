import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { Source } from "@/lib/types";

// Slide outlines are text-only structured JSON. Use a text model (image models are not appropriate here).
const DEFAULT_MODEL = process.env.GEMINI_SLIDES_MODEL || "gemini-3-pro-preview";

function buildContentFromSources(sources: Source[], maxChars = 5000) {
  const payload = sources
    .filter((s) => s.status === "success" && (s.text || s.content))
    .map((s, idx) => {
      const text = (s.text || s.content || "").slice(0, maxChars);
      return `[Source ${idx + 1}] ${s.title ?? s.url}\n${text}`;
    })
    .join("\n\n");
  if (!payload) {
    throw new Error("No source text available for generation.");
  }
  return payload;
}

export async function POST(request: NextRequest) {
  try {
    const { notebookId, sources } = await request.json();

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      console.error("[Slides] Gemini API key is missing");
      return NextResponse.json(
        { error: "Gemini API key is missing" },
        { status: 500 }
      );
    }

    // Initialize Google GenAI
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: DEFAULT_MODEL });
    
    const sourceContent = buildContentFromSources(sources);
    
    // Build prompt for slide generation
    const prompt = `You are an expert presentation designer.
Create a slide deck outline based on the provided source content.

Sources:
${sourceContent}

Instructions:
- Create 5-8 slides
- Each slide should have a "title" and a list of "bullets" (2-4 bullets per slide)
- Be concise, professional, and impactful
- Do not include filler text
- Return ONLY valid JSON matching this exact structure:
{
  "slides": [
    {
      "title": "Slide Title Here",
      "bullets": ["Point 1", "Point 2", "Point 3"]
    }
  ]
}

Return ONLY the JSON, no other text.`;

    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
      },
    });
    const generatedText = result.response.text();
    if (!generatedText) {
      console.error("[Slides] No text in response parts");
      throw new Error("No text content generated");
    }

    // Parse the JSON response
    let slidesData;
    try {
      // Clean up the response (remove markdown code blocks if present)
      const cleanedText = generatedText.replace(/```json\s*|\s*```/g, '').trim();
      slidesData = JSON.parse(cleanedText);
    } catch (parseError) {
      console.error("[Slides] Failed to parse JSON:", generatedText);
      throw new Error("Invalid JSON response from Gemini");
    }

    if (!slidesData.slides || !Array.isArray(slidesData.slides)) {
      console.error("[Slides] Invalid slides structure:", slidesData);
      throw new Error("Invalid slides structure");
    }

    return NextResponse.json({
      notebookId,
      generatedAt: Date.now(),
      slides: slidesData.slides,
    });

  } catch (error) {
    console.error("[Slides] Error:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Unknown error occurred",
      },
      { status: 500 }
    );
  }
}
