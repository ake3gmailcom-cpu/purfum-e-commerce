import bcrypt from 'bcryptjs'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import express, { type ErrorRequestHandler, type RequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import { resolve } from 'node:path'
import { z } from 'zod'
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductStatus,
  Prisma,
} from '@prisma/client'
import type { StoreSettings as DbStoreSettings } from '@prisma/client'
import { prisma } from './db.js'
import { authenticate, optionalAuthenticate, requireAdmin, setSessionCookie } from './auth.js'
import { buildAssistantReply } from './assistant.js'

const app = express()
const asyncRoute = (handler: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next)
}
const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Try again later.' },
})

const allowedOrigins = new Set([
  ...(process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173').split(','),
  ...(process.env.RENDER_EXTERNAL_URL ? [process.env.RENDER_EXTERNAL_URL] : []),
].map((origin) => origin.trim()).filter(Boolean))
const uploadDirectory = resolve(process.env.UPLOAD_DIR ?? 'uploads')
const requireDatabase: RequestHandler = (_req, res, next) => {
  if (!process.env.DATABASE_URL) {
    res.status(503).json({
      error: 'PostgreSQL is not configured. Add DATABASE_URL before using account or catalog data.',
      code: 'DATABASE_NOT_CONFIGURED',
    })
    return
  }
  next()
}

class OrderFlowError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
    this.name = 'OrderFlowError'
  }
}

type ManualPaymentMethod = 'TELEBIRR' | 'CBE_BIRR' | 'BANK_TRANSFER'

type ManualPaymentDetails = {
  method: ManualPaymentMethod
  accountName: string
  recipient: string
  recipientLabel: string
  provider: string
}

type StorePaymentSettings = Pick<
  DbStoreSettings,
  | 'telebirrEnabled'
  | 'telebirrAccountName'
  | 'telebirrRecipient'
  | 'cbeBirrEnabled'
  | 'cbeBirrAccountName'
  | 'cbeBirrRecipient'
  | 'bankTransferEnabled'
  | 'cbeBankAccountName'
  | 'cbeBankAccountNumber'
>

async function getStoreSettings() {
  return prisma.storeSettings.upsert({
    where: { id: 'singleton' },
    create: { id: 'singleton' },
    update: {},
  })
}

function getManualPaymentDetails(
  method: PaymentMethod,
  settings: StorePaymentSettings | null,
): ManualPaymentDetails | null {
  if (!settings) return null
  if (method === PaymentMethod.TELEBIRR) {
    const accountName = settings.telebirrAccountName?.trim()
    const recipient = settings.telebirrRecipient?.trim()
    if (settings.telebirrEnabled && accountName && recipient && /^[A-Za-z0-9+._-]{5,80}$/.test(recipient)) {
      return {
        method,
        accountName,
        recipient,
        recipientLabel: 'Telebirr recipient',
        provider: 'TELEBIRR_MANUAL_TRANSFER',
      }
    }
    return null
  }

  if (method === PaymentMethod.CBE_BIRR) {
    const accountName = settings.cbeBirrAccountName?.trim()
    const recipient = settings.cbeBirrRecipient?.trim()
    if (settings.cbeBirrEnabled && accountName && recipient && /^[A-Za-z0-9+._-]{5,80}$/.test(recipient)) {
      return {
        method,
        accountName,
        recipient,
        recipientLabel: 'CBE Birr recipient',
        provider: 'CBE_BIRR_MANUAL_TRANSFER',
      }
    }
    return null
  }

  if (method === PaymentMethod.BANK_TRANSFER) {
    const accountName = settings.cbeBankAccountName?.trim()
    const recipient = settings.cbeBankAccountNumber?.trim()
    if (settings.bankTransferEnabled && accountName && recipient && /^\d{6,20}$/.test(recipient)) {
      return {
        method,
        accountName,
        recipient,
        recipientLabel: 'CBE account number',
        provider: 'CBE_BANK_TRANSFER',
      }
    }
  }
  return null
}

function isManualPaymentMethod(method: PaymentMethod): method is ManualPaymentMethod {
  return method === PaymentMethod.TELEBIRR ||
    method === PaymentMethod.CBE_BIRR ||
    method === PaymentMethod.BANK_TRANSFER
}

function manualPaymentProvider(method: ManualPaymentMethod) {
  if (method === PaymentMethod.TELEBIRR) return 'TELEBIRR_MANUAL_TRANSFER'
  if (method === PaymentMethod.CBE_BIRR) return 'CBE_BIRR_MANUAL_TRANSFER'
  return 'CBE_BANK_TRANSFER'
}

function isDatabaseUnavailable(error: unknown) {
  return error instanceof Prisma.PrismaClientInitializationError ||
    (error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P1000', 'P1001', 'P1002', 'P1003', 'P1017'].includes(error.code))
}

function isStoreSettingsMigrationMissing(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2021'
}

async function hasActiveAdministrator() {
  return (await prisma.user.count({
    where: { isActive: true, role: { is: { name: 'ADMIN' } } },
  })) > 0
}

const orderInclude = {
  items: { orderBy: { createdAt: 'asc' as const } },
  payment: { select: { method: true, status: true, transactionReference: true, verifiedAt: true } },
} satisfies Prisma.OrderInclude

function orderDto(order: Prisma.OrderGetPayload<{ include: typeof orderInclude }>) {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    subtotal: order.subtotal.toString(),
    discount: order.discount.toString(),
    deliveryFee: order.deliveryFee.toString(),
    total: order.total.toString(),
    currency: order.currency,
    createdAt: order.createdAt,
    items: order.items.map((item) => ({
      productName: item.productName,
      brandName: item.brandName,
      sku: item.sku,
      quantity: item.quantity,
      unitPrice: item.unitPrice.toString(),
    })),
    payment: order.payment
      ? {
          method: order.payment.method,
          status: order.payment.status,
          transactionReference: order.payment.transactionReference,
          verifiedAt: order.payment.verifiedAt,
        }
      : null,
  }
}

app.disable('x-powered-by')
app.use(helmet())
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin)) {
      callback(null, true)
      return
    }
    callback(new Error('Origin is not allowed.'))
  },
  credentials: true,
}))
app.use(express.json({ limit: '20kb' }))
app.use(cookieParser())
app.use('/api', rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
}))
app.use('/api/auth', authRateLimit)
app.use('/api/uploads', express.static(uploadDirectory, {
  dotfiles: 'deny',
  fallthrough: false,
  immutable: true,
  index: false,
  maxAge: '1y',
}))

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'aurel-api',
    databaseConfigured: Boolean(process.env.DATABASE_URL),
  })
})

const imageExtensions = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const

function isSupportedImageType(contentType: string): contentType is keyof typeof imageExtensions {
  return Object.hasOwn(imageExtensions, contentType)
}

function matchesImageSignature(contentType: keyof typeof imageExtensions, content: Buffer) {
  if (contentType === 'image/jpeg') {
    return content.length >= 3 && content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff
  }
  if (contentType === 'image/png') {
    return content.length >= 8 && content.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  }
  return content.length >= 12 &&
    content.toString('ascii', 0, 4) === 'RIFF' &&
    content.toString('ascii', 8, 12) === 'WEBP'
}

