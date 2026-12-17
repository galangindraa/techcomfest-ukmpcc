"use client";

import React from "react";

interface AiMarkdownViewProps {
  content: string;
  inverted?: boolean;
}

const INLINE_TOKEN_PATTERN =
  "(`[^`\\n]+`|\\*\\*[^*\\n]+\\*\\*|\\*(?=\\S)(?:[^*\\n]*?\\S)?\\*|_(?=\\S)(?:[^_\\n]*?\\S)?_)";

function sanitizeDisplayText(text: string): string {
  return text.replace(/\u2014/g, " - ");
}

function renderInline(
  rawText: string,
  inverted: boolean,
  keyPrefix: string,
  depth = 0
): React.ReactNode[] {
  const text = sanitizeDisplayText(rawText);
  if (!text || depth > 3) return [text];
  const regex = new RegExp(INLINE_TOKEN_PATTERN, "g");
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-tok-${idx++}`;

    if (token.startsWith("`") && token.endsWith("`")) {
      const inner = token.slice(1, -1);
      nodes.push(
        <code
          key={key}
          className={
            inverted
              ? "rounded bg-white/15 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white tabular-nums"
              : "rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-800 tabular-nums"
          }
        >
          {inner}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      const inner = token.slice(2, -2);
      nodes.push(
        <strong
          key={key}
          className={inverted ? "font-semibold text-white" : "font-semibold text-slate-900"}
        >
          {renderInline(inner, inverted, key, depth + 1)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      const inner = token.slice(1, -1);
      nodes.push(
        <strong
          key={key}
          className={inverted ? "font-semibold text-white" : "font-semibold text-slate-900"}
        >
          {renderInline(inner, inverted, key, depth + 1)}
        </strong>
      );
    } else if (token.startsWith("_") && token.endsWith("_")) {
      const inner = token.slice(1, -1);
      nodes.push(
        <em key={key} className="italic">
          {inner}
        </em>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

type TableAlignment = "left" | "center" | "right";

type Block =
  | { type: "heading"; level: number; text: string }
  | { type: "ol"; items: string[] }
  | { type: "ul"; items: string[] }
  | { type: "blockquote"; lines: string[] }
  | { type: "code"; code: string }
  | { type: "hr" }
  | {
      type: "table";
      headers: string[];
      alignments: TableAlignment[];
      rows: string[][];
    }
  | { type: "p"; lines: string[] };

function isTableRowLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const stripped = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  return stripped.split("|").length >= 2;
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|") || !trimmed.includes("-")) return false;
  const cells = trimmed
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function parseTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

function parseTableAlignments(line: string, count: number): TableAlignment[] {
  const raw = parseTableCells(line);
  const alignments: TableAlignment[] = [];
  for (let idx = 0; idx < count; idx++) {
    const cell = raw[idx] || "";
    if (cell.startsWith(":") && cell.endsWith(":")) {
      alignments.push("center");
    } else if (cell.endsWith(":")) {
      alignments.push("right");
    } else {
      alignments.push("left");
    }
  }
  return alignments;
}

function isOrderedListItem(trimmed: string): boolean {
  return /^\d+[.)]\s+/.test(trimmed);
}

function isUnorderedListItem(trimmed: string): boolean {
  return /^(?:[-•]|\*\s)\s*/.test(trimmed) && !/^\*\S/.test(trimmed) && !/^---+$/.test(trimmed);
}

function parseBlocks(raw: string): Block[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && lines[i].trim().startsWith("```")) {
        i++;
      }
      blocks.push({ type: "code", code: codeLines.join("\n") });
      continue;
    }

    if (/^(?:---+|\*\*\*+)$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: "heading",
        level: headingMatch[1].length,
        text: headingMatch[2],
      });
      i++;
      continue;
    }

    if (
      i + 1 < lines.length &&
      isTableRowLine(trimmed) &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = parseTableCells(trimmed);
      const alignments = parseTableAlignments(lines[i + 1], headers.length);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() && isTableRowLine(lines[i])) {
        if (!isTableSeparatorLine(lines[i])) {
          const parsedRow = parseTableCells(lines[i]);
          const normalizedRow = headers.map((_, colIdx) => parsedRow[colIdx] ?? "");
          rows.push(normalizedRow);
        }
        i++;
      }
      blocks.push({ type: "table", headers, alignments, rows });
      continue;
    }

    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push({ type: "blockquote", lines: quoteLines });
      continue;
    }

    if (isOrderedListItem(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && isOrderedListItem(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
        i++;
      }
      blocks.push({ type: "ol", items });
      continue;
    }

    if (isUnorderedListItem(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && isUnorderedListItem(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^(?:[-•]|\*)\s+/, ""));
        i++;
      }
      blocks.push({ type: "ul", items });
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const curr = lines[i].trim();
      if (
        !curr ||
        curr.startsWith("```") ||
        /^(?:---+|\*\*\*+)$/.test(curr) ||
        /^#{1,4}\s+/.test(curr) ||
        curr.startsWith(">") ||
        isOrderedListItem(curr) ||
        isUnorderedListItem(curr) ||
        (i + 1 < lines.length && isTableRowLine(curr) && isTableSeparatorLine(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(curr);
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: "p", lines: paraLines });
    } else {
      i++;
    }
  }

  return blocks;
}

