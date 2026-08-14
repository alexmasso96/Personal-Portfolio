"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  Settings,
  GitHubAccount,
  GitLabAccount,
  SmtpConfig,
  ImapConfig,
  InboxSettings,
  NavSettings,
  OgSettings,
  AutoReplySettings,
  ReleaseSettings,
  RetentionSettings,
  ContactSettings,
  UpdateSettings,
} from "@/lib/settings";
import { defaultPrivacyMarkdown } from "@/lib/privacy";
import VersionPill from "./VersionPill";
import PrivacyEditor from "./PrivacyEditor";
import type { ThreadItem } from "@/lib/imapThread";
import type { AvailableProject } from "@/lib/gitdata";
import type { BlogPost } from "@/lib/blog";
import type { ContactMessage } from "@/lib/messages";
import { slugify } from "@/lib/slug";
import type { ExperienceItem, EducationItem } from "@/lib/profile";
import {
  THEMES,
  THEME_LABELS,
  THEME_SWATCHES,
  MAX_FEED_LIMIT,
  type Theme,
} from "@/lib/themes";

interface Props {
  initial: Settings;
  initialProjects: AvailableProject[];
  initialPosts: BlogPost[];
  initialMessages: ContactMessage[];
  // Cache-busting versions of the uploaded images, null when not set
  initialAvatarVersion: number | null;
  initialOgVersion: number | null;
}

interface PostDraft {
  slug: string; // "" = new post
  title: string;
  summary: string;
  content: string;
  published: boolean;
}

const EMPTY_DRAFT: PostDraft = {
  slug: "",
  title: "",
  summary: "",
  content: "",
  published: false,
};

// Uploaded images are cropped in the browser and exported at a fixed
// resolution, so every upload lands on the server in one standard shape:
// the profile picture as a square, the link-preview thumbnail at 1200x630.
type CropKind = "avatar" | "og";

const CROP_CONFIG: Record<
  CropKind,
  { view: number; outW: number; outH: number; endpoint: string }
> = {
  avatar: { view: 320, outW: 512, outH: 512, endpoint: "/api/admin/avatar" },
  og: { view: 460, outW: 1200, outH: 630, endpoint: "/api/admin/og-image" },
};

interface CropState {
  kind: CropKind;
  url: string; // object URL of the chosen file
  w: number; // natural image size
  h: number;
  vw: number; // measured rendered viewport size in CSS px
  vh: number;
  zoom: number; // 1 = image exactly covers the viewport
  x: number; // pan offset in viewport px, 0 = centered
  y: number;
}

function cropAspect(kind: CropKind): number {
  const cfg = CROP_CONFIG[kind];
  return cfg.outW / cfg.outH;
}

// Scale from image pixels to viewport px at the current zoom
function cropScale(c: CropState): number {
  return Math.max(c.vw / c.w, c.vh / c.h) * c.zoom;
}

// Keep the image covering the whole viewport for any pan/zoom
function clampCrop(c: CropState): CropState {
  const s = cropScale(c);
  const maxX = Math.max(0, (c.w * s - c.vw) / 2);
  const maxY = Math.max(0, (c.h * s - c.vh) / 2);
  return {
    ...c,
    x: Math.min(maxX, Math.max(-maxX, c.x)),
    y: Math.min(maxY, Math.max(-maxY, c.y)),
  };
}

