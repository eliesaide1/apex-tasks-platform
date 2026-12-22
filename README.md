# Apex Tasks

Internal portal for the Apex team: accounts, org chart, teams, weekly tasks and a live schedule.

Two separate projects:

| Folder | Stack | Dev URL |
|---|---|---|
| [`backend/`](backend) | Node.js, Express 5, MongoDB (Mongoose 8), JWT cookie auth, zod | http://localhost:4000 |
| [`frontend/`](frontend) | React 19, Vite 6, React Router 7, TanStack Query, Tailwind CSS 4 | http://localhost:5173 |

## Quick start

Requirements: Node.js 22+ and MongoDB 6+ running locally (the Windows "MongoDB" service on port 27017 works as-is).

```bash
# 1) API
cd backend
npm install
cp .env.example .env            # set JWT_SECRET (command in the file)
npm run seed                    # loads the team, schedule and sample tasks
npm run dev                     # http://localhost:4000

# 2) Web app (second terminal)
cd frontend
npm install
npm run dev                     # http://localhost:5173  (proxies /api to :4000)
```

Every seeded account uses the temporary password `ApexTasks!2026`.

The sample work is seeded **approved**, because it represents work already underway — a request left waiting for approval is deliberately not work, so it would drop out of the workload and out of everyone's tree but its author's. One request (#8, raised by Theresa for the Tech team) is left **pending** on purpose, so a fresh database still shows the approval gate: it sits in Gabriel's queue and counts towards nobody's week until he accepts it. You must change it at first sign-in. To wipe and re-seed this app's database only: `npm run seed -- --reset`.

| Person | Email | Title | Team | Access |
|---|---|---|---|---|
| Gabriel Sabbagh | g.sabbagh@apexlb.tech | CEO | Executive Office | Admin |
| Elie Saide | e.saide@apexlb.tech | CTO | Tech | Admin |
| Theresa Ghanem | t.ghanem@apexlb.tech | Marketing Manager | Marketing & Content | Member |
| Robert | robert@apexlb.tech | Sales Associate | Sales | Member |

Everyone reports to Gabriel. Teams are led by **Elie** (Tech) and **Gabriel**
(Executive Office, Marketing & Content, Sales) — a team's lead owns every request raised
for it and is who its tasks fall to when nobody is named, so Theresa and Robert run the
work inside Marketing and Sales without owning those queues.

The address is both the sign-in name and where [approval emails](#emails) land, so there
is only one per person and **it has to be a real mailbox** — create all four on
`apexlb.tech` before anyone signs in, or their approval mail bounces.

**Robert's surname is not in the seed yet**, so his address is the bare `robert@`. Rename
the account in Admin → Users when you have it: every task, request and comment points at
the account's id rather than its address, so nothing detaches when it changes.

Weekly capacities and the availability windows are **starting values, not measured ones**.
They drive the Workload screen and "Find a time", so they are worth correcting early —
both are editable in the app (Admin → Users, and Schedule → Availability).

### When nobody can sign in

Passwords are bcrypt hashes, so a forgotten one cannot be looked up by anybody. Admin →
Users resets one — but that needs an admin who is already signed in, and if the admins are
locked out too there is no way back in through the app. From a shell on the server:

```bash
npm run accounts                                     # every account, and whether it has ever signed in
npm run accounts -- --set <email> '<password>'       # set one account's password
npm run accounts -- --reset-all '<password>'         # put every active account on one password
```

Start with the listing. Its **`temp pw`** column usually answers the question on its own:
`yes` means that account never completed a first sign-in, so its password is still
`ApexTasks!2026` and whatever the person remembers was never set. `--reset-all` is for
getting a whole team back in at once, when it is no longer clear who knows what — it skips
deactivated accounts, so a duplicate the migration sealed stays sealed.

A password set either way has to be changed at first sign-in, so the one typed into a
shell is never the lasting one, and any session cut-off standing against the account is lifted —
otherwise the new password would be refused by the old stamp. It grants nothing new: a
shell on the server already means the database URI and every secret are readable.

### Brand

The palette and the logo are Apex's own, taken from [apexlb.tech](https://apexlb.tech).

| Token | Value | Where it comes from |
|---|---|---|
| `brand-500` | `#00b3a4` | `--primary` — the signature teal, and the colour of the mark's swoosh |
| `brand-700` | `#087c73` | `--teal-dark` — brand text, primary buttons |
| `brand-800` / `900` | `#00695f` / `#064e49` | `--ap-ref-cyan-dark` / `--teal-deep` |
| `ink-700`…`900` | `#1e2328`, `#102838`, `#0b1e2c` | `--secondary` and `--ap-sidebar` — the dark chrome |
| body | `#f4f8f8` on `#0c202b` | `--ap-bg` and `--navy` |

Two deliberate decisions, both documented where they live:

- **the bright teal sits at `brand-500`, not `brand-700`.** `brand-700` paints body-level
  brand text in 68 places, and `#00b3a4` on white is about 2.4:1 — unreadable. The legible
  `#087c73` takes the slot that carries text; the bright teal is kept for fills, rings and
  active markers, where nothing is asking it for contrast.
- **`accent-*` is still amber, not Apex's coral `--tertiary`.** Every `accent-*` usage here
  is a "today / pinned / temporary password" highlight, and several pair it with hardcoded
  `text-amber-900`. Coral in those places reads as an error. Teal carries the brand; amber
  stays the state colour. To go strictly coral anyway, change the four `--color-accent-*`
  values in `frontend/src/index.css` — nothing else refers to them.

The logo (`AP_Logo.tsx`, `public/favicon.svg`) is Apex's peak-and-swoosh mark plus their
APEX letterforms, both as vectors. Their own `apex-logo.svg` carries the mark a second time
as a 27 KB embedded PNG and `icon.svg` is a wrapped raster; neither is used here, because
the two strokes are the same drawing at any size for 400 bytes. The peak is a prop rather
than a fixed colour, since `#1e2328` disappears against the ink sign-in panel, and the
favicon switches it to white under `prefers-color-scheme: dark` so it survives a dark tab
strip.

## Features

| Area | Page | What it does |
|---|---|---|
| Dashboard | `/` | My open, due, overdue and blocked tasks; upcoming meetings in my time zone; announcements; activity; team overview for managers |
| My week | `/my-week` | Weekly task board per person (Mon→Sun, overdue, planned with no due day), estimate vs capacity. Anyone can view anyone's week |
| Tasks | `/tasks` | Tree view grouped by project, person or status (Project → Request → Tasks), with waiting-info and waiting-prerequisite counters and age or remaining time |
| Request phases | `/tasks` | Expanding a request shows its workflow: **Acceptance** → **Planning** → **Delivery**. Open to everyone who can see the request. See [Request workflow](#request-workflow) |
| Attachments | `/tasks` | PDFs, Office documents, images, text and zips on any task. Uploaded straight from the browser to object storage |
| Request detail | `/tasks/:number` | Status, priority, owner, tasks (assignee, estimate, due, planned week, blocker), comments, history. Approve or reject a pending request here too — it is where the approval email links |
| Sales | `/leads` | The prospect list: companies to contact, ticked along **To contact → Contacted → Lead → Won / Lost**. Counts per stage and a won rate |
| Content | `/content` | What marketing is putting out, **one row per platform** (Instagram, LinkedIn, …), ticked **Planned → In production → Published** |
| Workload | `/workload` | Capacity − meetings − planned tasks per person per week |
| Org chart | `/org-chart` | Interactive tree with search, depth, zoom/pan, team filter and print/export |
| Directory / profiles | `/people` | Contact info, local time, manager and reports, responsibilities, availability |
| Teams | `/teams` | Departments with lead, members and a mini org chart |
| Schedule | `/schedule` | Live week calendar, team availability, meetings with RSVP, "Find a time", `.ics` export. DST-aware time zone conversion |
| Announcements | `/announcements` | Pinned team news with optional notify-all |
| Notifications | `/notifications` | Assignment, comment and meeting notifications |
| Emails | — | Approvals go to whoever must act; every workflow step goes to the admins, Cc'ing whoever took it. See [Emails](#emails) |
| Done | `/done` | Open to everyone: every task the **team** completed this week, last week, this month, last month or between two dates, by person and by project, with hours and on-time rate. Export to Excel (CSV) or print |
| Admin | `/admin/*` | Users and access (create accounts, reset passwords, roles), projects, activity log |

The task tree at `/tasks` deliberately holds only what is still to do: finished tasks are
left out and finished requests never appear, so it answers "what is left" rather than
growing forever. What was delivered lives in `/done`.

`/done` is the one screen that shows **everybody's** work to **everybody**. The tree, My
week and the workload all narrow to the viewer; delivery history does not, because it is a
shared record of what the company got done rather than somebody's private workload.
Tasks still waiting on approval are left out of it — they are not work yet.

## Sales and content

Two boards that work the same way and follow the same visibility rule as the task tree:
**the admins see everything, everyone else sees only what is in their own name.** Sales
does not see marketing's content and marketing does not see sales' prospects.

| | Sales (`/leads`) | Content (`/content`) |
|---|---|---|
| A row is | a company to contact | one piece of content on one platform |
| Stages | To contact → Contacted → Lead → Won / Lost | Planned → In production → Published |
| Recorded | contact name, phone, email, notes | platform, type, planned date, link, caption |
| Stamped automatically | `lastContactedAt` on each move, `closedAt` on Won/Lost | `publishedAt` when it goes live |

**One row per platform, not one row with platforms ticked.** The same video goes out on
different days, with a different caption and its own link, and it can be live on Instagram
while still being cut for LinkedIn — a shared row would have to carry one date and one
status for all of them. Same reasoning as one task per department.

**A prospect is not a task.** A task carries one status out of To do / In progress /
Blocked / Done, which cannot express a pipeline — "contacted but not yet a lead" is
neither in progress nor blocked — and the Done report counts tasks as delivered work,
which a prospect that went nowhere is not.

### "Real time"

Both boards poll every 12 seconds and refetch whenever the tab regains focus, so a tick
the salesperson makes appears on the CEO's and CTO's screens within a few seconds. That is
deliberately polling and not a socket: there is no socket layer in this app, a pipeline
changes a handful of times an hour rather than continuously, and one small request every
twelve seconds is far less to go wrong than a connection that has to survive sleeping
laptops and a proxy. Every move is also written to the activity log, so it reaches the
dashboard without anyone being asked to report.

A detail worth knowing if you extend these: the per-stage counts come from an
**aggregation**, and `aggregate()` does not cast a string id to an ObjectId the way
`find()` does. Built from `user.id` directly, a `$match` silently matches nothing and
every count reads zero beside a full list. Both services cast explicitly — see
`aggregateScope`.

## Approving new requests

A new request is not work until someone signs off on it.

| Who raises it | What happens |
|---|---|
| **Gabriel** (CEO) | Opens straight away — he is the top of the chain |
| **Elie** (CTO) | Opens straight away — and **Gabriel is emailed** that it did |
| **Anyone else** (Theresa, Robert) | Waits for **Gabriel or Elie** — either can approve |

**Nobody approves their own request.** That is what the step is for — and it is why an
approver's own request opens rather than waiting: the only person left to decide one of
Elie's would be Gabriel, and making the CTO queue behind the CEO for his own work is a
delay, not a check. What remains is visibility. Every request that opens this way emails
the other approvers and shows **Opened without approval** on its own page, so skipping the
step is never the same as skipping the audience.

There is no bypass checkbox any more. It existed so the CTO could open a request while the
CEO was away, which is now simply what happens, and it was never meant for anyone else.

Anyone may *raise* a request — the **New request** button is on the dashboard, the task
tree and My week for everybody, not only the admins. Editing and deleting stay admin-only.

Raising one **for another department** is the normal case: Robert asking for platform
work files it against a Tech project, where it lands with that department's lead
once approved. So a request belongs to whoever is connected to it — its owner, whoever
raised it, anyone holding a task in it — and *not* to a department. Checking the
department as well meant a request you raised yourself for another team answered `404` the
moment you created it.

While a request is pending it is not work: it stays out of the workload and out of
everyone's tree except the author's and the approvers', and its
[workflow phases](#request-workflow) do not open. Approving releases it; rejecting keeps
the record (with the reason, which the author is notified of) but it never becomes work.

Who can do what is stored as flags on the user — `canApproveRequests` and
`skipsRequestApproval` — not as names, so the chain survives people changing roles or
leaving.

A task's title is written in a **wrapping textarea**, not a single-line box, so a whole
task can be typed out and read back. Up to 500 characters; line breaks are collapsed to
single spaces on save, because the title is what every tree, list and report shows.

### Tasks raised for other people

Anyone can raise a task for anyone, **including across departments** — the project-team
restriction does not apply to who a task may be assigned to.

What keeps that safe is a second gate: unless the author skips it (Gabriel), the task is
created **pending** and is not posted. The assignee is not notified and does not see it;
it counts towards nobody's week or workload, and stays out of the Done report. Only the
author and Gabriel see it at all. Gabriel approves — and only then is the assignee told —
or rejects with a reason the author is notified of.

Gabriel is told **by email** as well as in the app, and on approval so is the assignee, so
neither has to be watching the portal for work to move. See
[Approval emails](#emails).

**A task that never waits for approval is emailed to its assignee the moment it opens.**
Gabriel raising one, or a request opening straight away with tasks on it, used to leave
the person it landed on with an in-app notification and nothing else: the only email that
told an assignee about their work was the one Gabriel's approval sent, and a task that
skipped approval skipped that too. One email per person, not per task — a request opening
with three tasks for the same person is one message listing the three — and nobody is
emailed about a task they raised for themselves.

Who may hold a task is **not** a function of the project: raising, editing and
reassigning all accept anyone. Keeping the restriction on editing meant an existing
cross-department task could not be saved at all — changing its due date was refused
because of its assignee — and, worse, the edit form only offered the project's team, so no
option matched the real assignee, the browser fell back to *Unassigned*, and saving an
unrelated field quietly dropped the person the task belonged to.

### One task, several departments

Adding a task offers the departments it is for — **to the admins only**, since raising one
task across departments commits other people's teams at once. Anyone may still raise a
single task for anyone. Naming more than one raises **one task per department** — same title, each tagged with its department, each going to that
department's lead, each with its own status, due date and assignee.

One task they all share cannot express this, because a task has one status: Tech
finishing would have to mean the whole thing is finished. Separate tasks make
"Tech is done, Marketing is still working" the ordinary case, and every screen
downstream — My week, Workload, the Done report, approval — keeps working unchanged,
because each copy is just a task.

Attachments go onto every copy, since a department that cannot see the brief cannot do
the work. Approval covers the whole fan-out in **one** email rather than one per
department: an approver facing four near-identical messages reads none of them.

Finalizing **Delivery** is refused while any task on the request is still open. Finalizing
closes the request and completes everything in it, so doing it early would quietly mark
another department's unfinished work as delivered. Tasks still awaiting approval do not
hold it up — they are not work yet.

**Task approval is Gabriel's alone.** Requests take Gabriel *or* Elie; tasks take Gabriel,
so Elie approving a task is refused. Driven by `canApproveTasks` / `skipsTaskApproval`,
separate from the request flags, so either chain can change without touching the other.

## Emails

Two things email: the **approval chain**, where somebody has to act, and the **workflow**,
where somebody has to be able to see. Everything else — comments, meetings, RSVPs — stays
in-app, because an inbox that fills with portal noise stops being read.

### Approval — someone must act

| When | Who gets it | Why them |
|---|---|---|
| A task is raised for someone | **Gabriel** | He is the only person who can approve it. The assignee is deliberately not told — the task has not been posted |
| Gabriel approves it | **The person it is for** | This is the first they hear of it; it is now on their week and their workload |
| A task opens without an approval step | **The person it landed on** | Raised by someone who skips approval, or created with a request that opened straight away. No approval email is coming, so this is the only one they get |
| Gabriel rejects it | **Whoever raised it** | With the reason he gave |
| A new request is raised | **Its approvers** (Gabriel, or Gabriel and Elie) | Same gate, one level up |
| A request is approved | **Its author and its new owner** | It is live work now and its Acceptance phase is open |
| A request is rejected | **Its author** | Approval is what makes a request somebody's work, so a rejected one never became the owner's and there is nothing to tell them |

Every message carries the request's `#number`, the task, its due date and estimate, and a
link straight to it.

Each one is described as the same handful of blocks — a heading, a line of explanation,
maybe a quote, some facts, a list, a button — and **both the HTML and the plain-text part
are rendered from that one description** (`Infrastructure/Email/layout.ts`). Writing the
two by hand is how they drift apart, and the plain part is what phones fall back to.

The HTML is deliberately old-fashioned: tables, inline styles, no stylesheet and no web
fonts. Mail clients are not browsers — Outlook drops flexbox and grid, Gmail strips
`<style>` blocks — so the layout has to survive on attributes a 1998 renderer understands.

**A rejection goes to the author alone** — not to the person who would have owned it. They
hear about a request when it is approved, which is the moment it becomes theirs; before
that there is nothing of theirs to report on.

**A rejected task is the same:** only its author hears. The assignee was never told
the task existed — that is the whole point of holding it pending — so telling them now
that work they never knew about has been cancelled would leak exactly what the gate
exists to withhold.

### Mentions — someone must know

A comment on `/tasks/:number` names people with **`/p`** and departments with **`/d`**: a
list appears as you type, arrow keys and Enter pick from it. Naming a department reaches
everyone in it.

What lands in the text is the plain name, so the comment reads normally to everybody,
including in the email. The **id travels separately**, which is why somebody whose name
happens to appear in a sentence is never mailed, and why renaming a person later cannot
break a past mention. Editing a name back out before sending withdraws it.

The email carries what the person would otherwise have to go and find — who said it, the
comment, and **the request's tasks with their status and owner** — plus a link to the
request. It is sent as the person who wrote the comment, so a reply reaches them. Nobody
is emailed for naming themselves.

**Being mentioned makes the request visible to you.** Without that the link in the email
would answer `404` to the person it was sent to, which is the whole point of sending it.

### Workflow — someone must see

Every step of the [three-phase workflow](#request-workflow) is emailed to **the admins** —
today the CEO and the CTO — so the people answerable for delivery can follow a request
through the pipeline without opening the portal.

| Step | Subject reads |
|---|---|
| Acceptance accepted | `#42 … — accepted — now in Planning` |
| Accepted as Support | `#42 … — accepted as Support, closed` |
| Planning finalized | `#42 … — planned — now in Delivery` |
| Sent for review | `#42 … — under review` |
| Delivered | `#42 … — delivered` |
| Any phase cancelled | `#42 … — Planning cancelled` |

Changing a request's **status** by hand — Open, Waiting info, Done — emails the same
circle from the other direction: addressed to the person in charge of the request, since
it is their work that just changed, with the admins Cc'd. Also sent as whoever made the
change. With nobody in charge the admins are addressed instead, so the news still reaches
someone.

Addressed to the **role, not to three names**, so it survives someone joining, leaving or
changing job — the same reasoning as the approval flags.

**Sent as the person who took the step**, who is also Cc'd so it lands in their own inbox
as a record rather than only in Sent. It arrives under their name and a reply goes back to
them: the admins are reading a report from a colleague, not a notice from a system. An
admin acting on their own request is already addressed and is not copied twice. The wording is the same string that goes into the activity log, so the two can
never drift apart.

Sending as somebody else is done the only way that survives a mail server's spam checks:

- the **From header** is the actor (`Elie Saide <e.saide@apexlb.tech>`), and `Reply-To`
  is their address;
- the **SMTP envelope** stays `info@apexlb.tech`, the mailbox we actually authenticated
  as. It has to be set explicitly — left alone, the library takes the envelope from the
  From header, and a server that signed in as `info@` then posting as somebody else is
  exactly what relay abuse looks like, so the host refuses it;
- an actor **outside the domain** falls back to sending as `info@`. SPF and DKIM only
  cover `apexlb.tech`, so sending as, say, a contractor's Gmail address would land in
  spam or be rejected. Their address is kept as `Reply-To`.

Sent from **info@apexlb.tech** over SMTP (`smtp.titan.email:465` by default), set with
`SMTP_USER` / `SMTP_PASS`. A shared mailbox rather than a person's: replies land somewhere
the team already watches, and rotating its password disturbs nobody's mail client. Point
`SMTP_HOST` / `SMTP_PORT` at whatever actually hosts `apexlb.tech` mail; on Titan, the
mailbox needs **"Enable Titan on other apps"** switched on or it refuses the login whatever
the password. Links are built from `APP_URL`, so set that to the real
address in production or people receive `localhost` links.

**Email is optional and never blocks.** With `SMTP_USER`/`SMTP_PASS` unset nothing is
sent and the portal is otherwise unaffected — the same arrangement as attachments. A send
that fails is logged, not thrown: approving a task is the real work, and an in-app
notification has already been written, so a mailbox being down never costs anyone the news
or leaves an approval half-applied.

## Request workflow

Expanding a request in the tree shows three phases underneath it. Each is **activated**
first (a red check marks it live), then filled in, then closed with an action. A phase
stays locked until the one before it is done — enforced on the server, not just hidden in
the UI.

Every expandable row carries an arrow: pointing right when collapsed, rotating down when
open. It is driven by a **named** group (`group/req` + `group-open/req:rotate-90`) rather
than a bare `group-open:`, which would match any open ancestor and leave every arrow in a
nested tree pointing down.

| Phase | Fields | Actions |
|---|---|---|
| **Acceptance** | *Accept this as* (New request / Issue / Support) and *Type* (Improvement / Support / Fix / Content / Other). Accept stays disabled until both are set | Accept · Cancel |
| **Planning** | Opening date (today, fixed), delivery date, preparation hours and execution hours — shown as days at 8 h = 1 day | Finalize · Cancel |
| **Delivery** | — | Review · Finalize · Cancel |

The phases are named for **what each step decides**, not who does the work, so one
workflow fits every department:

| Department | Preparation | Execution | Review |
|---|---|---|---|
| Tech | analysis | building | QA |
| Marketing | research, concept | producing the content | approval before publishing |
| Sales | qualifying, preparing | pitching, negotiating | client sign-off |
| Executive Office | framing the decision | agreeing it | confirming it landed |

One shared vocabulary also means "what is sitting in Planning?" is answerable across the
whole company, which per-department phase names would make impossible.

The request's own status follows along: **In progress** when accepted, **Done** when
finalized — and **completing a request completes the work inside it**: any task still open
is marked done and stamped with the request's closing time. The Done report counts tasks,
not requests, so without that a delivered request would report as nothing delivered. The
same applies to setting a request to Done by hand. It is recorded in the activity log,
since they are completions nobody clicked.

**Cancel backs out of the phase** — it closes the editor and leaves the request untouched,
so a misclick cannot take live work off the board. Rejecting a request outright is a
separate decision, made with the request's own status control on `/tasks/:number`.

**Support is the exception.** Accepting as Support closes the request immediately — it is
handled with the client by email, so there is nothing to analyse or build, and both later
phases stay locked.

**Running the workflow is open to everyone**, not just admins. Whoever is doing the work
accepts, plans and delivers it themselves rather than queueing behind Gabriel or Elie — all three phases, on any request they can already see.

That last part is the whole limit: a request a person cannot see is a `404` here exactly
as it is everywhere else, so the gate is the existing visibility rule — you own it, you
raised it, you have a task in it, or it is in your department's projects — not a role.
Editing a request's fields, adding or reassigning its tasks, and deleting it all stay
admin-only; the phases no longer do.

## Attachments

Tasks can carry PDFs, Word/Excel/PowerPoint files, text, CSV, images and zips — up to
**25 MB each** and 20 per task, attachable from both the New request form and any existing
task.

The bytes never pass through the API. The browser asks for a short-lived presigned `PUT`,
uploads **straight to object storage**, then confirms; only the metadata reaches MongoDB.
That matters on a 512 MB instance — a 25 MB PDF would otherwise be buffered in the same
process that serves every request — and it keeps binaries out of a free-tier Atlas cluster.

Storage is optional: with neither a bucket nor a disk configured, the attachment
endpoints answer `503` and the rest of the portal is unaffected.

There are two ways to provide it. **Object storage** is the better one and is what the
three-step flow above describes. **A disk attached to the server** is the alternative,
chosen by setting `STORAGE_DIR` to its mount path — see [Attachments on a disk](#attachments-on-a-disk).
A bucket wins when both are set, so a stray `STORAGE_DIR` can never quietly take over.

**Who can attach and open files:** the admins, the person the task is assigned to, and
**whoever raised it**. The author is on that list because the files usually *are* the
brief — the design, the spreadsheet, the screenshot of what is wrong — and raising a task
for somebody else is open to everyone, not only to the admins. Attaching is
a separate permission from editing the task, deliberately: the person who raised it hands
over the material, while moving the work forward stays with the person holding it.

Removal is limited to admins and whoever uploaded the file. Deleting a task or request also
deletes its objects.

### Attachments on a disk

Set `STORAGE_DIR` to a mount path and attachments are kept on the server's own disk
instead of in a bucket. On Render that means attaching a **persistent disk** — the
ordinary filesystem is wiped on every deploy, so without one the files would not survive
the next release.

The same three steps still happen, because the rest of the app talks to storage through
one shape. What changes is only the destination: `presign` hands back a **signed,
five-minute token for this server's own `/api/uploads/:token`** instead of a bucket URL,
the browser PUTs there, and `confirm` reads the file's true size off the disk.

Those two routes are mounted **ahead of the session and CSRF middleware**, deliberately.
The upload is a raw `PUT` from `XMLHttpRequest` carrying the file as its body — no JSON,
and no `X-Requested-With` header — so the CSRF guard would refuse it. The token is what
authorises it: it names one storage key, expires in five minutes, and is only ever issued
by `presign`, which has already checked that this person may attach to that task.

The write is **streamed and capped**, not buffered. A client that under-declares its size
is cut off mid-stream and the partial file is removed, so neither the memory of a small
instance nor the disk can be filled by a single request. The content type travels in a
`.meta.json` sidecar, because a disk has nowhere else to keep it.

What it costs, kept visible: the bytes now pass through this process on their way to the
disk, where object storage took them straight from the browser. Render also **disables
zero-downtime deploys** for a service with a disk and pins it to a single instance.

| Variable | Example |
|---|---|
| `STORAGE_DIR` | `/var/data/attachments` — must sit inside the disk's mount path |

### Setting up storage (DigitalOcean Spaces)

Any S3-compatible store works; Spaces is what production uses.

1. Create a bucket (e.g. `apex-tasks-files`), **File Listing: Restricted**, CDN off.
2. Add a **CORS rule**: your portal's origin, methods `GET` and `PUT`, allowed header `*`,
   max age `3600`. Without it the browser blocks the upload before it leaves the page.
3. Create a **Limited Access** key scoped to that bucket with Read/Write/Delete.
4. Set `SPACES_KEY`, `SPACES_SECRET`, `SPACES_BUCKET`, `SPACES_REGION`.

The bucket's origin is added to the Content Security Policy automatically, derived from
`SPACES_BUCKET` and the endpoint — `connect-src` must allow it or the upload is blocked
with "Refused to connect".

## Roles

- **Admin** (Gabriel Sabbagh – CEO, Elie Saide – CTO): the only people who can create, edit, reassign or delete requests and tasks, manage projects, add or remove user accounts, see **all** tasks and everyone's week and workload, and read the activity log.
- **Member** (Theresa, Robert): sees only their own tasks (and requests they own), updates the status of tasks assigned to them, runs the workflow phases on anything they can see, and comments. Cannot create or edit tasks.
- **Manager** (optional role, unused): can manage meetings, teams and announcements, but for tasks is the same as a member. Note that a *title* of "Manager" does not imply this role — Theresa is a Marketing Manager on the `MEMBER` role, exactly as the seed sets her.

Who may do what is driven by the `role` field plus the approval flags, never by name. The
server's refusals say "Only an admin can edit tasks" rather than listing people, so the
message stays true when somebody joins, leaves or changes job.

## Production

Two deployment options:

1. **One server** (simplest). Run `npm run build` in `frontend/`, then `npm run build && npm start` in `backend/` with `NODE_ENV=production`. The API serves `frontend/dist` on the same origin.
2. **Separate hosting.** Deploy `frontend/dist` to any static host with `VITE_API_URL=https://api.example.com` set at build time. Set `APP_ORIGINS` on the backend to the frontend's origin. Keep both on the same site (e.g. `tasks.apexlb.tech` + `api.apexlb.tech`) so the `SameSite=Lax` session cookie is sent.

### Environment variables

| Variable | Required | Notes |
|---|---|---|
| `MONGODB_URI` | yes | Atlas or a managed replica set. Include the database name in the path, or writes land in `test` |
| `JWT_SECRET` | yes | 32+ characters, random, unique per environment. Changing it signs everyone out |
| `NODE_ENV` | — | `production` serves `frontend/dist` and marks the session cookie `Secure` |
| `PORT` | — | Defaults to 4000. Most hosts inject this themselves |
| `APP_ORIGINS` | — | Only for separate hosting (option 2 above) |
| `APP_URL` | — | Where the portal is reachable; builds the links inside [approval emails](#emails). Defaults to `http://localhost:5173` |
| `SMTP_USER` / `SMTP_PASS` | — | The mailbox approval emails are sent from. Both or neither; unset means no email |
| `SMTP_HOST` / `SMTP_PORT` | — | Default `smtp.titan.email` / `465`. Port 465 uses implicit TLS, 587 STARTTLS |
| `SMTP_FROM` | — | What recipients see in "From". Defaults to `Apex Tasks <SMTP_USER>` |
| `SPACES_KEY` / `SPACES_SECRET` / `SPACES_BUCKET` | — | Attachments. All three or none |
| `SPACES_REGION` | — | Defaults to `fra1` |
| `SPACES_ENDPOINT` | — | Derived from the region when unset |
| `STORAGE_DIR` | — | Attachments on a disk instead of a bucket. A bucket wins if both are set |
| `MAX_ATTACHMENT_MB` | — | Defaults to 25 |

### Deploying (what production runs)

Root directory `backend`, then:

```bash
# Build
npm ci --include=dev && npm run build
# Start
npm start
```

`--include=dev` is not optional: with `NODE_ENV=production` set, npm skips
devDependencies, and `esbuild` and `tsx` live there — the build fails without it.

**`frontend/dist` is committed**, so the deploy does not run Vite. That keeps the build
small and fast, and keeps it off a 512 MB instance where the frontend build is the step
most likely to be killed for memory.

The cost is that the build output has to be refreshed by hand. **After any frontend
change, run `npm run build` in `frontend/` and commit `dist/` along with the source** —
otherwise the deployed app silently keeps serving the previous UI while the source says
otherwise.

**A commit that touches only `frontend/` does not deploy at all.** The service's root
directory is `backend`, and Render auto-deploys a commit only when it changes something
under that path — but the bundle the backend serves lives outside it. The failure is
quiet and reads exactly like a broken cache: the push succeeds, the commit is on `main`,
and the site keeps serving the previous bundle indefinitely. Either add a build filter in
Render that includes `frontend/dist/**`, or bump `backend/package.json` in the same commit
so the deploy has something in its root directory to notice.

Other notes:

- **Atlas network access** must allow the host's outbound IP, or `0.0.0.0/0` where it is
  not static.
- **CAA records**, if your domain defines any, must authorise your host's certificate
  authorities (Render uses `letsencrypt.org` and `pki.goog`).

## Project layout

The backend uses four layers. Each one only depends on the ones listed before it.

| Layer | Folder | Responsibility |
|---|---|---|
| Model | `backend/src/Model/` | MongoDB collections: one Mongoose schema per entity (User, Department, Project, Request, Task, Meeting, Availability…) |
| Infrastructure | `backend/src/Infrastructure/` | Technical plumbing: `Config/` (env), `Database/` (MongoDB connection), `Security/` (JWT session, password hashing), `Storage/` (S3-compatible object storage for attachments), `Email/` (SMTP transport), `Seed/` (sample data, and the `accounts` rescue CLI) |
| Application | `backend/src/Application/` | Business logic as services per feature (`Auth/`, `Core/`, `Tasks/`, `People/`, `Schedule/`), plus `Common/` (errors, validation, permissions, activity log) and `Shared/` (time zones, constants) |
| Controller | `backend/src/Controller/` | HTTP layer: one Express controller per feature (`AuthController`, `CoreController`, `TasksController`, `PeopleController`, `ScheduleController`), `Middleware/` (auth, CSRF, error handling) and `app.ts` |

A request flows Controller → Application service → Model. Controllers only read the request and send the response. Services validate input, check permissions and contain the rules.

### Frontend: calling the backend

Every API call goes through `frontend/src/Shared/SharedService.ts`, which has one function per endpoint (`LoginService`, `GetTaskTree`, `CreateMeeting`…). They all use `SharedService.ClientProxy`, which:

- sends the session cookie and the CSRF header;
- when the backend returns an error, opens the app-wide alert (`AP_AlertHost` / `AP_Alert`) with the backend's message and a title (e.g. "Not allowed", "Please check"), then throws an `ApiError` so the screen stops;
- on an expired session, alerts once and returns to the sign-in page.

Screens never call `fetch` directly and don't render API errors themselves.

```
backend/src/
  index.ts             entry point: connect to MongoDB, start Express
  Model/
  Infrastructure/
  Application/
  Controller/
frontend/src/
  main.tsx             entry: React Query, router, <AP_AlertHost />
  router.tsx           every screen and its URL
  Shared/              SharedService.ts (all backend calls + error alert), Types.ts (API types),
                       SharedFunctions.ts, Navigation.ts, time/constants/format helpers
  components/          every UI element, one file each, prefixed AP_ (AP_Button, AP_Alert, AP_OrgChart,
                       AP_RequestPhases, AP_Attachments…)
  screens/             one folder per screen: <name>-screen/<name>-screen.tsx
  hooks/               useAlert, useAuth, data hooks (useTasks, usePeople, useSchedule…)
```
