import bcryptjs from "bcryptjs";
import { PrismaClient } from "../src/generated/prisma/index.js";

const prisma = new PrismaClient();
const DEFAULT_PASSWORD = "1234";
const DEFAULT_SECURITY_QUESTION = "Qual é a palavra de segurança?";
const DEFAULT_SECURITY_ANSWER = "abcde";

async function ensureAccount(userId, accountPasswordHash) {
  return prisma.accounts.upsert({
    where: { idUser: userId },
    update: {},
    create: { idUser: userId, accountPasswordHash, balance: 1000 },
  });
}

async function ensureProduct(sellerId, product) {
  const existing = await prisma.products.findFirst({ where: { sellerId, name: product.name } });
  if (existing) {
    const catalogData = { ...product };
    delete catalogData.stockQuantity;
    return prisma.products.update({ where: { id: existing.id }, data: catalogData });
  }
  return prisma.products.create({ data: { ...product, sellerId } });
}

async function ensureTransfer({ id, fromId, toId, value }) {
  const existing = await prisma.transfers.findUnique({ where: { id } });
  if (existing) return existing;

  return prisma.$transaction(async (tx) => {
    const [fromAccount, toAccount] = await Promise.all([
      tx.accounts.findUnique({ where: { id: fromId } }),
      tx.accounts.findUnique({ where: { id: toId } }),
    ]);
    if (!fromAccount || !toAccount) throw new Error("Conta da transferência não encontrada.");
    if (Number(fromAccount.balance) < value) throw new Error(`Saldo insuficiente na conta ${fromId}.`);

    await tx.accounts.update({ where: { id: fromId }, data: { balance: { decrement: value } } });
    await tx.accounts.update({ where: { id: toId }, data: { balance: { increment: value } } });
    return tx.transfers.create({ data: { id, fromId, toId, value } });
  });
}

async function ensureDeliveredOrder({ id, buyerId, product, quantity, transferId, items }) {
  const existing = await prisma.orders.findUnique({ where: { id } });
  if (existing) return existing;

  const orderItems = items ?? [{ product, quantity }];
  const totalAmount = orderItems.reduce(
    (sum, item) => sum + Number(item.product.unitPrice) * item.quantity,
    0,
  );

  return prisma.$transaction(async (tx) => {
    const buyer = await tx.users.findUnique({ where: { id: buyerId }, include: { account: true } });
    if (!buyer?.account) throw new Error("Comprador sem conta.");
    if (Number(buyer.account.balance) < totalAmount) throw new Error(`Saldo insuficiente para o pedido ${id}.`);

    for (const item of orderItems) {
      const currentProduct = await tx.products.findUnique({ where: { id: item.product.id } });
      if (!currentProduct || currentProduct.stockQuantity < item.quantity) {
        throw new Error(`Estoque insuficiente para ${item.product.name}.`);
      }
    }

    await tx.accounts.update({ where: { id: buyer.account.id }, data: { balance: { decrement: totalAmount } } });

    const totalsBySeller = new Map();
    for (const item of orderItems) {
      const sellerId = item.product.sellerId;
      const itemTotal = Number(item.product.unitPrice) * item.quantity;
      totalsBySeller.set(sellerId, (totalsBySeller.get(sellerId) ?? 0) + itemTotal);
      await tx.products.update({ where: { id: item.product.id }, data: { stockQuantity: { decrement: item.quantity } } });
    }

    let transferIndex = 0;
    for (const [sellerId, sellerTotal] of totalsBySeller.entries()) {
      const seller = await tx.users.findUnique({ where: { id: sellerId }, include: { account: true } });
      if (!seller?.account) throw new Error("Seller sem conta.");
      await tx.accounts.update({ where: { id: seller.account.id }, data: { balance: { increment: sellerTotal } } });

      const currentTransferId = transferIndex === 0
        ? transferId
        : `${transferId.slice(0, 35)}${(parseInt(transferId.slice(35), 16) + transferIndex).toString(16)}`;
      transferIndex += 1;

      await tx.transfers.create({
        data: { id: currentTransferId, fromId: buyer.account.id, toId: seller.account.id, value: sellerTotal },
      });
    }

    return tx.orders.create({
      data: {
        id,
        buyerId,
        status: "delivered",
        totalAmount,
        orderItems: {
          create: orderItems.map((item) => ({
            productId: item.product.id,
            quantity: item.quantity,
            unitPriceOrdered: item.product.unitPrice,
            productNameOrdered: item.product.name,
          })),
        },
      },
    });
  });
}