app.post(
  '/api/admin/uploads',
  authenticate,
  requireAdmin,
  requireDatabase,
  express.raw({ type: Object.keys(imageExtensions), limit: '5mb' }),
  asyncRoute(async (req, res) => {
    const contentType = req.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (!contentType || !isSupportedImageType(contentType)) {
      res.status(415).json({ error: 'Upload a JPEG, PNG, or WebP image.' })
      return
    }
    if (!Buffer.isBuffer(req.body) || !matchesImageSignature(contentType, req.body)) {
      res.status(400).json({ error: 'The uploaded file does not match its image format.' })
      return
    }

    const filename = `${randomUUID()}.${imageExtensions[contentType]}`
    await mkdir(uploadDirectory, { recursive: true })
    await writeFile(resolve(uploadDirectory, filename), req.body, { flag: 'wx' })
    res.status(201).json({ url: `/api/uploads/${filename}` })
  }),
)

const productInclude = {
  brand: true,
  category: true,
  images: { orderBy: { sortOrder: 'asc' as const } },
  inventory: true,
  reviews: { where: { isVisible: true }, select: { rating: true } },
} satisfies Prisma.ProductInclude

type SampleReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

function isJsonRecord(value: Prisma.JsonValue | null): value is Prisma.JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function productSampleMetadata(specifications: Prisma.JsonValue | null) {
  const metadata = isJsonRecord(specifications) ? specifications : {}
  const sampleProduct = metadata.sampleProduct === true
  return {
    sampleProduct,
    samplePrice: sampleProduct && metadata.samplePrice === true,
    sampleReviewStatus: !sampleProduct
      ? 'APPROVED' as const
      : metadata.sampleReviewStatus === 'APPROVED'
        ? 'APPROVED' as const
        : metadata.sampleReviewStatus === 'REJECTED'
          ? 'REJECTED' as const
          : 'PENDING' as const,
    sourceUrl: typeof metadata.sourceUrl === 'string' ? metadata.sourceUrl : null,
    sourceName: typeof metadata.sourceName === 'string' ? metadata.sourceName : null,
  }
}

function productDto(product: Prisma.ProductGetPayload<{ include: typeof productInclude }>) {
  const sampleMetadata = productSampleMetadata(product.specifications)
  return {
    id: product.id,
    sku: product.sku,
    slug: product.slug,
    name: product.name,
    brand: product.brand.name,
    brandSlug: product.brand.slug,
    category: product.category.name,
    categorySlug: product.category.slug,
    description: product.description,
    price: product.price.toString(),
    originalPrice: product.originalPrice?.toString() ?? null,
    size: product.size,
    genderUsage: product.genderUsage,
    specifications: product.specifications,
    ...sampleMetadata,
    status: product.status,
    availability: (product.inventory?.stock ?? 0) > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK',
    stock: product.inventory?.stock ?? 0,
    lowStockThreshold: product.inventory?.lowStockThreshold ?? 5,
    rating: product.reviews.length
      ? product.reviews.reduce((sum, review) => sum + review.rating, 0) / product.reviews.length
      : 0,
    reviews: product.reviews.length,
    images: product.images.map(({ url, altText }) => ({ url, altText })),
    dateAdded: product.dateAdded,
  }
}

app.get('/api/products', requireDatabase, asyncRoute(async (req, res) => {
  const query = z.object({
    q: z.string().trim().max(100).optional(),
    category: z.string().trim().max(80).optional(),
    brand: z.string().trim().max(80).optional(),
    minPrice: z.coerce.number().nonnegative().optional(),
    maxPrice: z.coerce.number().nonnegative().optional(),
    availability: z.enum(['IN_STOCK', 'OUT_OF_STOCK']).optional(),
    sort: z.enum(['newest', 'price-asc', 'price-desc']).default('newest'),
    page: z.coerce.number().int().min(1).default(1),
  }).safeParse(req.query)
  if (!query.success) {
    res.status(400).json({ error: 'Invalid catalog filters.', details: query.error.flatten() })
    return
  }
  if (query.data.minPrice !== undefined && query.data.maxPrice !== undefined &&
      query.data.minPrice > query.data.maxPrice) {
    res.status(400).json({ error: 'Minimum price cannot exceed maximum price.' })
    return
  }

  const { q, category, brand, minPrice, maxPrice, availability, sort, page } = query.data
  const filters: Prisma.ProductWhereInput[] = []
  if (q) {
    filters.push({
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
        { brand: { name: { contains: q, mode: 'insensitive' } } },
        { category: { name: { contains: q, mode: 'insensitive' } } },
      ],
    })
  }
  if (availability === 'IN_STOCK') {
    filters.push({ inventory: { is: { stock: { gt: 0 } } } })
  }
  if (availability === 'OUT_OF_STOCK') {
    filters.push({ OR: [{ inventory: { is: { stock: 0 } } }, { inventory: { is: null } }] })
  }
  const where: Prisma.ProductWhereInput = {
    status: ProductStatus.ACTIVE,
    ...(filters.length ? { AND: filters } : {}),
    ...(category ? { category: { slug: category } } : {}),
    ...(brand ? { brand: { slug: brand } } : {}),
    ...(minPrice !== undefined || maxPrice !== undefined
      ? { price: { ...(minPrice !== undefined ? { gte: minPrice } : {}), ...(maxPrice !== undefined ? { lte: maxPrice } : {}) } }
      : {}),
  }
  const orderBy: Prisma.ProductOrderByWithRelationInput =
    sort === 'price-asc' ? { price: 'asc' } :
    sort === 'price-desc' ? { price: 'desc' } :
    { dateAdded: 'desc' }
  const [records, total] = await prisma.$transaction([
    prisma.product.findMany({
      where,
      include: productInclude,
      orderBy,
      skip: (page - 1) * 24,
      take: 24,
    }),
    prisma.product.count({ where }),
  ])
  res.json({ items: records.map(productDto), total, page, pageSize: 24 })
}))

const adminProductSchema = z.object({
  sku: z.string().trim().min(2).max(64).regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
  name: z.string().trim().min(2).max(160),
  brand: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1).max(80),
  description: z.string().trim().min(8).max(4000),
  price: z.coerce.number().positive().max(100_000_000),
  originalPrice: z.number().positive().max(100_000_000).nullable(),
  size: z.string().trim().max(80).nullable(),
  genderUsage: z.string().trim().max(80).nullable(),
  stock: z.number().int().min(0).max(1_000_000),
  lowStockThreshold: z.number().int().min(0).max(1_000_000),
  status: z.nativeEnum(ProductStatus),
  imageUrl: z.string().trim().max(2048).refine((value) =>
    !value || (value.startsWith('/') && !value.startsWith('//')) || /^https:\/\//i.test(value),
    'Use an HTTPS image URL or a local path.',
  ),
  sampleProduct: z.boolean().default(false),
  samplePrice: z.boolean().default(false),
  sampleReviewStatus: z.enum(['PENDING', 'APPROVED', 'REJECTED']).default('APPROVED'),
  sourceUrl: z.string().trim().max(2048).refine((value) =>
    !value || /^https:\/\//i.test(value),
    'Use an HTTPS source URL.',
  ),
  sourceName: z.string().trim().max(120),
  stockReason: z.string().trim().min(3).max(200),
}).refine(
  ({ price, originalPrice }) => originalPrice === null || originalPrice >= price,
  { path: ['originalPrice'], message: 'Original price must be greater than or equal to the current price.' },
)

