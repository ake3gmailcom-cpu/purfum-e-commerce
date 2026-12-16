export type AssistantLanguage = 'en' | 'am'

export type AssistantProductFact = {
  id: string
  name: string
  brand: string
  category: string
  description: string
  notes: string[]
  genderUsage: string | null
  size: string | null
  price: string
  stock: number
  sampleProduct: boolean
  samplePrice: boolean
}

export type AssistantOrderFact = {
  orderNumber: string
  status: string
  paymentStatus: string | null
}

export type AssistantContext = {
  storeName: string
  supportEmail: string | null
  supportPhone: string | null
  paymentMethods: string[]
  authenticated: boolean
  orders: AssistantOrderFact[]
  products: AssistantProductFact[]
}

export type AssistantReply = {
  answer: string
  productIds: string[]
}

const stopWords = new Set([
  'a', 'about', 'and', 'are', 'can', 'do', 'for', 'find', 'give', 'hello', 'help',
  'how', 'i', 'in', 'is', 'it', 'me', 'my', 'of', 'please', 'show', 'tell', 'the',
  'there', 'to', 'what', 'which', 'with', 'you', 'your', 'price', 'cost', 'much',
  'have', 'any', 'available', 'stock', 'product', 'products', 'perfume', 'fragrance',
  'cheap', 'cheapest', 'affordable', 'budget', 'lowest', 'recommend', 'suggest',
  'browse', 'catalog', 'collection', 'only', 'under', 'below', 'less', 'than',
  'etb', 'birr', 'ብር',
  'ሰላም', 'እባክዎ', 'እባክህ', 'እባክሽ', 'እንዴት', 'ነው', 'ናቸው', 'እችላለሁ',
  'ይችላሉ', 'አለ', 'አሉ', 'ምን', 'ስንት', 'የ', 'እና', 'ለ', 'ከ', 'በ',
  'ዋጋ', 'ይገኛል', 'ምርት', 'ምርቶች', 'ሽቶ', 'ሽቶዎች',
])

function normalizedTerms(message: string) {
  const translated: string[] = []
  if (/ወንዶች|ወንድ/.test(message)) translated.push('men')
  if (/ሴቶች|ሴት/.test(message)) translated.push('women')
  if (/ሽቶ/.test(message)) translated.push('perfume')
  if (/ቆዳ/.test(message)) translated.push('skincare')
  if (/መዋቢያ/.test(message)) translated.push('makeup')
  const terms = message.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u)
    .filter((term) => term.length > 2 && !/^\d+$/.test(term) && !stopWords.has(term))
  if (/\by\b/i.test(message)) terms.push('y')
  return [...new Set([...terms, ...translated])]
}

function isMatch(message: string, patterns: RegExp[]) {
  return patterns.some((pattern) => pattern.test(message))
}

function formatPrice(price: string, language: AssistantLanguage) {
  const value = Number(price)
  if (!Number.isFinite(value)) return `${price} ETB`
  return `${new Intl.NumberFormat(language === 'am' ? 'am-ET' : 'en-ET', {
    maximumFractionDigits: 0,
  }).format(value)} ETB`
}

function productScore(product: AssistantProductFact, terms: string[]) {
  const name = product.name.toLocaleLowerCase()
  const brand = product.brand.toLocaleLowerCase()
  const category = `${product.category} ${product.genderUsage ?? ''}`.toLocaleLowerCase()
  const description = `${product.description} ${product.notes.join(' ')}`.toLocaleLowerCase()
  return terms.reduce((score, term) => {
    if (name.includes(term)) return score + 8
    if (brand.includes(term)) return score + 7
    if (term === 'men' && /\b(men|male|him)\b/.test(category)) return score + 4
    if (term === 'women' && /\b(women|female|her)\b/.test(category)) return score + 4
    if (term === 'skincare' && /skin/.test(category)) return score + 4
    if (term === 'makeup' && /makeup|make-up/.test(category)) return score + 4
    if (category.includes(term)) return score + 4
    if (description.includes(term)) return score + 1
    return score
  }, 0)
}

