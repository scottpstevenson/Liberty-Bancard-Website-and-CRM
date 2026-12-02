/**
 * Truthful booking-notification status. The CRM reconciles bookings, cancellations and reschedules from GoHighLevel, and
 * it owns exactly one outbound booking message: the optional confirmation text. Confirmation and reminder EMAILS and any
 * reminder texts come from GoHighLevel's native calendar notifications, which are configured there. The CRM neither sends
 * nor observes them, so it reports them as "managed in GoHighLevel, not verified here" and never as delivered.
 */
import { pool } from "../db";
import { describeGhlBookingConfirmationSms } from "./ghl-booking-sms";

export type ManagedElsewhere = { state: "managed_in_ghl"; verifiedByCrm: false; note: string };

const GHL_NATIVE: ManagedElsewhere = {
  state: "managed_in_ghl", verifiedByCrm: false,
  note: "Sent by GoHighLevel's native calendar notifications (configured in GoHighLevel). The CRM does not send or observe these, so delivery is not confirmed here.",
};

export interface BookingNotificationStatus {
  confirmationSms: { sender: Awaited<ReturnType<typeof describeGhlBookingConfirmationSms>>; last30Days: { accepted: number; refused: number; unknown: number; pending: number } };
  confirmationEmail: ManagedElsewhere;
  reminders: ManagedElsewhere;
  duplicateSenders: "none";
}

export async function readBookingNotificationStatus(): Promise<BookingNotificationStatus> {
  const [sender, counts] = await Promise.all([
    describeGhlBookingConfirmationSms(),
    pool.query<{ state: string; n: number }>(`
      SELECT state, count(*)::int AS n FROM followup_effect_receipts
      WHERE effect_key LIKE 'ghl_booking_confirmation:%:sms' AND created_at > now() - interval '30 days' GROUP BY state`),
  ]);
  const n = (state: string) => Number(counts.rows.find((r) => r.state === state)?.n ?? 0);
  return {
    confirmationSms: { sender, last30Days: { accepted: n("accepted"), refused: n("refused"), unknown: n("unknown"), pending: n("started") } },
    confirmationEmail: GHL_NATIVE,
    reminders: GHL_NATIVE,
    duplicateSenders: "none",
  };
}

/** Per-appointment view for the Calendar drawer: the one CRM-owned message by its recorded receipt, the rest as GHL-managed. */
export async function readAppointmentNotifications(appointmentId: string) {
  const { rows } = await pool.query<{ state: string; created_at: Date; settled_at: Date | null }>(
    `SELECT state, created_at, settled_at FROM followup_effect_receipts WHERE effect_key = $1 ORDER BY created_at DESC LIMIT 1`,
    [`ghl_booking_confirmation:${appointmentId}:sms`]);
  const receipt = rows[0];
  return {
    confirmationSms: receipt
      ? { state: receipt.state === "accepted" ? "accepted_by_provider" : receipt.state === "started" ? "pending" : receipt.state, recordedAt: receipt.created_at.toISOString(), note: "Accepted by the text provider; not proof the handset received it." }
      : { state: "not_sent", recordedAt: null, note: "No confirmation text was recorded for this booking (it is sent only when the sender is active and the contact's text permission is recorded)." },
    confirmationEmail: GHL_NATIVE,
    reminders: GHL_NATIVE,
  };
}