function productSpecifications(
  existing: Prisma.JsonValue | null,
  data: z.infer<typeof adminProductSchema>,
): Prisma.InputJsonObject {
  const previous = isJsonRecord(existing) ? existing : {}
  return {
    ...previous,
    sampleProduct: data.sampleProduct,
    samplePrice: data.sampleProduct && data.samplePrice,
    sampleReviewStatus: data.sampleProduct ? data.sampleReviewStatus : 'APPROVED',
    sourceUrl: data.sourceUrl || null,
    sourceName: data.sourceName || null,
  }
}

function toSlug(value: string) {
  const base = value.normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  const suffix = createHash('sha256').update(value.trim().toLowerCase()).digest('hex').slice(0, 8)
  return `${base || 'item'}-${suffix}`
}

async function findOrCreateBrand(tx: Prisma.TransactionClient, name: string) {
  const existing = await tx.brand.findFirst({
    where: { name: { equals: name, mode: 'insensitive' } },
  })
  if (existing) return existing
  const slug = toSlug(name)
  return tx.brand.upsert({
    where: { slug },
    create: { name, slug },
    update: {},
  })
}

async function findOrCreateCategory(tx: Prisma.TransactionClient, name: string) {
  const existing = await tx.productCategory.findFirst({
    where: { name: { equals: name, mode: 'insensitive' } },
  })
  if (existing) return existing
  const slug = toSlug(name)
  return tx.productCategory.upsert({
    where: { slug },
    create: { name, slug },
    update: {},
  })
}

const adminSettingsSchema = z.object({
  storeName: z.string().trim().min(2).max(100),
  announcement: z.string().trim().min(2).max(180),
  logoUrl: z.string().trim().max(2048).refine((value) =>
    !value || (value.startsWith('/') && !value.startsWith('//')) || /^https:\/\//i.test(value),
    'Use an HTTPS logo URL or a local path.',
  ),
  heroEyebrowEn: z.string().trim().max(100),
  heroTitleEn: z.string().trim().max(100),
  heroAccentEn: z.string().trim().max(100),
  heroSubtitleEn: z.string().trim().max(300),
  heroCtaEn: z.string().trim().max(80),
  heroEyebrowAm: z.string().trim().max(100),
  heroTitleAm: z.string().trim().max(100),
  heroAccentAm: z.string().trim().max(100),
  heroSubtitleAm: z.string().trim().max(300),
  heroCtaAm: z.string().trim().max(80),
  heroImageUrl: z.string().trim().max(2048).refine((value) =>
    !value || (value.startsWith('/') && !value.startsWith('//')) || /^https:\/\//i.test(value),
    'Use an HTTPS hero image URL or a local path.',
  ),
  supportEmail: z.string().trim().max(254).email().or(z.literal('')),
  supportPhone: z.string().trim().max(24).regex(/^[+0-9 ()-]*$/),
  telebirrEnabled: z.boolean(),
  telebirrAccountName: z.string().trim().max(100),
  telebirrRecipient: z.string().trim().max(80),
  cbeBirrEnabled: z.boolean(),
  cbeBirrAccountName: z.string().trim().max(100),
  cbeBirrRecipient: z.string().trim().max(80),
  bankTransferEnabled: z.boolean(),
  cbeBankAccountName: z.string().trim().max(100),
  cbeBankAccountNumber: z.string().trim().max(20),
}).superRefine((settings, context) => {
  if (settings.telebirrEnabled && (!settings.telebirrAccountName || !/^[A-Za-z0-9+._-]{5,80}$/.test(settings.telebirrRecipient))) {
    context.addIssue({ code: 'custom', path: ['telebirrRecipient'], message: 'Configure a valid Telebirr recipient before enabling it.' })
  }
  if (settings.cbeBirrEnabled && (!settings.cbeBirrAccountName || !/^[A-Za-z0-9+._-]{5,80}$/.test(settings.cbeBirrRecipient))) {
    context.addIssue({ code: 'custom', path: ['cbeBirrRecipient'], message: 'Configure a valid CBE Birr recipient before enabling it.' })
  }
  if (settings.bankTransferEnabled && (!settings.cbeBankAccountName || !/^\d{6,20}$/.test(settings.cbeBankAccountNumber))) {
    context.addIssue({ code: 'custom', path: ['cbeBankAccountNumber'], message: 'Configure a valid CBE bank account before enabling it.' })
  }
})

app.get('/api/storefront/settings', requireDatabase, asyncRoute(async (_req, res) => {
  const settings = await getStoreSettings()
  res.json({
    storeName: settings.storeName,
    announcement: settings.announcement,
    logoUrl: settings.logoUrl,
    heroEyebrowEn: settings.heroEyebrowEn,
    heroTitleEn: settings.heroTitleEn,
    heroAccentEn: settings.heroAccentEn,
    heroSubtitleEn: settings.heroSubtitleEn,
    heroCtaEn: settings.heroCtaEn,
    heroEyebrowAm: settings.heroEyebrowAm,
    heroTitleAm: settings.heroTitleAm,
    heroAccentAm: settings.heroAccentAm,
    heroSubtitleAm: settings.heroSubtitleAm,
    heroCtaAm: settings.heroCtaAm,
    heroImageUrl: settings.heroImageUrl,
    supportEmail: settings.supportEmail,
    supportPhone: settings.supportPhone,
  })
}))

app.get('/api/admin/settings', authenticate, requireAdmin, requireDatabase, asyncRoute(async (_req, res) => {
  const settings = await getStoreSettings()
  res.json({ settings })
}))

app.put('/api/admin/settings', authenticate, requireAdmin, requireDatabase, asyncRoute(async (req, res) => {
  const parsed = adminSettingsSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Check the store settings and payment recipient details.', details: parsed.error.flatten() })
    return
  }
  const settings = await prisma.storeSettings.upsert({
    where: { id: 'singleton' },
    create: { id: 'singleton', ...parsed.data },
    update: parsed.data,
  })
  await prisma.auditLog.create({
    data: {
      actorId: req.auth!.userId,
      action: 'STORE_SETTINGS_UPDATED',
      entityType: 'StoreSettings',
      entityId: settings.id,
      metadata: {
        storeName: settings.storeName,
        homepageContentUpdated: true,
        telebirrEnabled: settings.telebirrEnabled,
        cbeBirrEnabled: settings.cbeBirrEnabled,
        bankTransferEnabled: settings.bankTransferEnabled,
      },
    },
  })
  res.json({ settings })
}))

app.patch('/api/admin/profile', authenticate, requireAdmin, requireDatabase, asyncRoute(async (req, res) => {
  const parsed = z.object({ name: z.string().trim().min(2).max(100) }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter an administrator name between 2 and 100 characters.' })
    return
  }
  const user = await prisma.user.update({
    where: { id: req.auth!.userId },
    data: { name: parsed.data.name },
    select: { id: true, name: true, email: true, phone: true },
  })
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: 'ADMIN_PROFILE_UPDATED',
      entityType: 'User',
      entityId: user.id,
    },
  })
  res.json({ user })
}))