export function AiMarkdownView({ content, inverted = false }: AiMarkdownViewProps) {
  const blocks = parseBlocks(content || "");

  return (
    <div className="space-y-2.5 text-xs sm:text-sm leading-relaxed break-words tabular-nums">
      {blocks.map((block, bIdx) => {
        if (block.type === "hr") {
          return (
            <hr
              key={`b-${bIdx}`}
              className={inverted ? "border-white/20 my-2" : "border-slate-200 my-2"}
            />
          );
        }

        if (block.type === "heading") {
          return (
            <h3
              key={`b-${bIdx}`}
              className={`font-semibold ${
                block.level <= 2 ? "text-sm sm:text-base" : "text-xs sm:text-sm"
              } ${inverted ? "text-white" : "text-slate-900"}`}
            >
              {renderInline(block.text, inverted, `h-${bIdx}`)}
            </h3>
          );
        }

        if (block.type === "code") {
          return (
            <pre
              key={`b-${bIdx}`}
              className={`overflow-x-auto rounded-lg p-2.5 font-mono text-[11px] leading-relaxed ${
                inverted
                  ? "bg-white/10 text-white"
                  : "bg-slate-900 text-slate-100 border border-slate-800"
              }`}
            >
              <code>{sanitizeDisplayText(block.code)}</code>
            </pre>
          );
        }

        if (block.type === "blockquote") {
          return (
            <blockquote
              key={`b-${bIdx}`}
              className={`border-l-2 pl-3 py-0.5 text-xs sm:text-sm ${
                inverted
                  ? "border-white/40 text-white/90"
                  : "border-red-400 bg-slate-50 text-slate-700 rounded-r-md pr-2.5 py-1.5"
              }`}
            >
              {block.lines.map((line, lIdx) => (
                <React.Fragment key={`bq-${bIdx}-${lIdx}`}>
                  {lIdx > 0 && <br />}
                  {renderInline(line, inverted, `bq-${bIdx}-${lIdx}`)}
                </React.Fragment>
              ))}
            </blockquote>
          );
        }

        if (block.type === "table") {
          return (
            <div
              key={`b-${bIdx}`}
              className={`overflow-x-auto rounded-lg border ${
                inverted ? "border-white/20" : "border-slate-200 bg-white"
              }`}
            >
              <table className="w-full border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr
                    className={
                      inverted
                        ? "border-b border-white/20 bg-white/10 text-white"
                        : "border-b border-slate-200 bg-slate-50 text-slate-700"
                    }
                  >
                    {block.headers.map((header, hIdx) => {
                      const align = block.alignments[hIdx] || "left";
                      const alignClass =
                        align === "right"
                          ? "text-right"
                          : align === "center"
                          ? "text-center"
                          : "text-left";
                      return (
                        <th
                          key={`th-${bIdx}-${hIdx}`}
                          className={`px-2.5 py-2 font-semibold whitespace-nowrap ${alignClass}`}
                        >
                          {renderInline(header, inverted, `th-${bIdx}-${hIdx}`)}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody
                  className={
                    inverted ? "divide-y divide-white/10" : "divide-y divide-slate-100"
                  }
                >
                  {block.rows.map((row, rIdx) => (
                    <tr
                      key={`tr-${bIdx}-${rIdx}`}
                      className={inverted ? "" : "hover:bg-slate-50/70"}
                    >
                      {row.map((cell, cIdx) => {
                        const align = block.alignments[cIdx] || "left";
                        const alignClass =
                          align === "right"
                            ? "text-right"
                            : align === "center"
                            ? "text-center"
                            : "text-left";
                        return (
                          <td
                            key={`td-${bIdx}-${rIdx}-${cIdx}`}
                            className={`px-2.5 py-1.5 align-top ${alignClass} ${
                              inverted ? "text-white/95" : "text-slate-700"
                            }`}
                          >
                            {renderInline(cell, inverted, `td-${bIdx}-${rIdx}-${cIdx}`)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === "ol") {
          return (
            <ol
              key={`b-${bIdx}`}
              className={`list-decimal pl-5 space-y-1.5 ${
                inverted
                  ? "text-white/95 marker:text-slate-300"
                  : "text-slate-700 marker:text-slate-500 marker:font-semibold"
              }`}
            >
              {block.items.map((item, itemIdx) => (
                <li key={`ol-${bIdx}-${itemIdx}`} className="pl-0.5">
                  {renderInline(item, inverted, `ol-${bIdx}-${itemIdx}`)}
                </li>
              ))}
            </ol>
          );
        }

        if (block.type === "ul") {
          return (
            <ul
              key={`b-${bIdx}`}
              className={`list-disc pl-5 space-y-1 ${
                inverted
                  ? "text-white/95 marker:text-slate-300"
                  : "text-slate-700 marker:text-slate-400"
              }`}
            >
              {block.items.map((item, itemIdx) => (
                <li key={`ul-${bIdx}-${itemIdx}`} className="pl-0.5">
                  {renderInline(item, inverted, `ul-${bIdx}-${itemIdx}`)}
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p
            key={`b-${bIdx}`}
            className={inverted ? "text-white/95" : "text-slate-800"}
          >
            {block.lines.map((line, lIdx) => (
              <React.Fragment key={`p-${bIdx}-${lIdx}`}>
                {lIdx > 0 && <br />}
                {renderInline(line, inverted, `p-${bIdx}-${lIdx}`)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
