import * as React from "react";
import { ArrowRight, BookOpen, CalendarDays, CircleHelp, Layers3, ListChecks, UsersRound } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuthStore } from "@/stores/auth.store";
import { ROUTES } from "@/constants/routes";
import { HELP_FAQS } from "./help-content";

const GUIDES = [
  {
    title: "Workspace access",
    description: "Review membership, invitations, and the difference between workspace and board access.",
    href: ROUTES.BOARDS,
    icon: UsersRound,
    tone: "bg-blue-50 text-blue-700",
  },
  {
    title: "Board planning",
    description: "Organize a project into boards and lists, then move cards as work progresses.",
    href: ROUTES.BOARDS,
    icon: Layers3,
    tone: "bg-violet-50 text-violet-700",
  },
  {
    title: "My Tasks",
    description: "Find cards assigned to you and focus on upcoming work across your boards.",
    href: ROUTES.MY_TASKS,
    icon: ListChecks,
    tone: "bg-cyan-50 text-cyan-800",
  },
  {
    title: "Workspace Calendar",
    description: "See card due dates on a calendar and open a card in its board context.",
    href: ROUTES.CALENDAR,
    icon: CalendarDays,
    tone: "bg-amber-50 text-amber-800",
  },
];

export const HelpPage: React.FC = () => {
  const signedIn = useAuthStore(s => s.isAuthenticated && Boolean(s.accessToken));
  const [openFaq, setOpenFaq] = React.useState<number | null>(null);

  return (
    <div className="mx-auto max-w-6xl space-y-9 pb-12">
      <section className="rounded-2xl border border-neutral-200 bg-white px-6 py-6 shadow-xs sm:px-8 sm:py-8">
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-2 rounded-md border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-xs font-medium text-neutral-700">
            <BookOpen aria-hidden="true" className="h-3.5 w-3.5 text-primary-600" /> Product help
          </span>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-neutral-900 sm:text-3xl">Help &amp; Guides</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600">
            Get oriented, understand how access works, and jump straight into your next step.
          </p>
        </div>
      </section>

      <section aria-labelledby="help-guides-heading" className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Get started</p>
          <h2 id="help-guides-heading" className="mt-1 text-xl font-semibold tracking-tight text-slate-900">Guides for your work</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {GUIDES.map(({ title, description, href, icon: Icon, tone }) => (
            <Link key={title} to={signedIn ? href : ROUTES.LOGIN} aria-label={signedIn ? title : "Sign in to open " + title} className="group flex items-start gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 sm:p-6">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}>
                <Icon aria-hidden="true" className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-3 text-base font-semibold text-slate-900 group-hover:text-blue-700">
                  {title}<ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-blue-600 transition-transform group-hover:translate-x-1" />
                </span>
                <span className="mt-2 block text-sm leading-6 text-slate-600">{description}</span>{!signedIn && <span className="text-xs font-medium text-primary-700">Sign in to open</span>}
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section aria-labelledby="help-faq-heading" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <CircleHelp aria-hidden="true" className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Quick answers</p>
            <h2 id="help-faq-heading" className="mt-0.5 text-lg font-semibold text-slate-900">Frequently asked questions</h2>
          </div>
        </div>
        <div className="mt-5 divide-y divide-slate-100">
          {HELP_FAQS.map(({ question, answer }, index) => {
            const isOpen = openFaq === index;
            const answerId = `help-faq-answer-${index}`;
            return (
              <div key={question} className="py-1">
                <button type="button" aria-expanded={isOpen} aria-controls={answerId} onClick={() => setOpenFaq(isOpen ? null : index)} className="flex w-full items-center justify-between gap-4 rounded-md py-4 text-left text-sm font-semibold text-slate-800 outline-none focus-visible:text-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2">
                  {question}
                  <span aria-hidden="true" className={`text-lg leading-none text-blue-700 transition-transform ${isOpen ? "rotate-45" : ""}`}>+</span>
                </button>
                {isOpen && <p id={answerId} className="max-w-3xl pb-4 pr-8 text-sm leading-6 text-slate-600">{answer}</p>}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
