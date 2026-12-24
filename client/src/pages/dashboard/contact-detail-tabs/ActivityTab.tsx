import { useState } from "react";
import { formatBusinessDateTime } from "@shared/crm-format";
import { Button } from "@/components/ui/button";
import { type ActivityEvent, ClassificationBadge, getActionMeta, getDetailText, getIntentFromEvent, sectionButton } from "./shared";

const PAGE = 50;

/** Shown inside the Activity drawer, so it is a plain list and not a card in a card. */
export function ActivityTimelineFull({ events }: { events: ActivityEvent[] }) {
  // #499 — Activity pagination
  const [showAll, setShowAll] = useState(false);
  if (events.length === 0) return <p className="text-sm text-muted-foreground" data-testid="activity-timeline-empty">No calls, emails, notes or changes yet.</p>;

  return (
    <div data-testid="activity-timeline">
      <ul className="divide-y">
        {(showAll ? events : events.slice(0, PAGE)).map(event => {
          const { icon: Icon, label } = getActionMeta(event), detail = getDetailText(event), intent = getIntentFromEvent(event);
          return (
            <li key={event.id} className="flex gap-3 py-3 text-sm first:pt-0" data-testid={`activity-item-${event.id}`}>
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><p className="font-medium" data-testid={`activity-label-${event.id}`}>{label}</p>{intent && <ClassificationBadge intent={intent} />}</div>
                {detail && <p className="line-clamp-3 break-words" data-testid={`activity-detail-${event.id}`}>{detail}</p>}
                <p className="text-muted-foreground" data-testid={`activity-time-${event.id}`}>{formatBusinessDateTime(event.createdAt)}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {/* #499 — Show more / show less */}
      {events.length > PAGE && <Button variant="outline" size="sm" className={`mt-3 ${sectionButton}`} onClick={() => setShowAll(v => !v)} data-testid="button-activity-show-more">{showAll ? "Show fewer" : `Show all ${events.length}`}</Button>}
    </div>
  );
}
