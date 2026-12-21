import bcrypt from "bcryptjs";
import { Department, User } from "../../Model";

export const DEFAULT_PASSWORD = "ApexTasks!2026";

export type People = Awaited<ReturnType<typeof seedPeople>>;

const h = (hours: number) => hours * 60;

// The Apex team.
//
// Addresses are both the sign-in name and where approval email lands, so there is one per
// person and it has to be a real mailbox. Create each one on the apexlb.tech domain before
// anyone tries to sign in, or their approval mail bounces.
//
// Weekly capacities and the availability windows in schedule.ts are starting values, not
// measured ones — they drive the Workload screen, and every one of them is editable in the
// app (Admin → Users, and Schedule → Availability) without touching this file.
export async function seedPeople() {
  const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 10);

  const [executive, technology, marketing, sales] = await Department.insertMany([
    // Ink for the executive office and the signature teal for Tech, both from the
    // Apex palette; Marketing and Sales take distinct hues so the four stay apart at a
    // glance in the task tree and the org chart, where the colour is the only label.
    { name: "Executive Office", description: "Company direction, decisions and client relationships.", color: "#0b1e2c", order: 0 },
    { name: "Tech", description: "Software, AI, data and workflow systems: architecture, delivery, infrastructure and security.", color: "#00b3a4", order: 1 },
    { name: "Marketing & Content", description: "Positioning, campaigns, content and reporting.", color: "#7c3aed", order: 2 },
    { name: "Sales", description: "Pipeline, proposals, partnerships and client onboarding.", color: "#f5bd1f", order: 3 },
  ]);
  const depts = { executive: executive!, technology: technology!, marketing: marketing!, sales: sales! };

  const base = { passwordHash, mustChangePassword: true, timezone: "Asia/Beirut" };

  const gabriel = await User.create({
    ...base,
    email: "g.sabbagh@apexlb.tech",
    name: "Gabriel Sabbagh",
    title: "CEO",
    role: "ADMIN",
    // Top of both approval chains: his own requests and tasks open straight away, and
    // everybody else's come to him. Flags rather than names, so this survives him
    // changing role or handing the chain to someone else.
    canApproveRequests: true,
    skipsRequestApproval: true,
    canApproveTasks: true,
    skipsTaskApproval: true,
    weeklyCapacityMins: h(20),
    department: depts.executive._id,
    responsibilities:
      "Company direction and priorities. Owns client relationships and commercial decisions, approves new requests and the work raised for other people, and unblocks delivery across the team.",
    urgentContact: "WhatsApp, same day.",
  });

  const elie = await User.create({
    ...base,
    email: "e.saide@apexlb.tech",
    name: "Elie Saide",
    title: "CTO",
    role: "ADMIN",
    // Approves other people's requests, and his own open straight away: the only person
    // left to decide one of his would be Gabriel, and making the CTO queue behind the CEO
    // for his own work is a delay rather than a check. Gabriel is emailed each time one
    // opens this way, so nothing opens unseen.
    canApproveRequests: true,
    weeklyCapacityMins: h(30),
    manager: gabriel._id,
    department: depts.technology._id,
    responsibilities:
      "Technical strategy and architecture across software, AI, data and workflow systems. Owns delivery, infrastructure, deployment, security and code quality, and mentors the development work.",
    urgentContact: "WhatsApp any time; allow 1-3 hours for an urgent meeting.",
  });

  const theresa = await User.create({
    ...base,
    email: "t.ghanem@apexlb.tech",
    name: "Theresa Ghanem",
    title: "Marketing Manager",
    role: "MEMBER",
    weeklyCapacityMins: h(35),
    manager: gabriel._id,
    department: depts.marketing._id,
    responsibilities:
      "Positioning and the marketing calendar: campaigns, content production, the website's marketing pages and the monthly performance report.",
    urgentContact: "WhatsApp, usually under 30 minutes' notice.",
  });

  const robert = await User.create({
    ...base,
    // Surname not supplied yet — rename the account in Admin → Users when it is, or edit
    // this line and re-seed. Every task, request and comment points at the account's id
    // rather than its address, so a rename later keeps all of it attached.
    email: "robert@apexlb.tech",
    name: "Robert",
    title: "Sales Associate",
    role: "MEMBER",
    weeklyCapacityMins: h(35),
    manager: gabriel._id,
    department: depts.sales._id,
    responsibilities:
      "Pipeline and outreach: qualifying leads, preparing proposals, following up open deals and onboarding new clients with the delivery team.",
    urgentContact: "Phone or WhatsApp during working hours.",
  });

  // Who each team is under. The lead owns every request raised for their team and is who
  // its tasks fall to when nobody is named, so this is the commercial line as much as the
  // org chart: Tech is Elie's, and Gabriel keeps Marketing and Sales alongside the
  // executive office. Theresa and Robert run the work inside those two teams without
  // owning the queue — their titles say manager and associate, their `lead` does not.
  //
  // Gabriel leading three teams is deliberate and is set here rather than in Admin → Teams,
  // because saving a team there also moves its lead into that team (TeamService) — which
  // would pull him out of the executive office and into whichever was saved last.
  await Promise.all([
    Department.updateOne({ _id: depts.executive._id }, { lead: gabriel._id }),
    Department.updateOne({ _id: depts.technology._id }, { lead: elie._id }),
    Department.updateOne({ _id: depts.marketing._id }, { lead: gabriel._id }),
    Department.updateOne({ _id: depts.sales._id }, { lead: gabriel._id }),
  ]);

  return { gabriel, elie, theresa, robert, depts };
}
