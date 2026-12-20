import { drizzle } from 'drizzle-orm/node-postgres';
import { databasePool } from '../config/database.js';
import * as schema from './schema/index.js';

export const db = drizzle(databasePool, { schema });
