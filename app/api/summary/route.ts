import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  try {
    const { context } = await request.json();
    
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json({ error: "Gemini API key is missing" }, { status: 500 });
    }

    if (!context) {
      return NextResponse.json({ summary: "No content to summarize." });
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-3-pro-preview" });

    const prompt = "You are an expert research assistant. Analyze the provided context and provide a comprehensive summary. \n\nStructure:\n1. A brief 1-2 sentence overview.\n2. 3-5 key bullet points highlighting the most important facts or insights.\n3. A concluding sentence.\n\nKeep it professional, concise, and easy to read.\n\nContext:\n" + context;

    const response = await model.generateContent(prompt);
    const summary = response.response.text();
    
    if (!summary) {
      console.error("[Summary] Empty response from Gemini");
      throw new Error("Gemini returned empty summary content");
    }
    
    return NextResponse.json({ summary });
  } catch (error) {
    console.error("[Summary] Error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unknown error" }, { status: 500 });
  }
}
