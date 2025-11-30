const { PrismaClient } = require('@prisma/client');
const { Pool } = require('pg');
const { PrismaPg } = require('@prisma/adapter-pg');

let prisma;

if (!global.__manaChittiPrisma) {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
  });

  global.__manaChittiPrisma = new PrismaClient({
    // Prisma 7 uses driver adapters; wire up the Postgres adapter.
    adapter: new PrismaPg(pool),
  });
}

prisma = global.__manaChittiPrisma;

module.exports = prisma;
