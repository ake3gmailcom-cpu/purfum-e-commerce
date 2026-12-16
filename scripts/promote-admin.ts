import 'dotenv/config'
import { prisma } from '../backend/db.js'

async function main() {
  const [phone, confirmation, ...extra] = process.argv.slice(2)
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not configured.')
  }
  if (!phone || confirmation !== 'CONFIRM' || extra.length > 0) {
    throw new Error('Usage: npm run admin:promote -- <account-phone> CONFIRM')
  }
  if (!/^\+?[0-9]{9,15}$/.test(phone)) {
    throw new Error('Provide the exact phone number used by the account.')
  }

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { phone }, include: { role: true } })
    if (!user || !user.isActive) {
      throw new Error('No active account exists for that phone number.')
    }
    if (user.role.name === 'ADMIN') return

    const adminRole = await tx.role.upsert({
      where: { name: 'ADMIN' },
      create: { name: 'ADMIN' },
      update: {},
    })
    await tx.user.update({ where: { id: user.id }, data: { roleId: adminRole.id } })
    await tx.auditLog.create({
      data: {
        action: 'ADMIN_ROLE_GRANTED',
        entityType: 'User',
        entityId: user.id,
        metadata: { method: 'local-cli' },
      },
    })
  })

  console.log('Administrator access is ready. Sign in again to refresh the account session.')
}

main()
  .catch((error: unknown) => {
    console.error('Administrator promotion failed:', error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
