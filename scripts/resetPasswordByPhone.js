require('dotenv').config();
const bcrypt = require('bcrypt');
const prisma = require('../src/db/prisma');

const phone = process.argv[2];
const newPassword = process.argv[3] || 'Test123@';

if (!phone) {
  console.error('Usage: node scripts/resetPasswordByPhone.js <phone> [newPassword]');
  process.exit(1);
}

async function main() {
  const user = await prisma.user.findFirst({ where: { phone } });
  if (!user) {
    console.error('User not found for phone', phone);
    return;
  }
  const hash = await bcrypt.hash(newPassword, 10);
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: hash } });
  console.log(`Password reset for user ${user.id} (phone ${phone})`);
}

main()
  .catch((err) => {
    console.error(err);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
