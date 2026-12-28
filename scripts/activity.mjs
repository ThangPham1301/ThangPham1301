import { writeFileSync } from "node:fs";

const query = `query Profile($login:String!) {
  user(login:$login) {
    repositories(privacy:PUBLIC, ownerAffiliations:[OWNER]) { totalCount }
    followers { totalCount }
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
  }
}`;

async function getProfile() {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      authorization: "Bearer " + process.env.GITHUB_TOKEN,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      query,
      variables: { login: process.env.GITHUB_REPOSITORY_OWNER },
    }),
  });
  if (!response.ok) throw Error("GitHub API returned " + response.status);
  const result = await response.json();
  if (result.errors || !result.data?.user)
    throw Error(result.errors?.[0]?.message || "Profile unavailable");
  return result.data.user;
}

function draw(profile) {
  const calendar = profile.contributionsCollection.contributionCalendar;
  const weeks = calendar.weeks.map((w) => w.contributionDays);
  const days = weeks.flat();
  const total = (xs) => xs.reduce((n, d) => n + d.contributionCount, 0);
  if (days.length < 364 || total(days) !== calendar.totalContributions)
    throw Error("Incomplete calendar");
  const date = (d) => new Date(d.date + "T00:00:00Z");
  const format = (d, options) =>
    date(d).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
  const latest = days.at(-1);
  const activeDays = days.filter((d) => d.contributionCount > 0).length;
  let run = 0,
    best = 0;
  for (const day of days) {
    if (day.contributionCount) run++;
    else if (day !== latest) run = 0; // A new day does not break yesterday's streak until it ends.
    best = Math.max(run, best);
  }
  const values = weeks.map(total);
  const peak = Math.max(...values);
  const tick = Math.max(1, Math.ceil(peak / 4));
  const x = (i) => Math.round(62 + (806 * i) / (values.length - 1));
  const y = (v) => Math.round(380 - (134 * v) / (4 * tick));
  const line = values.map((v, i) => x(i) + "," + y(v)).join(" ");
  const mint = "#bcf685",
    cyan = "#70dedc",
    white = "#f2f7fc",
    muted = "#b0c2d4";
  const text = (
    a,
    b,
    str,
    size = 16,
    fill = muted,
    weight = 500,
    anchor = "middle",
  ) =>
    `<text x="${a}" y="${b}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${fill}">${str}</text>`;
  const icon = (a, b, d, color) =>
    `<g transform="translate(${a} ${b})" stroke="${color}" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</g>`;
  const dim = "#2c4154";
  const grid = Array.from({ length: 5 }, (_, i) => {
    const base = y(tick * i);
    return (
      `<path stroke="${dim}" d="M62 ${base}H868" stroke-dasharray="4 5"/>` +
      text(46, base + 5, tick * i, 15, muted, 500, "end")
    );
  }).join("");
  const points = values
    .map((v, i) =>
      v
        ? `<circle cx="${x(i)}" cy="${y(v)}" r="4.4" fill="${i === values.length - 1 ? mint : white}" stroke="#143043" stroke-width="1.5"/>`
        : "",
    )
    .join("");
  const labels = Array.from({ length: 7 }, (_, j) => {
    const i = Math.round(((weeks.length - 1) * j) / 6);
    return text(
      x(i),
      410,
      format(weeks[i].at(-1), { day: "numeric", month: "short" }),
      15,
    );
  }).join("");
  const metric = (a, value, label, accent) =>
    text(a, 116, value, 43, accent, 700) + text(a, 148, label, 18, white, 600);
  const subs = profile.followers.totalCount;
  const updated = format(latest, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 475" width="920" height="475" role="img">
  <title>GitHub activity for the past year through ${updated}</title>
  <desc>${calendar.totalContributions} contributions on ${activeDays} days. Current streak of ${run} ${run === 1 ? "day" : "days"}. Best streak of ${best} ${best === 1 ? "day" : "days"}. Weekly peak ${peak}.</desc>
  <defs>
    <linearGradient id="background" x2="1" y2="1"><stop stop-color="#0c1422"/><stop offset="1" stop-color="#10252d"/></linearGradient>
    <linearGradient id="wash" x2="0" y2="1"><stop stop-color="${cyan}" stop-opacity=".5"/><stop offset="1" stop-color="${cyan}" stop-opacity=".05"/></linearGradient>
  </defs>
  <rect x="1" y="1" width="918" height="473" rx="22" fill="url(#background)" stroke="#294051"/>
  <g font-family="Segoe UI, DejaVu Sans, sans-serif">
    ${icon(32, 24, '<rect x="2" y="4" width="20" height="18" rx="3"/><path d="M7 2v5M17 2v5M2 10h20M7 15h2M14 15h2"/>', mint)}
    ${text(67, 43, "Past year", 18, mint, 650, "start")}
    ${text(886, 43, "Updated " + updated, 16, muted, 500, "end")}
    <path d="M308 78V152M612 78V152M34 182H886M34 431H886" stroke="${dim}"/>
    ${metric(156, calendar.totalContributions.toLocaleString("en-US"), "Contributions", white)}
    ${metric(460, run, "Current streak (days)", mint)}
    ${metric(764, best, "Best streak (days)", white)}
    ${text(34, 219, "Weekly contributions", 20, white, 650, "start")}
    ${text(886, 218, activeDays + " active days", 16, cyan, 600, "end")}
    ${grid}
    <polygon points="62,380 ${line} 868,380" fill="url(#wash)"/>
    <polyline points="${line}" stroke="${cyan}" fill="none" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
    ${points}${labels}
    ${text(34, 460, profile.repositories.totalCount + " public repositories   ·   " + subs + (subs === 1 ? " follower" : " followers"), 16, muted, 500, "start")}
    ${text(886, 460, "@" + process.env.GITHUB_REPOSITORY_OWNER, 16, mint, 650, "end")}
  </g>
</svg>\n`;
}
writeFileSync(process.argv[2], draw(await getProfile()));
