import * as React from "react";
import { BookOpen, Loader2, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

export interface WikiEmptyStateProps {
  onUseSuggestedStructure: () => Promise<void> | void;
  onCreateBlankPage: () => Promise<void> | void;
  isSeeding?: boolean;
  isCreating?: boolean;
}

export const WikiEmptyState: React.FC<WikiEmptyStateProps> = ({
  onUseSuggestedStructure,
  onCreateBlankPage,
  isSeeding = false,
  isCreating = false,
}) => {
  return (
    <section
      aria-label="Wiki empty state"
      className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-10 text-center"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-50 text-primary-600">
        <BookOpen className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="mt-4 text-base font-bold text-neutral-900">Start your Living Wiki</h2>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-neutral-500">
        Organize architecture docs, sprint playbooks, glossary terms, and onboarding notes with
        team permissions and AI citations.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <Button
          type="button"
          size="sm"
          disabled={isSeeding || isCreating}
          onClick={() => void onUseSuggestedStructure()}
          className="h-9 gap-1.5 rounded-xl bg-primary-600 px-4 text-xs font-semibold text-white hover:bg-primary-700"
        >
          {isSeeding ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Use suggested structure
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isSeeding || isCreating}
          onClick={() => void onCreateBlankPage()}
          className="h-9 gap-1.5 rounded-xl px-4 text-xs font-semibold"
        >
          {isCreating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Blank page
        </Button>
      </div>
    </section>
  );
};
