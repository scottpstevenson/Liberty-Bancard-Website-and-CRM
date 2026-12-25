// Tour step definitions for each staff role.
// Each step uses a Lucide icon name + an accent colour for the illustration panel.

export type TourRole = "admin" | "manager" | "agent";

export interface TourStep {
  id: string;
  title: string;
  body: string;
  /** Lucide icon component — imported and passed in at render time */
  iconName: string;
  /** Tailwind bg class for the illustration panel */
  accentBg: string;
  /** Tailwind text class for the icon */
  accentText: string;
  /** Optional final CTA */
  cta?: { label: string; href: string };
}

const adminSteps: TourStep[] = [
  {
    id: "admin-welcome",
    title: "Welcome to Liberty Bancard",
    body: "A short look at where things are. You can skip it and open it again from Replay tour in the menu.",
    iconName: "Sparkles",
    accentBg: "bg-blue-50 dark:bg-blue-950",
    accentText: "text-blue-600 dark:text-blue-400",
  },
  {
    id: "admin-contacts",
    title: "Records and sales",
    body: "Records holds every contact, company and business. Sales shows each deal by stage, from first contact to processing.",
    iconName: "Users",
    accentBg: "bg-blue-50 dark:bg-blue-950",
    accentText: "text-blue-600 dark:text-blue-400",
  },
  {
    id: "admin-outreach",
    title: "Marketing",
    body: "Build campaigns here and check that email is healthy before anything goes out. Nothing sends while outreach is paused.",
    iconName: "Send",
    accentBg: "bg-blue-50 dark:bg-blue-950",
    accentText: "text-blue-600 dark:text-blue-400",
  },
  {
    id: "admin-sequences",
    title: "Sequences",
    body: "A sequence is a set of follow-ups with a wait between each one. A contact's reply shows in Inbox.",
    iconName: "Repeat",
    accentBg: "bg-blue-50 dark:bg-blue-950",
    accentText: "text-blue-600 dark:text-blue-400",
  },
  {
    id: "admin-reports",
    title: "Reports",
    body: "See revenue, conversion and agent results. Pick a period to compare.",
    iconName: "BarChart3",
    accentBg: "bg-blue-50 dark:bg-blue-950",
    accentText: "text-blue-600 dark:text-blue-400",
  },
  {
    id: "admin-merchant-health",
    title: "Merchants",
    body: "See who is boarding, who is processing and which accounts look at risk.",
    iconName: "HeartPulse",
    accentBg: "bg-blue-50 dark:bg-blue-950",
    accentText: "text-blue-600 dark:text-blue-400",
  },
  {
    id: "admin-operator",
    title: "Settings",
    body: "Manage staff, connections and rules. Status pages show what is working and what needs a fix.",
    iconName: "Settings",
    accentBg: "bg-blue-50 dark:bg-blue-950",
    accentText: "text-blue-600 dark:text-blue-400",
  },
  {
    id: "admin-setup",
    title: "That is the tour",
    body: "If GHL or email is not connected yet, the setup wizard takes you through it.",
    iconName: "FlaskConical",
    accentBg: "bg-blue-50 dark:bg-blue-950",
    accentText: "text-blue-600 dark:text-blue-400",
    cta: { label: "Open setup wizard", href: "/dashboard/setup-wizard" },
  },
];

