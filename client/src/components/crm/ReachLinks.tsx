import { formatPhone } from "@shared/crm-format";
import { contactReach, reachReasons, type ReachFacts } from "@shared/contact-reach";
import { Ban, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * For a page that draws its own call, text or email button. A refusal comes before the pause, because it still holds when
 * sending is switched back on. The pause is about messages the CRM sends, so a person may still dial the phone.
 */
export function stopped(person: ReachFacts, outbound: { blocked: boolean; reason?: string }) {
  const reach = contactReach(person), read = (channel: "email" | "text") => ({ blocked: !!reach[channel] || outbound.blocked, reason: reach[channel]?.reason ?? outbound.reason });
  return { call: { blocked: !!reach.call, reason: reach.call?.reason }, email: read("email"), text: read("text"), reasons: reachReasons(reach) };
}

const shape = "block truncate max-md:py-3";
/** A number in a list. It is a call link only when this person may be called; otherwise it is plain text that says why. */
export function PhoneLink({ phone, person, className }: { phone: string; person: ReachFacts; className?: string }) {
  const stop = contactReach(person).call;
  return stop ? <span className={cn(shape, "tabular-nums text-muted-foreground", className)} title={stop.reason} data-reach-stopped="call">{formatPhone(phone)}<span className="sr-only">. {stop.reason}</span></span>
    : <a href={`tel:${phone.replace(/[^+\d]/g, "")}`} className={cn(shape, "tabular-nums hover:underline", className)}>{formatPhone(phone)}</a>;
}
/** An address in a list, on the same terms. */
export function EmailLink({ email, person, className }: { email: string; person: ReachFacts; className?: string }) {
  const stop = contactReach(person).email;
  return stop ? <span className={cn(shape, "text-muted-foreground", className)} title={`${email}. ${stop.reason}`} data-reach-stopped="email">{email}<span className="sr-only">. {stop.reason}</span></span>
    : <a href={`mailto:${email}`} title={email} className={cn(shape, "hover:underline", className)}>{email}</a>;
}
/** The round call button beside a name on a phone. When this person may not be called it says why instead. */
export function CallButton({ phone, person, name, testId }: { phone: string; person: ReachFacts; name: string; testId?: string }) {
  const stop = contactReach(person).call;
  return stop ? <Button variant="outline" className="h-11 w-11 shrink-0 p-0" disabled title={stop.reason}><Ban className="h-4 w-4" aria-hidden="true" /><span className="sr-only">Do not call {name}. {stop.reason}</span></Button>
    : <Button asChild variant="outline" className="h-11 w-11 shrink-0 p-0"><a href={`tel:${phone.replace(/[^+\d]/g, "")}`} aria-label={`Call ${name}`} data-testid={testId}><Phone className="h-4 w-4" aria-hidden="true" /></a></Button>;
}
