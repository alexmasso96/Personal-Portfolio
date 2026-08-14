"use client";

import { useState } from "react";

type Status = "idle" | "sending" | "ok" | "error";

export default function ContactForm({
  retentionMonths,
  formToken,
  maxNameChars,
  maxMessageChars,
}: {
  retentionMonths: number;
  // Signed at render time; the server uses it to reject instant submissions.
  formToken: string;
  // Mirrors of the server-side caps, so the field stops you before the POST
  // does. The server is still the one enforcing them.
  maxNameChars: number;
  maxMessageChars: number;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  // The notice is in the DOM from first paint, so it needs no aria-live and
  // cannot be missed. Typing only changes its contrast — nothing appears,
  // nothing moves.
  const [noticeActive, setNoticeActive] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    setStatus("sending");
    setError("");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Something went wrong.");
      setStatus("ok");
      form.reset();
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  return (
    <form className="contact-form" onSubmit={handleSubmit}>
      <input type="hidden" name="formToken" value={formToken} />
      <label>
        Name
        <input name="name" type="text" required maxLength={maxNameChars} />
      </label>
      <label>
        Email
        <input name="email" type="email" required maxLength={320} />
      </label>
      <label>
        Message
        <textarea
          name="message"
          required
          maxLength={maxMessageChars}
          onInput={() => setNoticeActive(true)}
        />
      </label>
      <p className={`privacy-note${noticeActive ? " is-active" : ""}`}>
        Your message and email are stored on my own server so I can reply
        {retentionMonths > 0
          ? `, then deleted automatically after ${retentionMonths} months`
          : ""}
        . No tracking, nothing shared. <a href="/privacy">Privacy</a>
      </p>
      {/* Spam trap. It is positioned off-screen rather than display:none —
          some bots skip hidden fields — so it needs aria-hidden to stay out
          of the accessibility tree and tabIndex={-1} to stay out of the tab
          order. Both the wrapper and the input carry them: the wrapper hides
          the subtree, the input states it for itself. */}
      <label className="hp-field" aria-hidden="true" tabIndex={-1}>
        Website
        <input
          name="website"
          type="text"
          autoComplete="off"
          tabIndex={-1}
          aria-hidden="true"
        />
      </label>
      <button className="btn primary" type="submit" disabled={status === "sending"}>
        {status === "sending" ? "Sending…" : "Send message"}
      </button>
      {status === "ok" && (
        <span className="form-status ok">Thanks! Your message was sent.</span>
      )}
      {status === "error" && <span className="form-status err">{error}</span>}
    </form>
  );
}
