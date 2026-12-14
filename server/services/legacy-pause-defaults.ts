import { pool } from "../db";

/** Add only missing legacy pause switches so startup cannot overwrite an operator decision. */
export async function seedMissingLegacyPauseSettings(): Promise<string[]> {
  const keys = ["outboundGlobalPaused", "emailChannelPaused", "smsChannelPaused", "coldEmailChannelPaused"];
  const result = await pool.query<{ key: string }>(
    `INSERT INTO system_settings (key, value, updated_at)
     SELECT key, 'true'::jsonb, NOW() FROM unnest($1::text[]) AS missing_keys(key)
     ON CONFLICT (key) DO NOTHING
     RETURNING key`,
    [keys],
  );
  return result.rows.map(({ key }) => key);
}
