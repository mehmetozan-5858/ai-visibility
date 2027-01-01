import {createOfficialProspectImportHandler} from '../../../../lib/official-prospect-import.mjs';
import {importOfficialProspect} from '../../../../lib/prospects';
import {getDatabaseUrl} from '../../../../lib/db';
import {requireAdmin,enforceSameOrigin,checkRateLimit} from '../../../../lib/api-security';
export const runtime='nodejs';
export const maxDuration=60;
export const dynamic='force-dynamic';
export const POST=createOfficialProspectImportHandler({
 requireAdmin,enforceSameOrigin,checkRateLimit,databaseReady:()=>Boolean(getDatabaseUrl()),save:importOfficialProspect,
});