export default function AdminClient({
  initial,
  initialProjects,
  initialPosts,
  initialMessages,
  initialAvatarVersion,
  initialOgVersion,
}: Props) {
  const [siteTitle, setSiteTitle] = useState(initial.siteTitle);
  const [githubAccounts, setGithubAccounts] = useState<GitHubAccount[]>(
    initial.githubAccounts
  );
  const [gitlabAccounts, setGitlabAccounts] = useState<GitLabAccount[]>(
    initial.gitlabAccounts
  );
  const [linkedinUrl, setLinkedinUrl] = useState(initial.linkedinUrl);

  const [projects, setProjects] = useState<AvailableProject[]>(initialProjects);
  const [featured, setFeatured] = useState<string[]>(initial.featured);

  const [theme, setTheme] = useState<Theme>(initial.theme);
  const [feedLimit, setFeedLimit] = useState(String(initial.feedLimit));
  const [nav, setNav] = useState<NavSettings>(initial.nav);
  const [og, setOg] = useState<OgSettings>(initial.og);

  const [contactTo, setContactTo] = useState(initial.contactTo);
  const [smtp, setSmtp] = useState<SmtpConfig>(initial.smtp);
  const [autoReply, setAutoReply] = useState<AutoReplySettings>(
    initial.autoReply
  );
  const [imap, setImap] = useState<ImapConfig>(initial.imap);
  const [inbox, setInbox] = useState<InboxSettings>(initial.inbox);
  const [releases, setReleases] = useState<ReleaseSettings>(initial.releases);
  const [retention, setRetention] = useState<RetentionSettings>(
    initial.retention
  );
  const [contact, setContact] = useState<ContactSettings>(initial.contact);
  const [updates, setUpdates] = useState<UpdateSettings>(initial.updates);
  const [privacyPolicy, setPrivacyPolicy] = useState(initial.privacyPolicy);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [testing, setTesting] = useState<"smtp" | "imap" | null>(null);
  const [testResult, setTestResult] = useState<{
    target: "smtp" | "imap";
    ok: boolean;
    message: string;
  } | null>(null);

  // Tests the values currently in the form, not the last saved ones, so a
  // password can be checked before committing to it.
  async function testConnection(target: "smtp" | "imap") {
    setTesting(target);
    setTestResult(null);
    try {
      const res = await fetch("/api/admin/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          smtp: { ...smtp, port: Number(smtp.port) },
          imap: { ...imap, port: Number(imap.port) },
        }),
      });
      const data = await res.json();
      setTestResult({
        target,
        ok: Boolean(data.ok),
        message: data.message || data.error || "No response.",
      });
    } catch (e) {
      setTestResult({
        target,
        ok: false,
        message: e instanceof Error ? e.message : "Request failed.",
      });
    } finally {
      setTesting(null);
    }
  }

  const [name, setName] = useState(initial.profile.name);
  const [headline, setHeadline] = useState(initial.profile.headline);
  const [location, setLocation] = useState(initial.profile.location || "");
  const [about, setAbout] = useState(initial.profile.about);
  const [experience, setExperience] = useState<ExperienceItem[]>(
    initial.profile.experience
  );
  const [educationList, setEducationList] = useState<EducationItem[]>(
    initial.profile.education
  );
  const [skillsText, setSkillsText] = useState(
    initial.profile.skills.join(", ")
  );

  const [avatarVersion, setAvatarVersion] = useState<number | null>(
    initialAvatarVersion
  );
  const [ogVersion, setOgVersion] = useState<number | null>(initialOgVersion);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [crop, setCrop] = useState<CropState | null>(null);
  const cropImgRef = useRef<HTMLImageElement | null>(null);
  const cropViewRef = useRef<HTMLDivElement | null>(null);
  const cropDragRef = useRef<{ id: number; px: number; py: number } | null>(
    null
  );
  const cropOpen = crop !== null;

  // The viewport can render smaller than its preferred size on narrow
  // screens (max-width: 100%); keep the crop math in sync with its actual
  // rendered size so the export always matches what was framed on screen.
  useEffect(() => {
    const el = cropViewRef.current;
    if (!el || !cropOpen) return;
    const measure = () => {
      const vw = el.clientWidth;
      const vh = el.clientHeight;
      if (!vw || !vh) return;
      setCrop((c) =>
        c && (Math.abs(vw - c.vw) > 0.5 || Math.abs(vh - c.vh) > 0.5)
          ? clampCrop({ ...c, vw, vh })
          : c
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // crop?.kind: switching kinds remounts the editor in a different section,
    // so the observer must re-attach to the new element.
  }, [cropOpen, crop?.kind]);

  const [posts, setPosts] = useState<BlogPost[]>(initialPosts);
  const [draft, setDraft] = useState<PostDraft | null>(null);
  const [savingPost, setSavingPost] = useState(false);

  const [messages, setMessages] = useState<ContactMessage[]>(initialMessages);
  const [messagesBusy, setMessagesBusy] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<number | null>(null);

  // Reply composer in the mail window's right pane
  const [sendingEmail, setSendingEmail] = useState(false);
  const [composeError, setComposeError] = useState<string | null>(null);
  const [composerEmpty, setComposerEmpty] = useState(true);
  const composerRef = useRef<HTMLDivElement | null>(null);

  // Conversation shown in the right pane
  const [thread, setThread] = useState<{
    email: string;
    name: string;
    loading: boolean;
    error: string | null;
    imapConfigured: boolean;
    items: ThreadItem[];
  } | null>(null);

  const [showArchived, setShowArchived] = useState(false);

  // One entry per correspondent, newest first — messages already arrive
  // sorted, so the first hit for an address is its latest message.
  const allConversations = useMemo(() => {
    const byEmail = new Map<
      string,
      {
        email: string;
        name: string;
        last: string;
        lastDate: string;
        archived: boolean;
      }
    >();
    for (const m of messages) {
      const key = m.email.toLowerCase();
      if (!byEmail.has(key)) {
        byEmail.set(key, {
          email: m.email,
          name: m.name,
          last: m.message,
          lastDate: m.receivedAt,
          archived: Boolean(m.archived),
        });
      }
    }
    return [...byEmail.values()];
  }, [messages]);

  const archivedCount = allConversations.filter((c) => c.archived).length;
  const conversations = allConversations.filter((c) =>
    showArchived ? c.archived : !c.archived
  );

  // Meeting invite popup
  const [invite, setInvite] = useState<{
    to: string;
    title: string;
    date: string; // yyyy-mm-dd
    time: string; // hh:mm
    durationMins: number;
    location: string;
    description: string;
  } | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const inviteOpen = invite !== null;

  // A meeting staged in the composer; sent as part of the next reply
  const [attachedMeeting, setAttachedMeeting] = useState<{
    title: string;
    startIso: string;
    startDisplay: string;
    durationMins: number;
    location: string;
    description: string;
  } | null>(null);

  // While a popup is open: Esc closes the topmost one, and the page behind
  // must not scroll.
  useEffect(() => {
    if (!inboxOpen && !inviteOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (inviteOpen) setInvite(null);
      else setInboxOpen(false);
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [inboxOpen, inviteOpen]);

  // Stable handle so the timers below don't need refreshMessages in their
  // dependency list (it is redefined on every render).
  const refreshRef = useRef(refreshMessages);
  refreshRef.current = refreshMessages;

  // Live: submissions land in the public container, which writes the shared
  // messages file; the admin container streams a notice within seconds.
  useEffect(() => {
    if (!inbox.autoRefresh) return;
    const es = new EventSource("/api/admin/messages/stream");
    es.addEventListener("messages", () => refreshRef.current(true));
    return () => es.close();
  }, [inbox.autoRefresh]);

  // Periodic re-read, which also picks up mailbox changes: fast for a while
  // after the newest message, then a slow background cadence.
  useEffect(() => {
    if (!inbox.autoRefresh) return;
    const newest = messages[0]?.receivedAt;
    const ageMins = newest
      ? (Date.now() - new Date(newest).getTime()) / 60000
      : Number.POSITIVE_INFINITY;
    const secs =
      ageMins <= inbox.fastWindowMins
        ? inbox.fastIntervalSecs
        : inbox.idleIntervalSecs;
    const id = setTimeout(() => refreshRef.current(true), secs * 1000);
    return () => clearTimeout(id);
  }, [
    inbox.autoRefresh,
    inbox.fastWindowMins,
    inbox.fastIntervalSecs,
    inbox.idleIntervalSecs,
    messages,
    lastRefresh,
  ]);

  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  // Featured entries are matched by slug everywhere (the backend features,
  // merges, and orders projects by slugified name), so the UI must too —
  // otherwise a name/slug mismatch leaves invisible-but-active entries.
  function toggleFeatured(pname: string) {
    const slug = slugify(pname);
    setFeatured((prev) =>
      prev.some((n) => slugify(n) === slug)
        ? prev.filter((n) => slugify(n) !== slug)
        : [...prev, pname]
    );
  }

  function moveFeatured(pname: string, dir: -1 | 1) {
    const slug = slugify(pname);
    setFeatured((prev) => {
      const i = prev.findIndex((n) => slugify(n) === slug);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  async function refreshProjects() {
    setRefreshing(true);
    setStatus(null);
    try {
      const res = await fetch("/api/admin/projects", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load projects");
      setProjects(data.projects as AvailableProject[]);
    } catch (e) {
      setStatus({ ok: false, msg: (e as Error).message });
    } finally {
      setRefreshing(false);
    }
  }

  // `overrides` lets a popup save its own field immediately without the
  // operator having to find the page's Save button afterwards.
  async function save(overrides: Record<string, unknown> = {}) {
    setSaving(true);
    setStatus(null);
    const payload = {
      siteTitle,
      githubAccounts,
      gitlabAccounts,
      linkedinUrl,
      featured,
      theme,
      feedLimit: Number(feedLimit),
      nav,
      og,
      contactTo,
      smtp: { ...smtp, port: Number(smtp.port) },
      imap: { ...imap, port: Number(imap.port) },
      inbox,
      releases,
      retention,
      contact,
      // This build checks GitHub only — there is no platform picker.
      updates: { ...updates, platform: "github" },
      privacyPolicy,
      autoReply,
      profile: {
        name,
        headline,
        location,
        about,
        experience,
        education: educationList,
        skills: skillsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      },
    };
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, ...overrides }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setStatus({
        ok: true,
        msg: "Saved. Changes appear on the site within a moment.",
      });
    } catch (e) {
      setStatus({ ok: false, msg: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  function startCrop(file: File, kind: CropKind) {
    setStatus(null);
    if (crop) URL.revokeObjectURL(crop.url);
    const url = URL.createObjectURL(file);
    const cfg = CROP_CONFIG[kind];
    const img = new Image();
    img.onload = () =>
      setCrop({
        kind,
        url,
        w: img.naturalWidth,
        h: img.naturalHeight,
        vw: cfg.view,
        vh: cfg.view / cropAspect(kind),
        zoom: 1,
        x: 0,
        y: 0,
      });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setStatus({ ok: false, msg: "Could not read that file as an image." });
    };
    img.src = url;
  }

  function cancelCrop() {
    if (crop) URL.revokeObjectURL(crop.url);
    setCrop(null);
  }

  function cropPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    // Only the primary button starts a drag, and one pointer owns it at a
    // time — a second touch or a right-click must not corrupt the anchor.
    if (cropDragRef.current !== null || e.button !== 0) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // capture is best-effort; dragging still works inside the viewport
    }
    cropDragRef.current = { id: e.pointerId, px: e.clientX, py: e.clientY };
  }

  function cropPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = cropDragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.px;
    const dy = e.clientY - drag.py;
    cropDragRef.current = { id: drag.id, px: e.clientX, py: e.clientY };
    setCrop((c) => c && clampCrop({ ...c, x: c.x + dx, y: c.y + dy }));
  }

  function cropPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (cropDragRef.current?.id === e.pointerId) {
      cropDragRef.current = null;
    }
  }

  async function saveCrop() {
    const img = cropImgRef.current;
    if (!crop || !img) return;
    const cfg = CROP_CONFIG[crop.kind];
    setAvatarBusy(true);
    try {
      // No img.decode() here: it can reject or even hang on images that are
      // fully loaded and drawable (e.g. throttled hidden tabs, large photos).
      // The editor only opens after the preload Image's onload, so drawImage
      // below decodes synchronously and safely.
      const s = cropScale(crop);
      const sw = crop.vw / s;
      const sh = crop.vh / s;
      const sx = crop.w / 2 - crop.x / s - sw / 2;
      const sy = crop.h / 2 - crop.y / s - sh / 2;
      const canvas = document.createElement("canvas");
      canvas.width = cfg.outW;
      canvas.height = cfg.outH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not crop the image.");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cfg.outW, cfg.outH);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png")
      );
      if (!blob) throw new Error("Could not crop the image.");
      const ok = await uploadImage(
        crop.kind,
        new File([blob], `${crop.kind}.png`, { type: "image/png" })
      );
      if (ok) cancelCrop();
    } catch (e) {
      setStatus({ ok: false, msg: (e as Error).message });
    } finally {
      setAvatarBusy(false);
    }
  }

  async function uploadImage(kind: CropKind, file: File): Promise<boolean> {
    setAvatarBusy(true);
    setStatus(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch(CROP_CONFIG[kind].endpoint, {
        method: "POST",
        body,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      if (kind === "avatar") setAvatarVersion(Date.now());
      else setOgVersion(Date.now());
      setStatus({
        ok: true,
        msg:
          kind === "avatar"
            ? "Profile picture updated."
            : "Link preview thumbnail updated.",
      });
      return true;
    } catch (e) {
      setStatus({ ok: false, msg: (e as Error).message });
      return false;
    } finally {
      setAvatarBusy(false);
    }
  }

  async function removeImage(kind: CropKind) {
    setAvatarBusy(true);
    setStatus(null);
    try {
      const res = await fetch(CROP_CONFIG[kind].endpoint, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not remove image");
      if (kind === "avatar") setAvatarVersion(null);
      else setOgVersion(null);
      setStatus({
        ok: true,
        msg:
          kind === "avatar"
            ? "Profile picture removed."
            : "Link preview thumbnail removed.",
      });
    } catch (e) {
      setStatus({ ok: false, msg: (e as Error).message });
    } finally {
      setAvatarBusy(false);
    }
  }

  // quiet = triggered by the auto-refresh, so it must not clear the status
  // line or flash the button while the user is doing something else.
  async function refreshMessages(quiet = false) {
    if (!quiet) {
      setMessagesBusy(true);
      setStatus(null);
    }
    try {
      const res = await fetch("/api/admin/messages", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load messages");
      setMessages(data.messages as ContactMessage[]);
      setLastRefresh(Date.now());
    } catch (e) {
      if (!quiet) setStatus({ ok: false, msg: (e as Error).message });
    } finally {
      if (!quiet) setMessagesBusy(false);
    }
  }

  async function removeConversation(c: { email: string; name: string }) {
    if (
      !window.confirm(
        `Delete the whole conversation with ${c.name || c.email}? ` +
          `This removes the stored contact-form messages and cannot be undone.`
      )
    ) {
      return;
    }
    setStatus(null);
    try {
      const res = await fetch(
        `/api/admin/messages?email=${encodeURIComponent(c.email)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not delete");
      const target = c.email.toLowerCase();
      setMessages((prev) =>
        prev.filter((x) => x.email.toLowerCase() !== target)
      );
      setThread((t) => (t && t.email.toLowerCase() === target ? null : t));
      setStatus({ ok: true, msg: "Conversation deleted." });
    } catch (e) {
      setStatus({ ok: false, msg: (e as Error).message });
    }
  }

  // execCommand is deprecated but is still the only broadly supported way to
  // apply rich formatting inside a contenteditable without a dependency.
  function execFormat(command: string, value?: string) {
    const el = composerRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(command, false, value);
    setComposerEmpty(!el.innerText.trim());
  }

  async function sendFromComposer() {
    const el = composerRef.current;
    if (!thread || !el) return;
    if (!el.innerText.trim() && !attachedMeeting) return;
    setSendingEmail(true);
    setComposeError(null);
    try {
      const res = await fetch("/api/admin/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: thread.email,
          html: el.innerHTML,
          meeting: attachedMeeting,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not send the email");
      el.innerHTML = "";
      setComposerEmpty(true);
      setAttachedMeeting(null);
      // Show it in the thread straight away: the mailbox copy only becomes
      // visible after the next IMAP fetch.
      appendOwnMessage(
        thread.email,
        data.sent?.subject || "",
        data.sent?.text || "",
        data.sent?.date
      );
      setStatus({
        ok: true,
        msg: attachedMeeting
          ? `Reply and meeting invite sent to ${thread.email}.`
          : `Reply sent to ${thread.email}.`,
      });
    } catch (e) {
      setComposeError((e as Error).message);
    } finally {
      setSendingEmail(false);
    }
  }

  function appendOwnMessage(
    email: string,
    subject: string,
    text: string,
    date?: string
  ) {
    setThread((t) =>
      t && t.email.toLowerCase() === email.toLowerCase()
        ? {
            ...t,
            items: [
              ...t.items,
              {
                direction: "out" as const,
                subject,
                text,
                from: "You",
                date: date || new Date().toISOString(),
              },
            ],
          }
        : t
    );
  }

  async function openThread(c: { email: string; name: string }) {
    setComposeError(null);
    setThread({
      email: c.email,
      name: c.name,
      loading: true,
      error: null,
      imapConfigured: true,
      items: [],
    });
    try {
      const res = await fetch(
        `/api/admin/thread?email=${encodeURIComponent(c.email)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load conversation");
      setThread((t) =>
        t && t.email === c.email
          ? {
              ...t,
              loading: false,
              items: data.items as ThreadItem[],
              imapConfigured: Boolean(data.imapConfigured),
            }
          : t
      );
    } catch (e) {
      setThread((t) =>
        t && t.email === c.email
          ? { ...t, loading: false, error: (e as Error).message }
          : t
      );
    }
  }


  // The scheduler now composes a meeting that rides along with the reply
  // being written, instead of sending a separate invitation email.
  function openInvite(to: string, name: string) {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    setInviteError(null);
    setInvite({
      to,
      title: `Meeting with ${name || to}`,
      date: `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`,
      time: "10:00",
      durationMins: 30,
      location: "",
      description: "",
    });
  }

  function attachMeeting() {
    if (!invite) return;
    const start = new Date(`${invite.date}T${invite.time}`);
    if (Number.isNaN(start.getTime())) {
      setInviteError("Please pick a valid date and time.");
      return;
    }
    if (!invite.title.trim()) {
      setInviteError("The meeting needs a title.");
      return;
    }
    setAttachedMeeting({
      title: invite.title.trim(),
      startIso: start.toISOString(),
      startDisplay: start.toLocaleString(undefined, {
        dateStyle: "full",
        timeStyle: "short",
      }),
      durationMins: invite.durationMins,
      location: invite.location,
      description: invite.description,
    });
    setInvite(null);
  }

  async function archiveConversation(
    c: { email: string; name: string },
    archived: boolean
  ) {
    setStatus(null);
    try {
      const res = await fetch("/api/admin/messages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: c.email, archived }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not archive");
      const target = c.email.toLowerCase();
      setMessages((prev) =>
        prev.map((m) =>
          m.email.toLowerCase() === target ? { ...m, archived } : m
        )
      );
      if (archived) {
        setThread((t) => (t && t.email.toLowerCase() === target ? null : t));
      }
      setStatus({
        ok: true,
        msg: archived ? "Conversation archived." : "Conversation restored.",
      });
    } catch (e) {
      setStatus({ ok: false, msg: (e as Error).message });
    }
  }

  async function savePost() {
    if (!draft) return;
    setSavingPost(true);
    setStatus(null);
    try {
      const res = await fetch("/api/admin/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save post");
      const saved = data.post as BlogPost;
      setPosts((prev) => {
        const rest = prev.filter((p) => p.slug !== saved.slug);
        return [saved, ...rest].sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      });
      setDraft(null);
      setStatus({ ok: true, msg: `Post "${saved.title}" saved.` });
    } catch (e) {
      setStatus({ ok: false, msg: (e as Error).message });
    } finally {
      setSavingPost(false);
    }
  }

  async function removePost(slug: string, title: string) {
    if (!window.confirm(`Delete post "${title}"? This cannot be undone.`)) {
      return;
    }
    setStatus(null);
    try {
      const res = await fetch(
        `/api/admin/posts?slug=${encodeURIComponent(slug)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not delete post");
      setPosts((prev) => prev.filter((p) => p.slug !== slug));
      if (draft?.slug === slug) setDraft(null);
      setStatus({ ok: true, msg: `Post "${title}" deleted.` });
    } catch (e) {
      setStatus({ ok: false, msg: (e as Error).message });
    }
  }

  // Rendered under whichever section opened it (avatar or OG thumbnail)
  function renderCropEditor() {
    if (!crop) return null;
    const cfg = CROP_CONFIG[crop.kind];
    return (
      <div className="avatar-crop-editor">
        <div
          ref={cropViewRef}
          className="avatar-crop"
          style={{
            width: cfg.view,
            aspectRatio: `${cfg.outW} / ${cfg.outH}`,
          }}
          onPointerDown={cropPointerDown}
          onPointerMove={cropPointerMove}
          onPointerUp={cropPointerUp}
          onPointerCancel={cropPointerUp}
          onLostPointerCapture={cropPointerUp}
        >
          <img
            ref={cropImgRef}
            src={crop.url}
            alt="Crop preview"
            draggable={false}
            style={{
              width: crop.w * cropScale(crop),
              height: crop.h * cropScale(crop),
              left: crop.vw / 2 - (crop.w * cropScale(crop)) / 2 + crop.x,
              top: crop.vh / 2 - (crop.h * cropScale(crop)) / 2 + crop.y,
            }}
          />
          {crop.kind === "avatar" && <span className="avatar-crop-guide" />}
        </div>
        <div className="avatar-crop-actions">
          <label className="avatar-zoom-label">
            Zoom
            <input
              type="range"
              className="avatar-zoom"
              min={1}
              max={4}
              step={0.01}
              value={crop.zoom}
              onChange={(e) =>
                setCrop(
                  (c) => c && clampCrop({ ...c, zoom: Number(e.target.value) })
                )
              }
            />
          </label>
          <button
            className="btn primary"
            onClick={saveCrop}
            disabled={avatarBusy}
          >
            {avatarBusy ? "Saving…" : "Save image"}
          </button>
          <button className="btn" onClick={cancelCrop} disabled={avatarBusy}>
            Cancel
          </button>
        </div>
        <p className="admin-hint">
          Drag to position, zoom with the slider
          {crop.kind === "avatar"
            ? " — the dashed circle shows how the round hero shape will frame it"
            : ""}
          . Saved as a {cfg.outW}×{cfg.outH} image.
        </p>
      </div>
    );
  }

  const updateExp = (i: number, patch: Partial<ExperienceItem>) =>
    setExperience((prev) =>
      prev.map((e, idx) => (idx === i ? { ...e, ...patch } : e))
    );
  const updateEdu = (i: number, patch: Partial<EducationItem>) =>
    setEducationList((prev) =>
      prev.map((e, idx) => (idx === i ? { ...e, ...patch } : e))
    );
  const updateGh = (i: number, patch: Partial<GitHubAccount>) =>
    setGithubAccounts((prev) =>
      prev.map((a, idx) => (idx === i ? { ...a, ...patch } : a))
    );
  const updateGl = (i: number, patch: Partial<GitLabAccount>) =>
    setGitlabAccounts((prev) =>
      prev.map((a, idx) => (idx === i ? { ...a, ...patch } : a))
    );

  return (
    <main className="admin">
      <header className="admin-header">
        <div className="admin-header-row">
          <h1>Site admin</h1>
          <button
            className="btn"
            onClick={async () => {
              await fetch("/api/admin/login", { method: "DELETE" });
              window.location.reload();
            }}
          >
            Sign out
          </button>
        </div>
        <p className="section-sub">
          Manage accounts and tokens, appearance, email delivery, featured
          projects, blog posts, and the personal info shown on the site. Saved
          tokens and passwords are never sent back to this page — a filled
          field means one is stored; type to replace it, or clear it to remove
          it.
        </p>
      </header>

      <section className="admin-section">
        <div className="admin-section-head">
          <h2>GitHub accounts</h2>
          <button
            className="btn"
            onClick={() =>
              setGithubAccounts((p) => [
                ...p,
                { label: "", username: "", token: "" },
              ])
            }
          >
            + Add account
          </button>
        </div>
        <p className="section-sub">
          Every account&apos;s commits, projects, and releases feed the site.
          The label is what the hero button says (defaults to the username).
        </p>
        {githubAccounts.map((a, i) => (
          <div className="admin-row" key={i}>
            <input
              placeholder="Label (e.g. Personal)"
              value={a.label}
              onChange={(e) => updateGh(i, { label: e.target.value })}
            />
            <input
              placeholder="Username"
              value={a.username}
              onChange={(e) => updateGh(i, { username: e.target.value })}
            />
            <input
              type="password"
              placeholder="Token ghp_… (optional)"
              autoComplete="off"
              value={a.token}
              onChange={(e) => updateGh(i, { token: e.target.value })}
            />
            <button
              className="btn danger"
              onClick={() =>
                setGithubAccounts((p) => p.filter((_, idx) => idx !== i))
              }
            >
              Remove
            </button>
          </div>
        ))}
      </section>

      <section className="admin-section">
        <div className="admin-section-head">
          <h2>GitLab accounts</h2>
          <button
            className="btn"
            onClick={() =>
              setGitlabAccounts((p) => [
                ...p,
                { label: "", url: "", publicUrl: "", token: "" },
              ])
            }
          >
            + Add account
          </button>
        </div>
        <p className="section-sub">
          Self-hosted or gitlab.com. The API URL is used server-side; the
          public URL is what visitors&apos; links point to.
        </p>
        {gitlabAccounts.map((a, i) => (
          <div className="admin-row admin-row-4" key={i}>
            <input
              placeholder="Label (e.g. Homelab)"
              value={a.label}
              onChange={(e) => updateGl(i, { label: e.target.value })}
            />
            <input
              placeholder="API URL (http://…)"
              value={a.url}
              onChange={(e) => updateGl(i, { url: e.target.value })}
            />
            <input
              placeholder="Public URL (defaults to API URL)"
              value={a.publicUrl}
              onChange={(e) => updateGl(i, { publicUrl: e.target.value })}
            />
            <input
              type="password"
              placeholder="Token glpat-…"
              autoComplete="off"
              value={a.token}
              onChange={(e) => updateGl(i, { token: e.target.value })}
            />
            <button
              className="btn danger"
              onClick={() =>
                setGitlabAccounts((p) => p.filter((_, idx) => idx !== i))
              }
            >
              Remove
            </button>
          </div>
        ))}
        <label className="admin-block-label">
          LinkedIn URL
          <input
            value={linkedinUrl}
            onChange={(e) => setLinkedinUrl(e.target.value)}
          />
        </label>
      </section>

      <section className="admin-section">
        <h2>Appearance &amp; feed</h2>
        <div className="admin-grid">
          <div>
            <span className="admin-block-label" style={{ marginTop: 0 }}>
              Theme
            </span>
            <div className="theme-picker">
              {THEMES.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`theme-option${theme === t ? " selected" : ""}`}
                  onClick={() => setTheme(t)}
                >
                  <span className="theme-swatch">
                    {THEME_SWATCHES[t].map((c) => (
                      <span key={c} style={{ background: c }} />
                    ))}
                  </span>
                  {THEME_LABELS[t]}
                </button>
              ))}
            </div>
          </div>
          <label>
            Site title (browser tab)
            <input
              value={siteTitle}
              onChange={(e) => setSiteTitle(e.target.value)}
            />
          </label>
          <label>
            Recent activity entries
            <input
              type="number"
              min={1}
              max={MAX_FEED_LIMIT}
              value={feedLimit}
              onChange={(e) => setFeedLimit(e.target.value)}
            />
            <span className="admin-hint">
              How many items the “Recent activity” feed shows.
            </span>
          </label>
        </div>
      </section>

      <section className="admin-section">
        <h2>Navigation</h2>
        <p className="section-sub">
          A sticky menu at the top of the site. Turn it off entirely, or pick
          which sections it links to. About and Blog links only appear once
          those sections have content.
        </p>
        <label className="admin-check">
          <input
            type="checkbox"
            checked={nav.enabled}
            onChange={(e) =>
              setNav((p) => ({ ...p, enabled: e.target.checked }))
            }
          />
          Show the navigation menu
        </label>
        <div className="nav-toggles">
          {(
            [
              ["about", "About"],
              ["projects", "Projects"],
              ["activity", "Activity history"],
              ["blog", "Blog"],
              ["contact", "Contact"],
            ] as [keyof Omit<NavSettings, "enabled">, string][]
          ).map(([key, label]) => (
            <label key={key} className="admin-check">
              <input
                type="checkbox"
                disabled={!nav.enabled}
                checked={nav[key]}
                onChange={(e) =>
                  setNav((p) => ({ ...p, [key]: e.target.checked }))
                }
              />
              {label}
            </label>
          ))}
        </div>
      </section>

      <section className="admin-section">
        <h2>Link previews (Open Graph)</h2>
        <p className="section-sub">
          How the site looks when its link is pasted into chats and social
          media. Leave the title empty to use the site title. The description
          is only ever what you type here — profile details are never used
          automatically.
        </p>
        <div className="admin-grid">
          <label>
            Public site URL
            <input
              placeholder="https://your-domain.com"
              value={og.siteUrl}
              onChange={(e) =>
                setOg((p) => ({ ...p, siteUrl: e.target.value }))
              }
            />
            <span className="admin-hint">
              Required for the thumbnail to work — link scrapers need
              absolute image URLs.
            </span>
          </label>
          <label>
            Preview title
            <input
              placeholder={siteTitle}
              value={og.title}
              onChange={(e) => setOg((p) => ({ ...p, title: e.target.value }))}
            />
          </label>
        </div>
        <label className="admin-block-label">
          Preview description
          <textarea
            placeholder="Shown under the title in link previews (optional)"
            value={og.description}
            onChange={(e) =>
              setOg((p) => ({ ...p, description: e.target.value }))
            }
          />
        </label>
        <span className="admin-block-label">Preview style</span>
        <div className="theme-picker">
          {(
            [
              ["large", "Large image"],
              ["compact", "Compact"],
            ] as const
          ).map(([style, label]) => (
            <button
              key={style}
              type="button"
              className={`theme-option${og.style === style ? " selected" : ""}`}
              onClick={() => setOg((p) => ({ ...p, style }))}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="admin-block-label">Thumbnail (1200×630)</span>
        <div className="admin-avatar">
          {ogVersion !== null ? (
            <img
              className="admin-og-preview-img"
              src={`/api/og-image?v=${ogVersion}`}
              alt="Current link preview thumbnail"
            />
          ) : (
            <span className="admin-og-placeholder">No thumbnail</span>
          )}
          <div className="admin-avatar-controls">
            <label className="btn">
              {avatarBusy
                ? "Working…"
                : ogVersion !== null
                  ? "Replace thumbnail"
                  : "Upload thumbnail"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                disabled={avatarBusy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) startCrop(f, "og");
                  e.target.value = "";
                }}
              />
            </label>
            {ogVersion !== null && (
              <button
                className="btn danger"
                onClick={() => removeImage("og")}
                disabled={avatarBusy}
              >
                Remove
              </button>
            )}
            <span className="admin-hint">
              Cropped to 1200×630 before saving — applies immediately, no
              Save needed.
            </span>
          </div>
        </div>
        {crop && crop.kind === "og" && renderCropEditor()}
        <span className="admin-block-label">
          Preview of the {og.style === "large" ? "large" : "compact"} card
        </span>
        <div className={`og-preview og-preview-${og.style}`}>
          {ogVersion !== null ? (
            <img
              className="og-preview-image"
              src={`/api/og-image?v=${ogVersion}`}
              alt=""
            />
          ) : (
            <span className="og-preview-image og-preview-noimg">
              No thumbnail
            </span>
          )}
          <div className="og-preview-text">
            <span className="og-preview-domain">
              {(() => {
                try {
                  return og.siteUrl ? new URL(og.siteUrl).host : "your-domain.com";
                } catch {
                  return "your-domain.com";
                }
              })()}
            </span>
            <strong className="og-preview-title">
              {og.title || siteTitle}
            </strong>
            <span className="og-preview-desc">
              {og.description ||
                "Projects, contribution activity, and contact."}
            </span>
          </div>
        </div>
      </section>

      <section className="admin-section">
        <h2>Contact email</h2>
        <p className="section-sub">
          Messages are always stored in messages.json. Fill these in to also
          get them delivered by email — leave the SMTP host empty to disable.
        </p>
        <div className="admin-grid">
          <label>
            Deliver to
            <input
              placeholder="you@example.com"
              value={contactTo}
              onChange={(e) => setContactTo(e.target.value)}
            />
          </label>
          <label>
            SMTP host
            <input
              placeholder="smtp.gmail.com"
              value={smtp.host}
              onChange={(e) => setSmtp((p) => ({ ...p, host: e.target.value }))}
            />
          </label>
          <label>
            SMTP port
            <input
              type="number"
              min={1}
              max={65535}
              value={String(smtp.port)}
              onChange={(e) =>
                setSmtp((p) => ({ ...p, port: Number(e.target.value) }))
              }
            />
            <span className="admin-hint">
              587 (STARTTLS) or 465 (TLS) for most providers.
            </span>
          </label>
          <label>
            SMTP user
            <input
              placeholder="you@example.com"
              autoComplete="off"
              value={smtp.user}
              onChange={(e) => setSmtp((p) => ({ ...p, user: e.target.value }))}
            />
          </label>
          <label>
            SMTP password
            <input
              type="password"
              placeholder="App password"
              autoComplete="off"
              value={smtp.pass}
              onChange={(e) => setSmtp((p) => ({ ...p, pass: e.target.value }))}
            />
          </label>
          <label>
            From address (optional)
            <input
              placeholder="Defaults to SMTP user"
              value={smtp.from}
              onChange={(e) => setSmtp((p) => ({ ...p, from: e.target.value }))}
            />
          </label>
        </div>
        <div className="admin-test-row">
          <button
            className="btn"
            type="button"
            onClick={() => testConnection("smtp")}
            disabled={testing !== null}
          >
            {testing === "smtp" ? "Testing…" : "Test SMTP connection"}
          </button>
          {testResult?.target === "smtp" && (
            <span
              className={`form-status ${testResult.ok ? "ok" : "err"}`}
            >
              {testResult.message}
            </span>
          )}
        </div>

        <div className="admin-subsection">
          <h3>Mailbox refresh</h3>
          <p className="section-sub">
            New contact-form messages appear within a few seconds on their
            own. These timers control how often the mailbox re-reads
            everything afterwards, which also refreshes the open conversation.
          </p>
          <label className="admin-check">
            <input
              type="checkbox"
              checked={inbox.autoRefresh}
              onChange={(e) =>
                setInbox((p) => ({ ...p, autoRefresh: e.target.checked }))
              }
            />
            Refresh the mailbox automatically
          </label>
          {inbox.autoRefresh && (
            <div className="admin-grid">
              <label>
                Fast refresh every (seconds)
                <input
                  type="number"
                  min={30}
                  max={3600}
                  value={String(inbox.fastIntervalSecs)}
                  onChange={(e) =>
                    setInbox((p) => ({
                      ...p,
                      fastIntervalSecs: Number(e.target.value),
                    }))
                  }
                />
                <span className="admin-hint">Minimum 30 seconds.</span>
              </label>
              <label>
                Stay fast for (minutes)
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={String(inbox.fastWindowMins)}
                  onChange={(e) =>
                    setInbox((p) => ({
                      ...p,
                      fastWindowMins: Number(e.target.value),
                    }))
                  }
                />
                <span className="admin-hint">
                  Measured from the newest message.
                </span>
              </label>
              <label>
                Then refresh every (seconds)
                <input
                  type="number"
                  min={300}
                  max={86400}
                  value={String(inbox.idleIntervalSecs)}
                  onChange={(e) =>
                    setInbox((p) => ({
                      ...p,
                      idleIntervalSecs: Number(e.target.value),
                    }))
                  }
                />
                <span className="admin-hint">1800 = every 30 minutes.</span>
              </label>
            </div>
          )}
        </div>

        <div className="admin-subsection">
          <h3>Conversations (IMAP)</h3>
          <p className="section-sub">
            Lets the inbox show full email conversations by reading your
            mailbox. For Gmail: imap.gmail.com, port 993, same app password
            as SMTP.
          </p>
          <div className="admin-grid">
            <label>
              IMAP host
              <input
                placeholder="imap.gmail.com (empty = disabled)"
                value={imap.host}
                onChange={(e) =>
                  setImap((p) => ({ ...p, host: e.target.value }))
                }
              />
            </label>
            <label>
              IMAP port
              <input
                type="number"
                min={1}
                max={65535}
                value={String(imap.port)}
                onChange={(e) =>
                  setImap((p) => ({ ...p, port: Number(e.target.value) }))
                }
              />
            </label>
            <label>
              IMAP user (optional)
              <input
                placeholder="Defaults to SMTP user"
                autoComplete="off"
                value={imap.user}
                onChange={(e) =>
                  setImap((p) => ({ ...p, user: e.target.value }))
                }
              />
            </label>
            <label>
              IMAP password (optional)
              <input
                type="password"
                placeholder="Defaults to SMTP password"
                autoComplete="off"
                value={imap.pass}
                onChange={(e) =>
                  setImap((p) => ({ ...p, pass: e.target.value }))
                }
              />
            </label>
          </div>
          <div className="admin-test-row">
            <button
              className="btn"
              type="button"
              onClick={() => testConnection("imap")}
              disabled={testing !== null}
            >
              {testing === "imap" ? "Testing…" : "Test IMAP connection"}
            </button>
            {testResult?.target === "imap" && (
              <span className={`form-status ${testResult.ok ? "ok" : "err"}`}>
                {testResult.message}
              </span>
            )}
          </div>
        </div>

        <div className="admin-subsection">
          <h3>Automatic reply</h3>
          <p className="section-sub">
            Send the person an immediate confirmation when their message
            arrives. Needs SMTP configured above.
          </p>
          <label className="admin-check">
            <input
              type="checkbox"
              checked={autoReply.enabled}
              onChange={(e) =>
                setAutoReply((p) => ({ ...p, enabled: e.target.checked }))
              }
            />
            Send an automatic reply to new messages
          </label>
          {autoReply.enabled && (
            <>
              <div className="admin-grid">
                <label>
                  Auto-reply subject
                  <input
                    value={autoReply.subject}
                    onChange={(e) =>
                      setAutoReply((p) => ({ ...p, subject: e.target.value }))
                    }
                  />
                </label>
              </div>
              <label className="admin-block-label">
                Auto-reply text
                <textarea
                  className="autoreply-input"
                  value={autoReply.body}
                  onChange={(e) =>
                    setAutoReply((p) => ({ ...p, body: e.target.value }))
                  }
                />
              </label>
              <span className="admin-hint">
                {"{name}"} inserts the sender&apos;s name. Same formatting as
                replies: **bold**, *italic*, [link](https://…), - lists.
              </span>
            </>
          )}
        </div>
      </section>

      <section className="admin-section">
        <div className="admin-section-head">
          <h2>
            Messages
            {messages.length > 0 && (
              <span className="message-count">{messages.length}</span>
            )}
          </h2>
          <button
            className="btn"
            onClick={() => {
              setInboxOpen(true);
              refreshMessages();
            }}
          >
            Open mailbox
          </button>
        </div>
        <p className="section-sub">
          Everything sent through the contact form. The mailbox opens in a
          popup where you can read each conversation, reply with formatting,
          and schedule meetings.
        </p>
      </section>

      <section className="admin-section">
        <h2>Contact form limits</h2>
        <p className="section-sub">
          The form is public and, once this project is, so is its exact shape.
          These caps are enforced on the server; the browser only mirrors them.
          Set a limit to 0 to switch that rule off.
        </p>
        <div className="admin-grid">
          <label>
            Messages per hour, per IP
            <input
              type="number"
              min={0}
              max={10000}
              value={String(contact.perHour)}
              onChange={(e) =>
                setContact((p) => ({ ...p, perHour: Number(e.target.value) }))
              }
            />
            <span className="admin-hint">0 = no hourly limit.</span>
          </label>
          <label>
            Messages per day, per IP
            <input
              type="number"
              min={0}
              max={100000}
              value={String(contact.perDay)}
              onChange={(e) =>
                setContact((p) => ({ ...p, perDay: Number(e.target.value) }))
              }
            />
            <span className="admin-hint">0 = no daily limit.</span>
          </label>
          <label>
            Minimum seconds before sending
            <input
              type="number"
              min={0}
              max={3600}
              value={String(contact.minSubmitSeconds)}
              onChange={(e) =>
                setContact((p) => ({
                  ...p,
                  minSubmitSeconds: Number(e.target.value),
                }))
              }
            />
            <span className="admin-hint">
              Bots fill forms instantly. 0 = do not check.
            </span>
          </label>
          <label>
            Longest message (characters)
            <input
              type="number"
              min={1}
              max={100000}
              value={String(contact.maxMessageChars)}
              onChange={(e) =>
                setContact((p) => ({
                  ...p,
                  maxMessageChars: Number(e.target.value),
                }))
              }
            />
          </label>
          <label>
            Longest name (characters)
            <input
              type="number"
              min={1}
              max={1000}
              value={String(contact.maxNameChars)}
              onChange={(e) =>
                setContact((p) => ({
                  ...p,
                  maxNameChars: Number(e.target.value),
                }))
              }
            />
          </label>
        </div>

        <div className="admin-subsection">
          <h3>Anti-spam check (optional)</h3>
          <p className="section-sub">
            Works with any provider that takes a POST of secret and response
            and answers with success. Paste your provider&rsquo;s verify URL
            and secret; leave it off if you do not need it.
          </p>
          <label className="admin-check">
            <input
              type="checkbox"
              checked={contact.captcha.enabled}
              onChange={(e) =>
                setContact((p) => ({
                  ...p,
                  captcha: { ...p.captcha, enabled: e.target.checked },
                }))
              }
            />
            Require an anti-spam token
          </label>
          {contact.captcha.enabled && (
            <div className="admin-grid">
              <label>
                Verify URL
                <input
                  placeholder="https://provider.example/siteverify"
                  value={contact.captcha.verifyUrl}
                  onChange={(e) =>
                    setContact((p) => ({
                      ...p,
                      captcha: { ...p.captcha, verifyUrl: e.target.value },
                    }))
                  }
                />
              </label>
              <label>
                Secret
                <input
                  type="password"
                  autoComplete="off"
                  value={contact.captcha.secret}
                  onChange={(e) =>
                    setContact((p) => ({
                      ...p,
                      captcha: { ...p.captcha, secret: e.target.value },
                    }))
                  }
                />
              </label>
              <label>
                Form field name
                <input
                  value={contact.captcha.field}
                  onChange={(e) =>
                    setContact((p) => ({
                      ...p,
                      captcha: { ...p.captcha, field: e.target.value },
                    }))
                  }
                />
                <span className="admin-hint">
                  The field your provider&rsquo;s widget writes its token into.
                </span>
              </label>
            </div>
          )}
        </div>
      </section>

      <section className="admin-section">
        <h2>Message retention</h2>
        <p className="section-sub">
          Contact messages are deleted automatically once a conversation has
          been quiet for this long. Deleting removes them from the file on
          disk — there is no recycle bin, and the privacy note on the contact
          form quotes the first number below. Set a value to 0 to keep those
          conversations forever.
        </p>
        <div className="admin-grid">
          <label>
            Delete conversations after (months)
            <input
              type="number"
              min={0}
              max={1200}
              value={String(retention.activeMonths)}
              onChange={(e) =>
                setRetention((p) => ({
                  ...p,
                  activeMonths: Number(e.target.value),
                }))
              }
            />
            <span className="admin-hint">
              Counted from the newest message. 0 = never delete.
            </span>
          </label>
          <label>
            Delete archived conversations after (months)
            <input
              type="number"
              min={0}
              max={1200}
              value={String(retention.archivedMonths)}
              onChange={(e) =>
                setRetention((p) => ({
                  ...p,
                  archivedMonths: Number(e.target.value),
                }))
              }
            />
            <span className="admin-hint">
              A new message un-archives the conversation.
            </span>
          </label>
        </div>
        <label className="admin-check">
          <input
            type="checkbox"
            checked={retention.guardUnread}
            onChange={(e) =>
              setRetention((p) => ({ ...p, guardUnread: e.target.checked }))
            }
          />
          Never delete a recent conversation I have not opened yet
        </label>
        {retention.guardUnread && (
          <div className="admin-grid">
            <label>
              Treat unread as recent for (days)
              <input
                type="number"
                min={0}
                max={3650}
                value={String(retention.guardUnreadDays)}
                onChange={(e) =>
                  setRetention((p) => ({
                    ...p,
                    guardUnreadDays: Number(e.target.value),
                  }))
                }
              />
              <span className="admin-hint">
                Only has an effect if the thresholds above are short.
              </span>
            </label>
          </div>
        )}
      </section>

      <section className="admin-section">
        <h2>Release tags</h2>
        <p className="section-sub">
          A background job fetches the latest release for each project on a
          schedule and the cards read that cache, so page loads never wait on
          GitHub or GitLab. Requests are conditional, so an unchanged release
          costs no API quota.
        </p>
        <label className="admin-check">
          <input
            type="checkbox"
            checked={releases.enabled}
            onChange={(e) =>
              setReleases((p) => ({ ...p, enabled: e.target.checked }))
            }
          />
          Show the latest release tag on project cards
        </label>
        {releases.enabled && (
          <div className="admin-grid">
            <label>
              Check for new releases every (minutes)
              <input
                type="number"
                min={5}
                max={1440}
                value={String(releases.intervalMins)}
                onChange={(e) =>
                  setReleases((p) => ({
                    ...p,
                    intervalMins: Number(e.target.value),
                  }))
                }
              />
              <span className="admin-hint">Minimum 5 minutes.</span>
            </label>
            <label>
              Show a NEW badge for (days)
              <input
                type="number"
                min={0}
                max={365}
                value={String(releases.newBadgeDays)}
                onChange={(e) =>
                  setReleases((p) => ({
                    ...p,
                    newBadgeDays: Number(e.target.value),
                  }))
                }
              />
              <span className="admin-hint">0 hides the badge entirely.</span>
            </label>
          </div>
        )}
      </section>

      <section className="admin-section">
        <h2>Privacy notice</h2>
        <p className="section-sub">
          The text visitors read on <code>/privacy</code>. The built-in notice
          already describes what this site stores and follows your retention
          settings, so edit it only if your situation differs — for a company
          address, a different legal basis, or a data protection contact.
        </p>
        <div className="admin-inline-actions">
          <button className="btn" onClick={() => setPrivacyOpen(true)}>
            Edit privacy policy
          </button>
          <span className="admin-hint">
            {privacyPolicy.trim()
              ? "Custom text is in use."
              : "Using the built-in notice."}
          </span>
        </div>
      </section>

      <section className="admin-section">
        <h2>Updates</h2>
        <p className="section-sub">
          Checks the repository this deployment tracks for a newer release and
          shows it on the version pill in the corner. Only the admin container
          checks, on a slow timer, and the answer is cached — the public site
          never talks to the repository for this.
        </p>
        <label className="admin-check">
          <input
            type="checkbox"
            checked={updates.enabled}
            onChange={(e) =>
              setUpdates((p) => ({ ...p, enabled: e.target.checked }))
            }
          />
          Tell me when a newer version is released
        </label>
        {updates.enabled && (
          <div className="admin-grid">
            <label>
              Repository URL
              <input
                type="text"
                value={updates.repoUrl}
                placeholder="https://github.com/owner/name"
                onChange={(e) =>
                  setUpdates((p) => ({ ...p, repoUrl: e.target.value }))
                }
              />
              <span className="admin-hint">
                The web URL of the repo you deploy from. Empty switches the
                check off.
              </span>
            </label>
            <label>
              Token (optional)
              <input
                type="password"
                value={updates.token}
                autoComplete="off"
                onChange={(e) =>
                  setUpdates((p) => ({ ...p, token: e.target.value }))
                }
              />
              <span className="admin-hint">
                Only needed if the repository is private or self-hosted.
              </span>
            </label>
            <label>
              Check every (hours)
              <input
                type="number"
                min={1}
                max={168}
                value={String(updates.intervalHours)}
                onChange={(e) =>
                  setUpdates((p) => ({
                    ...p,
                    intervalHours: Number(e.target.value),
                  }))
                }
              />
              <span className="admin-hint">Minimum 1 hour.</span>
            </label>
          </div>
        )}
      </section>

      <section className="admin-section">
        <div className="admin-section-head">
          <h2>Projects to show</h2>
          <button
            className="btn"
            onClick={refreshProjects}
            disabled={refreshing}
          >
            {refreshing ? "Loading…" : "Refresh from GitHub/GitLab"}
          </button>
        </div>
        <p className="section-sub">
          Discovered from your accounts. Save tokens first if the list looks
          empty, then refresh. Checked projects appear on the site in this
          order — use the arrows to rearrange.
        </p>
        <div className="admin-projects">
          {projects.length === 0 && (
            <p className="section-sub">No projects discovered.</p>
          )}
          {(() => {
            const featuredSlugs = featured.map(slugify);
            const seen = new Set<string>();
            const rows: AvailableProject[] = [];
            for (const slug of featuredSlugs) {
              const p = projects.find((x) => slugify(x.name) === slug);
              if (p && !seen.has(slug)) {
                seen.add(slug);
                rows.push(p);
              }
            }
            for (const p of projects) {
              if (!seen.has(slugify(p.name))) rows.push(p);
            }
            return rows;
          })().map((p) => {
            const pos = featured.findIndex(
              (n) => slugify(n) === slugify(p.name)
            );
            return (
              <label key={p.name} className="admin-project">
                <input
                  type="checkbox"
                  checked={pos >= 0}
                  onChange={() => toggleFeatured(p.name)}
                />
                <span className="admin-project-name">{p.name}</span>
                <span className="admin-project-platforms">
                  {p.platforms.join(" + ") || "featured (not found)"}
                </span>
                {pos >= 0 && (
                  <span className="admin-project-order">
                    <button
                      className="btn"
                      title="Move up"
                      disabled={pos === 0}
                      onClick={(e) => {
                        e.preventDefault();
                        moveFeatured(p.name, -1);
                      }}
                    >
                      ↑
                    </button>
                    <button
                      className="btn"
                      title="Move down"
                      disabled={pos === featured.length - 1}
                      onClick={(e) => {
                        e.preventDefault();
                        moveFeatured(p.name, 1);
                      }}
                    >
                      ↓
                    </button>
                  </span>
                )}
              </label>
            );
          })}
        </div>
      </section>

      <section className="admin-section">
        <div className="admin-section-head">
          <h2>Blog posts</h2>
          <button className="btn" onClick={() => setDraft({ ...EMPTY_DRAFT })}>
            + New post
          </button>
        </div>
        <p className="section-sub">
          Posts are written in Markdown. Only published posts appear on the
          site.
        </p>
        <div className="admin-projects">
          {posts.length === 0 && (
            <p className="section-sub">No posts yet.</p>
          )}
          {posts.map((p) => (
            <div key={p.slug} className="admin-project">
              <span className="admin-project-name">{p.title}</span>
              <span className="admin-project-platforms">
                {p.published ? "published" : "draft"} ·{" "}
                {new Date(p.createdAt).toLocaleDateString()}
              </span>
              <button
                className="btn"
                onClick={() =>
                  setDraft({
                    slug: p.slug,
                    title: p.title,
                    summary: p.summary,
                    content: p.content,
                    published: p.published,
                  })
                }
              >
                Edit
              </button>
              <button
                className="btn danger"
                onClick={() => removePost(p.slug, p.title)}
              >
                Delete
              </button>
            </div>
          ))}
        </div>

        {draft && (
          <div className="post-editor">
            <h3>{draft.slug ? `Editing: ${draft.slug}` : "New post"}</h3>
            <div className="admin-grid">
              <label>
                Title
                <input
                  value={draft.title}
                  onChange={(e) =>
                    setDraft((d) => d && { ...d, title: e.target.value })
                  }
                />
              </label>
              <label>
                Summary (shown in lists)
                <input
                  value={draft.summary}
                  onChange={(e) =>
                    setDraft((d) => d && { ...d, summary: e.target.value })
                  }
                />
              </label>
            </div>
            <label className="admin-block-label">
              Content (Markdown)
              <textarea
                className="post-content-input"
                value={draft.content}
                onChange={(e) =>
                  setDraft((d) => d && { ...d, content: e.target.value })
                }
              />
            </label>
            <div className="admin-actions">
              <label className="admin-check">
                <input
                  type="checkbox"
                  checked={draft.published}
                  onChange={(e) =>
                    setDraft((d) => d && { ...d, published: e.target.checked })
                  }
                />
                Published
              </label>
              <button
                className="btn primary"
                onClick={savePost}
                disabled={savingPost || !draft.title.trim()}
              >
                {savingPost ? "Saving…" : "Save post"}
              </button>
              <button className="btn" onClick={() => setDraft(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="admin-section">
        <h2>Personal information</h2>
        <div className="admin-avatar">
          {avatarVersion !== null ? (
            <img
              className="admin-avatar-preview"
              src={`/api/avatar?v=${avatarVersion}`}
              alt="Current profile picture"
            />
          ) : (
            <span className="admin-avatar-placeholder">No picture</span>
          )}
          <div className="admin-avatar-controls">
            <label className="btn">
              {avatarBusy
                ? "Working…"
                : avatarVersion !== null
                  ? "Replace picture"
                  : "Upload picture"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                disabled={avatarBusy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) startCrop(f, "avatar");
                  e.target.value = "";
                }}
              />
            </label>
            {avatarVersion !== null && (
              <button
                className="btn danger"
                onClick={() => removeImage("avatar")}
                disabled={avatarBusy}
              >
                Remove
              </button>
            )}
            <span className="admin-hint">
              Shown in the hero on every theme. Pick a PNG, JPEG, WebP, or
              GIF — you&apos;ll crop it to a square before it&apos;s saved.
            </span>
          </div>
        </div>

        {crop && crop.kind === "avatar" && renderCropEditor()}
        <div className="admin-grid">
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Headline
            <input
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
            />
          </label>
          <label>
            Location
            <input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </label>
        </div>
        <label className="admin-block-label">
          About
          <textarea value={about} onChange={(e) => setAbout(e.target.value)} />
        </label>

        <div className="admin-subsection">
          <div className="admin-section-head">
            <h3>Experience</h3>
            <button
              className="btn"
              onClick={() =>
                setExperience((p) => [
                  ...p,
                  { role: "", company: "", period: "", description: "" },
                ])
              }
            >
              + Add
            </button>
          </div>
          {experience.map((x, i) => (
            <div className="admin-row" key={i}>
              <input
                placeholder="Role"
                value={x.role}
                onChange={(e) => updateExp(i, { role: e.target.value })}
              />
              <input
                placeholder="Company"
                value={x.company}
                onChange={(e) => updateExp(i, { company: e.target.value })}
              />
              <input
                placeholder="Period (e.g. 2023 — Present)"
                value={x.period}
                onChange={(e) => updateExp(i, { period: e.target.value })}
              />
              <textarea
                placeholder="Description (optional)"
                value={x.description || ""}
                onChange={(e) => updateExp(i, { description: e.target.value })}
              />
              <button
                className="btn danger"
                onClick={() =>
                  setExperience((p) => p.filter((_, idx) => idx !== i))
                }
              >
                Remove
              </button>
            </div>
          ))}
        </div>

        <div className="admin-subsection">
          <div className="admin-section-head">
            <h3>Education</h3>
            <button
              className="btn"
              onClick={() =>
                setEducationList((p) => [
                  ...p,
                  { school: "", qualification: "", period: "" },
                ])
              }
            >
              + Add
            </button>
          </div>
          {educationList.map((x, i) => (
            <div className="admin-row" key={i}>
              <input
                placeholder="School"
                value={x.school}
                onChange={(e) => updateEdu(i, { school: e.target.value })}
              />
              <input
                placeholder="Qualification"
                value={x.qualification}
                onChange={(e) =>
                  updateEdu(i, { qualification: e.target.value })
                }
              />
              <input
                placeholder="Period"
                value={x.period}
                onChange={(e) => updateEdu(i, { period: e.target.value })}
              />
              <button
                className="btn danger"
                onClick={() =>
                  setEducationList((p) => p.filter((_, idx) => idx !== i))
                }
              >
                Remove
              </button>
            </div>
          ))}
        </div>

        <label className="admin-block-label">
          Skills (comma-separated)
          <input
            value={skillsText}
            onChange={(e) => setSkillsText(e.target.value)}
            placeholder="Embedded C, Python, Linux, Docker"
          />
        </label>
      </section>

      <div className="admin-actions">
        {/* Wrapped, not passed directly: save() takes an overrides object,
            and a click handler would hand it the event. */}
        <button
          className="btn primary"
          onClick={() => save()}
          disabled={saving}
        >
          {saving ? "Saving…" : "Save changes"}
        </button>
        {status && (
          <span className={`form-status ${status.ok ? "ok" : "err"}`}>
            {status.msg}
          </span>
        )}
      </div>

      {inboxOpen && (
        <div
          className="admin-modal-overlay"
          onClick={() => setInboxOpen(false)}
        >
          <div
            className="mail-window"
            role="dialog"
            aria-modal="true"
            aria-label="Mailbox"
            onClick={(e) => e.stopPropagation()}
          >
            <aside className="mail-sidebar">
              <div className="mail-sidebar-head">
                <h3>
                  {showArchived ? "Archived" : "Inbox"}
                  {conversations.length > 0 && (
                    <span className="message-count">
                      {conversations.length}
                    </span>
                  )}
                </h3>
                <button
                  className="btn primary mail-refresh"
                  onClick={() => refreshMessages()}
                  disabled={messagesBusy}
                  title="Check for new messages now"
                >
                  {messagesBusy ? "Refreshing…" : "⟳ Refresh"}
                </button>
              </div>
              <div className="mail-sidebar-sub">
                <button
                  className={`btn mail-filter${showArchived ? " selected" : ""}`}
                  onClick={() => setShowArchived((v) => !v)}
                >
                  {showArchived
                    ? "← Back to inbox"
                    : `Archived${archivedCount ? ` (${archivedCount})` : ""}`}
                </button>
                <span className="mail-refresh-note">
                  {inbox.autoRefresh
                    ? lastRefresh
                      ? `Updated ${new Date(lastRefresh).toLocaleTimeString(
                          undefined,
                          { hour: "2-digit", minute: "2-digit" }
                        )}`
                      : "Auto-refresh on"
                    : "Auto-refresh off"}
                </span>
              </div>
              <div className="mail-conversations">
                {conversations.length === 0 && (
                  <p className="section-sub">No messages yet.</p>
                )}
                {conversations.map((c) => (
                  <div
                    key={c.email}
                    className={`mail-conversation${
                      thread && thread.email.toLowerCase() === c.email.toLowerCase()
                        ? " selected"
                        : ""
                    }`}
                    role="button"
                    tabIndex={0}
                    onClick={() => openThread(c)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openThread(c);
                      }
                    }}
                  >
                    <span className="mail-conversation-name">{c.name}</span>
                    <span className="mail-conversation-email">{c.email}</span>
                    <span className="mail-conversation-last">{c.last}</span>
                    <span className="mail-conversation-actions">
                      <button
                        className="btn mail-btn-archive"
                        onClick={(e) => {
                          e.stopPropagation();
                          archiveConversation(c, !c.archived);
                        }}
                      >
                        {c.archived ? "Restore" : "Archive"}
                      </button>
                      <button
                        className="btn mail-btn-delete"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeConversation(c);
                        }}
                      >
                        Delete
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            </aside>

            <section className="mail-main">
              <div className="mail-main-head">
                <h3>
                  {thread ? thread.name || thread.email : "Select a conversation"}
                </h3>
                <div className="admin-modal-head-actions">
                  {thread && (
                    <span className="mail-main-address">{thread.email}</span>
                  )}
                  <button
                    className="btn"
                    onClick={() => setInboxOpen(false)}
                    aria-label="Close mailbox"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="mail-thread">
                {!thread && (
                  <p className="section-sub">
                    Pick someone on the left to read the conversation and
                    reply.
                  </p>
                )}
                {thread && thread.loading && (
                  <p className="section-sub">Loading conversation…</p>
                )}
                {thread && thread.error && (
                  <span className="form-status err">{thread.error}</span>
                )}
                {thread && !thread.loading && !thread.error && (
                  <>
                    {!thread.imapConfigured && (
                      <p className="section-sub">
                        Showing contact-form messages only — add IMAP details
                        in the Contact email section to pull in the full email
                        conversation.
                      </p>
                    )}
                    {thread.items.map((t, i) => (
                      <article
                        key={i}
                        className={`mail-bubble mail-${t.direction}`}
                      >
                        <div className="mail-bubble-meta">
                          <span>
                            {t.direction === "out"
                              ? "You"
                              : t.direction === "form"
                                ? `${thread.name || t.from} · contact form`
                                : t.from}
                          </span>
                          <time dateTime={t.date}>
                            {new Date(t.date).toLocaleString(undefined, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </time>
                        </div>
                        {t.direction !== "form" && t.subject && (
                          <div className="mail-bubble-subject">{t.subject}</div>
                        )}
                        <p className="message-body">{t.text}</p>
                      </article>
                    ))}
                  </>
                )}
              </div>

              {thread && (
                <div className="mail-composer">
                  <div className="mail-toolbar">
                    <button
                      className="btn compose-tool-bold"
                      title="Bold"
                      onClick={() => execFormat("bold")}
                    >
                      B
                    </button>
                    <button
                      className="btn compose-tool-italic"
                      title="Italic"
                      onClick={() => execFormat("italic")}
                    >
                      I
                    </button>
                    <button
                      className="btn mail-tool-underline"
                      title="Underline"
                      onClick={() => execFormat("underline")}
                    >
                      U
                    </button>
                    <button
                      className="btn mail-tool-strike"
                      title="Strikethrough"
                      onClick={() => execFormat("strikeThrough")}
                    >
                      S
                    </button>
                    <select
                      className="mail-tool-font"
                      title="Font"
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) execFormat("fontName", e.target.value);
                        e.target.value = "";
                      }}
                    >
                      <option value="">Font</option>
                      <option value="Arial, sans-serif">Arial</option>
                      <option value="Georgia, serif">Georgia</option>
                      <option value="'Times New Roman', serif">Times</option>
                      <option value="'Courier New', monospace">Courier</option>
                      <option value="Verdana, sans-serif">Verdana</option>
                    </select>
                    <input
                      type="color"
                      className="mail-tool-color"
                      title="Text colour"
                      defaultValue="#58a6ff"
                      onChange={(e) => execFormat("foreColor", e.target.value)}
                    />
                    <span className="mail-tool-group">
                      <button
                        className="btn"
                        title="Align left"
                        onClick={() => execFormat("justifyLeft")}
                      >
                        ⇤
                      </button>
                      <button
                        className="btn"
                        title="Align centre"
                        onClick={() => execFormat("justifyCenter")}
                      >
                        ⇔
                      </button>
                      <button
                        className="btn"
                        title="Align right"
                        onClick={() => execFormat("justifyRight")}
                      >
                        ⇥
                      </button>
                    </span>
                    <button
                      className="btn"
                      title="Bullet list"
                      onClick={() => execFormat("insertUnorderedList")}
                    >
                      • List
                    </button>
                    <button
                      className={`btn mail-tool-meeting${
                        attachedMeeting ? " selected" : ""
                      }`}
                      onClick={() => openInvite(thread.email, thread.name)}
                      title="Attach a calendar invite to this reply"
                    >
                      📅 {attachedMeeting ? "Edit meeting" : "Schedule meeting"}
                    </button>
                  </div>
                  {attachedMeeting && (
                    <div className="mail-meeting-chip">
                      <span>
                        📅 <strong>{attachedMeeting.title}</strong> ·{" "}
                        {attachedMeeting.startDisplay} ·{" "}
                        {attachedMeeting.durationMins} min
                        {attachedMeeting.location
                          ? ` · ${attachedMeeting.location}`
                          : ""}
                      </span>
                      <span className="mail-meeting-chip-actions">
                        <button
                          className="btn"
                          onClick={() => openInvite(thread.email, thread.name)}
                        >
                          Edit
                        </button>
                        <button
                          className="btn danger"
                          onClick={() => setAttachedMeeting(null)}
                        >
                          Remove
                        </button>
                      </span>
                    </div>
                  )}
                  <div className="mail-composer-row">
                    <div
                      ref={composerRef}
                      className="mail-composer-input"
                      contentEditable
                      role="textbox"
                      aria-multiline="true"
                      aria-label="Reply message"
                      data-placeholder="Write your reply…"
                      suppressContentEditableWarning
                      onInput={() =>
                        setComposerEmpty(
                          !composerRef.current?.innerText.trim()
                        )
                      }
                      // Pasted rich text is sanitized server-side, but keeping
                      // the paste plain avoids importing foreign styling.
                      onPaste={(e) => {
                        e.preventDefault();
                        const text = e.clipboardData.getData("text/plain");
                        document.execCommand("insertText", false, text);
                      }}
                    />
                    <button
                      className="btn primary mail-send"
                      onClick={sendFromComposer}
                      disabled={
                        sendingEmail || (composerEmpty && !attachedMeeting)
                      }
                      title="Send reply"
                      aria-label="Send reply"
                    >
                      {sendingEmail ? "…" : "▶"}
                    </button>
                  </div>
                  {composeError && (
                    <span className="form-status err">{composeError}</span>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {invite && (
        <div
          className="admin-modal-overlay"
          onClick={() => setInvite(null)}
        >
          <div
            className="admin-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Schedule a meeting"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-modal-head">
              <h3>Schedule a meeting</h3>
              <div className="admin-modal-head-actions">
                <button
                  className="btn"
                  onClick={() => setInvite(null)}
                  aria-label="Close meeting scheduler"
                >
                  ✕
                </button>
              </div>
            </div>
            <div className="admin-modal-body">
              <p className="section-sub">
                The invite is attached to the reply you are writing, so the
                recipient gets one email with your note and an accept/decline
                button. A copy goes to your contact address so the meeting
                lands in your calendar too.
              </p>
              <div className="admin-grid">
                <label>
                  Attendee
                  <input
                    value={invite.to}
                    onChange={(e) =>
                      setInvite((v) => v && { ...v, to: e.target.value })
                    }
                  />
                </label>
                <label>
                  Title
                  <input
                    value={invite.title}
                    onChange={(e) =>
                      setInvite((v) => v && { ...v, title: e.target.value })
                    }
                  />
                </label>
                <label>
                  Date
                  <input
                    type="date"
                    value={invite.date}
                    onChange={(e) =>
                      setInvite((v) => v && { ...v, date: e.target.value })
                    }
                  />
                </label>
                <label>
                  Time (your timezone)
                  <input
                    type="time"
                    value={invite.time}
                    onChange={(e) =>
                      setInvite((v) => v && { ...v, time: e.target.value })
                    }
                  />
                </label>
                <label>
                  Duration
                  <select
                    value={String(invite.durationMins)}
                    onChange={(e) =>
                      setInvite(
                        (v) =>
                          v && { ...v, durationMins: Number(e.target.value) }
                      )
                    }
                  >
                    <option value="15">15 minutes</option>
                    <option value="30">30 minutes</option>
                    <option value="45">45 minutes</option>
                    <option value="60">1 hour</option>
                    <option value="90">1.5 hours</option>
                    <option value="120">2 hours</option>
                  </select>
                </label>
                <label>
                  Location (optional)
                  <input
                    placeholder="Meet/Zoom link or an address"
                    value={invite.location}
                    onChange={(e) =>
                      setInvite((v) => v && { ...v, location: e.target.value })
                    }
                  />
                </label>
              </div>
              <label className="admin-block-label">
                Notes (optional)
                <textarea
                  value={invite.description}
                  onChange={(e) =>
                    setInvite(
                      (v) => v && { ...v, description: e.target.value }
                    )
                  }
                />
              </label>
              <div className="admin-actions">
                <button
                  className="btn primary"
                  onClick={attachMeeting}
                  disabled={
!invite.to.trim() || !invite.title.trim()}
                >
                  Add to reply
                </button>
                <button
                  className="btn"
                  onClick={() => setInvite(null)}
                >
                  Cancel
                </button>
                {inviteError && (
                  <span className="form-status err">{inviteError}</span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {privacyOpen && (
        <PrivacyEditor
          value={privacyPolicy}
          // Built from the retention values currently in the form, so the
          // starting text matches what the page would render right now.
          defaultText={defaultPrivacyMarkdown({ ...initial, retention })}
          onClose={() => setPrivacyOpen(false)}
          onSave={(next) => {
            setPrivacyPolicy(next);
            setPrivacyOpen(false);
            void save({ privacyPolicy: next });
          }}
        />
      )}

      <VersionPill />
    </main>
  );
}
