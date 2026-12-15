"use client";

import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import styles from "./policy.module.css";
import { LoadingIndicator } from "@/components/loading-indicator";

type PolicyResponse = {
  content: string;
  sourcePath: string;
  updatedAt: string | null;
};

type MarkdownBlock =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; lines: string[] }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "table"; rows: string[][] };

export default function PolicyPage() {
  const [policy, setPolicy] = useState<PolicyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/policy/management", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) throw new Error("請先登入，再查看 PDM 管理辦法。");
        const body = await response.json();
        if (!response.ok || typeof body.content !== "string" || !/^## /m.test(body.content)) {
          throw new Error("管理辦法讀取失敗。");
        }
        setPolicy(body as PolicyResponse);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error && cause.message.includes("請先登入") ? cause.message : "管理辦法讀取失敗，請重新整理。");
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const date = policy?.content.match(/^版本日期：(.+)$/m)?.[1];
  return (
    <section className="policy-page" aria-label="PDM 管理辦法">
      <div className="topbar">
        <h1>管理辦法</h1>
        {date && <small>版本日期 {date}</small>}
      </div>
      {error ? (
        <div className="policy-message error" role="alert">
          <strong>{error}</strong>
          {error.includes("登入") ? <Link href="/login">前往登入</Link> : null}
        </div>
      ) : null}
      {loading && <LoadingIndicator>正在讀取管理辦法。</LoadingIndicator>}
      {policy && <PolicyReader content={policy.content} />}
    </section>
  );
}

const topics = [
  { title: "我要送審", starts: ["圖號研發送審", "正式圖面會", "料號首次發行", "BOM 研發與正式版"] },
  { title: "被退回怎麼辦", starts: ["打開退回意見", "同一圖號、料號", "同一份工作只能"] },
  { title: "哪一版能用", starts: ["研發版 1.1", "正式發行使用大版次", "技術移轉須分別"] },
  { title: "完整條文", starts: [] }
];