app.post('/api/admin/change-password', authenticate, requireAdmin, requireDatabase, asyncRoute(async (req, res) => {
  const parsed = z.object({
    currentPassword: z.string().min(1).max(128),
    newPassword: z.string().min(12).max(128),
  }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your current password and a new password with at least 12 characters.' })
    return
  }
  const user = await prisma.user.findUnique({
    where: { id: req.auth!.userId },
    select: { passwordHash: true },
  })
  if (!user || !(await bcrypt.compare(parsed.data.currentPassword, user.passwordHash))) {
    res.status(401).json({ error: 'The current password is incorrect.' })
    return
  }
  if (parsed.data.currentPassword === parsed.data.newPassword) {
    res.status(400).json({ error: 'Choose a new password different from your current password.' })
    return
  }
  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12)
  await prisma.user.update({
    where: { id: req.auth!.userId },
    data: { passwordHash },
  })
  await prisma.auditLog.create({
    data: {
      actorId: req.auth!.userId,
      action: 'ADMIN_PASSWORD_CHANGED',
      entityType: 'User',
      entityId: req.auth!.userId,
    },
  })
  res.status(204).end()
}))

app.get('/api/admin/customers', authenticate, requireAdmin, requireDatabase, asyncRoute(async (_req, res) => {
  const customers = await prisma.user.findMany({
    where: { role: { is: { name: 'CUSTOMER' } } },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      isActive: true,
      createdAt: true,
      _count: { select: { orders: true, reviews: true } },
      addresses: {
        where: { isDefault: true },
        select: { city: true, subCity: true },
        take: 1,
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
  })
  res.json({ items: customers })
}))

app.get('/api/admin/reviews', authenticate, requireAdmin, requireDatabase, asyncRoute(async (_req, res) => {
  const reviews = await prisma.review.findMany({
    include: {
      user: { select: { id: true, name: true } },
      product: { select: { id: true, name: true, brand: { select: { name: true } } } },
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
  })
  res.json({ items: reviews })
}))

app.patch('/api/admin/reviews/:id', authenticate, requireAdmin, requireDatabase, asyncRoute(async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id)
  const parsed = z.object({ isVisible: z.boolean() }).safeParse(req.body)
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: 'Choose whether this review should be visible.' })
    return
  }
  const review = await prisma.review.update({
    where: { id: id.data },
    data: { isVisible: parsed.data.isVisible },
    select: { id: true, isVisible: true },
  })
  await prisma.auditLog.create({
    data: {
      actorId: req.auth!.userId,
      action: review.isVisible ? 'CUSTOMER_REVIEW_APPROVED' : 'CUSTOMER_REVIEW_HIDDEN',
      entityType: 'Review',
      entityId: review.id,
      metadata: { isVisible: review.isVisible },
    },
  })
  res.json({ review })
}))

app.post('/api/reviews', authenticate, requireDatabase, asyncRoute(async (req, res) => {
  const parsed = z.object({
    productId: z.string().uuid(),
    rating: z.coerce.number().int().min(1).max(5),
    title: z.string().trim().max(120).optional(),
    body: z.string().trim().min(10).max(2000),
  }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a rating and feedback of at least 10 characters.' })
    return
  }
  const verifiedPurchase = await prisma.order.findFirst({
    where: {
      userId: req.auth!.userId,
      status: { in: [OrderStatus.PAID, OrderStatus.PROCESSING, OrderStatus.SHIPPED, OrderStatus.DELIVERED] },
      items: { some: { productId: parsed.data.productId } },
    },
    select: { id: true },
  })
  if (!verifiedPurchase) {
    res.status(403).json({ error: 'Reviews are available after a verified purchase.' })
    return
  }
  const review = await prisma.review.upsert({
    where: {
      productId_userId: { productId: parsed.data.productId, userId: req.auth!.userId },
    },
    create: {
      productId: parsed.data.productId,
      userId: req.auth!.userId,
      rating: parsed.data.rating,
      title: parsed.data.title || null,
      body: parsed.data.body,
      isVisible: false,
    },
    update: {
      rating: parsed.data.rating,
      title: parsed.data.title || null,
      body: parsed.data.body,
      isVisible: false,
    },
    select: { id: true, isVisible: true },
  })
  res.status(201).json({ review, message: 'Thank you. Your feedback is awaiting admin review.' })
}))

app.get('/api/admin/products', authenticate, requireAdmin, requireDatabase, asyncRoute(async (_req, res) => {
  const records = await prisma.product.findMany({
    include: productInclude,
    orderBy: { updatedAt: 'desc' },
  })
  res.json({ items: records.map(productDto) })
}))

app.post('/api/admin/products', authenticate, requireAdmin, requireDatabase, asyncRoute(async (req, res) => {
  const parsed = adminProductSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Check the product details and inventory values.', details: parsed.error.flatten() })
    return
  }
  const data = parsed.data
  try {
    const product = await prisma.$transaction(async (tx) => {
      const brand = await findOrCreateBrand(tx, data.brand)
      const category = await findOrCreateCategory(tx, data.category)
      const created = await tx.product.create({
        data: {
          sku: data.sku,
          slug: `${toSlug(data.name)}-${toSlug(data.sku)}`,
          name: data.name,
          description: data.description,
          price: data.price,
          originalPrice: data.originalPrice,
          size: data.size || null,
          genderUsage: data.genderUsage || null,
          status: data.sampleProduct && data.sampleReviewStatus === 'REJECTED' ? ProductStatus.ARCHIVED : data.status,
          specifications: productSpecifications(null, data),
          brandId: brand.id,
          categoryId: category.id,
          inventory: { create: { stock: data.stock, lowStockThreshold: data.lowStockThreshold } },
          ...(data.imageUrl ? {
            images: { create: { url: data.imageUrl, altText: `${data.name} product image` } },
          } : {}),
        },
      })
      if (data.stock > 0) {
        await tx.inventoryAdjustment.create({
          data: {
            productId: created.id,
            actorId: req.auth!.userId,
            change: data.stock,
            reason: data.stockReason,
          },
        })
      }
      await tx.auditLog.create({
        data: {
          actorId: req.auth!.userId,
          action: 'PRODUCT_CREATED',
          entityType: 'Product',
          entityId: created.id,
          metadata: { status: data.status, stock: data.stock },
        },
      })
      return tx.product.findUniqueOrThrow({ where: { id: created.id }, include: productInclude })
    })
    res.status(201).json({ product: productDto(product) })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      res.status(409).json({ error: 'That SKU, brand, or category already exists with conflicting details.' })
      return
    }
    throw error
  }
}))

