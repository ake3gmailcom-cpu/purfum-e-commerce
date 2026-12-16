import 'dotenv/config'
import { createHash } from 'node:crypto'
import { ProductStatus, Prisma, PrismaClient } from '@prisma/client'
import { prisma } from '../backend/db.js'

type SampleProduct = {
  sku: string
  name: string
  brand: string
  category: string
  description: string
  price: number
  size: string
  genderUsage: string
  sourceName: string
  sourceUrl: string
  imageUrl?: string
}

const products: SampleProduct[] = [
  {
    sku: 'SAMPLE-DIOR-SAUVAGE-EDP-100',
    name: 'Sauvage Eau de Parfum',
    brand: 'Dior',
    category: "Men's perfume",
    description: 'A fresh, spicy fragrance with bergamot, warm woods, and vanilla notes.',
    price: 42000,
    size: '100 ml · verify exact size before approval',
    genderUsage: 'Men',
    sourceName: 'Dior official product page',
    sourceUrl: 'https://www.dior.com/en_us/beauty/products/sauvage-eau-de-parfum-Y0785220.html',
  },
  {
    sku: 'SAMPLE-CHANEL-BLEU-EDP-100',
    name: 'Bleu de Chanel Eau de Parfum',
    brand: 'Chanel',
    category: "Men's perfume",
    description: 'A woody, aromatic fragrance with a fresh citrus opening.',
    price: 63000,
    size: '100 ml',
    genderUsage: 'Men',
    sourceName: 'Chanel official product page',
    sourceUrl: 'https://www.chanel.com/us/fragrance/p/107460/bleu-de-chanel-eau-de-parfum-spray/',
    imageUrl: '/products/sample-bleu-de-chanel.png',
  },
  {
    sku: 'SAMPLE-VERSACE-EROS-EDT-100',
    name: 'Eros Eau de Toilette',
    brand: 'Versace',
    category: "Men's perfume",
    description: 'A vibrant aromatic fragrance with mint, citrus, and warm tonka notes.',
    price: 29000,
    size: '100 ml · verify exact size before approval',
    genderUsage: 'Men',
    sourceName: 'Versace official product page',
    sourceUrl: 'https://www.versace.com/us/en/men/accessories/fragrances/eros/eros-eau-de-toilette-100-ml/R741008-R100MLS_RNUL.html',
  },
  {
    sku: 'SAMPLE-GUCCI-GUILTY-PH-EDT-90',
    name: 'Gucci Guilty Pour Homme Eau de Toilette',
    brand: 'Gucci',
    category: "Men's perfume",
    description: 'A modern aromatic men’s fragrance with citrus and woody character.',
    price: 39000,
    size: '90 ml · verify exact size before approval',
    genderUsage: 'Men',
    sourceName: 'Gucci official fragrance collection',
    sourceUrl: 'https://www.gucci.com/us/en/st/c/beauty-fragrances',
  },
  {
    sku: 'SAMPLE-YSL-Y-EDP-100',
    name: 'Y Eau de Parfum',
    brand: 'Yves Saint Laurent',
    category: "Men's perfume",
    description: 'A fresh aromatic fragrance with a crisp opening and warm woody base.',
    price: 37000,
    size: '100 ml',
    genderUsage: 'Men',
    sourceName: 'YSL Beauty official product page',
    sourceUrl: 'https://www.yslbeautyus.com/fragrance/mens-fragrance/y/y-eau-de-parfum/WW-51062YSL.html',
    imageUrl: '/products/sample-ysl-y.png',
  },
  {
    sku: 'SAMPLE-RABANNE-1M-EDT-100',
    name: '1 Million Eau de Toilette',
    brand: 'Rabanne',
    category: "Men's perfume",
    description: 'A bold, warm fragrance with citrus, spice, and amber accords.',
    price: 35000,
    size: '100 ml · verify exact size before approval',
    genderUsage: 'Men',
    sourceName: 'Rabanne official fragrance collection',
    sourceUrl: 'https://www.rabanne.com/us/en_US/fragrance',
  },
  {
    sku: 'SAMPLE-BOSS-BOTTLED-EDT-100',
    name: 'BOSS Bottled Eau de Toilette',
    brand: 'Hugo Boss',
    category: "Men's perfume",
    description: 'A warm, spicy woody fragrance with fresh fruit and aromatic notes.',
    price: 27000,
    size: '100 ml · verify exact size before approval',
    genderUsage: 'Men',
    sourceName: 'BOSS official product page',
    sourceUrl: 'https://www.hugoboss.com/us/boss-bottled-eau-de-toilette-100ml/3616301623345.html',
  },
  {
    sku: 'SAMPLE-ARMANI-ACQUA-DI-GIO-EDT-100',
    name: 'Acqua di Giò Eau de Toilette',
    brand: 'Giorgio Armani',
    category: "Men's perfume",
    description: 'A fresh aquatic fragrance with citrus, marine, and woody accords.',
    price: 32000,
    size: '100 ml · verify exact size before approval',
    genderUsage: 'Men',
    sourceName: 'Giorgio Armani Beauty fragrance collection',
    sourceUrl: 'https://www.giorgioarmanibeauty-usa.com/fragrances/mens-fragrances/',
  },
  {
    sku: 'SAMPLE-CK-ONE-EDT-100',
    name: 'CK One Eau de Toilette',
    brand: 'Calvin Klein',
    category: 'Unisex perfume',
    description: 'A fresh unisex citrus fragrance with green and soft musky notes.',
    price: 17000,
    size: '100 ml · verify exact size before approval',
    genderUsage: 'Unisex',
    sourceName: 'Calvin Klein official fragrance collection',
    sourceUrl: 'https://www.calvinklein.us/en/fragrance',
  },
  {
    sku: 'SAMPLE-LATTAFA-ASAD-EDP-100',
    name: 'Asad Eau de Parfum',
    brand: 'Lattafa',
    category: "Men's perfume",
    description: 'A warm spicy and woody fragrance with a rich amber character.',
    price: 13500,
    size: '100 ml',
    genderUsage: 'Men',
    sourceName: 'Lattafa official product page',
    sourceUrl: 'https://lattafa.com/product/asad/',
  },
  {
    sku: 'SAMPLE-AFNAN-9PM-EDP-100',
    name: '9PM Eau de Parfum',
    brand: 'Afnan',
    category: "Men's perfume",
    description: 'A sweet, warm aromatic fragrance with fruity and vanilla-like accords.',
    price: 14500,
    size: '100 ml · verify exact variant before approval',
    genderUsage: 'Men',
    sourceName: 'Afnan official product page',
    sourceUrl: 'https://afnan.com/products/9pm',
  },
  {
    sku: 'SAMPLE-ARMAF-CDNIM-EDT-100',
    name: 'Club de Nuit Intense Man',
    brand: 'Armaf',
    category: "Men's perfume",
    description: 'A bold citrus and woody fragrance with a smoky dry-down.',
    price: 13370,
    size: '100 ml · source title also lists 150 ml; verify variant',
    genderUsage: 'Men',
    sourceName: 'User-provided Aroma Perfume Ethiopia listing; direct URL not supplied',
    sourceUrl: '',
    imageUrl: '/products/sample-armaf-club-de-nuit.png',
  },
  {
    sku: 'SAMPLE-RASASI-HAWAS-100',
    name: 'Hawas for Him',
    brand: 'Rasasi',
    category: "Men's perfume",
    description: 'A fresh, invigorating men’s fragrance.',
    price: 18272,
    size: '100 ml',
    genderUsage: 'Men',
    sourceName: 'User-provided Addis Lifestyle listing; direct URL not supplied',
    sourceUrl: '',
    imageUrl: '/products/sample-rasasi-hawas.png',
  },
  {
    sku: 'SAMPLE-YSL-LIBRE-EDP-100',
    name: 'Libre Eau de Parfum',
    brand: 'Yves Saint Laurent',
    category: "Women's perfume",
    description: 'A floral amber fragrance.',
    price: 37000,
    size: '100 ml',
    genderUsage: 'Women',
    sourceName: 'User-provided Tinsae listing; direct URL not supplied',
    sourceUrl: '',
    imageUrl: '/products/sample-ysl-libre.png',
  },
  {
    sku: 'SAMPLE-CHANEL-COCO-MADEMOISELLE-EDP-100',
    name: 'Coco Mademoiselle Eau de Parfum',
    brand: 'Chanel',
    category: "Women's perfume",
    description: 'An elegant women’s fragrance.',
    price: 49000,
    size: '100 ml',
    genderUsage: 'Women',
    sourceName: 'User-provided Tinsae listing; direct URL not supplied',
    sourceUrl: '',
    imageUrl: '/products/sample-coco-mademoiselle.png',
  },
  {
    sku: 'SAMPLE-PRADA-PARADOXE-EDP-90',
    name: 'Paradoxe Eau de Parfum',
    brand: 'Prada',
    category: "Women's perfume",
    description: 'A floral, sweet women’s fragrance.',
    price: 30000,
    size: '90 ml',
    genderUsage: 'Women',
    sourceName: 'User-provided Allure Essence listing; direct URL not supplied',
    sourceUrl: '',
    imageUrl: '/products/sample-prada-paradoxe.png',
  },
  {
    sku: 'SAMPLE-LATTAFA-ASAD-ELIXIR-100',
    name: 'Asad Elixir Eau de Parfum',
    brand: 'Lattafa',
    category: "Men's perfume",
    description: 'A warm amber, spicy, and woody fragrance.',
    price: 19250,
    size: '100 ml',
    genderUsage: 'Men',
    sourceName: 'User-provided Aroma Perfume Ethiopia listing; direct URL not supplied',
    sourceUrl: '',
    imageUrl: '/products/sample-lattafa-asad-elixir.png',
  },
  {
    sku: 'SAMPLE-AFNAN-9PM-ELIXIR-100',
    name: '9PM Elixir',
    brand: 'Afnan',
    category: "Men's perfume",
    description: 'A men’s fragrance from the 9PM collection.',
    price: 12500,
    size: '100 ml · verify exact variant',
    genderUsage: 'Men',
    sourceName: 'User-provided Aroma Perfume Ethiopia listing; exact variant to verify',
    sourceUrl: '',
    imageUrl: '/products/sample-afnan-9pm-elixir.png',
  },
  {
    sku: 'SAMPLE-LATTAFA-YARA-EDP-100',
    name: 'Yara Eau de Parfum',
    brand: 'Lattafa',
    category: "Women's perfume",
    description: 'A sweet, fruity, floral women’s fragrance.',
    price: 12980,
    size: '100 ml',
    genderUsage: 'Women',
    sourceName: 'User-provided Aroma Perfume Ethiopia listing; direct URL not supplied',
    sourceUrl: '',
    imageUrl: '/products/sample-lattafa-yara.png',
  },
]

