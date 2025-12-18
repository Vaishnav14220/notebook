import { NextRequest, NextResponse } from "next/server";

/**
 * Get or create the app's global FileSearchStore
 */
let cachedStore: { name: string; displayName: string } | null = null;
let inFlight: Promise<{ name: string; displayName: string }> | null = null;

async function getOrCreateStore(apiKey: string): Promise<{ name: string; displayName: string }> {
  if (cachedStore) return cachedStore;
  if (inFlight) return inFlight;

  inFlight = (async () => {
    // List existing stores
    const listUrl = `https://generativelanguage.googleapis.com/v1beta/fileSearchStores?key=${apiKey}`;
    const listRes = await fetch(listUrl);

    if (!listRes.ok) {
      const errorText = await listRes.text();
      console.error("[FileSearchStore] List error:", listRes.status, errorText);
      throw new Error("Failed to list file search stores");
    }

    const listData = await listRes.json();

    // Check if we already have a store named "hyperbooklm-store"
    const existingStore = listData.fileSearchStores?.find(
      (store: any) => store.displayName === "hyperbooklm-store"
    );

    if (existingStore?.name) {
      return { name: existingStore.name, displayName: existingStore.displayName };
    }

    // Create new store
    const createUrl = `https://generativelanguage.googleapis.com/v1beta/fileSearchStores?key=${apiKey}`;
    const createRes = await fetch(createUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        displayName: "hyperbooklm-store",
      }),
    });

    if (!createRes.ok) {
      const errorText = await createRes.text();
      console.error("[FileSearchStore] Create error:", createRes.status, errorText);
      throw new Error("Failed to create file search store");
    }

    const createData = await createRes.json();
    return { name: createData.name, displayName: createData.displayName };
  })()
    .then((store) => {
      cachedStore = store;
      return store;
    })
    .finally(() => {
      inFlight = null;
    });

  return inFlight;
}

export async function GET(request: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Gemini API key is missing" },
        { status: 500 }
      );
    }

    const store = await getOrCreateStore(apiKey);
    return NextResponse.json({
      name: store.name,
      displayName: store.displayName,
    });
  } catch (error) {
    console.error("[FileSearchStore] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
