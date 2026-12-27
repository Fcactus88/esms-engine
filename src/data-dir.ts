// ESMS engine. GPL v2 or later.
//
// Apart from the rest because it needs a disk: import { DATA_DIR } from 'esms-engine/data-dir'.
import { join } from 'node:path';

/** Folder with league.dat, tactics.dat, the phrases (phrases.en.dat and phrases.es.dat, in UTF-8) and two sample teams in teams/. */
export const DATA_DIR = join(import.meta.dirname, '../data');