app.patch('/api/admin/products/:id', authenticate, requireAdmin, requireDatabase, asyncRoute(async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id)
  if (!id.success) {
    res.status(400).json({ error: 'Invalid product ID.' })
    return
  }
  const parsed = adminProductSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Check the product details and inventory values.', details: parsed.error.flatten() })
    return
  }
  const data = parsed.data
  try {
    const product = await prisma.$transaction(async (tx) => {
      const current = await tx.product.findUnique({
        where: { id: id.data },
        include: { inventory: true },
      })
      if (!current) return null
      const brand = await findOrCreateBrand(tx, data.brand)
      const category = await findOrCreateCategory(tx, data.category)
      const updated = await tx.product.update({
        where: { id: current.id },
        data: {
          sku: data.sku,
          name: data.name,
          description: data.description,
          price: data.price,
          originalPrice: data.originalPrice,
          size: data.size || null,
          genderUsage: data.genderUsage || null,
          status: data.sampleProduct && data.sampleReviewStatus === 'REJECTED' ? ProductStatus.ARCHIVED : data.status,
          specifications: productSpecifications(current.specifications, data),
          brandId: brand.id,
          categoryId: category.id,
        },
      })
      await tx.inventory.upsert({
        where: { productId: current.id },
        create: {
          productId: current.id,
          stock: data.stock,
          lowStockThreshold: data.lowStockThreshold,
        },
        update: {
          stock: data.stock,
          lowStockThreshold: data.lowStockThreshold,
        },
      })
      await tx.productImage.deleteMany({ where: { productId: current.id } })
      if (data.imageUrl) {
        await tx.productImage.create({
          data: { productId: current.id, url: data.imageUrl, altText: `${data.name} product image` },
        })
      }
      const stockChange = data.stock - (current.inventory?.stock ?? 0)
      if (stockChange !== 0) {
        await tx.inventoryAdjustment.create({
          data: {
            productId: current.id,
            actorId: req.auth!.userId,
            change: stockChange,
            reason: data.stockReason,
          },
        })
      }
      await tx.auditLog.create({
        data: {
          actorId: req.auth!.userId,
          action: 'PRODUCT_UPDATED',
          entityType: 'Product',
          entityId: updated.id,
          metadata: {
            status: data.sampleProduct && data.sampleReviewStatus === 'REJECTED' ? ProductStatus.ARCHIVED : data.status,
            stock: data.stock,
            stockChange,
            sampleProduct: data.sampleProduct,
            sampleReviewStatus: data.sampleReviewStatus,
          },
        },
      })
      return tx.product.findUniqueOrThrow({ where: { id: updated.id }, include: productInclude })
    })
    if (!product) {
      res.status(404).json({ error: 'Product not found.' })
      return
    }
    res.json({ product: productDto(product) })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      res.status(409).json({ error: 'That SKU, brand, or category already exists with conflicting details.' })
      return
    }
    throw error
  }
}))

app.get('/api/products/:slug', requireDatabase, asyncRoute(async (req, res) => {
  const slug = z.string().trim().min(1).max(120).safeParse(req.params.slug)
  if (!slug.success) {
    res.status(400).json({ error: 'Invalid product slug.' })
    return
  }
  const product = await prisma.product.findFirst({
    where: { slug: slug.data, status: ProductStatus.ACTIVE },
    include: productInclude,
  })
  if (!product) {
    res.status(404).json({ error: 'Product not found.' })
    return
  }
  res.json(productDto(product))
}))

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email().max(254).optional().or(z.literal('')),
  phone: z.string().trim().regex(/^\+?[0-9]{9,15}$/, 'Enter a valid phone number.'),
  password: z.string().min(12).max(128),
  address: z.object({
    city: z.string().trim().min(2).max(80),
    subCity: z.string().trim().max(80).optional(),
    street: z.string().trim().min(2).max(160),
    landmark: z.string().trim().max(160).optional(),
  }),
})

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const parsed = registerSchema.safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Check the registration details.', details: parsed.error.flatten() })
    return
  }
  if (!process.env.DATABASE_URL) {
    res.status(503).json({ error: 'PostgreSQL is not configured.', code: 'DATABASE_NOT_CONFIGURED' })
    return
  }
  const { name, email, phone, password, address } = parsed.data
  const passwordHash = await bcrypt.hash(password, 12)
  try {
    const user = await prisma.$transaction(async (tx) => {
      const customerRole = await tx.role.upsert({
        where: { name: 'CUSTOMER' },
        create: { name: 'CUSTOMER' },
        update: {},
      })
      const created = await tx.user.create({
        data: {
          name,
          email: email || null,
          phone,
          passwordHash,
          roleId: customerRole.id,
          cart: { create: {} },
          wishlist: { create: {} },
          addresses: {
            create: {
              recipient: name,
              phone,
              city: address.city,
              subCity: address.subCity || null,
              street: address.street,
              landmark: address.landmark || null,
              isDefault: true,
            },
          },
        },
        include: { role: true, addresses: { orderBy: { isDefault: 'desc' } } },
      })
      await tx.auditLog.create({
        data: { actorId: created.id, action: 'CUSTOMER_REGISTERED', entityType: 'User', entityId: created.id },
      })
      return created
    })
    setSessionCookie(res, { userId: user.id, role: user.role.name })
    res.status(201).json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role.name,
        addresses: user.addresses.map(({ city, street }) => ({ city, street })),
      },
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      res.status(409).json({ error: 'An account already uses that email or phone number.' })
      return
    }
    throw error
  }
}))

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const parsed = z.object({
    identifier: z.string().trim().min(1).max(254),
    password: z.string().min(1).max(128),
  }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter your email or phone number and password.' })
    return
  }
  if (!process.env.DATABASE_URL) {
    res.status(503).json({ error: 'PostgreSQL is not configured.', code: 'DATABASE_NOT_CONFIGURED' })
    return
  }
  const { identifier, password } = parsed.data
  const user = await prisma.user.findFirst({
    where: { OR: [{ phone: identifier }, { email: identifier.toLowerCase() }] },
    include: { role: true, addresses: { orderBy: { isDefault: 'desc' } } },
  })
  if (!user || !user.isActive || !(await bcrypt.compare(password, user.passwordHash))) {
    res.status(401).json({ error: 'The login details are incorrect.' })
    return
  }
  setSessionCookie(res, { userId: user.id, role: user.role.name })
  res.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role.name,
      addresses: user.addresses.map(({ city, street }) => ({ city, street })),
    },
  })
}))

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('aurel_session', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  })
  res.status(204).end()
})

app.get('/api/auth/me', authenticate, requireDatabase, asyncRoute(async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.auth!.userId },
    include: { role: true, addresses: { orderBy: { isDefault: 'desc' } } },
  })
  if (!user || !user.isActive) {
    res.status(401).json({ error: 'Account is unavailable.' })
    return
  }
  res.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role.name,
      addresses: user.addresses,
    },
  })
}))

const cartInclude = {
  items: {
    orderBy: { createdAt: 'asc' as const },
    include: { product: { include: productInclude } },
  },
} satisfies Prisma.CartInclude

app.get('/api/cart', authenticate, requireDatabase, asyncRoute(async (req, res) => {
  const cart = await prisma.cart.findUnique({
    where: { userId: req.auth!.userId },
    include: cartInclude,
  })
  if (!cart) {
    res.status(404).json({ error: 'Cart not found.' })
    return
  }
  res.json({
    id: cart.id,
    items: cart.items.map((item) => ({
      quantity: item.quantity,
      product: productDto(item.product),
    })),
  })
}))

app.post('/api/cart/items', authenticate, asyncRoute(async (req, res) => {
  const parsed = z.object({
    productId: z.string().uuid(),
    quantity: z.coerce.number().int().min(1).max(50).default(1),
  }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid cart item.', details: parsed.error.flatten() })
    return
  }
  if (!process.env.DATABASE_URL) {
    res.status(503).json({ error: 'PostgreSQL is not configured.', code: 'DATABASE_NOT_CONFIGURED' })
    return
  }
  const userId = req.auth!.userId
  const result = await prisma.$transaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: { id: parsed.data.productId, status: ProductStatus.ACTIVE },
      include: { inventory: true },
    })
    if (!product) return { ok: false as const, error: 'Product not found.', status: 404 }
    const cart = await tx.cart.findUnique({ where: { userId } })
    if (!cart) return { ok: false as const, error: 'Cart not found.', status: 404 }
    const existing = await tx.cartItem.findUnique({
      where: { cartId_productId: { cartId: cart.id, productId: product.id } },
    })
    const requestedQuantity = (existing?.quantity ?? 0) + parsed.data.quantity
    if ((product.inventory?.stock ?? 0) < requestedQuantity) {
      return { ok: false as const, error: 'Requested quantity exceeds available stock.', status: 409 }
    }
    await tx.cartItem.upsert({
      where: { cartId_productId: { cartId: cart.id, productId: product.id } },
      create: { cartId: cart.id, productId: product.id, quantity: parsed.data.quantity },
      update: { quantity: requestedQuantity },
    })
    return { ok: true as const, cartId: cart.id }
  })
  if (!result.ok) {
    res.status(result.status).json({ error: result.error })
    return
  }
  const cart = await prisma.cart.findUnique({ where: { id: result.cartId }, include: cartInclude })
  res.status(200).json({
    id: cart!.id,
    items: cart!.items.map((item) => ({ quantity: item.quantity, product: productDto(item.product) })),
  })
}))