function matchingProducts(message: string, context: AssistantContext) {
  const terms = normalizedTerms(message)
  const matches = context.products
    .map((product) => ({ product, score: productScore(product, terms) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
  const budgetMatch = message.match(/(?:under|below|less than|ከ)\s*([\d,]+)/i)
  const budget = budgetMatch ? Number(budgetMatch[1].replace(/,/g, '')) : null
  const affordable = isMatch(message, [/affordable|cheap|budget|lowest|cheapest|ተመጣጣኝ|ዝቅ/i])
  const inStockOnly = isMatch(message, [/which.*(?:in stock|available)|show.*(?:in stock|available)|ክምችት.*(?:አለ|ያለ)/i])
  const filtered = matches.filter(({ product }) =>
    (budget === null || Number(product.price) <= budget) &&
    (!inStockOnly || terms.length > 0 || product.stock > 0),
  )
  if (affordable || budget !== null) {
    filtered.sort((a, b) => Number(a.product.price) - Number(b.product.price))
  }
  if (filtered.length) return filtered.slice(0, 5).map(({ product }) => product)
  if (!terms.length && (affordable || budget !== null || inStockOnly || /recommend|suggest|browse|catalog|collection|products?|what do you sell|ምክር|አሳየኝ|ካታሎግ|ምርቶች/i.test(message))) {
    return [...context.products]
      .filter((product) => !inStockOnly || product.stock > 0)
      .filter((product) => budget === null || Number(product.price) <= budget)
      .sort((a, b) => affordable || budget !== null ? Number(a.price) - Number(b.price) : 0)
      .slice(0, 5)
  }
  return []
}

function productFact(product: AssistantProductFact, language: AssistantLanguage) {
  const size = product.size ? ` · ${product.size}` : ''
  const price = formatPrice(product.price, language)
  const sample = product.sampleProduct
    ? language === 'am' ? ' የናሙና ምርት።' : ' SAMPLE product.'
    : ''
  const samplePrice = product.samplePrice
    ? language === 'am' ? ' (ግምታዊ የናሙና ዋጋ)' : ' (illustrative sample price)'
    : ''
  const stock = product.stock > 0
    ? language === 'am' ? `${product.stock} በክምችት አለ` : `${product.stock} in stock`
    : language === 'am' ? 'ክምችት የለም፤ መግዛት አይቻልም' : 'OUT OF STOCK; not purchasable'
  const notes = product.notes.length
    ? language === 'am' ? ` የምርት ማስታወሻ: ${product.notes.join(', ')}.` : ` Notes: ${product.notes.join(', ')}.`
    : ''
  if (language === 'am') {
    return `${product.brand} ${product.name}${size}: ዋጋ ${price}${samplePrice}፤ ${stock}.${sample}`
  }
  return `${product.brand} ${product.name}${size}: ${product.description}${notes} Price ${price}${samplePrice}; ${stock}.${sample}`
}

function fallback(context: AssistantContext, language: AssistantLanguage) {
  const contact = [context.supportEmail, context.supportPhone].filter(Boolean).join(' · ')
  if (language === 'am') {
    return `ስለዚህ ጥያቄ በመደብሩ የታተመ መረጃ የለኝም። ስለ ምርቶች፣ ዋጋ፣ ክምችት፣ ክፍያ፣ ማድረስ ወይም ትዕዛዝ ሁኔታ ልረዳ እችላለሁ.${contact ? ` ድጋፍ: ${contact}.` : ''}`
  }
  return `I couldn't verify that from the store's published information. I can help with products, prices, stock, payments, delivery, or order status.${contact ? ` Contact support: ${contact}.` : ''}`
}

export function buildAssistantReply(
  message: string,
  language: AssistantLanguage,
  context: AssistantContext,
): AssistantReply {
  const text = message.toLocaleLowerCase()
  const contact = [context.supportEmail, context.supportPhone].filter(Boolean).join(' · ')

  if (isMatch(text, [/^(hi|hello|hey)\b/, /ሰላም/])) {
    return {
      answer: language === 'am'
        ? `ሰላም! እኔ ${context.storeName} የድጋፍ ረዳት ነኝ። ስለ ምርቶች፣ የአሁኑ ዋጋና ክምችት፣ ክፍያ፣ ማድረስ ወይም ትዕዛዞችዎ ይጠይቁኝ።`
        : `Hello! I'm ${context.storeName}'s support assistant. Ask about products, current prices and stock, payments, delivery, or your orders.`,
      productIds: [],
    }
  }

  if (isMatch(text, [/track|tracking|order status|where.*order|my order|ትዕዛዝ.*ሁኔታ|ትዕዛዜ|መከታተል/])) {
    if (!context.authenticated) {
      return {
        answer: language === 'am'
          ? 'የትዕዛዝ ሁኔታዎን ለማየት በመለያዎ ይግቡ። የግል ትዕዛዝ መረጃ ለተገባው ተጠቃሚ ብቻ ይታያል።'
          : 'Sign in to check your order status. Private order details are only shown to the signed-in customer.',
        productIds: [],
      }
    }
    if (!context.orders.length) {
      return {
        answer: language === 'am' ? 'በመለያዎ ላይ የተመዘገበ ትዕዛዝ አላገኘሁም።' : 'I could not find any orders on your account.',
        productIds: [],
      }
    }
    const order = context.orders[0]
    return {
      answer: language === 'am'
        ? `የቅርብ ጊዜ ትዕዛዝዎ ${order.orderNumber} ሁኔታ ${order.status} ነው። የክፍያ ሁኔታ: ${order.paymentStatus ?? 'የክፍያ መረጃ የለም'}።`
        : `Your latest order ${order.orderNumber} is ${order.status}. Payment status: ${order.paymentStatus ?? 'not available'}.`,
      productIds: [],
    }
  }

  if (isMatch(text, [/how.*order|place.*order|checkout|how.*buy|ትዕዛዝ.*(?:እንዴት|ማድረግ)|እንዴት.*መግዛት/])) {
    return {
      answer: language === 'am'
        ? `ምርት ወደ ቦርሳ ያክሉ፣ ይግቡ ወይም መለያ ይፍጠሩ፣ ከዚያ የማድረሻ አድራሻ ያስገቡና በቦርሳ ውስጥ ያለውን ክፍያ ይጀምሩ። በክምችት የሌሉ ምርቶች መግዛት አይቻልም። ${context.paymentMethods.length ? 'የዝውውር መመሪያውን ተከትለው ክፍያ ከመላክዎ በፊት የመጨረሻውን የማድረሻ ክፍያ ይጠብቁ፤ አስተዳዳሪ ክፍያውን ያረጋግጣል።' : 'በአሁኑ ጊዜ የተዘጋጀ የክፍያ ዘዴ የለም።'}`
        : `Add an in-stock item to your bag, sign in or register, add a delivery address, then check out. ${context.paymentMethods.length ? 'Follow the transfer instructions and wait for the store to confirm any delivery fee before sending payment. An administrator manually verifies the transfer.' : 'No payment method is currently available.'} Out-of-stock items cannot be ordered.`,
      productIds: [],
    }
  }

  if (isMatch(text, [/return|refund|exchange|ይመልሱ|መመለስ|መመለሻ|ገንዘብ.*መመለስ/])) {
    return {
      answer: language === 'am'
        ? `የመመለስ፣ የልውውጥ ወይም የገንዘብ መመለሻ መመሪያ በድረ-ገጹ ላይ አልታተመም።${contact ? ` ለድጋፍ ያነጋግሩ: ${contact}.` : ' የድጋፍ መገናኛ መረጃም አልተዘጋጀም።'}`
        : `A returns, exchanges, or refund policy is not published on the website.${contact ? ` Contact support: ${contact}.` : ' No support contact is currently published.'}`,
      productIds: [],
    }
  }

  if (isMatch(text, [/payment|pay\b|telebirr|cbe|bank transfer|ክፍያ|ቴሌብር|ባንክ|መክፈል/])) {
    const methods = context.paymentMethods
    const list = methods.join(language === 'am' ? '፣ ' : ', ')
    return {
      answer: language === 'am'
        ? methods.length
          ? `የክፍያ ዘዴዎች: ${list}። ክፍያዎች በእጅ ይረጋገጣሉ፤ ትዕዛዝ ካደረጉ በኋላ የመላኪያ መጠኑንና የዝውውር መመሪያውን ያያሉ። አስተዳዳሪ ክፍያውን እስኪያረጋግጥ ትዕዛዙ በመጠባበቅ ላይ ይቆያል።`
          : 'በአሁኑ ጊዜ የተዘጋጀ የክፍያ ዘዴ የለም።'
        : methods.length
          ? `Available payment methods: ${list}. Transfers are manually verified. After placing an order, you'll see the transfer instructions and confirmed delivery amount. The order stays pending until an administrator verifies payment.`
          : 'No payment method is currently available.',
      productIds: [],
    }
  }

  if (isMatch(text, [/delivery|shipping|deliver|delivery fee|ያደርሳሉ|ማድረስ|አቅርቦት|መላኪያ|የመላኪያ/])) {
    return {
      answer: language === 'am'
        ? `የመደብሩ አካባቢ አዲስ አበባ፣ ኢትዮጵያ ነው። የማድረሻ ጊዜና ክልል በድረ-ገጹ ላይ አልተዘረዘረም። የመጨረሻው የማድረሻ ክፍያ ከዝውውር በፊት በመደብሩ ይረጋገጣል።`
        : 'The store is based in Addis Ababa, Ethiopia. Delivery areas and timing are not published on the website. The store confirms any delivery fee before you transfer payment.',
      productIds: [],
    }
  }

  if (isMatch(text, [/contact|support|phone|email|address|location|where.*store|አድራሻ|ስልክ|ኢሜይል|የት.*መደብር/])) {
    return {
      answer: language === 'am'
        ? `መደብሩ ${context.storeName} ይባላል፤ በአዲስ አበባ፣ ኢትዮጵያ ይገኛል።${contact ? ` የድጋፍ መገናኛ: ${contact}.` : ' የድጋፍ ስልክ ወይም ኢሜይል በአሁኑ ጊዜ አልታተመም።'}`
        : `The store is ${context.storeName}, based in Addis Ababa, Ethiopia.${contact ? ` Support contact: ${contact}.` : ' A support phone number or email has not been published yet.'}`,
      productIds: [],
    }
  }

  const products = matchingProducts(message, context)
  if (products.length) {
    const priceQuestion = isMatch(text, [/price|cost|how much|ዋጋ|ስንት/])
    const intro = language === 'am'
      ? `በቀጥታ ካታሎግ ውስጥ ${products.length} ተዛማጅ ምርት ${priceQuestion ? 'ከአሁኑ ዋጋ ጋር' : 'አግኝቻለሁ'}:`
      : `I found ${products.length} matching item${products.length === 1 ? '' : 's'} in the live catalog${priceQuestion ? ' with current prices' : ''}:`
    return {
      answer: `${intro}\n${products.slice(0, 3).map((product) => productFact(product, language)).join('\n')}`,
      productIds: products.map((product) => product.id),
    }
  }

  if (isMatch(text, [/which.*(?:in stock|available)|show.*(?:in stock|available)|ክምችት.*(?:አለ|ያለ)/i])) {
    return {
      answer: language === 'am'
        ? 'በአሁኑ ጊዜ በክምችት ያሉ ምርቶች የሉም። ምርቶቹ በካታሎግ ላይ ቢታዩም ከመገኘታቸው በፊት መግዛት አይቻልም።'
        : 'There are no products currently in stock. Catalog listings cannot be purchased until stock is available.',
      productIds: [],
    }
  }

  return { answer: fallback(context, language), productIds: [] }
}
