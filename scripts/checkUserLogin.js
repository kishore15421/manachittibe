require('dotenv').config();
const bcrypt = require('bcrypt');
const prisma = require('../src/db/prisma');

async function main() {
  const phone = '7981067942';
  const password = 'Test123@';
  const user = await prisma.user.findFirst({
    where: { phone },
    select: { id: true, email: true, phone: true, passwordHash: true, isActive: true, role: true },
  });
  console.log('User lookup by phone:', user);
  if (user) {
    const ok = await bcrypt.compare(password, user.passwordHash || '');
    console.log('Password matches?', ok);
  }
}

main()
  .catch((e) => console.error(e))
  .finally(async () => {
    await prisma.$disconnect();
  });