app.patch('/api/cart/items/:productId', authenticate, asyncRoute(async (req, res) => {
  const productId = z.string().uuid().safeParse(req.params.productId)
  if (!productId.success) {
    res.status(400).json({ error: 'Invalid product ID.' })
    return
  }
  const parsed = z.object({ quantity: z.coerce.number().int().min(0).max(50) }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Quantity must be between 0 and 50.' })
    return
  }
  if (!process.env.DATABASE_URL) {
    res.status(503).json({ error: 'PostgreSQL is not configured.', code: 'DATABASE_NOT_CONFIGURED' })
    return
  }
  const cart = await prisma.cart.findUnique({ where: { userId: req.auth!.userId } })
  if (!cart) {
    res.status(404).json({ error: 'Cart not found.' })
    return
  }
  const item = await prisma.cartItem.findUnique({
    where: { cartId_productId: { cartId: cart.id, productId: productId.data } },
    include: { product: { include: productInclude } },
  })
  if (!item) {
    res.status(404).json({ error: 'Cart item not found.' })
    return
  }
  if (parsed.data.quantity > (item.product.inventory?.stock ?? 0)) {
    res.status(409).json({ error: 'Requested quantity exceeds available stock.' })
    return
  }
  if (parsed.data.quantity === 0) {
    await prisma.cartItem.delete({ where: { id: item.id } })
  } else {
    await prisma.cartItem.update({ where: { id: item.id }, data: { quantity: parsed.data.quantity } })
  }
  const updated = await prisma.cart.findUnique({ where: { id: cart.id }, include: cartInclude })
  res.json({
    id: updated!.id,
    items: updated!.items.map((line) => ({ quantity: line.quantity, product: productDto(line.product) })),
  })
}))

app.delete('/api/cart/items/:productId', authenticate, requireDatabase, asyncRoute(async (req, res) => {
  const productId = z.string().uuid().safeParse(req.params.productId)
  if (!productId.success) {
    res.status(400).json({ error: 'Invalid product ID.' })
    return
  }
  const cart = await prisma.cart.findUnique({ where: { userId: req.auth!.userId } })
  if (!cart) {
    res.status(404).json({ error: 'Cart not found.' })
    return
  }
  await prisma.cartItem.deleteMany({ where: { cartId: cart.id, productId: productId.data } })
  res.status(204).end()
}))

app.post('/api/orders', authenticate, requireDatabase, asyncRoute(async (req, res) => {
  const parsed = z.object({
    addressId: z.string().uuid().optional(),
    paymentMethod: z.nativeEnum(PaymentMethod),
  }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Select a valid payment method and delivery address.' })
    return
  }
  if (!isManualPaymentMethod(parsed.data.paymentMethod)) {
    res.status(400).json({ error: 'That payment method is not supported for manual transfer.' })
    return
  }
  const settings = await getStoreSettings()
  const paymentDetails = getManualPaymentDetails(parsed.data.paymentMethod, settings)
  if (!paymentDetails) {
    res.status(503).json({
      error: 'Recipient details for this manual payment method are not configured.',
      code: 'MANUAL_PAYMENT_NOT_CONFIGURED',
    })
    return
  }
  if (!(await hasActiveAdministrator())) {
    res.status(503).json({ error: 'An active administrator is required to verify transfers.', code: 'PAYMENT_ADMIN_UNAVAILABLE' })
    return
  }

  const userId = req.auth!.userId
  const orderNumber = `AUR-${Date.now()}-${randomBytes(3).toString('hex').toUpperCase()}`
  try {
    const order = await prisma.$transaction(async (tx) => {
      const addresses = await tx.address.findMany({
        where: { userId },
        orderBy: { isDefault: 'desc' },
      })
      const address = parsed.data.addressId
        ? addresses.find((item) => item.id === parsed.data.addressId)
        : addresses[0]
      if (!address) throw new OrderFlowError(400, 'Add a delivery address before placing an order.')

      const cart = await tx.cart.findUnique({
        where: { userId },
        include: {
          items: {
            include: { product: { include: productInclude } },
            orderBy: { createdAt: 'asc' },
          },
        },
      })
      if (!cart || cart.items.length === 0) throw new OrderFlowError(400, 'Your cart is empty.')
      for (const item of cart.items) {
        if (item.product.status !== ProductStatus.ACTIVE) {
          throw new OrderFlowError(409, `${item.product.name} is no longer available.`)
        }
        if ((item.product.inventory?.stock ?? 0) < item.quantity) {
          throw new OrderFlowError(409, `Stock changed for ${item.product.name}. Update your cart and try again.`)
        }
      }

      const subtotal = cart.items.reduce(
        (sum, item) => sum.plus(item.product.price.mul(item.quantity)),
        new Prisma.Decimal(0),
      )
      const created = await tx.order.create({
        data: {
          orderNumber,
          userId,
          subtotal,
          discount: 0,
          deliveryFee: 0,
          total: subtotal,
          addressSnapshot: {
            recipient: address.recipient,
            phone: address.phone,
            city: address.city,
            subCity: address.subCity,
            street: address.street,
            landmark: address.landmark,
            country: address.country,
          },
          items: {
            create: cart.items.map((item) => ({
              productId: item.product.id,
              productName: item.product.name,
              brandName: item.product.brand.name,
              sku: item.product.sku,
              quantity: item.quantity,
              unitPrice: item.product.price,
            })),
          },
          payment: {
            create: {
              method: paymentDetails.method,
              status: PaymentStatus.PENDING,
              amount: subtotal,
              transactions: {
                create: {
                  provider: paymentDetails.provider,
                  reference: orderNumber,
                  status: PaymentStatus.PENDING,
                  amount: subtotal,
                },
              },
            },
          },
        },
        include: orderInclude,
      })

      for (const item of cart.items) {
        const reserved = await tx.inventory.updateMany({
          where: { productId: item.product.id, stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } },
        })
        if (reserved.count !== 1) {
          throw new OrderFlowError(409, `Stock changed for ${item.product.name}. Update your cart and try again.`)
        }
        await tx.inventoryAdjustment.create({
          data: {
            productId: item.product.id,
            actorId: userId,
            change: -item.quantity,
            reason: `Reserved for pending order ${orderNumber}`,
          },
        })
      }
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } })
      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: 'MANUAL_TRANSFER_ORDER_CREATED',
          entityType: 'Order',
          entityId: created.id,
          metadata: { orderNumber, status: OrderStatus.PENDING, method: paymentDetails.method },
        },
      })
      return created
    })

    res.status(201).json({
      order: orderDto(order),
      paymentInstructions: {
        method: paymentDetails.method,
        accountName: paymentDetails.accountName,
        recipient: paymentDetails.recipient,
        recipientLabel: paymentDetails.recipientLabel,
        message: 'Wait for AUREL to confirm any delivery fee and your final amount before transferring. Your order remains pending until an administrator verifies the transfer with the payment provider.',
      },
    })
  } catch (error) {
    if (error instanceof OrderFlowError) {
      res.status(error.status).json({ error: error.message })
      return
    }
    throw error
  }
}))

