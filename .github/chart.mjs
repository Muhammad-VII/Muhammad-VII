// Draws the last year of GitHub contributions as a 3D calendar, with the total.
// Run by .github/workflows/contributions.yml. For a local preview, set CALENDAR_JSON to a saved calendar.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = 'profile-3d-contrib/contributions.svg';
const WIDTH = 1000;
const HEIGHT = 470;
const WEEK = [16, 5]; // one week moves right and slightly towards the viewer
const DAY = [-11, 8]; // one day moves left and towards the viewer
const ORIGIN = [96, 92];
const GAP = 0.9; // share of each cell that is filled
const MAX_BAR = 78;
const LEVELS = {
  NONE: ['#1d2230'],
  FIRST_QUARTILE: ['#6b4f24', '#59421e', '#4a3719'],
  SECOND_QUARTILE: ['#94692a', '#7c5823', '#684a1d'],
  THIRD_QUARTILE: ['#cf9238', '#ad7a2f', '#916627'],
  FOURTH_QUARTILE: ['#ffb547', '#d5973b', '#b37f32'],
};

async function loadCalendar() {
  if (process.env.CALENDAR_JSON) return JSON.parse(readFileSync(process.env.CALENDAR_JSON, 'utf8'));
  const query = `query ($login: String!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date weekday contributionCount contributionLevel } }
        }
      }
    }
  }`;
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { login: process.env.USERNAME } }),
  });
  const result = await response.json();
  const calendar = result.data?.user?.contributionsCollection.contributionCalendar;
  // Stop here on any problem, so the last good chart stays in place.
  if (!calendar) throw new Error(`GitHub answered ${response.status}: ${JSON.stringify(result.errors ?? result.message)}`);
  return calendar;
}

const n = (value) => Number(value.toFixed(2));
const at = (week, day) => [ORIGIN[0] + week * WEEK[0] + day * DAY[0], ORIGIN[1] + week * WEEK[1] + day * DAY[1]];

function drawDay(day, week, max) {
  const [x, y] = at(week, day.weekday);
  const [ax, ay] = WEEK.map((v) => v * GAP);
  const [bx, by] = DAY.map((v) => v * GAP);
  const top = `M0 0l${n(ax)} ${n(ay)}l${n(bx)} ${n(by)}l${n(-ax)} ${n(-ay)}z`;
  const level = Object.keys(LEVELS).indexOf(day.contributionLevel);
  if (!day.contributionCount) return `<path class="t0" transform="translate(${n(x)} ${n(y)})" d="${top}"/>`;

  // The power below 1 keeps quiet days visible next to very busy ones.
  const h = n(3 + (MAX_BAR - 3) * (day.contributionCount / max) ** 0.75);
  return (
    `<g transform="translate(${n(x)} ${n(y - h)})" style="--h:${h}px">` +
    `<g transform="matrix(1 ${n(ay / ax)} 0 1 ${n(bx)} ${n(by)})"><rect class="s l${level}" width="${n(ax)}" height="${h}"/></g>` +
    `<g transform="matrix(1 ${n(by / bx)} 0 1 ${n(ax + bx)} ${n(ay + by)})"><rect class="s r${level}" width="${n(-bx)}" height="${h}"/></g>` +
    `<path class="t t${level}" d="${top}"/></g>`
  );
}

function drawMonths(weeks) {
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return weeks
    .map(({ contributionDays }, week) => {
      const first = contributionDays.find((day) => day.date.endsWith('-01'));
      if (!first) return '';
      const [x, y] = at(week, 7);
      return `<text class="m" x="${n(x)}" y="${n(y + 24)}">${names[Number(first.date.slice(5, 7)) - 1]}</text>`;
    })
    .join('');
}

const calendar = await loadCalendar();
const { weeks, totalContributions } = calendar;
const max = Math.max(1, ...weeks.flatMap((week) => week.contributionDays.map((day) => day.contributionCount)));
const total = totalContributions.toLocaleString('en-US');

const colors = Object.values(LEVELS)
  .map(([top, left, right], i) => `.t${i}{fill:${top}}` + (left ? `.l${i}{fill:${left}}.r${i}{fill:${right}}` : ''))
  .join('');
const bars = weeks
  .map(
    (week, i) =>
      `<g style="--d:${i * 25}ms">${week.contributionDays.map((day) => drawDay(day, i, max)).join('')}</g>`,
  )
  .join('\n');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${total} contributions in the last year">
<style>
text{font-family:-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;fill:#eceff7}
.n{font-size:76px;font-weight:700;fill:#ffb547;letter-spacing:-2px}
.c{font-size:25px}
.m{font-size:19px;fill:#9aa3b8}
${colors}
@media (prefers-reduced-motion:no-preference){
.s{transform-box:fill-box;transform-origin:50% 100%;animation:s .9s cubic-bezier(.2,.8,.2,1) var(--d) backwards}
.t{animation:t .9s cubic-bezier(.2,.8,.2,1) var(--d) backwards}
@keyframes s{from{transform:scaleY(0)}}
@keyframes t{from{transform:translateY(var(--h))}}
}
</style>
<rect width="${WIDTH}" height="${HEIGHT}" rx="14" fill="#0e1118"/>
${bars}
${drawMonths(weeks)}
<text class="n" x="${WIDTH - 44}" y="96" text-anchor="end">${total}</text>
<text class="c" x="${WIDTH - 44}" y="134" text-anchor="end">contributions in the last year</text>
</svg>
`;

mkdirSync('profile-3d-contrib', { recursive: true });
writeFileSync(OUT, svg);
console.log(`Drew ${total} contributions over ${weeks.length} weeks.`);
