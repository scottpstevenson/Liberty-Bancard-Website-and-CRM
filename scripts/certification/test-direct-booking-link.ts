import assert from "node:assert/strict";
import { brandedIntakeEmail } from "../../server/services/intake-email-layout";

// SendGrid requires the opt-out before href. Keep all other links untouched.
const signature = '<a href="https://libertybancard.com">Liberty</a>';
for (const booking of [true, false]) {
  const html = brandedIntakeEmail("Hello", "Thanks", signature, booking);
  assert.ok(html.includes(signature));
  assert.equal(html.split("https://libertybancard.com/book").length - 1, Number(booking));
  assert.equal(html.includes('<a clicktracking=off href="https://libertybancard.com/book"'), booking);
  assert.equal(html.includes("Schedule a call"), booking);
}
