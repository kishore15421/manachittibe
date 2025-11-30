require('dotenv').config();
const prisma = require('../src/db/prisma');

async function main() {
  const existing = await prisma.paymentStatus.findUnique({ where: { code: 'REJECTED' } });
  if (existing) {
    console.log('REJECTED already exists');
    return;
  }
  await prisma.paymentStatus.create({
    data: {
      name: 'Rejected',
      code: 'REJECTED',
      description: 'Payment rejected',
      isDefault: false,
    },
  });
  console.log('Inserted REJECTED');
}

main()
  .catch((err) => {
    console.error(err);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
