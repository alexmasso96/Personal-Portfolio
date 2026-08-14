// Minimal iCalendar (RFC 5545) generator for meeting invites. Dependency
// free; times are emitted in UTC.

function icsEscape(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function icsDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

// Lines longer than 75 octets must be folded (CRLF + single space)
function fold(line: string): string {
  const parts: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    parts.push(rest.slice(0, 74));
    rest = " " + rest.slice(74);
  }
  parts.push(rest);
  return parts.join("\r\n");
}

export interface InviteOptions {
  uid: string;
  title: string;
  start: Date;
  durationMins: number;
  description: string;
  location: string;
  organizerName: string;
  organizerEmail: string;
  attendeeEmail: string;
}

export function buildInviteIcs(o: InviteOptions): string {
  const end = new Date(o.start.getTime() + o.durationMins * 60 * 1000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//portfolio-admin//meeting//EN",
    "METHOD:REQUEST",
    "BEGIN:VEVENT",
    `UID:${icsEscape(o.uid)}`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(o.start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsEscape(o.title)}`,
    ...(o.description ? [`DESCRIPTION:${icsEscape(o.description)}`] : []),
    ...(o.location ? [`LOCATION:${icsEscape(o.location)}`] : []),
    `ORGANIZER;CN=${icsEscape(o.organizerName)}:mailto:${o.organizerEmail}`,
    `ATTENDEE;CN=${icsEscape(o.attendeeEmail)};RSVP=TRUE;PARTSTAT=NEEDS-ACTION;` +
      `ROLE=REQ-PARTICIPANT:mailto:${o.attendeeEmail}`,
    "STATUS:CONFIRMED",
    "SEQUENCE:0",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n");
}
