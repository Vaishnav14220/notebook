"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

import { cn } from "@/lib/utils";
import type { Citation } from "@/lib/types";

export function Markdown({
  content,
  className,
  citations,
}: {
  content: string;
  className?: string;
  citations?: Citation[];
}) {
  // Track a specific open bubble, not just the citation number.
  // Otherwise, opening [1] would show popovers for *every* [1] on the page.
  const [openBubbleId, setOpenBubbleId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const citationsByIndex = useMemo(() => citations ?? [], [citations]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const root = rootRef.current;
      if (!root) return;
      if (root.contains(e.target as Node)) return;
      setOpenBubbleId(null);
    };

    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, []);

  const renderCitationBubble = (bubbleId: string, citNum: number) => {
    const citation = citationsByIndex[citNum - 1];

    return (
      <span
        key={bubbleId}
        className="relative inline-flex align-super ml-1"
      >
        <button
          type="button"
          className="inline-flex items-center justify-center h-4 min-w-4 px-1 text-[10px] font-semibold bg-blue-600 text-white rounded-full cursor-help hover:bg-blue-700 transition-colors shadow-sm"
          aria-label={`Citation ${citNum}`}
          title={citation?.source?.title || `Citation ${citNum}`}
          onClick={() => setOpenBubbleId((prev) => (prev === bubbleId ? null : bubbleId))}
        >
          {citNum}
        </button>
        {openBubbleId === bubbleId && citation && (
          <div
            className="absolute right-0 top-6 z-50 w-72 p-2 text-xs bg-gray-900 text-white rounded-md shadow-xl"
            role="dialog"
            aria-label={`Citation ${citNum} details`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] text-gray-300">Source</div>
                <div className="font-semibold text-blue-200 break-words">
                  [{citNum}] {citation.source.title || "Untitled"}
                </div>
              </div>
              <button
                type="button"
                className="shrink-0 rounded px-1 py-0.5 text-[10px] text-gray-200 hover:bg-white/10"
                onClick={() => setOpenBubbleId(null)}
                aria-label="Close citation"
              >
                ✕
              </button>
            </div>
            {citation.source.uri && (
              <a
                href={citation.source.uri}
                target="_blank"
                rel="noreferrer"
                className="mt-2 block text-[10px] text-gray-200 underline underline-offset-2 break-all"
              >
                {citation.source.uri}
              </a>
            )}
          </div>
        )}
      </span>
    );
  };

  const renderTextWithBubbles = (text: string) => {
    if (!citationsByIndex || citationsByIndex.length === 0) return text;

    const parts: React.ReactNode[] = [];
    const citationRegex = /\[(\d+)\]/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let occurrence = 0;

    while ((match = citationRegex.exec(text)) !== null) {
      const raw = match[1];
      const citNum = Number(raw);
      if (!Number.isFinite(citNum) || citNum < 1 || citNum > citationsByIndex.length) continue;

      if (lastIndex < match.index) {
        parts.push(text.slice(lastIndex, match.index));
      }

      // Deterministic key per text node + match position (avoids duplicate-key warnings in React/ReactMarkdown).
      parts.push(renderCitationBubble(`cit-${citNum}-${match.index}-${occurrence++}`, citNum));
      lastIndex = citationRegex.lastIndex;
    }

    if (lastIndex < text.length) parts.push(text.slice(lastIndex));
    return parts.length > 0 ? parts : text;
  };

  return (
    <div ref={rootRef} className="relative">
      <div
        className={cn(
          "text-sm leading-relaxed text-current",
          "[&_*]:text-current",
          "[&>p]:my-2 [&>p:first-child]:mt-0 [&>p:last-child]:mb-0",
          "[&>h1]:text-lg [&>h1]:font-semibold [&>h1]:mt-4 [&>h1]:mb-2",
          "[&>h2]:text-base [&>h2]:font-semibold [&>h2]:mt-4 [&>h2]:mb-2",
          "[&>h3]:text-sm [&>h3]:font-semibold [&>h3]:mt-4 [&>h3]:mb-2",
          "[&>ul]:my-2 [&>ul]:pl-5 [&>ul]:list-disc",
          "[&>ol]:my-2 [&>ol]:pl-5 [&>ol]:list-decimal",
          "[&>li]:my-1",
          "[&>pre]:my-3 [&>pre]:overflow-x-auto [&>pre]:rounded-md [&>pre]:border [&>pre]:border-gray-200 [&>pre]:bg-gray-50 [&>pre]:p-3",
          "[&>blockquote]:border-l-2 [&>blockquote]:border-gray-200 [&>blockquote]:pl-3 [&>blockquote]:text-gray-700",
          className
        )}
      >
        <ReactMarkdown
          // `remark-breaks` keeps single newlines as <br/> so per-line citations stay per-line.
          remarkPlugins={[remarkGfm, remarkMath, remarkBreaks]}
          rehypePlugins={[rehypeKatex]}
          components={{
            a: ({ children, ...props }) => (
              <a
                {...props}
                className="underline underline-offset-2"
                target="_blank"
                rel="noreferrer"
              >
                {children}
              </a>
            ),
            code: ({ className, children, ...props }) => {
              // `react-markdown` wraps fenced blocks in <pre><code/>, inline code is just <code/>.
              return (
                <code
                  {...props}
                  className={cn(
                    "rounded bg-gray-100 px-1 py-0.5 font-mono text-[0.85em]",
                    className
                  )}
                >
                  {children}
                </code>
              );
            },
            p: ({ children }) => (
              <p>
                {React.Children.map(children, (child) =>
                  typeof child === "string" ? renderTextWithBubbles(child) : child
                )}
              </p>
            ),
            li: ({ children }) => (
              <li>
                {React.Children.map(children, (child) =>
                  typeof child === "string" ? renderTextWithBubbles(child) : child
                )}
              </li>
            ),
            h1: ({ children }) => (
              <h1>
                {React.Children.map(children, (child) =>
                  typeof child === "string" ? renderTextWithBubbles(child) : child
                )}
              </h1>
            ),
            h2: ({ children }) => (
              <h2>
                {React.Children.map(children, (child) =>
                  typeof child === "string" ? renderTextWithBubbles(child) : child
                )}
              </h2>
            ),
            h3: ({ children }) => (
              <h3>
                {React.Children.map(children, (child) =>
                  typeof child === "string" ? renderTextWithBubbles(child) : child
                )}
              </h3>
            ),
          }}
        >
          {content}
        </ReactMarkdown>
      </div>
    </div>
  );
}