const managerSteps: TourStep[] = [
  {
    id: "manager-welcome",
    title: "Welcome to Liberty Bancard",
    body: "A short look at where things are. You can skip it and open it again from Replay tour in the menu.",
    iconName: "Sparkles",
    accentBg: "bg-indigo-50 dark:bg-indigo-950",
    accentText: "text-indigo-600 dark:text-indigo-400",
  },
  {
    id: "manager-contacts",
    title: "Records and sales",
    body: "Records holds every contact, company and business. Sales shows each deal by stage, so you can see what has stalled.",
    iconName: "GitBranch",
    accentBg: "bg-indigo-50 dark:bg-indigo-950",
    accentText: "text-indigo-600 dark:text-indigo-400",
  },
  {
    id: "manager-outreach",
    title: "Marketing",
    body: "Build campaigns here and see opens, clicks and replies. Nothing sends while outreach is paused.",
    iconName: "Megaphone",
    accentBg: "bg-indigo-50 dark:bg-indigo-950",
    accentText: "text-indigo-600 dark:text-indigo-400",
  },
  {
    id: "manager-sequences",
    title: "Sequences",
    body: "A sequence is a set of follow-ups with a wait between each one. A contact's reply shows in Inbox.",
    iconName: "Repeat",
    accentBg: "bg-indigo-50 dark:bg-indigo-950",
    accentText: "text-indigo-600 dark:text-indigo-400",
  },
  {
    id: "manager-reports",
    title: "Reports",
    body: "See how the team is doing by agent, stage and month.",
    iconName: "BarChart3",
    accentBg: "bg-indigo-50 dark:bg-indigo-950",
    accentText: "text-indigo-600 dark:text-indigo-400",
  },
  {
    id: "manager-merchant-health",
    title: "Merchants",
    body: "See who is boarding, who is processing and which accounts look at risk.",
    iconName: "HeartPulse",
    accentBg: "bg-indigo-50 dark:bg-indigo-950",
    accentText: "text-indigo-600 dark:text-indigo-400",
  },
  {
    id: "manager-done",
    title: "That is the tour",
    body: "Home shows what needs attention first. The setup wizard shows which connections are still missing.",
    iconName: "Trophy",
    accentBg: "bg-indigo-50 dark:bg-indigo-950",
    accentText: "text-indigo-600 dark:text-indigo-400",
    cta: { label: "Open setup wizard", href: "/dashboard/setup-wizard" },
  },
];

const agentSteps: TourStep[] = [
  {
    id: "agent-welcome",
    title: "Welcome to Liberty Bancard",
    body: "A short look at where things are. You can skip it and open it again from Replay tour in the menu.",
    iconName: "Sparkles",
    accentBg: "bg-emerald-50 dark:bg-emerald-950",
    accentText: "text-emerald-600 dark:text-emerald-400",
  },
  {
    id: "agent-myday",
    title: "My day",
    body: "Start here. It lists your due tasks, appointments and the contacts to call next.",
    iconName: "Star",
    accentBg: "bg-emerald-50 dark:bg-emerald-950",
    accentText: "text-emerald-600 dark:text-emerald-400",
  },
  {
    id: "agent-contacts",
    title: "Records",
    body: "Your contacts are here. Open one to call, log what happened, add a note or set a task.",
    iconName: "Users",
    accentBg: "bg-emerald-50 dark:bg-emerald-950",
    accentText: "text-emerald-600 dark:text-emerald-400",
  },
  {
    id: "agent-pipeline",
    title: "Sales",
    body: "Your deals by stage. Open a deal to move it on or add a note.",
    iconName: "GitBranch",
    accentBg: "bg-emerald-50 dark:bg-emerald-950",
    accentText: "text-emerald-600 dark:text-emerald-400",
  },
  {
    id: "agent-ai",
    title: "AI Advisor",
    body: "Ask how to answer an objection or draft a follow-up. Check what it writes before you use it.",
    iconName: "Bot",
    accentBg: "bg-emerald-50 dark:bg-emerald-950",
    accentText: "text-emerald-600 dark:text-emerald-400",
  },
  {
    id: "agent-leaderboard",
    title: "Reports and earnings",
    body: "See your results in Reports and your commission in My earnings.",
    iconName: "Trophy",
    accentBg: "bg-emerald-50 dark:bg-emerald-950",
    accentText: "text-emerald-600 dark:text-emerald-400",
  },
];

export const TOUR_STEPS: Record<TourRole, TourStep[]> = {
  admin: adminSteps,
  manager: managerSteps,
  agent: agentSteps,
};
