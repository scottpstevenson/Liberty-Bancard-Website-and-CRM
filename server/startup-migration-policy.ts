/** Legacy Drizzle replay is development-only. Production uses the reviewed publish plan. */
export function shouldRunStartupMigrations(nodeEnv: string | undefined): boolean {
  return nodeEnv !== "production";
}
