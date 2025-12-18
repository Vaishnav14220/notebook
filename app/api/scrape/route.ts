import { NextRequest, NextResponse } from "next/server";
import { Hyperbrowser } from "@hyperbrowser/sdk";

export async function POST(request: NextRequest) {
  try {
    const { url } = await request.json();
    
    if (!url) {
      return NextResponse.json(
        { error: "URL is required" },
        { status: 400 }
      );
    }

    const apiKey = process.env.HYPERBROWSER_API_KEY;
    
    if (!apiKey) {
      return NextResponse.json(
        { error: "Hyperbrowser API key is missing" },
        { status: 500 }
      );
    }

    const client = new Hyperbrowser({ apiKey });

    const scrapeResult = await client.scrape.startAndWait({
      url,
      sessionOptions: {
        useProxy: false,
        solveCaptchas: false,
      },
    });

    // Extract data from the result
    const data = scrapeResult.data as any;
    const title = data?.metadata?.title || new URL(url).hostname;
    const content = data?.markdown || data?.text || "";
    const text = data?.text || data?.markdown || "";

    // Upload to Gemini File Search Store
    let fileSearchDocumentName: string | null = null;
    const geminiApiKey = process.env.GEMINI_API_KEY;
    
    if (geminiApiKey && text.trim()) {
      try {
        // Get or create FileSearchStore (use the current request origin so it works on any port)
        const origin = new URL(request.url).origin;
        const storeRes = await fetch(`${origin}/api/file-search-store`);
        const storeData = await storeRes.json();
        
        if (storeRes.ok && storeData.name) {
          // Upload text as a file to File Search Store
          const uploadUrl = `https://generativelanguage.googleapis.com/upload/v1beta/${storeData.name}:uploadDocument?key=${geminiApiKey}`;
          
          const boundary = '----WebKitFormBoundary' + Math.random().toString(36);
          const fileContent = `Title: ${title}\n\nURL: ${url}\n\n${text}`;
          
          const body = [
            `--${boundary}`,
            'Content-Disposition: form-data; name="metadata"',
            'Content-Type: application/json; charset=UTF-8',
            '',
            JSON.stringify({ displayName: title }),
            `--${boundary}`,
            `Content-Disposition: form-data; name="file"; filename="${title}.txt"`,
            'Content-Type: text/plain',
            '',
            fileContent,
            `--${boundary}--`,
          ].join('\r\n');

          const uploadRes = await fetch(uploadUrl, {
            method: 'POST',
            headers: {
              'Content-Type': `multipart/related; boundary=${boundary}`,
            },
            body,
          });

          if (uploadRes.ok) {
            const uploadData = await uploadRes.json();
            fileSearchDocumentName = uploadData.document?.name || null;
            console.log('[Scrape] Uploaded to File Search:', fileSearchDocumentName);
          } else {
            console.error('[Scrape] File Search upload failed:', await uploadRes.text());
          }
        }
      } catch (fsError) {
        console.error('[Scrape] File Search error:', fsError);
      }
    }

    return NextResponse.json({
      title,
      content,
      text,
      url,
      fileSearchDocumentName,
    });
  } catch (error) {
    console.error("[Scrape] Error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Unknown error occurred",
      },
      { status: 500 }
    );
  }
}
