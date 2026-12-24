"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function ChatMarkdown({ content }: { content: string }) {
  const clean = content.replace(/<\/?untrusted_[a-z_]+>/gi, "");
  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-[#F7F3FF]/95">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h3 className="mt-2 font-display text-base font-bold text-[#F7F3FF]">
              {children}
            </h3>
          ),
          h2: ({ children }) => (
            <h3 className="mt-2 font-display text-base font-bold text-[#F7F3FF]">
              {children}
            </h3>
          ),
          h3: ({ children }) => (
            <h4 className="mt-1.5 font-display text-sm font-bold text-[#FF6B2C]">
              {children}
            </h4>
          ),
          p: ({ children }) => <p className="leading-relaxed">{children}</p>,
          strong: ({ children }) => (
            <strong className="font-semibold text-white">{children}</strong>
          ),
          em: ({ children }) => (
            <em className="italic text-[#F7F3FF]/85">{children}</em>
          ),
          hr: () => <hr className="my-2.5 border-white/12" />,
          ul: ({ children }) => (
            <ul className="my-1.5 list-disc space-y-1 pl-5 marker:text-[#FF6B2C]">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="my-1.5 list-decimal space-y-1 pl-5 marker:font-semibold marker:text-[#2EE6A6]">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          code: ({ children }) => (
            <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-xs text-[#2EE6A6]">
              {children}
            </code>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-[#FF6B2C] pl-3 text-[#F7F3FF]/80">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="my-2 w-full max-w-full overflow-x-auto rounded-xl border border-white/12 bg-black/25">
              <table className="w-full border-collapse text-left text-xs">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-white/12 bg-white/6 text-[#FF6B2C]">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="whitespace-nowrap px-2.5 py-2 font-display font-semibold">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-t border-white/8 px-2.5 py-1.5 text-[#F7F3FF]/90">
              {children}
            </td>
          ),
        }}
      >
        {clean}
      </ReactMarkdown>
    </div>
  );
}
