import 'dotenv/config'
import { app } from './app.js'
import { prisma } from './db.js'

const port = Number(process.env.PORT ?? 4000)

async function start() {
  if (!process.env.DATABASE_URL && process.env.NODE_ENV === 'production') {
    throw new Error('DATABASE_URL must be configured in production.')
  }
  if (!process.env.DATABASE_URL) {
    console.warn('DATABASE_URL is not set; database-backed routes will be unavailable.')
  } else {
    try {
      await prisma.$connect()
    } catch (error) {
      if (process.env.NODE_ENV === 'production') throw error
      console.error('Database connection failed; starting API in degraded development mode:', error)
    }
  }
  const server = app.listen(port, () => {
    console.log(`AUREL API listening on port ${port}`)
  })

  const shutdown = async () => {
    server.close(async () => {
      await prisma.$disconnect()
      process.exit(0)
    })
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

start().catch(async (error: unknown) => {
  console.error('AUREL API could not start:', error)
  await prisma.$disconnect()
  process.exitCode = 1
})
