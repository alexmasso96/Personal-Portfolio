"use client";

import { useEffect, useRef, useState } from "react";

// A Markdown editor that styles the text where you type it, rather than
// beside it: one field, no split pane, no preview toggle.
//
// It works by painting a highlighted copy of the text behind a transparent
// textarea. That imposes one hard rule — the backdrop and the textarea must
// lay out identically, character for character — so the styling may change
// colour and weight but never size or spacing, and the field is monospaced
// where a bold run occupies exactly the width of the plain one. Syntax marks
// therefore stay visible, coloured rather than hidden; hiding them would move
// the text under the caret and needs a real editor engine to do safely.

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
};

function escapeHtml(s: string): string {
  return s.replace(/[&<>]/g, (c) => ESCAPES[c]);
}

// Applied to already-escaped text, so the patterns deliberately look for
// `&gt;` rather than `>`. Nothing here adds or removes a visible character.
const INLINE =
  /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\*[^*\n]+\*)|(\[[^\]\n]*\]\([^)\n]*\))/g;

function highlightInline(escaped: string): string {
  return escaped.replace(INLINE, (m) => {
    if (m.startsWith("`")) return `<span class="md-code">${m}</span>`;
    if (m.startsWith("**")) return `<span class="md-strong">${m}</span>`;
    if (m.startsWith("*")) return `<span class="md-em">${m}</span>`;
    return `<span class="md-link">${m}</span>`;
  });
}

function highlight(source: string): string {
  return source
    .split("\n")
    .map((line) => {
      const escaped = escapeHtml(line);
      if (/^#{1,6}\s/.test(line)) {
        return `<span class="md-heading">${highlightInline(escaped)}</span>`;
      }
      if (/^&gt;/.test(escaped)) {
        return `<span class="md-quote">${highlightInline(escaped)}</span>`;
      }
      const list = /^(\s*(?:[-*+]|\d+\.)\s)(.*)$/.exec(escaped);
      if (list) {
        return `<span class="md-marker">${list[1]}</span>${highlightInline(list[2])}`;
      }
      return highlightInline(escaped);
    })
    .join("\n");
}

export default function PrivacyEditor({
  value,
  defaultText,
  onSave,
  onClose,
}: {
  value: string;
  defaultText: string;
  onSave: (next: string) => void;
  onClose: () => void;
}) {
  // Seeded with the shipped notice when nothing has been written, so editing
  // starts from the real text instead of an empty box.
  const [text, setText] = useState(value.trim() ? value : defaultText);
  const backdrop = useRef<HTMLPreElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // The backdrop scrolls with the textarea; it has no scrollbar of its own.
  function syncScroll() {
    if (!backdrop.current || !input.current) return;
    backdrop.current.scrollTop = input.current.scrollTop;
    backdrop.current.scrollLeft = input.current.scrollLeft;
  }

  const isDefault = text.trim() === defaultText.trim();

  return (
    <div
      className="admin-modal-overlay"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="admin-modal privacy-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="admin-modal-head">
          <h3 id="privacy-modal-title">Privacy policy</h3>
          <div className="admin-modal-head-actions">
            <button
              className="btn"
              onClick={() => setText(defaultText)}
              disabled={isDefault}
              title="Replace the text with the notice this project ships"
            >
              Reset to default
            </button>
            <button className="btn" onClick={onClose}>
              Cancel
            </button>
            <button
              className="btn primary"
              onClick={() => {
                // Storing the default verbatim would freeze it: the shipped
                // text follows the retention thresholds, so an unchanged
                // policy is saved as empty and stays in step with them.
                onSave(isDefault ? "" : text);
              }}
            >
              Save policy
            </button>
          </div>
        </div>

        <div className="admin-modal-body">
          <p className="section-sub">
            Markdown, styled as you type. This replaces the notice on{" "}
            <code>/privacy</code>; the page heading stays. Leave it identical
            to the default and nothing is stored, so the wording keeps
            following your retention settings.
          </p>

          <div className="md-editor">
            <pre className="md-highlight" ref={backdrop} aria-hidden="true">
              {/* The trailing newline keeps the last line visible while the
                  textarea scrolls past it. */}
              <code
                dangerouslySetInnerHTML={{ __html: highlight(text) + "\n" }}
              />
            </pre>
            <textarea
              ref={input}
              className="md-input"
              value={text}
              spellCheck
              onChange={(e) => setText(e.target.value)}
              onScroll={syncScroll}
              aria-label="Privacy policy, Markdown"
            />
          </div>
          <p className="admin-hint">
            {text.length.toLocaleString()} characters
            {isDefault ? " — unchanged from the default" : ""}
          </p>
        </div>
      </div>
    </div>
  );
}
