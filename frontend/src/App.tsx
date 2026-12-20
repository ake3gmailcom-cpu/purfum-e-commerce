import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ArrowDown,
  ArrowRight,
  Check,
  ChevronDown,
  Heart,
  LayoutDashboard,
  Menu,
  MessageCircle,
  Mic,
  Minus,
  Moon,
  Plus,
  Search,
  Send,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Sun,
  UserRound,
  X,
} from 'lucide-react'
import { categories, products, type Product } from './data/products'
import { ApiError, apiRequest } from './api'
import AdminDashboard from './AdminDashboard'
import './App.css'

type CartLine = { product: Product; quantity: number }
type Language = 'EN' | 'አማ'
type ApiProduct = {
  id: string
  sku: string
  slug: string
  name: string
  brand: string
  category: string
  description: string
  genderUsage: string | null
  price: string
  originalPrice: string | null
  size: string | null
  specifications: unknown
  stock: number
  images: { url: string; altText: string | null }[]
  sampleProduct?: boolean
  samplePrice?: boolean
  rating?: number
  reviews?: number
}
type AccountUser = {
  id: string
  name: string
  email: string | null
  phone: string
  role: 'CUSTOMER' | 'ADMIN'
  addresses?: { city: string; street: string }[]
}
type ApiCart = { id: string; items: { quantity: number; product: ApiProduct }[] }
type AssistantMessage = { role: 'user' | 'assistant'; text: string; products?: Product[] }
type PaymentOption = { id: string; name: string; enabled: boolean }
type StorefrontSettings = {
  storeName: string
  announcement: string
  logoUrl: string | null
  heroEyebrowEn: string | null
  heroTitleEn: string | null
  heroAccentEn: string | null
  heroSubtitleEn: string | null
  heroCtaEn: string | null
  heroEyebrowAm: string | null
  heroTitleAm: string | null
  heroAccentAm: string | null
  heroSubtitleAm: string | null
  heroCtaAm: string | null
  heroImageUrl: string | null
  supportEmail: string | null
  supportPhone: string | null
}
type ManualTransferOrder = {
  order: {
    orderNumber: string
    status: string
    subtotal: string
    deliveryFee: string
    total: string
    items: { sku: string; productName: string; quantity: number }[]
    payment: { status: string } | null
  }
  paymentInstructions: {
    method: string
    accountName: string
    recipient: string
    recipientLabel: string
    message: string
  }
}

const defaultStorefrontSettings: StorefrontSettings = {
  storeName: 'AUREL Beauty House',
  announcement: '✦ Free Shipping on Orders Over $50  |  Beauty for a More Confident You',
  logoUrl: null,
  heroEyebrowEn: null,
  heroTitleEn: null,
  heroAccentEn: null,
  heroSubtitleEn: null,
  heroCtaEn: null,
  heroEyebrowAm: null,
  heroTitleAm: null,
  heroAccentAm: null,
  heroSubtitleAm: null,
  heroCtaAm: null,
  heroImageUrl: null,
  supportEmail: null,
  supportPhone: null,
}

const productFromApi = (item: ApiProduct): Product => {
  const specifications = item.specifications
  const notes =
    typeof specifications === 'object' &&
    specifications !== null &&
    'notes' in specifications &&
    Array.isArray(specifications.notes)
      ? specifications.notes.filter((note): note is string => typeof note === 'string')
      : []
  return {
    id: item.id,
    name: item.name,
    brand: item.brand,
    category: item.category,
    price: Number(item.price),
    originalPrice: item.originalPrice ? Number(item.originalPrice) : undefined,
    size: item.size ?? 'Details on product page',
    rating: item.rating ?? 0,
    reviews: item.reviews ?? 0,
    image: item.images[0]?.url ?? '/product-placeholder.svg',
    description: item.description,
    notes,
    genderUsage: item.genderUsage ?? null,
    stock: item.stock,
    live: true,
    sampleProduct: item.sampleProduct ?? false,
    samplePrice: item.samplePrice ?? false,
    tag: item.sampleProduct ? 'SAMPLE' : undefined,
  }
}

const money = (amount: number) =>
  new Intl.NumberFormat('en-ET', {
    style: 'currency',
    currency: 'ETB',
    maximumFractionDigits: 0,
  }).format(amount)

