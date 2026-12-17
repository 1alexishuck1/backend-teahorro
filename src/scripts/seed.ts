import { prisma } from '../config/prisma';

async function main() {
  const coto = await prisma.supermarket.upsert({
    where: { code: 'COTO' },
    update: {
      name: 'Coto Digital',
      baseUrl: 'https://www.coto.com.ar',
      minShippingAmount: 45000,
      shippingCost: 3500,
      defaultBranchCode: '200',
    },
    create: {
      code: 'COTO',
      name: 'Coto Digital',
      baseUrl: 'https://www.coto.com.ar',
      minShippingAmount: 45000,
      shippingCost: 3500,
      defaultBranchCode: '200',
    },
  });

  await prisma.branch.upsert({
    where: {
      supermarketId_externalCode: {
        supermarketId: coto.id,
        externalCode: '200',
      },
    },
    update: { isDefault: true },
    create: {
      supermarketId: coto.id,
      externalCode: '200',
      name: 'CABA / GBA Centro (Sucursal 200)',
      postalCode: '1425',
      zone: 'CABA',
      isDefault: true,
    },
  });

  const dia = await prisma.supermarket.upsert({
    where: { code: 'DIA' },
    update: {
      name: 'Supermercados Día',
      baseUrl: 'https://diaonline.supermercadosdia.com.ar',
      minShippingAmount: 35000,
      shippingCost: 2900,
      defaultBranchCode: '1',
    },
    create: {
      code: 'DIA',
      name: 'Supermercados Día',
      baseUrl: 'https://diaonline.supermercadosdia.com.ar',
      minShippingAmount: 35000,
      shippingCost: 2900,
      defaultBranchCode: '1',
    },
  });

  await prisma.branch.upsert({
    where: {
      supermarketId_externalCode: {
        supermarketId: dia.id,
        externalCode: '1',
      },
    },
    update: { isDefault: true },
    create: {
      supermarketId: dia.id,
      externalCode: '1',
      name: 'Día Online CABA',
      postalCode: '1425',
      zone: 'CABA',
      isDefault: true,
    },
  });

  const carrefour = await prisma.supermarket.upsert({
    where: { code: 'CARREFOUR' },
    update: {
      name: 'Carrefour',
      baseUrl: 'https://www.carrefour.com.ar',
      minShippingAmount: 45000,
      shippingCost: 3200,
      defaultBranchCode: '1',
    },
    create: {
      code: 'CARREFOUR',
      name: 'Carrefour',
      baseUrl: 'https://www.carrefour.com.ar',
      minShippingAmount: 45000,
      shippingCost: 3200,
      defaultBranchCode: '1',
    },
  });

  await prisma.branch.upsert({
    where: {
      supermarketId_externalCode: {
        supermarketId: carrefour.id,
        externalCode: '1',
      },
    },
    update: { isDefault: true },
    create: {
      supermarketId: carrefour.id,
      externalCode: '1',
      name: 'Carrefour Online CABA',
      postalCode: '1425',
      zone: 'CABA',
      isDefault: true,
    },
  });

  const vea = await prisma.supermarket.upsert({
    where: { code: 'VEA' },
    update: {
      name: 'Vea',
      baseUrl: 'https://www.vea.com.ar',
      minShippingAmount: 40000,
      shippingCost: 3000,
      defaultBranchCode: '1',
    },
    create: {
      code: 'VEA',
      name: 'Vea',
      baseUrl: 'https://www.vea.com.ar',
      minShippingAmount: 40000,
      shippingCost: 3000,
      defaultBranchCode: '1',
    },
  });

  await prisma.branch.upsert({
    where: {
      supermarketId_externalCode: {
        supermarketId: vea.id,
        externalCode: '1',
      },
    },
    update: { isDefault: true },
    create: {
      supermarketId: vea.id,
      externalCode: '1',
      name: 'Vea Online CABA',
      postalCode: '1425',
      zone: 'CABA',
      isDefault: true,
    },
  });

  console.log('Seed completado: Coto, Día, Carrefour y Vea configurados.');
}

main()
  .catch((err) => {
    console.error('Error en seed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