app.get('/api/orders', authenticate, requireDatabase, asyncRoute(async (req, res) => {
  const settings = await getStoreSettings()
  const orders = await prisma.order.findMany({
    where: { userId: req.auth!.userId },
    include: orderInclude,
    orderBy: { createdAt: 'desc' },
    take: 50,
  })
  res.json({
    items: orders.map((order) => ({
      ...orderDto(order),
      paymentInstructions: order.status === OrderStatus.PENDING && order.payment && isManualPaymentMethod(order.payment.method)
        ? (() => {
            const details = getManualPaymentDetails(order.payment!.method, settings)
            return details
              ? {
                  method: details.method,
                  accountName: details.accountName,
                  recipient: details.recipient,
                  recipientLabel: details.recipientLabel,
                  message: 'Wait for AUREL to confirm any delivery fee and your final amount before transferring.',
                }
              : null
          })()
        : null,
    })),
  })
}))

app.get('/api/admin/orders', authenticate, requireAdmin, requireDatabase, asyncRoute(async (_req, res) => {
  const orders = await prisma.order.findMany({
    include: {
      ...orderInclude,
      user: { select: { name: true, phone: true } },
      payment: {
        select: {
          method: true,
          status: true,
          transactionReference: true,
          verifiedAt: true,
          amount: true,
        },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })
  res.json({
    items: orders.map((order) => ({
      ...orderDto(order),
      customer: order.user,
      address: order.addressSnapshot,
      paymentAmount: order.payment?.amount.toString() ?? null,
    })),
  })
}))

app.patch('/api/admin/orders/:id/delivery-fee', authenticate, requireAdmin, requireDatabase, asyncRoute(async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id)
  const parsed = z.object({
    deliveryFee: z.coerce.number().nonnegative().max(100_000_000),
  }).safeParse(req.body)
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: 'Enter a valid order and delivery fee.' })
    return
  }
  try {
    const order = await prisma.$transaction(async (tx) => {
      const current = await tx.order.findUnique({
        where: { id: id.data },
        include: { payment: true },
      })
      if (!current) throw new OrderFlowError(404, 'Order not found.')
      if (current.status !== OrderStatus.PENDING || current.payment?.status !== PaymentStatus.PENDING) {
        throw new OrderFlowError(409, 'Delivery fees can only be updated on pending orders.')
      }
      const deliveryFee = new Prisma.Decimal(parsed.data.deliveryFee)
      const total = current.subtotal.minus(current.discount).plus(deliveryFee)
      const updated = await tx.order.update({
        where: { id: current.id },
        data: {
          deliveryFee,
          total,
          payment: { update: { amount: total } },
        },
        include: orderInclude,
      })
      await tx.auditLog.create({
        data: {
          actorId: req.auth!.userId,
          action: 'ORDER_DELIVERY_FEE_UPDATED',
          entityType: 'Order',
          entityId: updated.id,
          metadata: { deliveryFee: deliveryFee.toString(), total: total.toString() },
        },
      })
      return updated
    })
    res.json({ order: orderDto(order) })
  } catch (error) {
    if (error instanceof OrderFlowError) {
      res.status(error.status).json({ error: error.message })
      return
    }
    throw error
  }
}))

app.post('/api/admin/orders/:id/verify-payment', authenticate, requireAdmin, requireDatabase, asyncRoute(async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id)
  const parsed = z.object({
    transactionReference: z.string().trim().min(4).max(100),
    amountReceived: z.coerce.number().positive().max(100_000_000),
  }).safeParse(req.body)
  if (!id.success || !parsed.success) {
    res.status(400).json({ error: 'Enter a valid order, bank transaction reference, and received amount.' })
    return
  }
  try {
    const order = await prisma.$transaction(async (tx) => {
      const current = await tx.order.findUnique({
        where: { id: id.data },
        include: { payment: true },
      })
      if (!current) throw new OrderFlowError(404, 'Order not found.')
      if (
        current.status !== OrderStatus.PENDING ||
        current.payment?.status !== PaymentStatus.PENDING ||
        !current.payment ||
        !isManualPaymentMethod(current.payment.method)
      ) {
        throw new OrderFlowError(409, 'Only pending manual transfers can be verified.')
      }
      if (!current.payment.amount.equals(parsed.data.amountReceived)) {
        throw new OrderFlowError(409, 'The amount received does not match the confirmed order total.')
      }
      const verifiedAt = new Date()
      const payment = await tx.payment.update({
        where: { orderId: current.id },
        data: {
          status: PaymentStatus.VERIFIED,
          transactionReference: parsed.data.transactionReference,
          verifiedAt,
        },
      })
      const updated = await tx.order.update({
        where: { id: current.id },
        data: { status: OrderStatus.PAID },
        include: orderInclude,
      })
      await tx.paymentTransaction.create({
        data: {
          paymentId: payment.id,
          provider: manualPaymentProvider(current.payment.method),
          reference: parsed.data.transactionReference,
          status: PaymentStatus.VERIFIED,
          amount: payment.amount,
          payload: { verifiedByAdminId: req.auth!.userId },
        },
      })
      await tx.auditLog.create({
        data: {
          actorId: req.auth!.userId,
          action: 'MANUAL_TRANSFER_VERIFIED',
          entityType: 'Order',
          entityId: updated.id,
          metadata: {
            transactionReference: parsed.data.transactionReference,
            amountReceived: payment.amount.toString(),
          },
        },
      })
      return updated
    })
    res.json({ order: orderDto(order) })
  } catch (error) {
    if (error instanceof OrderFlowError) {
      res.status(error.status).json({ error: error.message })
      return
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      res.status(409).json({ error: 'That bank transaction reference has already been recorded.' })
      return
    }
    throw error
  }
}))

app.post('/api/admin/orders/:id/cancel', authenticate, requireAdmin, requireDatabase, asyncRoute(async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.id)
  if (!id.success) {
    res.status(400).json({ error: 'Invalid order ID.' })
    return
  }
  try {
    const order = await prisma.$transaction(async (tx) => {
      const current = await tx.order.findUnique({
        where: { id: id.data },
        include: { payment: true, items: true },
      })
      if (!current) throw new OrderFlowError(404, 'Order not found.')
      if (current.status !== OrderStatus.PENDING || current.payment?.status !== PaymentStatus.PENDING) {
        throw new OrderFlowError(409, 'Only pending orders can be cancelled.')
      }
      if (!current.payment || !isManualPaymentMethod(current.payment.method)) {
        throw new OrderFlowError(409, 'Only pending manual transfer orders can be cancelled.')
      }
      for (const item of current.items) {
        if (!item.productId) continue
        await tx.inventory.update({
          where: { productId: item.productId },
          data: { stock: { increment: item.quantity } },
        })
        await tx.inventoryAdjustment.create({
          data: {
            productId: item.productId,
            actorId: req.auth!.userId,
            change: item.quantity,
            reason: `Released from cancelled order ${current.orderNumber}`,
          },
        })
      }
      const payment = await tx.payment.update({
        where: { orderId: current.id },
        data: { status: PaymentStatus.FAILED },
      })
      const updated = await tx.order.update({
        where: { id: current.id },
        data: { status: OrderStatus.CANCELLED },
        include: orderInclude,
      })
      await tx.paymentTransaction.create({
        data: {
          paymentId: payment.id,
          provider: manualPaymentProvider(current.payment.method),
          reference: current.orderNumber,
          status: PaymentStatus.FAILED,
          amount: payment.amount,
        },
      })
      await tx.auditLog.create({
        data: {
          actorId: req.auth!.userId,
          action: 'PENDING_ORDER_CANCELLED',
          entityType: 'Order',
          entityId: updated.id,
        },
      })
      return updated
    })
    res.json({ order: orderDto(order) })
  } catch (error) {
    if (error instanceof OrderFlowError) {
      res.status(error.status).json({ error: error.message })
      return
    }
    throw error
  }
}))