function App() {
  const [cart, setCart] = useState<CartLine[]>([])
  const [catalogItems, setCatalogItems] = useState(products)
  const [catalogMode, setCatalogMode] = useState<'loading' | 'live' | 'demo' | 'error'>('loading')
  const [user, setUser] = useState<AccountUser | null>(null)
  const [storefrontSettings, setStorefrontSettings] = useState(defaultStorefrontSettings)
  const [storefrontSettingsError, setStorefrontSettingsError] = useState('')
  const [accountOpen, setAccountOpen] = useState(false)
  const [adminOpen, setAdminOpen] = useState(false)
  const [accountMode, setAccountMode] = useState<'register' | 'login'>('register')
  const [accountError, setAccountError] = useState('')
  const [cartError, setCartError] = useState('')
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [assistantBusy, setAssistantBusy] = useState(false)
  const [assistantInput, setAssistantInput] = useState('')
  const [assistantError, setAssistantError] = useState('')
  const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[]>([])
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('BANK_TRANSFER')
  const [paymentMethods, setPaymentMethods] = useState<PaymentOption[]>([
    { id: 'TELEBIRR', name: 'Telebirr', enabled: false },
    { id: 'CBE_BIRR', name: 'CBE Birr', enabled: false },
    { id: 'BANK_TRANSFER', name: 'Bank transfer', enabled: false },
  ])
  const [favorites, setFavorites] = useState<string[]>([])
  const [activeCategory, setActiveCategory] = useState('All beauty')
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [cartOpen, setCartOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [quickView, setQuickView] = useState<Product | null>(null)
  const [darkMode, setDarkMode] = useState(false)
  const [language, setLanguage] = useState<Language>('EN')
  const [sortBy, setSortBy] = useState('featured')
  const [newsletterEmail, setNewsletterEmail] = useState('')
  const [subscribed, setSubscribed] = useState(false)
  const [checkoutNotice, setCheckoutNotice] = useState(false)
  const [transferOrder, setTransferOrder] = useState<ManualTransferOrder | null>(null)
  const [paymentStatusError, setPaymentStatusError] = useState('')
  const [paymentSuccessNotice, setPaymentSuccessNotice] = useState('')
  const [reviewRating, setReviewRating] = useState('5')
  const [reviewTitle, setReviewTitle] = useState('')
  const [reviewBody, setReviewBody] = useState('')
  const [reviewNotice, setReviewNotice] = useState('')
  const [reviewError, setReviewError] = useState('')
  const [reviewSaving, setReviewSaving] = useState(false)

  useEffect(() => {
    if (import.meta.env.MODE === 'test') return
    let active = true
    apiRequest<StorefrontSettings>('/storefront/settings')
      .then((settings) => {
        if (active) {
          setStorefrontSettings(settings)
          setStorefrontSettingsError('')
        }
      })
      .catch((error: unknown) => {
        if (active) setStorefrontSettingsError(error instanceof Error ? error.message : 'Store branding settings are unavailable.')
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const orderNumber = transferOrder?.order.orderNumber
    const isVerified = transferOrder?.order.payment?.status === 'VERIFIED' || transferOrder?.order.status === 'PAID'
    if (!user || !orderNumber || isVerified || import.meta.env.MODE === 'test') return
    let active = true
    const refreshPaymentStatus = async () => {
      try {
        const { items } = await apiRequest<{ items: ManualTransferOrder['order'][] }>('/orders')
        if (!active) return
        const latestOrder = items.find((item) => item.orderNumber === orderNumber)
        if (latestOrder) {
          setPaymentStatusError('')
          const wasPending = transferOrder.order.payment?.status !== 'VERIFIED' && transferOrder.order.status !== 'PAID'
          const isNowVerified = latestOrder.payment?.status === 'VERIFIED' || latestOrder.status === 'PAID'
          if (wasPending && isNowVerified) {
            setPaymentSuccessNotice(`Congratulations! Payment for order ${orderNumber} has been verified.`)
          }
          setTransferOrder((current) => current?.order.orderNumber === orderNumber
            ? { ...current, order: latestOrder }
            : current)
        }
      } catch (error) {
        if (active) {
          setPaymentStatusError(error instanceof Error ? `Order status could not be refreshed: ${error.message}` : 'Order status could not be refreshed.')
        }
      }
    }
    void refreshPaymentStatus()
    const interval = window.setInterval(() => { void refreshPaymentStatus() }, 10000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [transferOrder?.order.orderNumber, transferOrder?.order.status, transferOrder?.order.payment?.status, user?.id])

  useEffect(() => {
    document.title = storefrontSettings.storeName
  }, [storefrontSettings.storeName])

  useEffect(() => {
    if (import.meta.env.MODE === 'test') return
    let active = true
    apiRequest<{ items: ApiProduct[] }>('/products')
      .then(({ items }) => {
        if (!active) return
        setCatalogItems(items.map(productFromApi))
        setCatalogMode('live')
      })
      .catch(() => {
        if (!active) return
        if (import.meta.env.DEV) {
          setCatalogMode('demo')
        } else {
          setCatalogItems([])
          setCatalogMode('error')
        }
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!cartOpen || import.meta.env.MODE === 'test') return
    let active = true
    apiRequest<PaymentOption[]>('/payments/methods')
      .then((methods) => {
        if (!active) return
        setPaymentMethods(methods)
        const firstEnabled = methods.find((method) => method.enabled)
        if (firstEnabled) setSelectedPaymentMethod(firstEnabled.id)
      })
      .catch((error: unknown) => {
        if (active) setCartError(error instanceof Error ? error.message : 'Payment options are unavailable.')
      })
    return () => { active = false }
  }, [cartOpen])

  const visibleProducts = useMemo(() => {
    const query = search.trim().toLowerCase()
    const filtered = catalogItems.filter((product) => {
      const categoryText = `${product.category} ${product.genderUsage ?? ''}`.toLowerCase()
      const matchesCategory =
        activeCategory === 'All beauty' ||
        (activeCategory === 'For her' && /women|female|for her/.test(categoryText)) ||
        (activeCategory === 'For him' && /men|male|for him/.test(categoryText)) ||
        (activeCategory === 'Unisex' && /unisex/.test(categoryText)) ||
        (activeCategory === 'Makeup' && /makeup|make-up/.test(categoryText)) ||
        (activeCategory === 'Skincare' && /skin/.test(categoryText))
      const matchesSearch =
        !query ||
        `${product.name} ${product.brand} ${product.category} ${product.notes.join(' ')}`
          .toLowerCase()
          .includes(query)
      return matchesCategory && matchesSearch
    })

    if (sortBy === 'price-low') return [...filtered].sort((a, b) => a.price - b.price)
    if (sortBy === 'price-high') return [...filtered].sort((a, b) => b.price - a.price)
    return filtered
  }, [activeCategory, catalogItems, search, sortBy])

  const cartCount = cart.reduce((total, line) => total + line.quantity, 0)
  const cartTotal = cart.reduce(
    (total, line) => total + line.product.price * line.quantity,
    0,
  )

  const updateCartFromApi = (apiCart: ApiCart) => {
    setCart(apiCart.items.map((item) => ({
      product: productFromApi(item.product),
      quantity: item.quantity,
    })))
  }

  const refreshCatalog = async () => {
    const { items } = await apiRequest<{ items: ApiProduct[] }>('/products')
    setCatalogItems(items.map(productFromApi))
    setCatalogMode('live')
  }

  useEffect(() => {
    if (import.meta.env.MODE === 'test') return
    let active = true
    apiRequest<{ user: AccountUser }>('/auth/me')
      .then(async ({ user: accountUser }) => {
        if (!active) return
        setUser(accountUser)
        try {
          const apiCart = await apiRequest<ApiCart>('/cart')
          if (active) updateCartFromApi(apiCart)
        } catch (error) {
          if (active) setCartError(error instanceof Error ? error.message : 'Could not load your account cart.')
        }
      })
      .catch((error: unknown) => {
        if (!active || (error instanceof ApiError && error.status === 401)) return
        setAccountError(error instanceof Error ? error.message : 'Account service is unavailable.')
      })
    return () => { active = false }
  }, [])

  const addToCart = async (product: Product): Promise<boolean> => {
    setCartError('')
    setTransferOrder(null)
    const existingLine = cart.find((line) => line.product.id === product.id)
    if (product.live && existingLine && existingLine.quantity >= (product.stock ?? 0)) {
      setCartError(product.stock
        ? `Only ${product.stock} unit${product.stock === 1 ? '' : 's'} of ${product.name} are currently available.`
        : `${product.name} is out of stock.`)
      setCartOpen(true)
      return false
    }
    if (user) {
      try {
        const apiCart = await apiRequest<ApiCart>('/cart/items', {
          method: 'POST',
          body: JSON.stringify({ productId: product.id }),
        })
        updateCartFromApi(apiCart)
        setCartOpen(true)
        return true
      } catch (error) {
        setCartError(error instanceof Error ? error.message : 'Could not update your cart. Please sign in again and retry.')
        setCartOpen(true)
        return false
      }
    }
    setCart((current) => {
      const existing = current.find((line) => line.product.id === product.id)
      if (existing) {
        return current.map((line) =>
          line.product.id === product.id
            ? { ...line, quantity: line.quantity + 1 }
            : line,
        )
      }
      return [...current, { product, quantity: 1 }]
    })
    setCartOpen(true)
    return true
  }

  const changeQuantity = async (productId: string, delta: number) => {
    setCartError('')
    const currentLine = cart.find((line) => line.product.id === productId)
    if (!currentLine) return
    if (
      !user &&
      delta > 0 &&
      currentLine.product.live &&
      currentLine.quantity >= (currentLine.product.stock ?? 0)
    ) {
      setCartError(`Only ${currentLine.product.stock ?? 0} unit${currentLine.product.stock === 1 ? '' : 's'} of ${currentLine.product.name} are currently available.`)
      return
    }
    if (user) {
      try {
        const apiCart = await apiRequest<ApiCart>(`/cart/items/${productId}`, {
          method: 'PATCH',
          body: JSON.stringify({ quantity: currentLine.quantity + delta }),
        })
        updateCartFromApi(apiCart)
      } catch (error) {
        setCartError(error instanceof Error ? error.message : 'Could not update your cart.')
      }
      return
    }
    setCart((current) =>
      current
        .map((line) =>
          line.product.id === productId
            ? { ...line, quantity: line.quantity + delta }
            : line,
        )
        .filter((line) => line.quantity > 0),
    )
  }

  const submitAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setAccountError('')
    const form = new FormData(event.currentTarget)
    const registration = accountMode === 'register'
    const payload = registration
      ? {
          name: String(form.get('name') ?? ''),
          email: String(form.get('email') ?? ''),
          phone: String(form.get('phone') ?? ''),
          password: String(form.get('password') ?? ''),
          address: {
            city: String(form.get('city') ?? ''),
            subCity: String(form.get('subCity') ?? ''),
            street: String(form.get('street') ?? ''),
            landmark: String(form.get('landmark') ?? ''),
          },
        }
      : {
          identifier: String(form.get('identifier') ?? ''),
          password: String(form.get('password') ?? ''),
        }
    try {
      const response = await apiRequest<{ user: AccountUser }>(
        registration ? '/auth/register' : '/auth/login',
        { method: 'POST', body: JSON.stringify(payload) },
      )
      setUser(response.user)
      setAccountOpen(false)
      try {
        let apiCart = await apiRequest<ApiCart>('/cart')
        const previewItems = cart.filter((line) => !line.product.live)
        if (previewItems.length) {
          setCartError('Preview catalog items cannot be checked out. Replace them with live catalog products first.')
          return
        }
        for (const line of cart) {
          apiCart = await apiRequest<ApiCart>('/cart/items', {
            method: 'POST',
            body: JSON.stringify({ productId: line.product.id, quantity: line.quantity }),
          })
        }
        updateCartFromApi(apiCart)
      } catch (error) {
        setCartError(error instanceof Error ? error.message : 'Could not load your account cart.')
      }
    } catch (error) {
      setAccountError(error instanceof Error ? error.message : 'Could not sign in.')
    }
  }

  const submitAssistantMessage = async (message = assistantInput) => {
    const prompt = message.trim()
    if (!prompt || assistantBusy) return
    setAssistantMessages((current) => [...current, { role: 'user', text: prompt }])
    setAssistantInput('')
    setAssistantBusy(true)
    setAssistantError('')
    try {
      const response = await apiRequest<{ answer: string; products: ApiProduct[] }>(
        '/assistant/message',
        {
          method: 'POST',
          body: JSON.stringify({ message: prompt, language: isAmharic ? 'am' : 'en' }),
        },
      )
      const recommendations = response.products.map(productFromApi)
      setAssistantMessages((current) => [
        ...current,
        { role: 'assistant', text: response.answer, products: recommendations },
      ])
      if ('speechSynthesis' in window) {
        const utterance = new SpeechSynthesisUtterance(response.answer)
        utterance.lang = isAmharic ? 'am-ET' : 'en-US'
        window.speechSynthesis.speak(utterance)
      }
    } catch (error) {
      setAssistantError(error instanceof Error ? error.message : 'Assistant service is unavailable.')
    } finally {
      setAssistantBusy(false)
    }
  }

  const startVoiceAssistant = () => {
    type RecognitionResult = { results: ArrayLike<ArrayLike<{ transcript: string }>> }
    type Recognition = {
      lang: string
      onresult: ((event: RecognitionResult) => void) | null
      onerror: (() => void) | null
      start: () => void
    }
    type RecognitionConstructor = new () => Recognition
    type SpeechWindow = Window & {
      SpeechRecognition?: RecognitionConstructor
      webkitSpeechRecognition?: RecognitionConstructor
    }
    const speechWindow = window as SpeechWindow
    const RecognitionApi = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
    if (!RecognitionApi) {
      setAssistantError('Voice recognition is not available in this browser. You can still type your question.')
      return
    }
    const recognition = new RecognitionApi()
    recognition.lang = isAmharic ? 'am-ET' : 'en-US'
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript
      if (transcript) void submitAssistantMessage(transcript)
    }
    recognition.onerror = () => setAssistantError('Could not hear that clearly. Please try again or type your question.')
    recognition.start()
  }

  const toggleFavorite = (productId: string) => {
    setFavorites((current) =>
      current.includes(productId)
        ? current.filter((id) => id !== productId)
        : [...current, productId],
    )
  }

  const scrollToProducts = () =>
    document.getElementById('collection')?.scrollIntoView({ behavior: 'smooth' })

  const handleNewsletter = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (newsletterEmail.trim()) setSubscribed(true)
  }

  const submitProductReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!quickView || !user) return
    setReviewSaving(true)
    setReviewError('')
    setReviewNotice('')
    try {
      const response = await apiRequest<{ message: string }>('/reviews', {
        method: 'POST',
        body: JSON.stringify({
          productId: quickView.id,
          rating: Number(reviewRating),
          title: reviewTitle.trim(),
          body: reviewBody.trim(),
        }),
      })
      setReviewNotice(response.message)
      setReviewTitle('')
      setReviewBody('')
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : 'Could not submit your review.')
    } finally {
      setReviewSaving(false)
    }
  }

  const startCheckout = async () => {
    setCheckoutNotice(false)
    setCartError('')
    if (!user) {
      setAccountMode('register')
      setAccountOpen(true)
      setCheckoutNotice(true)
      return
    }
    const method = paymentMethods.find((option) => option.id === selectedPaymentMethod)
    if (!method?.enabled) {
      setCheckoutNotice(true)
      return
    }
    try {
      if (['TELEBIRR', 'CBE_BIRR', 'BANK_TRANSFER'].includes(selectedPaymentMethod)) {
        const placed = await apiRequest<ManualTransferOrder>('/orders', {
          method: 'POST',
          body: JSON.stringify({ paymentMethod: selectedPaymentMethod }),
        })
        setTransferOrder(placed)
        setPaymentStatusError('')
        setPaymentSuccessNotice('')
        setCart([])
        setCheckoutNotice(false)
        return
      }
      await apiRequest(`/payments/${selectedPaymentMethod}/initialize`, {
        method: 'POST',
        body: JSON.stringify({}),
      })
      setCheckoutNotice(true)
    } catch (error) {
      setCartError(error instanceof Error ? error.message : 'Payment could not be initialized.')
      setCheckoutNotice(true)
    }
  }

  const isAmharic = language === 'አማ'
  const categoryTabs = [
    { value: 'All beauty', label: isAmharic ? 'ሁሉም ውበት' : 'All beauty' },
    { value: 'For her', label: isAmharic ? 'ለሴቶች' : 'For her' },
    { value: 'For him', label: isAmharic ? 'ለወንዶች' : 'For him' },
    { value: 'Unisex', label: isAmharic ? 'ለሁሉም' : 'Unisex' },
    { value: 'Makeup', label: isAmharic ? 'ሜካፕ' : 'Makeup' },
    { value: 'Skincare', label: isAmharic ? 'የቆዳ እንክብካቤ' : 'Skincare' },
  ]
  const heroEyebrow = isAmharic
    ? storefrontSettings.heroEyebrowAm || 'የዕለት ውበት ሥነ ሥርዓት'
    : storefrontSettings.heroEyebrowEn || 'THE ART OF EVERYDAY RITUAL'
  const heroTitle = isAmharic
    ? storefrontSettings.heroTitleAm || 'የራስዎን'
    : storefrontSettings.heroTitleEn || 'Find your'
  const heroAccent = isAmharic
    ? storefrontSettings.heroAccentAm || 'መዓዛ ያግኙ።'
    : storefrontSettings.heroAccentEn || 'signature.'
  const heroSubtitle = isAmharic
    ? storefrontSettings.heroSubtitleAm || 'እያንዳንዱን ቀን ልዩ የሚያደርጉ የተመረጡ ሽቶዎችና የውበት ምርቶች።'
    : storefrontSettings.heroSubtitleEn || 'Considered fragrances and beauty, chosen to make every day feel like an occasion.'
  const heroCta = isAmharic
    ? storefrontSettings.heroCtaAm || 'ምርቶቻችንን ይመልከቱ'
    : storefrontSettings.heroCtaEn || 'DISCOVER THE COLLECTION'
  const transferPaymentVerified = transferOrder?.order.payment?.status === 'VERIFIED' || transferOrder?.order.status === 'PAID'
  return (
    <div className={`site-shell${darkMode ? ' theme-dark' : ''}`}>
      <div className="announcement">
        <span className="announcement-message">{isAmharic ? 'በአዲስ አበባ በጥንቃቄ የተዘጋጀ አቅርቦት' : storefrontSettings.announcement}</span>
        <span className="announcement-location">TRACK ORDER&nbsp; | &nbsp;SUPPORT</span>
      </div>
      {storefrontSettingsError && <p className="storefront-settings-warning" role="status">Store settings are temporarily unavailable. Showing default storefront details.</p>}
      {paymentSuccessNotice && (
        <div className="payment-success-toast" role="status">
          <span>{paymentSuccessNotice}</span>
          <button className="icon-button" onClick={() => setPaymentSuccessNotice('')} aria-label="Dismiss payment confirmation"><X size={16} /></button>
        </div>
      )}

      <header className="site-header">
        <button
          className="icon-button mobile-menu-button"
          aria-label="Open menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <Menu size={20} />
        </button>
        <a className={`wordmark${storefrontSettings.logoUrl ? ' wordmark-with-logo' : ''}`} href="#" aria-label={`${storefrontSettings.storeName} home`}>
          {storefrontSettings.logoUrl
            ? <img src={storefrontSettings.logoUrl} alt={storefrontSettings.storeName} />
            : <>{storefrontSettings.storeName}<span className="wordmark-mark">.</span></>}
          <small>BEAUTY HOUSE</small>
        </a>

        <nav className={`main-nav${menuOpen ? ' nav-open' : ''}`}>
          <a href="#collection" onClick={() => setMenuOpen(false)}>{isAmharic ? 'ሁሉንም ይግዙ' : 'Shop all'}</a>
          <a href="#categories" onClick={() => setMenuOpen(false)}>{isAmharic ? 'ሽቶ' : 'Fragrance'}</a>
          <a href="#categories" onClick={() => setMenuOpen(false)}>{isAmharic ? 'የቆዳ እንክብካቤ' : 'Skincare'}</a>
          <a href="#story" onClick={() => setMenuOpen(false)}>{isAmharic ? 'ስለ እኛ' : 'Our story'}</a>
          {user?.role === 'ADMIN' && (
            <button className="mobile-account-link" onClick={() => { setMenuOpen(false); setAdminOpen(true) }}>ADMIN DASHBOARD</button>
          )}
          <button className="mobile-account-link" onClick={() => { setMenuOpen(false); setAccountOpen(true) }}>SIGN IN / REGISTER</button>
        </nav>

        <div className="header-actions">
          {user?.role === 'ADMIN' && (
            <button className="admin-header-button" onClick={() => setAdminOpen(true)} aria-label="Open admin dashboard">
              <LayoutDashboard size={17} /><span>ADMIN DASHBOARD</span>
            </button>
          )}
          <button
            className="icon-button language-button"
            aria-label="Switch language"
            onClick={() => setLanguage(isAmharic ? 'EN' : 'አማ')}
          >
            {isAmharic ? 'EN' : 'አማ'}
          </button>
          <button
            className="icon-button"
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            onClick={() => setDarkMode((enabled) => !enabled)}
          >
            {darkMode ? <Sun size={19} /> : <Moon size={18} />}
          </button>
          <button
            className="icon-button"
            aria-label="Search products"
            onClick={() => setSearchOpen(true)}
          >
            <Search size={19} />
          </button>
          <button
            className="icon-button account-button"
            aria-label={user ? `Account: ${user.name}` : 'Sign in or register'}
            onClick={() => setAccountOpen(true)}
          >
            <UserRound size={19} />
          </button>
          <button
            className="icon-button bag-button"
            aria-label={`Shopping bag, ${cartCount} item${cartCount === 1 ? '' : 's'}`}
            onClick={() => setCartOpen(true)}
          >
            <ShoppingBag size={19} />
            <span className="bag-count">{cartCount}</span>
          </button>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-photo">
            {storefrontSettings.heroImageUrl && <img src={storefrontSettings.heroImageUrl} alt="" />}
          </div>
          <div className="hero-content">
            <div className="eyebrow hero-eyebrow"><span /> {heroEyebrow}</div>
            <h1>{heroTitle}<br /><em>{heroAccent}</em></h1>
            <p>{heroSubtitle}</p>
            <button className="button button-dark hero-cta" onClick={scrollToProducts}>
              {heroCta} <ArrowRight size={16} />
            </button>
            <div className="hero-footnote"><span>01 — 04</span><span className="hero-line" /><span>THE SIGNATURE EDIT</span></div>
          </div>
          <div className="hero-side-note">A MORE PERSONAL KIND OF LUXURY</div>
        </section>

        <div className="service-strip">
          <span><Sparkles size={22} /><span className="service-copy"><strong>Premium Quality</strong><small>Only the best for you</small></span></span>
          <i />
          <span><ShoppingBag size={22} /><span className="service-copy"><strong>Fast &amp; Reliable Delivery</strong><small>Across Ethiopia</small></span></span>
          <i />
          <span><Check size={22} /><span className="service-copy"><strong>Secure Shopping</strong><small>Shop with confidence</small></span></span>
          <i />
          <span><MessageCircle size={22} /><span className="service-copy"><strong>24/7 Support</strong><small>We're here to help</small></span></span>
        </div>

        <section className="collection-section section-wrap" id="collection">
          <div className="section-heading">
            <div>
              <div className="eyebrow">{isAmharic ? 'የAUREL ምርጫ' : 'THE AUREL EDIT'}</div>
              <h2>{isAmharic ? <>የውበት <em>ምርጫዎች።</em></> : <>Objects of <em>desire.</em></>}</h2>
            </div>
            <a className="text-link desktop-link" href="#categories">EXPLORE ALL BEAUTY <ArrowRight size={15} /></a>
          </div>

          <div className="collection-toolbar">
            <div className="category-tabs" role="tablist" aria-label="Shop by category">
              {categoryTabs.map(
                ({ value, label }) => (
                  <button
                    className={`category-tab${activeCategory === value ? ' active' : ''}`}
                    key={value}
                    role="tab"
                    aria-selected={activeCategory === value}
                    onClick={() => setActiveCategory(value)}
                  >
                    {label}
                  </button>
                ),
              )}
            </div>
            <label className="sort-control">
              <SlidersHorizontal size={15} />
              <span className="sort-label">SORT</span>
              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value)}
              >
                <option value="featured">Featured</option>
                <option value="price-low">Price: low to high</option>
                <option value="price-high">Price: high to low</option>
              </select>
              <ChevronDown size={13} />
            </label>
          </div>

          {catalogMode === 'demo' && <p className="catalog-notice" role="status">Preview catalog only — connect PostgreSQL to load live prices, stock and products.</p>}
          {catalogMode === 'error' && <p className="catalog-notice catalog-error" role="alert">The live catalog is unavailable. Product prices and stock have not been loaded.</p>}
          {catalogMode === 'live' && catalogItems.length === 0 && <p className="catalog-notice" role="status">The live catalog is empty. Add approved product and inventory data before accepting orders.</p>}
          {search && (
            <div className="search-result-label">
              Showing results for “{search}”
              <button onClick={() => setSearch('')}>Clear</button>
            </div>
          )}

          {visibleProducts.length > 0 ? (
            <div className="product-grid">
              {visibleProducts.map((product) => (
                <article className="product-card" key={product.id}>
                  <button
                    className="product-image-button"
                    onClick={() => setQuickView(product)}
                    aria-label={`View ${product.name}`}
                  >
                    <div className="product-image-wrap">
                      <img src={product.image} alt={`${product.name} by ${product.brand}`} />
                      {product.tag && <span className="product-tag">{product.tag}</span>}
                      {product.live && product.stock === 0 && <span className="product-stock-badge">OUT OF STOCK</span>}
                      <span className="quick-view">QUICK VIEW <ArrowRight size={13} /></span>
                    </div>
                  </button>
                  <button
                    className={`favorite-button${favorites.includes(product.id) ? ' is-favorite' : ''}`}
                    aria-label={favorites.includes(product.id) ? 'Remove from wishlist' : 'Add to wishlist'}
                    onClick={() => toggleFavorite(product.id)}
                  >
                    <Heart size={17} fill={favorites.includes(product.id) ? 'currentColor' : 'none'} />
                  </button>
                  <div className="product-meta">
                    <span className="product-brand">{product.brand}</span>
                    <span className="product-rating">{product.rating > 0 ? `★ ${product.rating}` : 'NEW'}</span>
                  </div>
                  <button className="product-name" onClick={() => setQuickView(product)}>{product.name}</button>
                  <div className="product-purchase-row">
                    <div className="product-price">
                      <span>{money(product.price)}</span>
                      {product.originalPrice && <del>{money(product.originalPrice)}</del>}
                    </div>
                    <button
                      className="add-button"
                      disabled={product.live && (product.stock === 0 || (cart.find((line) => line.product.id === product.id)?.quantity ?? 0) >= (product.stock ?? 0))}
                      onClick={() => void addToCart(product)}
                      aria-label={product.live && product.stock === 0
                        ? `${product.name} is out of stock`
                        : product.live && (cart.find((line) => line.product.id === product.id)?.quantity ?? 0) >= (product.stock ?? 0)
                          ? `${product.name} stock limit reached`
                          : `Add ${product.name} to bag`}
                    >
                      <Plus size={18} />
                    </button>
                  </div>
                  {product.samplePrice && <span className="sample-price-note">ILLUSTRATIVE SAMPLE PRICE · ETB</span>}
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-results">
              <Search size={24} />
              <p>No pieces found. Try another search or category.</p>
              <button className="text-link" onClick={() => { setSearch(''); setActiveCategory('All beauty') }}>CLEAR FILTERS <ArrowRight size={15} /></button>
            </div>
          )}
          <button className="button button-outline view-all-button" onClick={() => { setActiveCategory('All beauty'); setSearch('') }}>
            VIEW ALL PRODUCTS <ArrowDown size={14} />
          </button>
        </section>

        <section className="category-section" id="categories">
          <div className="section-wrap">
            <div className="section-heading category-heading">
              <div>
                <div className="eyebrow">{isAmharic ? 'የውበት ዓለም' : 'A WORLD OF BEAUTY'}</div>
                <h2>{isAmharic ? <>ለእርስዎ <em>የተዘጋጀ።</em></> : <>Made for <em>your ritual.</em></>}</h2>
              </div>
              <p>{isAmharic ? 'ቀንዎን የተለየ የሚያደርጉ ትንንሽ የቅንጦት ምርጫዎችን ያግኙ።' : 'Find the little luxuries that make a day entirely your own.'}</p>
            </div>
            <div className="category-grid">
              {categories.map((category, index) => (
                <button
                  className="category-card"
                  key={category.name}
                  onClick={() => { setActiveCategory(index === 0 ? 'All beauty' : category.name); scrollToProducts() }}
                >
                  <img src={category.image} alt="" />
                  <span className="category-overlay" />
                  <span className="category-card-label">{category.name}<ArrowRight size={17} /></span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="story-section" id="story">
          <div className="story-image">
            <img src="https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=1200&q=85" alt="A carefully arranged beauty ritual" />
            <span className="story-image-caption">THE BEAUTY OF TAKING YOUR TIME</span>
          </div>
          <div className="story-copy">
            <div className="eyebrow">A NOTE FROM AUREL</div>
            <h2>Luxury is how<br />it <em>makes you feel.</em></h2>
            <p>
              We believe the right fragrance is more than a finishing touch.
              It is a feeling, a memory, a quiet confidence. AUREL brings
              together exceptional beauty from the houses we love, so you can
              find the pieces that feel unmistakably yours.
            </p>
            <a className="text-link" href="#newsletter">A LITTLE MORE ABOUT US <ArrowRight size={15} /></a>
            <div className="story-signature">AUREL<span>.</span></div>
          </div>
        </section>

        <section className="quote-section">
          <div className="eyebrow">THE AUREL PROMISE</div>
          <div className="quote-stars"><Sparkles size={17} /></div>
          <blockquote>“Beauty is personal. Find a scent<br className="desktop-break" /> that feels unmistakably yours.”</blockquote>
          <div className="quote-attribution">AUREL BEAUTY HOUSE</div>
        </section>

        <section className="newsletter-section" id="newsletter">
          <div className="newsletter-copy">
            <div className="eyebrow">A MORE BEAUTIFUL INBOX</div>
            <h2>A note from <em>AUREL.</em></h2>
            <p>New discoveries, considered edits and a little something for your next order.</p>
          </div>
          <form className="newsletter-form" onSubmit={handleNewsletter}>
            {subscribed ? (
              <div className="newsletter-success"><Check size={17} /> Newsletter sign-ups are not connected yet. Your address has not been saved.</div>
            ) : (
              <>
                <label className="sr-only" htmlFor="newsletter-email">Email address</label>
                <input
                  id="newsletter-email"
                  type="email"
                  placeholder="Your email address"
                  value={newsletterEmail}
                  onChange={(event) => setNewsletterEmail(event.target.value)}
                  required
                />
                <button type="submit" aria-label="Subscribe to newsletter"><ArrowRight size={19} /></button>
              </>
            )}
          </form>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-main">
          <div className="footer-brand">
            <a className="wordmark footer-wordmark" href="#">
              {storefrontSettings.logoUrl
                ? <img src={storefrontSettings.logoUrl} alt={storefrontSettings.storeName} />
                : <>{storefrontSettings.storeName}<span className="wordmark-mark">.</span></>}
              <small>BEAUTY HOUSE</small>
            </a>
            <p>Considered beauty.<br />Collected with care in Addis Ababa.</p>
            <div className="social-links"><a href="#instagram">INSTAGRAM</a><a href="#tiktok">TIKTOK</a></div>
          </div>
          <div className="footer-column"><span className="footer-title">DISCOVER</span><a href="#collection">Shop all</a><a href="#categories">Fragrance</a><a href="#categories">Skincare</a><a href="#categories">Makeup</a></div>
          <div className="footer-column"><span className="footer-title">HERE TO HELP</span><a href="#contact">Contact us</a><a href="#delivery">Delivery & returns</a><a href="#faq">Frequently asked questions</a><a href="#track">Track your order</a></div>
          <div className="footer-column footer-contact"><span className="footer-title">COME SAY HELLO</span><span>Addis Ababa, Ethiopia</span>{storefrontSettings.supportEmail && <a href={`mailto:${storefrontSettings.supportEmail}`}>{storefrontSettings.supportEmail}</a>}{storefrontSettings.supportPhone && <a href={`tel:${storefrontSettings.supportPhone}`}>{storefrontSettings.supportPhone}</a>}{!storefrontSettings.supportEmail && !storefrontSettings.supportPhone && <span>Contact details will be updated by the store.</span>}</div>
        </div>
        <div className="footer-bottom"><span>© {new Date().getFullYear()} AUREL BEAUTY HOUSE</span><span>MADE WITH INTENTION IN ETHIOPIA</span><a href="#privacy">PRIVACY & TERMS</a></div>
      </footer>

      {searchOpen && (
        <div className="overlay search-overlay" role="dialog" aria-modal="true" aria-label="Search products">
          <button className="overlay-close" onClick={() => setSearchOpen(false)} aria-label="Close search"><X size={21} /></button>
          <div className="search-panel">
            <div className="eyebrow">FIND YOUR NEXT FAVOURITE</div>
            <div className="search-input-wrap"><Search size={21} /><input autoFocus placeholder="Search fragrance, skincare, brands..." value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { setSearchOpen(false); scrollToProducts() } }} /><button onClick={() => { setSearchOpen(false); scrollToProducts() }} aria-label="Show search results"><ArrowRight size={19} /></button></div>
            <div className="popular-searches">POPULAR: <button onClick={() => setSearch('Dior')}>DIOR</button><button onClick={() => setSearch('Yves Saint Laurent')}>YSL</button><button onClick={() => setSearch('Skincare')}>SKINCARE</button></div>
          </div>
        </div>
      )}

      {cartOpen && (
        <div className="overlay drawer-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setCartOpen(false) }}>
          <aside className="cart-drawer" role="dialog" aria-modal="true" aria-label="Shopping bag">
            <div className="drawer-heading"><div><div className="eyebrow">YOUR EDIT</div><h2>Your bag <span>({cartCount})</span></h2></div><button className="icon-button" onClick={() => setCartOpen(false)} aria-label="Close shopping bag"><X size={20} /></button></div>
            {transferOrder ? (
              <section className="transfer-confirmation" role="status" aria-label={transferPaymentVerified ? 'Verified payment order' : 'Pending manual transfer order'}>
                {transferPaymentVerified ? (
                  <>
                    <div className="transfer-status">PAYMENT VERIFIED</div>
                    <h3>Congratulations! Your payment is confirmed.</h3>
                  </>
                ) : (
                  <>
                    <div className="transfer-status">ORDER RECEIVED · PAYMENT PENDING</div>
                    <h3>Thank you for your order.</h3>
                  </>
                )}
                <p>Order reference <strong>{transferOrder.order.orderNumber}</strong></p>
                <div className="transfer-items">
                  {transferOrder.order.items.map((item) => <span key={item.sku}>{item.productName} × {item.quantity}</span>)}
                </div>
                <div className="transfer-subtotal"><span>PRODUCT SUBTOTAL · DELIVERY TO BE CONFIRMED</span><strong>{money(Number(transferOrder.order.subtotal))}</strong></div>
                {!transferPaymentVerified && (
                  <>
                    <div className="transfer-bank-details">
                      <span>ACCOUNT HOLDER</span><strong>{transferOrder.paymentInstructions.accountName}</strong>
                      <span>{transferOrder.paymentInstructions.recipientLabel.toUpperCase()}</span><strong>{transferOrder.paymentInstructions.recipient}</strong>
                    </div>
                    <p className="transfer-warning">{transferOrder.paymentInstructions.message}</p>
                  </>
                )}
                {transferPaymentVerified
                  ? <p className="transfer-success">AUREL has verified your transfer. Your order can now be processed.</p>
                  : <p className="transfer-no-payment">No payment has been received or marked paid.</p>}
                {paymentStatusError && <p className="form-error" role="alert">{paymentStatusError}</p>}
                <button className="button button-outline transfer-close" onClick={() => { setTransferOrder(null); setCartOpen(false) }}>CLOSE</button>
              </section>
            ) : cart.length === 0 ? (
              <div className="cart-empty"><ShoppingBag size={28} /><p>Your bag is waiting for something lovely.</p><button className="button button-dark" onClick={() => { setCartOpen(false); scrollToProducts() }}>DISCOVER THE COLLECTION <ArrowRight size={15} /></button></div>
            ) : (
              <>
                <div className="cart-lines">
                  {cart.map(({ product, quantity }) => (
                    <div className="cart-line" key={product.id}>
                      <img src={product.image} alt="" />
                      <div className="cart-line-details"><span className="product-brand">{product.brand}</span><span className="cart-line-type">{product.category}</span><strong>{product.name}</strong><span>{product.size}</span><div className="quantity-control"><button onClick={() => changeQuantity(product.id, -1)} aria-label={`Decrease ${product.name} quantity`}><Minus size={13} /></button><span>{quantity}</span><button disabled={product.live && quantity >= (product.stock ?? 0)} onClick={() => changeQuantity(product.id, 1)} aria-label={`Increase ${product.name} quantity`}><Plus size={13} /></button></div></div>
                      <strong className="cart-line-price">{money(product.price * quantity)}</strong>
                    </div>
                  ))}
                </div>
                <div className="cart-summary">
                  {cartError && <p className="checkout-notice" role="alert">{cartError}</p>}
                  <div><span>Subtotal</span><strong>{money(cartTotal)}</strong></div>
                  <p>Delivery calculated at checkout.</p>
                  <fieldset className="payment-options">
                    <legend>PAYMENT METHOD</legend>
                    {paymentMethods.map((method) => (
                      <label key={method.id} className="payment-option">
                        <input
                          type="radio"
                          name="payment-method"
                          value={method.id}
                          checked={selectedPaymentMethod === method.id}
                          disabled={!method.enabled}
                          onChange={() => setSelectedPaymentMethod(method.id)}
                        />
                        <span>{method.name}</span>
                        <small>{method.enabled ? 'Available' : 'Provider setup required'}</small>
                      </label>
                    ))}
                  </fieldset>
                  {checkoutNotice && <p className="checkout-notice" role="status">Payment is unavailable until a verified method and active administrator are configured. No payment has been taken.</p>}
                  <button className="button button-dark checkout-button" onClick={() => void startCheckout()}>CHECKOUT <ArrowRight size={15} /></button>
                  <span className="secure-note">{paymentMethods.some((method) => method.enabled) ? 'TRANSFERS REQUIRE MANUAL ADMIN VERIFICATION' : 'PAYMENTS ARE NOT YET CONFIGURED'}</span>
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {accountOpen && (
        <div className="overlay account-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setAccountOpen(false) }}>
          <section className="account-modal" role="dialog" aria-modal="true" aria-label="Customer account">
            <button className="overlay-close" onClick={() => setAccountOpen(false)} aria-label="Close account"><X size={21} /></button>
            <div className="eyebrow">YOUR AUREL ACCOUNT</div>
            {user ? (
              <>
                <h2>Welcome, <em>{user.name}</em></h2>
                <p className="account-contact">{user.email || user.phone}</p>
                {user.addresses?.map((address) => (
                  <p className="account-address" key={`${address.city}-${address.street}`}>
                    Delivery address · {address.street}, {address.city}
                  </p>
                ))}
                <button className="button button-outline account-submit" onClick={async () => {
                  try {
                    await apiRequest<void>('/auth/logout', { method: 'POST' })
                    setUser(null)
                    setCart([])
                    setAccountOpen(false)
                    setAdminOpen(false)
                  } catch (error) {
                    setAccountError(error instanceof Error ? error.message : 'Could not sign out.')
                  }
                }}>SIGN OUT</button>
                {accountError && <p className="form-error" role="alert">{accountError}</p>}
              </>
            ) : (
              <>
                <h2>{accountMode === 'register' ? 'Create your account.' : 'Welcome back.'}</h2>
                <div className="account-tabs">
                  <button className={accountMode === 'register' ? 'selected' : ''} onClick={() => { setAccountMode('register'); setAccountError('') }}>REGISTER</button>
                  <button className={accountMode === 'login' ? 'selected' : ''} onClick={() => { setAccountMode('login'); setAccountError('') }}>SIGN IN</button>
                </div>
                <form className="account-form" onSubmit={submitAccount}>
                  {accountMode === 'register' ? (
                    <>
                      <label>Full name<input name="name" autoComplete="name" required minLength={2} /></label>
                      <label>Email address <span>(optional)</span><input name="email" type="email" autoComplete="email" /></label>
                      <label>Phone number<input name="phone" type="tel" autoComplete="tel" placeholder="+251..." required /></label>
                      <label>Password <span>(12 characters minimum)</span><input name="password" type="password" autoComplete="new-password" minLength={12} required /></label>
                      <div className="address-form-heading">DELIVERY LOCATION · ETHIOPIA</div>
                      <div className="address-form-grid">
                        <label>City<input name="city" autoComplete="address-level2" defaultValue="Addis Ababa" required /></label>
                        <label>Sub-city<input name="subCity" autoComplete="address-level1" /></label>
                      </div>
                      <label>Street / area<input name="street" autoComplete="street-address" required /></label>
                      <label>Nearby landmark <span>(optional)</span><input name="landmark" /></label>
                    </>
                  ) : (
                    <>
                      <label>Email or phone<input name="identifier" autoComplete="username" required /></label>
                      <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
                    </>
                  )}
                  {accountError && <p className="form-error" role="alert">{accountError}</p>}
                  <button className="button button-dark account-submit" type="submit">
                    {accountMode === 'register' ? 'CREATE ACCOUNT' : 'SIGN IN'} <ArrowRight size={15} />
                  </button>
                  <p className="account-security">Your password is securely hashed by the AUREL API. We never store payment card details.</p>
                </form>
              </>
            )}
          </section>
        </div>
      )}

      {quickView && (
        <div className="overlay quick-view-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setQuickView(null) }}>
          <div className="quick-view-modal" role="dialog" aria-modal="true" aria-label={`${quickView.name} details`}>
            <button className="overlay-close" onClick={() => setQuickView(null)} aria-label="Close product details"><X size={21} /></button>
            <div className="quick-view-image"><img src={quickView.image} alt={`${quickView.name} by ${quickView.brand}`} /></div>
            <div className="quick-view-copy">
              <div className="eyebrow">{quickView.brand}</div>
              <h2>{quickView.name}</h2>
              <div className="quick-rating">{quickView.rating > 0 ? `★ ${quickView.rating}` : 'New'} <span>({quickView.reviews} reviews)</span></div>
              <div className="quick-price">{money(quickView.price)} <span>{quickView.size}</span></div>
              {quickView.samplePrice && <span className="sample-price-note quick-sample-price">ILLUSTRATIVE SAMPLE PRICE · ETB</span>}
              <p>{quickView.description}</p>
              <div className="notes-list"><span>THE NOTES</span>{quickView.notes.map((note) => <i key={note}>{note}</i>)}</div>
              {quickView.live && quickView.stock === 0 && <span className="out-of-stock-note">OUT OF STOCK · This sample cannot be purchased.</span>}
              <button className="button button-dark quick-add" disabled={quickView.live && (quickView.stock === 0 || (cart.find((line) => line.product.id === quickView.id)?.quantity ?? 0) >= (quickView.stock ?? 0))} onClick={async () => { const added = await addToCart(quickView); if (added) setQuickView(null) }}>
                ADD TO BAG — {money(quickView.price)} <ShoppingBag size={16} />
              </button>
              <span className="authenticity-note"><Check size={14} /> AUTHENTIC, THOUGHTFULLY SOURCED</span>
              {quickView.live && user && (
                <form className="product-review-form" onSubmit={(event) => void submitProductReview(event)}>
                  <h3>Share your experience</h3>
                  <label>Rating
                    <select value={reviewRating} onChange={(event) => setReviewRating(event.target.value)}>
                      <option value="5">5 — Loved it</option><option value="4">4 — Very good</option><option value="3">3 — Good</option><option value="2">2 — Fair</option><option value="1">1 — Needs improvement</option>
                    </select>
                  </label>
                  <label>Title <span>(optional)</span><input value={reviewTitle} onChange={(event) => setReviewTitle(event.target.value)} maxLength={120} /></label>
                  <label>Your feedback<textarea value={reviewBody} onChange={(event) => setReviewBody(event.target.value)} required minLength={10} maxLength={2000} rows={3} /></label>
                  {reviewError && <p className="form-error" role="alert">{reviewError}</p>}
                  {reviewNotice && <p className="admin-message admin-success" role="status">{reviewNotice}</p>}
                  <button className="button button-outline" type="submit" disabled={reviewSaving}>{reviewSaving ? 'SUBMITTING…' : 'SUBMIT REVIEW'}</button>
                  <span className="account-security">Reviews are accepted from verified purchasers and published after moderation.</span>
                </form>
              )}
              {quickView.live && !user && <p className="account-security">Sign in after purchase to leave feedback. Reviews are moderated before publication.</p>}
            </div>
          </div>
        </div>
      )}

      {adminOpen && user?.role === 'ADMIN' && (
        <AdminDashboard
          onClose={() => setAdminOpen(false)}
          adminUser={user}
          onAdminUserChange={(updated) => setUser((current) => current ? { ...current, ...updated } : current)}
          onCatalogRefresh={refreshCatalog}
          onBrandUpdate={({ storeName, logoUrl }) => {
            setStorefrontSettings((current) => ({ ...current, storeName, logoUrl }))
            setStorefrontSettingsError('')
          }}
        />
      )}

      <button className={`assistant-launcher${assistantOpen ? ' assistant-launcher-hidden' : ''}`} onClick={() => setAssistantOpen(true)} aria-label="Open AUREL shopping assistant">
        <MessageCircle size={20} /><span>ASK AUREL</span>
      </button>
      {assistantOpen && (
        <section className="assistant-panel" role="dialog" aria-modal="false" aria-label="AUREL shopping assistant">
          <div className="assistant-heading">
            <div><span className="assistant-orb"><Sparkles size={15} /></span><div><strong>{isAmharic ? 'የAUREL ድጋፍ' : 'AUREL STORE SUPPORT'}</strong><small>{isAmharic ? 'ከቀጥታ የመደብር መረጃ' : 'Answers grounded in live store data'}</small></div></div>
            <button className="icon-button" onClick={() => setAssistantOpen(false)} aria-label="Close assistant"><X size={19} /></button>
          </div>
          <div className="assistant-messages" aria-live="polite">
            {assistantMessages.length === 0 && <p className="assistant-welcome">{isAmharic ? 'ስለ ምርቶች፣ ዋጋ፣ ክምችት፣ ክፍያ፣ ማድረስ ወይም ትዕዛዝዎ ይጠይቁ። የታተመ መረጃ ከሌለ በግልጽ እነግርዎታለሁ።' : 'Ask about products, current ETB prices and stock, payments, delivery, returns, or your orders. If the store has not published an answer, I will say so.'}</p>}
            {assistantMessages.map((message, index) => (
              <div className={`assistant-message assistant-${message.role}`} key={`${message.role}-${index}`}>
                <p>{message.text}</p>
                {message.products?.map((product) => (
                  <button className="assistant-product" key={product.id} onClick={() => { setQuickView(product); setAssistantOpen(false) }}>
                    <span>{product.name}<small>{product.brand}{product.size ? ` · ${product.size}` : ''} · {product.stock === 0 ? (isAmharic ? 'ክምችት የለም' : 'OUT OF STOCK') : `${product.stock ?? 0} ${isAmharic ? 'በክምችት' : 'IN STOCK'}`}{product.sampleProduct ? ` · ${isAmharic ? 'ናሙና' : 'SAMPLE'}` : ''}</small></span>
                    <strong>{money(product.price)}{product.samplePrice && <small>{isAmharic ? 'ግምታዊ የናሙና ዋጋ' : 'Illustrative sample price'}</small>}</strong>
                  </button>
                ))}
              </div>
            ))}
            {assistantBusy && <p className="assistant-thinking">{isAmharic ? 'የመደብሩን መረጃ በመፈተሽ ላይ…' : 'Checking live store information…'}</p>}
          </div>
          {assistantError && <p className="assistant-error" role="alert">{assistantError}</p>}
          <form className="assistant-form" onSubmit={(event) => { event.preventDefault(); void submitAssistantMessage() }}>
            <button type="button" className="assistant-mic" onClick={startVoiceAssistant} aria-label="Ask by voice"><Mic size={17} /></button>
            <input value={assistantInput} onChange={(event) => setAssistantInput(event.target.value)} placeholder={isAmharic ? 'ስለ AUREL ይጠይቁ...' : 'Ask AUREL store support...'} aria-label="Ask AUREL assistant" />
            <button type="submit" disabled={!assistantInput.trim() || assistantBusy} aria-label="Send message"><Send size={16} /></button>
          </form>
          <small className="assistant-disclaimer">{isAmharic ? 'መልሶች ከቀጥታ የመደብር መረጃ ይመጣሉ። ያልታተመ መረጃ አንገምትም።' : 'Answers use live store data. Unpublished information is not guessed.'}</small>
        </section>
      )}
    </div>
  )
}

export default App
