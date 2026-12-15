// Generates the SQL seed for module/feature/field definitions from
// supabase/functions/_shared/modules.ts. Run: npm run gen:defs
import { writeFileSync } from 'node:fs';
import { definitionsSql } from './defs-sql';
writeFileSync('supabase/migrations/20261127000660_definitions_seed.sql', definitionsSql());
console.log('wrote supabase/migrations/20261127000660_definitions_seed.sql');