app.post('/api/assistant/message', optionalAuthenticate, requireDatabase, asyncRoute(async (req, res) => {
  const parsed = z.object({
    message: z.string().trim().min(1).max(500),
    language: z.enum(['en', 'am']).default('en'),
  }).safeParse(req.body)
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a message to search the catalog.' })
    return
  }
  const { message, language } = parsed.data
  const [settings, catalog, orders, hasAdmin] = await Promise.all([
    getStoreSettings(),
    prisma.product.findMany({
      where: { status: ProductStatus.ACTIVE },
      include: productInclude,
      orderBy: { dateAdded: 'desc' },
      take: 100,
    }),
    req.auth
      ? prisma.order.findMany({
          where: { userId: req.auth.userId },
          select: {
            orderNumber: true,
            status: true,
            payment: { select: { status: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 5,
        })
      : Promise.resolve([]),
    hasActiveAdministrator(),
  ])
  const catalogDtos = catalog.map(productDto)
  const paymentMethods = hasAdmin
    ? [
        getManualPaymentDetails(PaymentMethod.TELEBIRR, settings) ? 'Telebirr' : null,
        getManualPaymentDetails(PaymentMethod.CBE_BIRR, settings) ? 'CBE Birr' : null,
        getManualPaymentDetails(PaymentMethod.BANK_TRANSFER, settings) ? 'CBE bank transfer' : null,
      ].filter((method): method is string => method !== null)
    : []
  const reply = buildAssistantReply(message, language, {
    storeName: settings.storeName,
    supportEmail: settings.supportEmail,
    supportPhone: settings.supportPhone,
    paymentMethods,
    authenticated: Boolean(req.auth),
    orders: orders.map((order) => ({
      orderNumber: order.orderNumber,
      status: order.status,
      paymentStatus: order.payment?.status ?? null,
    })),
    products: catalogDtos.map((product, index) => {
      const source = catalog[index]
      const notes = source && isJsonRecord(source.specifications) && Array.isArray(source.specifications.notes)
        ? source.specifications.notes.filter((note): note is string => typeof note === 'string')
        : []
      return {
        id: product.id,
        name: product.name,
        brand: product.brand,
        category: product.category,
        description: product.description,
        notes,
        genderUsage: product.genderUsage,
        size: product.size,
        price: product.price,
        stock: product.stock,
        sampleProduct: product.sampleProduct,
        samplePrice: product.samplePrice,
      }
    }),
  })
  const productsById = new Map(catalogDtos.map((product) => [product.id, product]))
  const productsFound = reply.productIds
    .map((id) => productsById.get(id))
    .filter((product) => product !== undefined)

  const authenticatedUserId = req.auth?.userId
  const conversation = await prisma.aIConversation.create({
    data: {
      userId: authenticatedUserId,
      messages: {
        create: [
          { role: 'user', content: message },
          { role: 'assistant', content: reply.answer },
        ],
      },
    },
  })
  res.json({
    conversationId: conversation.id,
    answer: reply.answer,
    products: productsFound,
  })
}))

app.get('/api/payments/methods', asyncRoute(async (_req, res) => {
  if (!process.env.DATABASE_URL) {
    res.json([
      { id: PaymentMethod.TELEBIRR, name: 'Telebirr · manual admin verification', enabled: false },
      { id: PaymentMethod.CBE_BIRR, name: 'CBE Birr · manual admin verification', enabled: false },
      { id: PaymentMethod.BANK_TRANSFER, name: 'CBE bank transfer · manual admin verification', enabled: false },
    ])
    return
  }
  try {
    const settings = await prisma.storeSettings.findUnique({ where: { id: 'singleton' } })
    const telebirr = getManualPaymentDetails(PaymentMethod.TELEBIRR, settings)
    const cbeBirr = getManualPaymentDetails(PaymentMethod.CBE_BIRR, settings)
    const cbeBank = getManualPaymentDetails(PaymentMethod.BANK_TRANSFER, settings)
    const anyManualRecipientConfigured = Boolean(telebirr || cbeBirr || cbeBank)
    const canManuallyVerify = anyManualRecipientConfigured &&
      Boolean(process.env.DATABASE_URL) &&
      await hasActiveAdministrator()
    res.json([
      {
        id: PaymentMethod.TELEBIRR,
        name: 'Telebirr · manual admin verification',
        enabled: canManuallyVerify && Boolean(telebirr),
      },
      {
        id: PaymentMethod.CBE_BIRR,
        name: 'CBE Birr · manual admin verification',
        enabled: canManuallyVerify && Boolean(cbeBirr),
      },
      {
        id: PaymentMethod.BANK_TRANSFER,
        name: 'CBE bank transfer · manual admin verification',
        enabled: canManuallyVerify && Boolean(cbeBank),
      },
    ])
  } catch (error) {
    if (isStoreSettingsMigrationMissing(error)) {
      res.status(503).json({
        error: 'Store settings migration is required before payment methods can be managed.',
        code: 'DATABASE_MIGRATION_REQUIRED',
      })
      return
    }
    if (isDatabaseUnavailable(error)) {
      res.status(503).json({
        error: 'Payment options are unavailable while the database cannot confirm an active administrator.',
        code: 'PAYMENT_ADMIN_CHECK_UNAVAILABLE',
      })
      return
    }
    throw error
  }
}))

app.post('/api/payments/:provider/initialize', authenticate, (_req, res) => {
  res.status(503).json({
    error: 'Payment provider is not configured.',
    code: 'PAYMENT_PROVIDER_NOT_CONFIGURED',
  })
})

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' })
})

if (process.env.NODE_ENV === 'production') {
  const frontendDirectory = resolve('frontend/dist')
  app.use(express.static(frontendDirectory))
  app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => {
    res.sendFile(resolve(frontendDirectory, 'index.html'))
  })
}

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (res.headersSent) return
  console.error('API request failed:', error)
  if (_req.path === '/api/admin/uploads' && error instanceof Error && 'status' in error && error.status === 413) {
    res.status(413).json({ error: 'Image files must be 5 MB or smaller.' })
    return
  }
  if (isStoreSettingsMigrationMissing(error)) {
    res.status(503).json({
      error: 'The store settings migration has not been applied.',
      code: 'DATABASE_MIGRATION_REQUIRED',
    })
    return
  }
  res.status(500).json({ error: 'The request could not be completed.' })
}
app.use(errorHandler)

export { app }
