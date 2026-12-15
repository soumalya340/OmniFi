import { neon } from '@neondatabase/serverless';
import { config } from 'dotenv';

config({ path: '.env' });

export async function getData() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required');
  }

  const sql = neon(process.env.DATABASE_URL);
  return sql`SELECT * FROM posts;`;
}