function slug(value: string) {
  const base = value.normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'item'
  const suffix = createHash('sha256').update(value.trim().toLowerCase()).digest('hex').slice(0, 8)
  return `${base}-${suffix}`
}

async function findOrCreateBrand(tx: PrismaClient, name: string) {
  const existing = await tx.brand.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } })
  if (existing) return existing
  const brandSlug = slug(name)
  return tx.brand.upsert({
    where: { slug: brandSlug },
    create: { name, slug: brandSlug },
    update: {},
  })
}

async function findOrCreateCategory(tx: PrismaClient, name: string) {
  const existing = await tx.productCategory.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } })
  if (existing) return existing
  const categorySlug = slug(name)
  return tx.productCategory.upsert({
    where: { slug: categorySlug },
    create: { name, slug: categorySlug },
    update: {},
  })
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not configured.')
  let inserted = 0
  let skipped = 0
  let imagesAdded = 0
  for (const item of products) {
    const brand = await findOrCreateBrand(prisma, item.brand)
    const duplicate = await prisma.product.findFirst({
      where: {
        OR: [
          { sku: item.sku },
          { brandId: brand.id, name: { equals: item.name, mode: 'insensitive' } },
        ],
      },
      include: { images: { select: { id: true }, take: 1 } },
    })
    if (duplicate) {
      if (item.imageUrl && duplicate.images.length === 0) {
        await prisma.productImage.create({
          data: {
            productId: duplicate.id,
            url: item.imageUrl,
            altText: `${item.name} sample product image`,
          },
        })
        imagesAdded += 1
      }
      if (item.imageUrl && duplicate.specifications && typeof duplicate.specifications === 'object' &&
          !Array.isArray(duplicate.specifications)) {
        await prisma.product.update({
          where: { id: duplicate.id },
          data: {
            specifications: {
              ...duplicate.specifications,
              imagePending: false,
            },
          },
        })
      }
      skipped += 1
      continue
    }

    const category = await findOrCreateCategory(prisma, item.category)
    await prisma.product.create({
      data: {
        sku: item.sku,
        slug: slug(`${item.name}-${item.sku}`),
        name: item.name,
        brandId: brand.id,
        categoryId: category.id,
        description: item.description,
        price: new Prisma.Decimal(item.price),
        size: item.size,
        genderUsage: item.genderUsage,
        status: ProductStatus.ACTIVE,
        specifications: {
          sampleProduct: true,
          samplePrice: true,
          sampleReviewStatus: 'PENDING',
          priceLabel: 'Illustrative sample price in ETB; not a verified supplier quote.',
          sourceName: item.sourceName,
          sourceUrl: item.sourceUrl || null,
          imagePending: !item.imageUrl,
        },
        inventory: { create: { stock: 0, lowStockThreshold: 5 } },
        ...(item.imageUrl ? {
          images: { create: { url: item.imageUrl, altText: `${item.name} sample product image` } },
        } : {}),
      },
    })
    inserted += 1
  }
  console.log(`Sample perfume import complete. Inserted: ${inserted}; skipped duplicates: ${skipped}; images added: ${imagesAdded}.`)
}

main()
  .catch((error: unknown) => {
    console.error('Sample perfume import failed:', error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
