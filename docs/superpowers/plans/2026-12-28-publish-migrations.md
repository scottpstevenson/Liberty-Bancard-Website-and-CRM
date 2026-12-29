# Publish runner implementation and acceptance

1. Bind a typed, reviewed additive plan to the exact SQL bytes in the appended Drizzle journal. Package the same plan in the server.
2. Verify production identity, serialize publishers, verify each prefix, apply and record pending entries in a single transaction, and keep the final startup and periodic checks strict.
3. Exercise new, partial, concurrent, failed, retried, tampered and no-change cases in isolated PostgreSQL. Run read-only production checks and independently review before pushing and syncing. Leave deployment to a separate publication.