async function main() {
  const passwordHash = await bcryptjs.hash(DEFAULT_PASSWORD, 10);
  const accountPasswordHash = await bcryptjs.hash(DEFAULT_PASSWORD, 10);
  const securityAnswer = await bcryptjs.hash(DEFAULT_SECURITY_ANSWER, 10);
  const definitions = [
    ["Administrador", "admin", "admin"],
    ["Ana Vendedora", "seller1", "seller"],
    ["Bruno Vendedor", "seller2", "seller"],
    ["Alice Compradora", "user1", "user"],
    ["Beto Comprador", "user2", "user"],
    ["Carla Compradora", "user3", "user"],
    ["Diego Comprador", "user4", "user"],
  ];
  const users = {};

  for (const [name, username, role] of definitions) {
    users[username] = await prisma.users.upsert({
      where: { username },
      update: { name, role },
      create: { name, username, role, passwordHash, securityQuestion: DEFAULT_SECURITY_QUESTION, securityAnswer },
    });
    users[username].account = await ensureAccount(users[username].id, accountPasswordHash);
  }

  const productDefinitions = [
    ["seller1", "Caderno Serelepe", "Caderno escolar de capa colorida", 18.9, 40, "https://placehold.co/600x400/png?text=Caderno"],
    ["seller1", "Caneta Azul Imperial", "Caneta esferográfica azul", 4.5, 100, "https://placehold.co/600x400/png?text=Caneta"],
    ["seller1", "Mochila Serelepe", "Mochila escolar resistente", 89.9, 12, "https://placehold.co/600x400/png?text=Mochila"],
    ["seller2", "Estojo Colorido", "Estojo para materiais escolares", 24.9, 25, "https://placehold.co/600x400/png?text=Estojo"],
    ["seller2", "Lancheira Imperial", "Lancheira térmica escolar", 49.9, 18, "https://placehold.co/600x400/png?text=Lancheira"],
    ["seller2", "Adesivos Serelepe", "Cartela de adesivos decorativos", 7.5, 0, "https://placehold.co/600x400/png?text=Adesivos"],
  ];
  const products = {};
  for (const [seller, name, description, unitPrice, stockQuantity, imgUrl] of productDefinitions) {
    products[name] = await ensureProduct(users[seller].id, { name, description, unitPrice, stockQuantity, imgUrl, isActive: true });
  }

  const transfers = [
    ["11111111-1111-4111-8111-111111111111", "admin", "user1", 150],
    ["22222222-2222-4222-8222-222222222222", "user1", "user2", 35],
    ["33333333-3333-4333-8333-333333333333", "user2", "user3", 80],
    ["44444444-4444-4444-8444-444444444444", "user3", "seller2", 20],
    ["88888888-8888-4888-8888-888888888888", "admin", "user2", 90],
    ["99999999-9999-4999-8999-999999999999", "admin", "user3", 60],
    ["abababab-abab-4aba-8aba-abababababab", "user1", "admin", 25],
    ["bcbcbcbc-bcbc-4bcb-8bcb-bcbcbcbcbcbc", "user2", "seller1", 45],
    ["cdcdcdcd-cdcd-4cdc-8cdc-cdcdcdcdcdcd", "user3", "user1", 30],
    ["dededede-dede-4ded-8ded-dededededede", "seller1", "seller2", 55],
    ["efefefef-efef-4efe-8efe-efefefefefef", "seller2", "user2", 15],
    ["f0f0f0f0-f0f0-40f0-80f0-f0f0f0f0f0f0", "user1", "seller2", 22],
  ];

  const accountCycle = ["user1", "user2", "user3", "seller1", "seller2", "admin"];
  const recurringTransfers = Array.from({ length: 35 }, (_, index) => {
    const fromIndex = index % accountCycle.length;
    const toIndex = (fromIndex + 1) % accountCycle.length;
    const sequence = String(index + 13).padStart(12, "0");

    return [
      `10000000-0000-4000-8000-${sequence}`,
      accountCycle[fromIndex],
      accountCycle[toIndex],
      10 + (index % 4) * 5,
    ];
  });

  transfers.push(...recurringTransfers);

  for (const [id, from, to, value] of transfers) {
    await ensureTransfer({
      id,
      fromId: users[from].account.id,
      toId: users[to].account.id,
      value,
    });
  }

  await ensureDeliveredOrder({ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", transferId: "55555555-5555-4555-8555-555555555555", buyerId: users.user1.id, product: products["Caderno Serelepe"], quantity: 2 });
  await ensureDeliveredOrder({ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", transferId: "66666666-6666-4666-8666-666666666666", buyerId: users.user2.id, product: products["Mochila Serelepe"], quantity: 1 });
  await ensureDeliveredOrder({ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", transferId: "77777777-7777-4777-8777-777777777777", buyerId: users.user3.id, product: products["Estojo Colorido"], quantity: 2 });
  await ensureDeliveredOrder({
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    transferId: "12121212-1212-4121-8121-121212121212",
    buyerId: users.user4.id,
    items: [
      { product: products["Caderno Serelepe"], quantity: 1 },
      { product: products["Caneta Azul Imperial"], quantity: 2 },
      { product: products["Lancheira Imperial"], quantity: 1 },
      { product: products["Estojo Colorido"], quantity: 1 },
    ],
  });

  console.log("Seed concluído com usuários, transferências, produtos e pedidos entregues.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
