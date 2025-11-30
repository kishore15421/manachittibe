require('dotenv').config();
const prisma = require('../src/db/prisma');

async function main() {
  const lookupPhone = '7981067942';
  const lookupEmail = '';
  const phoneDigits = lookupPhone ? lookupPhone.replace(/\D/g, '') : '';
  const phoneFilters = [];
  if (lookupPhone) phoneFilters.push({ phone: lookupPhone });
  if (phoneDigits && phoneDigits.length >= 6) {
    phoneFilters.push({ phone: phoneDigits });
    phoneFilters.push({ phone: `+${phoneDigits}` });
    phoneFilters.push({ phone: { endsWith: phoneDigits } });
    phoneFilters.push({ phone: { contains: phoneDigits } });
  }
  const where = {
    isActive: true,
    OR: [lookupEmail ? { email: lookupEmail } : undefined, ...phoneFilters].filter(Boolean),
  };
  console.log('Where:', JSON.stringify(where, null, 2));
  const user = await prisma.user.findFirst({ where });
  console.log('Found user:', user);
}

main()
  .catch((e) => console.error(e))
  .finally(async () => {
    await prisma.$disconnect();
  });
