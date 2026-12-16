export type Product = {
  id: string
  name: string
  brand: string
  category: string
  price: number
  originalPrice?: number
  size: string
  rating: number
  reviews: number
  image: string
  tag?: string
  description: string
  notes: string[]
  stock?: number
  live?: boolean
  genderUsage?: string | null
  sampleProduct?: boolean
  samplePrice?: boolean
}

export const products: Product[] = [
  {
    id: 'sauvage-elixir',
    name: 'Sauvage Elixir',
    brand: 'DIOR',
    category: 'For him',
    price: 18900,
    size: '60 ml',
    rating: 4.9,
    reviews: 128,
    image:
      'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=900&q=85',
    tag: 'BESTSELLER',
    description:
      'An extraordinarily concentrated fragrance, rich and heady with a confident trail that lingers long after you leave.',
    notes: ['Spicy grapefruit', 'Lavender', 'Smooth woods'],
  },
  {
    id: 'libre-edp',
    name: 'Libre Eau de Parfum',
    brand: 'YVES SAINT LAURENT',
    category: 'For her',
    price: 16800,
    originalPrice: 19200,
    size: '90 ml',
    rating: 4.8,
    reviews: 96,
    image:
      'https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=900&q=85',
    tag: '−13%',
    description:
      'A bold, floral fragrance that pairs the warmth of orange blossom with the cool edge of lavender.',
    notes: ['Mandarin', 'Orange blossom', 'Vanilla'],
  },
  {
    id: 'baccarat-rouge',
    name: 'Baccarat Rouge 540',
    brand: 'MAISON FRANCIS KURKDJIAN',
    category: 'Unisex',
    price: 24500,
    size: '70 ml',
    rating: 5.0,
    reviews: 74,
    image:
      'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?auto=format&fit=crop&w=900&q=85',
    description:
      'A luminous, airy scent with a warm mineral quality, created to leave an unmistakable impression.',
    notes: ['Saffron', 'Amberwood', 'Fir resin'],
  },
  {
    id: 'black-opium',
    name: 'Black Opium',
    brand: 'YVES SAINT LAURENT',
    category: 'For her',
    price: 15700,
    size: '90 ml',
    rating: 4.7,
    reviews: 82,
    image:
      'https://images.unsplash.com/photo-1595425970377-c9703cf48b6d?auto=format&fit=crop&w=900&q=85',
    tag: 'NEW',
    description:
      'A captivating blend of black coffee and white flowers with a sensual vanilla finish.',
    notes: ['Black coffee', 'Jasmine', 'Vanilla'],
  },
  {
    id: 'acqua-di-gio',
    name: 'Acqua di Giò Profondo',
    brand: 'GIORGIO ARMANI',
    category: 'For him',
    price: 17400,
    size: '75 ml',
    rating: 4.8,
    reviews: 61,
    image:
      'https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=900&q=85',
    description:
      'A deep, marine fragrance inspired by the quiet power and boundless freedom of the sea.',
    notes: ['Sea notes', 'Cypress', 'Patchouli'],
  },
  {
    id: 'jo-malone-peony',
    name: 'Peony & Blush Suede',
    brand: 'JO MALONE LONDON',
    category: 'Unisex',
    price: 21300,
    size: '100 ml',
    rating: 4.9,
    reviews: 54,
    image:
      'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?auto=format&fit=crop&w=900&q=85',
    description:
      'The essence of charm: a delicate floral heart softened by the inviting feel of blush suede.',
    notes: ['Red apple', 'Peony', 'Blush suede'],
  },
  {
    id: 'rare-beauty-blush',
    name: 'Soft Pinch Liquid Blush',
    brand: 'RARE BEAUTY',
    category: 'Makeup',
    price: 4900,
    originalPrice: 5600,
    size: '7.5 ml',
    rating: 4.8,
    reviews: 112,
    image:
      'https://images.unsplash.com/photo-1526045478516-99145907023c?auto=format&fit=crop&w=900&q=85',
    tag: '−12%',
    description:
      'An airy, long-wearing liquid blush that blends effortlessly for a soft, healthy-looking flush.',
    notes: ['Weightless feel', 'Buildable color', 'All-day wear'],
  },
  {
    id: 'ordinary-serum',
    name: 'Hyaluronic Acid 2% + B5',
    brand: 'THE ORDINARY',
    category: 'Skincare',
    price: 3200,
    size: '30 ml',
    rating: 4.7,
    reviews: 89,
    image:
      'https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=900&q=85',
    description:
      'A lightweight hydration serum that supports comfortable, supple-feeling skin throughout the day.',
    notes: ['Multi-weight hyaluronic acid', 'Vitamin B5', 'Lightweight'],
  },
]

export const categories = [
  { name: 'All beauty', image: 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=700&q=85' },
  { name: 'For her', image: 'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?auto=format&fit=crop&w=700&q=85' },
  { name: 'For him', image: 'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=700&q=85' },
  { name: 'Skincare', image: 'https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?auto=format&fit=crop&w=700&q=85' },
]
