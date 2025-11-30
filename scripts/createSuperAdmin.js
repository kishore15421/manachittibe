#!/usr/bin/env node
const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');
require('dotenv').config();

const prisma = new PrismaClient();

async function main() {
  const email = process.env.SUPER_ADMIN_EMAIL || 'kishore@firetminds.com';
  const phone = process.env.SUPER_ADMIN_PHONE || '+917981067942';
  const password = process.env.SUPER_ADMIN_PASSWORD || 'purpleSticker';

  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.user.upsert({
    where: { email },
    update: {
      phone,
      passwordHash,
      role: 'SUPER_ADMIN',
      tenantId: null,
      isActive: true,
    },
    create: {
      email,
      phone,
      passwordHash,
      role: 'SUPER_ADMIN',
      displayName: 'FireTMinds Super Admin',
      tenantId: null,
      isActive: true,
    },
  });

  console.log(`Super admin ready: ${user.email} (${user.phone})`);
}

main()
  .catch((err) => {
    console.error('Failed to create super admin', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
