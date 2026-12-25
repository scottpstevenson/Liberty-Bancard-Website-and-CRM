// Generate aggregate SQL without connecting to the CRM or starting a worker.
import {directoryContactCoverage} from "../../server/services/crm-directory";
console.log(`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='90s';
SET LOCAL lock_timeout='2s';
${directoryContactCoverage};
ROLLBACK;`);
