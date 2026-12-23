// Genera la parte geométrica de la migración del archipiélago a partir de lib/island/zones.ts
// (para que el servidor y el cliente usen las mismas islas).
// Uso: node scripts/gen/archipelago-land-sql.mjs > fragmento.sql
import { ZONES } from '../../lib/island/zones.ts'

const SQL_MARGIN = 0.2   // más permisivo que el cliente (ZONE_LAND_MARGIN = 0.35)
const zoneLines = ZONES.map(z => {
    const r = (z.radius - SQL_MARGIN).toFixed(3)
    return `        OR (lvl >= ${z.level} AND (px - (${z.center.x})) * (px - (${z.center.x})) + (pz - (${z.center.z})) * (pz - (${z.center.z})) <= ${r} * ${r})   -- ${z.name}`
}).join('\n')

console.log(`CREATE OR REPLACE FUNCTION public.island_land_ok(px real, pz real, lvl integer)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
    SELECT px * px + pz * pz <= 34   -- isla principal
${zoneLines}
$$;`)