function PolicyReader({ content }: { content: string }) {
  const [topic, setTopic] = useState(0);
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState("");
  const chapters = useMemo(() => content.trim().split(/^(?=## )/m).map((text, index) => {
    const [heading, ...lines] = text.split(/\r?\n/);
    const title = heading.replace(/^#+ /, "");
    const id = "section-" + (title.match(/^\d+/)?.[0] ?? index);
    return { id, title, paragraphs: lines.join("\n").trim().split(/\n{2,}/) };
  }), [content]);
  const rows = chapters.flatMap(c => c.paragraphs.map((body, i) => ({
    id: c.id + "-" + i, chapter: c.id, title: c.title, body,
    lines: body.split("\n").map(line => line.replace(/^[-*] /, ""))
  })));
  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash.slice(1);
      setTarget(["section-4.4", "section-4.5"].includes(hash) ? "section-4" : hash);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const term = query.trim().toLowerCase();
  useEffect(() => {
    if (term || !target) return;
    const node = document.getElementById(target);
    if (node) {
      const chapter = node.closest("details");
      if (chapter) chapter.open = true;
      node.focus({ preventScroll: true });
      node.scrollIntoView?.({ block: "start" });
    }
  }, [target, term]);
  const answers = term ? rows.flatMap(row => {
    const line = row.lines.find(line => line.toLowerCase().includes(term));
    return line || (row.id.endsWith("-0") && row.title.toLowerCase().includes(term))
      ? [{ ...row, line: line ?? row.lines[0] }] : [];
  }) : topics[topic].starts.flatMap(prefix => {
    const row = rows.find(r => r.lines.some(line => line.startsWith(prefix)));
    return row ? [{ ...row, line: row.lines.find(line => line.startsWith(prefix))! }] : [];
  });
  return <div className={styles.reader}>
    <div className={styles.search}>
      <input type="search" aria-label="搜尋規則或關鍵字" placeholder="搜尋規則或關鍵字" value={query}
        onChange={event => setQuery(event.target.value)} />
      {query && <button onClick={() => setQuery("")}>清除搜尋</button>}
    </div>
    <nav aria-label="管理辦法主題">{topics.map((item, i) => <button key={item.title}
      aria-pressed={!term && topic === i} onClick={() => { setTopic(i); setQuery(""); setTarget("");
        window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      }}>{item.title}</button>)}</nav>
    {term && !answers.length && <p role="status">找不到相關條文</p>}
    {answers.map(({ id, title, line }) => <a className={styles.answer} key={id + line} href={"#" + id}
      onClick={() => { setQuery(""); setTarget(id); }}>
      <span>{line.replaceAll("|", " ")}</span><small>{title} →</small>
    </a>)}
    {!term && (topic === 3 || target) && chapters.map(c => <details key={c.id}>
      <summary id={c.id}>{c.title}</summary>
      {rows.filter(row => row.chapter === c.id).map(row => <div key={row.id} id={row.id} tabIndex={-1}>
        <PolicyMarkdown content={row.body} />
      </div>)}
    </details>)}
  </div>;
}

function PolicyMarkdown({ content }: { content: string }) {
  const blocks = useMemo(() => parseMarkdown(content), [content]);

  return (
    <article className="policy-document">
      {blocks.map((block, index) => {
        if (block.type === "heading") return <PolicyHeading block={block} key={`heading-${index}`} />;
        if (block.type === "list") return <PolicyList block={block} key={`list-${index}`} />;
        if (block.type === "table") return <PolicyTable rows={block.rows} key={`table-${index}`} />;
        return (
          <p key={`paragraph-${index}`}>
            {block.lines.map((line, lineIndex) => (
              <span key={`${line}-${lineIndex}`}>
                {lineIndex > 0 ? <br /> : null}
                {renderInline(line)}
              </span>
            ))}
          </p>
        );
      })}
    </article>
  );
}

function PolicyHeading({ block }: { block: Extract<MarkdownBlock, { type: "heading" }> }) {
  const content = renderInline(block.text);
  if (block.level <= 1) return <h1>{content}</h1>;
  if (block.level === 2) return <h2>{content}</h2>;
  if (block.level === 3) return <h3>{content}</h3>;
  return <h4>{content}</h4>;
}

function PolicyList({ block }: { block: Extract<MarkdownBlock, { type: "list" }> }) {
  const Tag = block.ordered ? "ol" : "ul";
  return (
    <Tag>
      {block.items.map((item, index) => (
        <li key={`${item}-${index}`}>{renderInline(item)}</li>
      ))}
    </Tag>
  );
}

function PolicyTable({ rows }: { rows: string[][] }) {
  const separatorIndex = rows.findIndex((row) => row.every((cell) => /^:?-{3,}:?$/.test(cell)));
  const header = rows[0] ?? [];
  const bodyRows = separatorIndex === 1 ? rows.slice(2) : rows.slice(1);

  return (
    <div className="policy-table-wrap">
      <table className="policy-table">
        <thead>
          <tr>
            {header.map((cell, index) => (
              <th key={`${cell}-${index}`}>{renderInline(cell)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bodyRows.map((row, rowIndex) => (
            <tr key={`row-${rowIndex}`}>
              {row.map((cell, cellIndex) => (
                <td key={`${cell}-${cellIndex}`}>{renderInline(cell)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function parseMarkdown(content: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  const lines = content.split(/\r?\n/);
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2].trim() });
      index += 1;
      continue;
    }

    if (line.trim().startsWith("|")) {
      const tableLines: string[] = [];
      while (index < lines.length && lines[index].trim().startsWith("|")) {
        tableLines.push(lines[index]);
        index += 1;
      }
      blocks.push({ type: "table", rows: tableLines.map(parseTableRow).filter((row) => row.length > 0) });
      continue;
    }

    const unordered = line.match(/^\s*[-*]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+\.\s+(.+)$/);
    if (unordered || ordered) {
      const items: string[] = [];
      const orderedList = Boolean(ordered);
      while (index < lines.length) {
        const match = orderedList ? lines[index].match(/^\s*\d+\.\s+(.+)$/) : lines[index].match(/^\s*[-*]\s+(.+)$/);
        if (!match) break;
        items.push(match[1].trim());
        index += 1;
      }
      blocks.push({ type: "list", ordered: orderedList, items });
      continue;
    }

    const paragraphLines: string[] = [];
    while (index < lines.length && lines[index].trim()) {
      const nextLine = lines[index];
      if (nextLine.match(/^(#{1,6})\s+(.+)$/) || nextLine.trim().startsWith("|") || nextLine.match(/^\s*[-*]\s+(.+)$/) || nextLine.match(/^\s*\d+\.\s+(.+)$/)) {
        break;
      }
      paragraphLines.push(nextLine.trim());
      index += 1;
    }
    blocks.push({ type: "paragraph", lines: paragraphLines });
  }

  return blocks;
}

function parseTableRow(line: string) {
  const cells = line.trim().split("|");
  if (cells[0] === "") cells.shift();
  if (cells[cells.length - 1] === "") cells.pop();
  return cells.map((cell) => cell.trim());
}

function renderInline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`)/g).map((part, index) => {
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={`${part}-${index}`}>{part.slice(1, -1)}</code>;
    }
    return <span key={`${part}-${index}`}>{part}</span>;
  });
}
