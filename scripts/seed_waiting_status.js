require('dotenv').config();
const prisma = require('../src/db/prisma');

async function main() {
  const existing = await prisma.paymentStatus.findUnique({
    where: { code: 'WAITING_FOR_APPROVAL' },
  });
  if (existing) {
    console.log('Payment status WAITING_FOR_APPROVAL already exists');
    return;
  }
  await prisma.paymentStatus.create({
    data: {
      name: 'Waiting for Approval',
      code: 'WAITING_FOR_APPROVAL',
      description: 'Payment submitted, awaiting review',
      isDefault: false,
    },
  });
  console.log('Inserted WAITING_FOR_APPROVAL');
}

main()
  .catch((err) => {
    console.error(err);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
