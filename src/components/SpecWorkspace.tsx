"use client";
import { useState, type ReactNode } from "react";
import type { SpecArtifact, SpecBundle } from "@/lib/domain/types";
import { createZip } from "@/lib/zip";
import { copyText, useT } from "./ui";

type Notify = (message: string) => void;
type ViewMode = "rendered" | "raw";

function saveBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function inline(text: string, prefix: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = re.exec(text))) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith("**")) parts.push(<strong key={`${prefix}-${idx++}`}>{token.slice(2, -2)}</strong>);
    else parts.push(<code key={`${prefix}-${idx++}`}>{token.slice(1, -1)}</code>);
    last = match.index + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** Small, safe Markdown renderer (no raw HTML injection) for the spec preview. */
function MarkdownView({ source }: { source: string }) {
  const lines = source.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  const isUl = (line: string) => /^\s*[-*]\s+/.test(line);
  const isOl = (line: string) => /^\s*\d+\.\s+/.test(line);

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") { i++; continue; }

    if (line.trim().startsWith("```")) {
      const lang = line.trim().slice(3).trim();
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) { code.push(lines[i]); i++; }
      if (i < lines.length) i++;
      blocks.push(
        <pre className="md-code" key={`code-${key++}`} data-lang={lang}>
          <code>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const content = inline(heading[2], `h-${key}`);
      const k = `h-${key++}`;
      if (heading[1].length === 1) blocks.push(<h1 key={k}>{content}</h1>);
      else if (heading[1].length === 2) blocks.push(<h2 key={k}>{content}</h2>);
      else if (heading[1].length === 3) blocks.push(<h3 key={k}>{content}</h3>);
      else blocks.push(<h4 key={k}>{content}</h4>);
      i++;
      continue;
    }

    if (line.trimStart().startsWith(">")) {
      const quote: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith(">")) {
        quote.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      const k = key++;
      blocks.push(
        <blockquote className="md-quote" key={`quote-${k}`}>
          {quote.map((q, qi) => q
            ? <p key={qi}>{inline(q, `q-${k}-${qi}`)}</p>
            : <p key={qi} aria-hidden="true">&nbsp;</p>)}
        </blockquote>,
      );
      continue;
    }

    if (line.includes("|") && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1])) {
      const parseRow = (row: string) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
      const header = parseRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(parseRow(lines[i]));
        i++;
      }
      const k = key++;
      blocks.push(
        <div className="md-table-wrap" key={`table-${k}`}>
          <table>
            <thead>
              <tr>{header.map((c, ci) => <th key={ci}>{inline(c, `th-${k}-${ci}`)}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>{r.map((c, ci) => <td key={ci}>{inline(c, `td-${k}-${ri}-${ci}`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (isUl(line) || isOl(line)) {
      const ordered = isOl(line);
      const items: string[] = [];
      while (i < lines.length) {
        const l = lines[i];
        if (ordered ? isOl(l) : isUl(l)) {
          items.push(l.replace(ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/, ""));
          i++;
        } else if (l.trim() !== "" && /^\s{2,}/.test(l) && items.length) {
          items[items.length - 1] += ` ${l.trim()}`;
          i++;
        } else {
          break;
        }
      }
      const k = key++;
      const children = items.map((item, ii) => <li key={ii}>{inline(item, `li-${k}-${ii}`)}</li>);
      blocks.push(ordered ? <ol key={`list-${k}`}>{children}</ol> : <ul key={`list-${k}`}>{children}</ul>);
      continue;
    }

    const para: string[] = [];
    while (
      i < lines.length && lines[i].trim() !== "" &&
      !/^(#{1,4})\s+/.test(lines[i]) && !lines[i].trim().startsWith("```") &&
      !lines[i].trimStart().startsWith(">") && !isUl(lines[i]) && !isOl(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1]))
    ) {
      para.push(lines[i]);
      i++;
    }
    if (!para.length) { para.push(lines[i]); i++; }
    const k = key++;
    blocks.push(<p key={`p-${k}`}>{inline(para.join(" "), `p-${k}`)}</p>);
  }
  return <>{blocks}</>;
}

export function SpecWorkspace({ bundle, notify }: { bundle: SpecBundle | null; notify: Notify }) {
  const { t } = useT();
  const [selectedFile, setSelectedFile] = useState<string>("");
  const [view, setView] = useState<ViewMode>("rendered");

  const active: SpecArtifact | undefined = bundle
    ? bundle.artifacts.find((a) => a.filename === selectedFile) ?? bundle.artifacts[0]
    : undefined;

  const copyActive = async () => {
    if (!active) return;
    const ok = await copyText(active.content);
    notify(t(ok ? "toastSpecCopied" : "toastCopyFail"));
  };

  const downloadActive = () => {
    if (!active) return;
    try {
      saveBlob(active.filename, new Blob([active.content], { type: "text/markdown;charset=utf-8" }));
    } catch {
      notify(t("toastDownloadFailed"));
    }
  };

  const downloadZip = () => {
    if (!bundle) return;
    try {
      const zip = createZip(bundle.artifacts.map((a) => ({ name: a.filename, content: a.content })));
      const bytes = zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) as ArrayBuffer;
      saveBlob("briefready-spec-pack.zip", new Blob([bytes], { type: "application/zip" }));
      notify(t("toastSpecZip"));
    } catch {
      notify(t("toastDownloadFailed"));
    }
  };

  return (
    <section className="sec spec-workspace" data-testid="spec-workspace">
      <div className="sec-head">
        <span className="sec-num">07</span>
        <h2>{t("specTitle")}</h2>
        <span className="sec-note">{t("specNote")}</span>
      </div>

      {!bundle || !active ? (
        <div className="spec-empty" data-testid="spec-empty">
          <p>{t("specEmpty")}</p>
        </div>
      ) : (
        <div className="spec-shell">
          <aside className="spec-sidebar" aria-label={t("specFiles")}>
            <div className="spec-sidebar-title">{t("specFiles")}</div>
            <div className="spec-file-list" role="tablist" aria-orientation="vertical">
              {bundle.artifacts.map((a) => {
                const isActive = a.filename === active.filename;
                return (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    key={a.filename}
                    className={`spec-file${isActive ? " is-active" : ""}`}
                    data-testid={`spec-file-${a.filename}`}
                    onClick={() => setSelectedFile(a.filename)}
                  >
                    <span className="spec-file-name">{a.filename}</span>
                    <span
                      className="spec-default-badge"
                      title={`${a.unverifiedCount} [TECH-DEFAULT]`}
                      aria-label={`${a.unverifiedCount} [TECH-DEFAULT]`}
                    >
                      <b>{a.unverifiedCount}</b> [TECH-DEFAULT]
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="spec-sidebar-foot">
              <span className={`chip${bundle.generator === "ai" ? " chip--live" : ""}`}>
                {bundle.generator === "ai" ? t("specGeneratorAi") : t("specGeneratorDeterministic")}
              </span>
              {bundle.model && <span className="spec-model">{bundle.model}</span>}
              <span className="spec-unverified-total">{t("specUnverifiedTotal").replace("{n}", String(bundle.unverifiedCount))}</span>
            </div>
          </aside>

          <div className="spec-main">
            <div className="spec-toolbar">
              <div className="spec-title-wrap">
                <h3>{active.filename}</h3>
                <p>{active.title} · {active.category}</p>
              </div>
              <div className="spec-toolbar-actions">
                <div className="view-toggle" role="group" aria-label={t("specViewToggle")}>
                  <button type="button" aria-pressed={view === "rendered"} className={view === "rendered" ? "is-active" : ""} onClick={() => setView("rendered")}>{t("specRendered")}</button>
                  <button type="button" aria-pressed={view === "raw"} className={view === "raw" ? "is-active" : ""} onClick={() => setView("raw")}>{t("specRaw")}</button>
                </div>
                <button type="button" className="btn-ghost" onClick={copyActive}>{t("specCopyFile")}</button>
                <button type="button" className="btn-ghost" onClick={downloadActive}>{t("specDownloadMd")}</button>
                <button type="button" className="btn-primary btn-compact" onClick={downloadZip}>{t("specDownloadAll")}</button>
              </div>
            </div>
            {view === "raw" ? (
              <pre className="spec-raw" data-testid="spec-raw">{active.content}</pre>
            ) : (
              <div className="spec-rendered" data-testid="spec-rendered">
                <MarkdownView source={active.content} />
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
