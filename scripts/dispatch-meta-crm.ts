// A standalone process cannot inherit the server's verified database admission.
// Keep the former command fail-closed for any existing operator schedules.
console.error("Standalone Meta CRM dispatch is disabled. Use the verified application’s intake worker.");
process.exitCode = 1;
