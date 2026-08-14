import type { DayActivity } from "@/lib/gitdata";

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function level(count: number, max: number): number {
  if (count === 0) return 0;
  if (max <= 4) return Math.min(count, 4);
  const q = count / max;
  if (q <= 0.25) return 1;
  if (q <= 0.5) return 2;
  if (q <= 0.75) return 3;
  return 4;
}

export default function Heatmap({
  activity,
  totalCommits,
}: {
  activity: DayActivity[];
  totalCommits: number;
}) {
  // The cache starts empty on a fresh deployment and stays empty while both
  // APIs are unreachable, so this has to render something rather than throw.
  if (activity.length === 0) {
    return (
      <div className="heatmap-panel">
        <p className="section-sub">
          No contribution data yet — it appears once the background refresh has
          run.
        </p>
      </div>
    );
  }

  // Align the grid so columns are Sun-Sat weeks, like GitHub
  const firstDay = new Date(activity[0].date + "T00:00:00");
  const leadingBlanks = firstDay.getDay();

  const cells: (DayActivity | null)[] = [
    ...Array<null>(leadingBlanks).fill(null),
    ...activity,
  ];
  const weekCount = Math.ceil(cells.length / 7);
  const max = Math.max(...activity.map((d) => d.count));

  // A 371-cell grid of coloured squares is meaningless to a screen reader, so
  // the grid itself is one labelled image and the detail is offered as text:
  // busiest month, active days, and a per-month breakdown.
  const activeDays = activity.filter((d) => d.count > 0).length;
  const byMonth = new Map<string, number>();
  for (const d of activity) {
    const key = d.date.slice(0, 7);
    byMonth.set(key, (byMonth.get(key) || 0) + d.count);
  }
  const monthlySummary = [...byMonth.entries()]
    .map(([key, count]) => {
      const [y, m] = key.split("-");
      return `${MONTHS[Number(m) - 1]} ${y}: ${count}`;
    })
    .join(", ");
  const graphLabel =
    `Contribution graph: ${totalCommits} commits over the last year, ` +
    `on ${activeDays} active days between ${activity[0].date} and ` +
    `${activity[activity.length - 1].date}.`;

  // Month label per week column (label only when the month changes)
  const monthLabels: { label: string; span: number }[] = [];
  let prevMonth = -1;
  for (let w = 0; w < weekCount; w++) {
    const cell = cells[w * 7] ?? cells[w * 7 + leadingBlanks];
    const date = cell ? new Date(cell.date + "T00:00:00") : null;
    const m = date ? date.getMonth() : prevMonth;
    if (m !== prevMonth && date) {
      monthLabels.push({ label: MONTHS[m], span: 1 });
      prevMonth = m;
    } else if (monthLabels.length) {
      monthLabels[monthLabels.length - 1].span += 1;
    } else {
      monthLabels.push({ label: "", span: 1 });
    }
  }

  return (
    <div className="heatmap-panel">
      <div
        className="heatmap-months"
        style={{
          gridTemplateColumns: `repeat(${weekCount}, minmax(8px, 1fr))`,
        }}
      >
        {monthLabels.map((m, i) => (
          <span key={i} style={{ gridColumn: `span ${m.span}` }}>
            {m.span >= 3 ? m.label : ""}
          </span>
        ))}
      </div>
      <div className="heatmap-body" role="img" aria-label={graphLabel}>
        <div className="heatmap-days">
          <span></span>
          <span>Mon</span>
          <span></span>
          <span>Wed</span>
          <span></span>
          <span>Fri</span>
          <span></span>
        </div>
        <div className="heatmap-grid">
          {cells.map((day, i) =>
            day ? (
              <div
                key={day.date}
                className="heatmap-cell"
                data-level={level(day.count, max)}
                aria-hidden="true"
                title={`${day.count} commit${day.count === 1 ? "" : "s"} on ${day.date}`}
              />
            ) : (
              <div key={`blank-${i}`} />
            )
          )}
        </div>
      </div>
      <p className="sr-only">
        Commits per month — {monthlySummary}.
      </p>
      <div className="heatmap-footer">
        <span>
          {totalCommits} commits in the last year across GitHub and self-hosted
          GitLab
        </span>
        <span className="heatmap-legend">
          Less
          {[0, 1, 2, 3, 4].map((l) => (
            <span key={l} className="heatmap-cell" data-level={l} />
          ))}
          More
        </span>
      </div>
    </div>
  );
}
