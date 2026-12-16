import { describe, expect, it } from 'vitest'
import { buildAssistantReply, type AssistantContext } from './assistant.js'

const sampleProduct = {
  id: 'sauvage',
  name: 'Sauvage Eau de Parfum',
  brand: 'Dior',
  category: 'For him',
  description: 'A fresh, woody fragrance.',
  notes: ['Bergamot'],
  genderUsage: 'Men',
  size: '100 ml',
  price: '18900',
  stock: 0,
  sampleProduct: true,
  samplePrice: true,
}

function context(overrides: Partial<AssistantContext> = {}): AssistantContext {
  return {
    storeName: 'AUREL Beauty House',
    supportEmail: null,
    supportPhone: null,
    paymentMethods: ['Telebirr', 'CBE bank transfer'],
    authenticated: false,
    orders: [],
    products: [sampleProduct],
    ...overrides,
  }
}

describe('grounded assistant replies', () => {
  it('answers bilingual product and price questions from live catalog facts', () => {
    const reply = buildAssistantReply('ለወንዶች Dior Sauvage ዋጋ ስንት ነው?', 'am', context())

    expect(reply.productIds).toEqual(['sauvage'])
    expect(reply.answer).toContain('18,900 ETB')
    expect(reply.answer).toContain('ግምታዊ የናሙና ዋጋ')
    expect(reply.answer).toContain('መግዛት አይቻልም')
  })

  it('searches published product notes', () => {
    const reply = buildAssistantReply('Do you have bergamot?', 'en', context())

    expect(reply.productIds).toEqual(['sauvage'])
    expect(reply.answer).toContain('Notes: Bergamot')
  })

  it('answers payment questions in the selected language without claiming automatic verification', () => {
    const reply = buildAssistantReply('Which payment options can I use?', 'en', context())

    expect(reply.answer).toContain('Telebirr, CBE bank transfer')
    expect(reply.answer).toContain('manually verified')
    expect(reply.answer).not.toContain('automatically')
  })

  it('recognizes Amharic payment questions and replies in Amharic', () => {
    const reply = buildAssistantReply('የክፍያ ዘዴዎች ምን ናቸው?', 'am', context())

    expect(reply.answer).toContain('Telebirr')
    expect(reply.answer).toContain('በእጅ')
  })

  it('explains the real checkout and manual-verification steps', () => {
    const reply = buildAssistantReply('How do I place an order?', 'en', context())

    expect(reply.answer).toContain('sign in or register')
    expect(reply.answer).toContain('delivery fee')
    expect(reply.answer).toContain('manually verifies')
    expect(reply.answer).toContain('Out-of-stock items cannot be ordered')
  })

  it('finds the least expensive items for an open-ended budget question', () => {
    const reply = buildAssistantReply('Recommend a perfume under 20000 ETB', 'en', context())

    expect(reply.productIds).toEqual(['sauvage'])
    expect(reply.answer).toContain('illustrative sample price')
  })

  it('keeps customer order status private until sign-in', () => {
    const reply = buildAssistantReply('Track my order', 'en', context({
      orders: [{ orderNumber: 'AUR-PRIVATE', status: 'PAID', paymentStatus: 'VERIFIED' }],
    }))

    expect(reply.answer).toContain('Sign in')
    expect(reply.answer).not.toContain('AUR-PRIVATE')
  })

  it('reports unpublished returns policy rather than inventing one', () => {
    const reply = buildAssistantReply('What is your refund policy?', 'en', context())

    expect(reply.answer).toContain('not published')
    expect(reply.answer).not.toMatch(/days|refund will be issued/i)
  })

  it('returns the latest signed-in order status from the customer account', () => {
    const reply = buildAssistantReply('Track my order', 'am', context({
      authenticated: true,
      orders: [{ orderNumber: 'AUR-TEST', status: 'PAID', paymentStatus: 'VERIFIED' }],
    }))

    expect(reply.answer).toContain('AUR-TEST')
    expect(reply.answer).toContain('PAID')
    expect(reply.productIds).toEqual([])
  })
})
