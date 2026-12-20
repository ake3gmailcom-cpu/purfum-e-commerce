import { useEffect, useState, type FormEvent } from 'react'
import { Archive, ArrowUpRight, Check, CircleAlert, Clock3, CreditCard, LayoutDashboard, MessageSquare, Package, PackagePlus, Pencil, Settings2, ShieldCheck, ShoppingBag, TrendingUp, Users, X } from 'lucide-react'
import { apiRequest } from './api'
import './AdminDashboard.css'

type AdminProduct = {
  id: string
  sku: string
  name: string
  brand: string
  category: string
  description: string
  price: string
  originalPrice: string | null
  size: string | null
  genderUsage: string | null
  stock: number
  lowStockThreshold: number
  status: 'ACTIVE' | 'ARCHIVED'
  sampleProduct: boolean
  samplePrice: boolean
  sampleReviewStatus: 'PENDING' | 'APPROVED' | 'REJECTED'
  sourceUrl: string | null
  sourceName: string | null
  images: { url: string; altText: string | null }[]
}

type AdminOrder = {
  id: string
  orderNumber: string
  status: string
  subtotal: string
  deliveryFee: string
  total: string
  items: { productName: string; quantity: number }[]
  customer: { name: string; phone: string }
  address: {
    recipient?: string
    phone?: string
    city?: string
    subCity?: string | null
    street?: string
    landmark?: string | null
  }
  paymentAmount: string | null
  payment: {
    method: string
    status: string
    transactionReference: string | null
    verifiedAt: string | null
  } | null
}

type AdminCustomer = {
  id: string
  name: string
  email: string | null
  phone: string
  isActive: boolean
  createdAt: string
  _count: { orders: number; reviews: number }
  addresses: { city: string; subCity: string | null }[]
}

type AdminReview = {
  id: string
  rating: number
  title: string | null
  body: string
  isVisible: boolean
  createdAt: string
  user: { id: string; name: string }
  product: { id: string; name: string; brand: { name: string } }
}

type StoreSettings = {
  storeName: string
  announcement: string
  logoUrl: string
  heroEyebrowEn: string
  heroTitleEn: string
  heroAccentEn: string
  heroSubtitleEn: string
  heroCtaEn: string
  heroEyebrowAm: string
  heroTitleAm: string
  heroAccentAm: string
  heroSubtitleAm: string
  heroCtaAm: string
  heroImageUrl: string
  supportEmail: string
  supportPhone: string
  telebirrEnabled: boolean
  telebirrAccountName: string
  telebirrRecipient: string
  cbeBirrEnabled: boolean
  cbeBirrAccountName: string
  cbeBirrRecipient: string
  bankTransferEnabled: boolean
  cbeBankAccountName: string
  cbeBankAccountNumber: string
}

type AdminTab = 'dashboard' | 'catalog' | 'orders' | 'customers' | 'feedback' | 'settings' | 'profile'

const blankSettings: StoreSettings = {
  storeName: 'AUREL Beauty House',
  announcement: 'THOUGHTFUL DELIVERY · ADDIS ABABA, ETHIOPIA',
  logoUrl: '',
  heroEyebrowEn: '',
  heroTitleEn: '',
  heroAccentEn: '',
  heroSubtitleEn: '',
  heroCtaEn: '',
  heroEyebrowAm: '',
  heroTitleAm: '',
  heroAccentAm: '',
  heroSubtitleAm: '',
  heroCtaAm: '',
  heroImageUrl: '',
  supportEmail: '',
  supportPhone: '',
  telebirrEnabled: false,
  telebirrAccountName: '',
  telebirrRecipient: '',
  cbeBirrEnabled: false,
  cbeBirrAccountName: '',
  cbeBirrRecipient: '',
  bankTransferEnabled: false,
  cbeBankAccountName: '',
  cbeBankAccountNumber: '',
}

type ProductForm = {
  sku: string
  name: string
  brand: string
  category: string
  description: string
  price: string
  originalPrice: string
  size: string
  genderUsage: string
  stock: string
  lowStockThreshold: string
  status: 'ACTIVE' | 'ARCHIVED'
  sampleProduct: boolean
  samplePrice: boolean
  sampleReviewStatus: 'PENDING' | 'APPROVED' | 'REJECTED'
  sourceUrl: string
  sourceName: string
  imageUrl: string
  stockReason: string
}

const emptyForm = (): ProductForm => ({
  sku: '',
  name: '',
  brand: '',
  category: '',
  description: '',
  price: '',
  originalPrice: '',
  size: '',
  genderUsage: '',
  stock: '0',
  lowStockThreshold: '5',
  status: 'ARCHIVED',
  sampleProduct: false,
  samplePrice: false,
  sampleReviewStatus: 'APPROVED',
  sourceUrl: '',
  sourceName: '',
  imageUrl: '',
  stockReason: 'Initial verified count',
})

const formatPrice = (value: string) => new Intl.NumberFormat('en-ET', {
  style: 'currency',
  currency: 'ETB',
  maximumFractionDigits: 2,
}).format(Number(value))

function AdminOrderRow({ order, onUpdate }: { order: AdminOrder; onUpdate: (order: AdminOrder) => void }) {
  const [deliveryFee, setDeliveryFee] = useState(order.deliveryFee)
  const [transactionReference, setTransactionReference] = useState('')
  const [amountReceived, setAmountReceived] = useState(order.paymentAmount ?? order.total)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const updateDeliveryFee = async () => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await apiRequest<{ order: Partial<AdminOrder> }>(`/admin/orders/${order.id}/delivery-fee`, {
        method: 'PATCH',
        body: JSON.stringify({ deliveryFee: Number(deliveryFee) }),
      })
      const updated = { ...order, ...result.order, paymentAmount: result.order.total ?? order.paymentAmount }
      mergeOrder(updated)
      setAmountReceived(updated.paymentAmount ?? updated.total)
      setNotice('Delivery fee saved. Wait for the customer to confirm the final total.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not update delivery fee.')
    } finally {
      setBusy(false)
    }
  }

  const verifyTransfer = async () => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await apiRequest<{ order: AdminOrder }>(`/admin/orders/${order.id}/verify-payment`, {
        method: 'POST',
        body: JSON.stringify({
          transactionReference: transactionReference.trim(),
          amountReceived: Number(amountReceived),
        }),
      })
      mergeOrder(result.order)
      setNotice('Transfer verified and order marked paid.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not verify transfer.')
    } finally {
      setBusy(false)
    }
  }

  const cancelOrder = async () => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await apiRequest<{ order: AdminOrder }>(`/admin/orders/${order.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({}),
      })
      mergeOrder(result.order)
      setNotice('Order cancelled and reserved stock released.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not cancel order.')
    } finally {
      setBusy(false)
    }
  }

  const pending = order.status === 'PENDING' && order.payment?.status === 'PENDING'
  const address = [order.address.street, order.address.subCity, order.address.city].filter(Boolean).join(', ')
  const mergeOrder = (updated: Partial<AdminOrder>) => onUpdate({
    ...order,
    ...updated,
    customer: order.customer,
    address: order.address,
    payment: updated.payment ?? order.payment,
    paymentAmount: updated.total ?? order.paymentAmount,
  })

  return (
    <article className="admin-order-card">
      <div className="admin-order-heading">
        <div><strong>{order.orderNumber}</strong><span>{order.customer.name} · {order.customer.phone}</span></div>
        <div className="admin-order-payment-state">
          <span>{order.payment?.method.replaceAll('_', ' ') ?? 'NO PAYMENT'}</span>
          <span className={`admin-status ${order.status === 'PAID' ? 'is-published' : ''}`}>{order.status} · {order.payment?.status ?? 'NO PAYMENT'}</span>
        </div>
      </div>
      <p className="admin-order-address">{order.address.recipient} · {address}</p>
      <div className="admin-order-items">{order.items.map((item, index) => <span key={`${order.id}-${index}`}>{item.productName} × {item.quantity}</span>)}</div>
      <div className="admin-order-totals">
        <span>Items {formatPrice(order.subtotal)}</span>
        <span>Delivery {formatPrice(order.deliveryFee)}</span>
        <strong>Total {formatPrice(order.total)}</strong>
      </div>
      {order.payment?.transactionReference && <p className="admin-order-reference">Transfer reference: {order.payment.transactionReference}</p>}
      {pending && (
        <div className="admin-order-actions">
          <label>Delivery fee (ETB)<input type="number" min="0" step="0.01" value={deliveryFee} onChange={(event) => setDeliveryFee(event.target.value)} /></label>
          <button className="button button-outline" disabled={busy} onClick={() => void updateDeliveryFee()}>SAVE FEE</button>
          <label>Bank transaction reference<input value={transactionReference} onChange={(event) => setTransactionReference(event.target.value)} minLength={4} maxLength={100} /></label>
          <label>Amount received (ETB)<input type="number" min="0.01" step="0.01" value={amountReceived} onChange={(event) => setAmountReceived(event.target.value)} /></label>
          <button className="button button-dark" disabled={busy || !transactionReference.trim()} onClick={() => void verifyTransfer()}>VERIFY TRANSFER</button>
          <button className="admin-cancel-button" disabled={busy} onClick={() => void cancelOrder()}>CANCEL ORDER · RELEASE STOCK</button>
          <p>Only verify after confirming the matching deposit with the selected payment provider.</p>
        </div>
      )}
      {error && <p className="admin-message admin-error" role="alert">{error}</p>}
      {notice && <p className="admin-message admin-success" role="status"><Check size={14} /> {notice}</p>}
    </article>
  )
}

export default function AdminDashboard({
  onClose,
  adminUser,
  onAdminUserChange,
  onCatalogRefresh,
  onBrandUpdate,
}: {
  onClose: () => void
  adminUser: { id: string; name: string; email: string | null; phone: string }
  onAdminUserChange: (user: { id: string; name: string; email: string | null; phone: string }) => void
  onCatalogRefresh: () => Promise<void>
  onBrandUpdate: (brand: { storeName: string; logoUrl: string | null }) => void
}) {
  const [products, setProducts] = useState<AdminProduct[]>([])
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [customers, setCustomers] = useState<AdminCustomer[]>([])
  const [reviews, setReviews] = useState<AdminReview[]>([])
  const [settings, setSettings] = useState<StoreSettings>(blankSettings)
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard')
  const [form, setForm] = useState<ProductForm>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [ordersLoading, setOrdersLoading] = useState(true)
  const [ordersError, setOrdersError] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [customersError, setCustomersError] = useState('')
  const [reviewsError, setReviewsError] = useState('')
  const [settingsError, setSettingsError] = useState('')
  const [profileError, setProfileError] = useState('')
  const [settingsNotice, setSettingsNotice] = useState('')
  const [profileNotice, setProfileNotice] = useState('')
  const [settingsSaving, setSettingsSaving] = useState(false)
  const [uploadingImage, setUploadingImage] = useState<'product' | 'logo' | null>(null)
  const [profileSaving, setProfileSaving] = useState(false)
  const [adminName, setAdminName] = useState(adminUser.name)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  useEffect(() => {
    let active = true
    apiRequest<{ items: AdminProduct[] }>('/admin/products')
      .then(({ items }) => { if (active) setProducts(items) })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not load products.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    apiRequest<{ items: AdminCustomer[] }>('/admin/customers')
      .then(({ items }) => { if (active) setCustomers(items) })
      .catch((reason: unknown) => {
        if (active) setCustomersError(reason instanceof Error ? reason.message : 'Could not load customer accounts.')
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    apiRequest<{ items: AdminReview[] }>('/admin/reviews')
      .then(({ items }) => { if (active) setReviews(items) })
      .catch((reason: unknown) => {
        if (active) setReviewsError(reason instanceof Error ? reason.message : 'Could not load customer feedback.')
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    apiRequest<{ settings: Partial<StoreSettings> }>('/admin/settings')
      .then(({ settings: saved }) => {
        if (active) setSettings({
          ...blankSettings,
          ...saved,
          logoUrl: saved.logoUrl ?? '',
          heroEyebrowEn: saved.heroEyebrowEn ?? '',
          heroTitleEn: saved.heroTitleEn ?? '',
          heroAccentEn: saved.heroAccentEn ?? '',
          heroSubtitleEn: saved.heroSubtitleEn ?? '',
          heroCtaEn: saved.heroCtaEn ?? '',
          heroEyebrowAm: saved.heroEyebrowAm ?? '',
          heroTitleAm: saved.heroTitleAm ?? '',
          heroAccentAm: saved.heroAccentAm ?? '',
          heroSubtitleAm: saved.heroSubtitleAm ?? '',
          heroCtaAm: saved.heroCtaAm ?? '',
          heroImageUrl: saved.heroImageUrl ?? '',
          supportEmail: saved.supportEmail ?? '',
          supportPhone: saved.supportPhone ?? '',
          telebirrAccountName: saved.telebirrAccountName ?? '',
          telebirrRecipient: saved.telebirrRecipient ?? '',
          cbeBirrAccountName: saved.cbeBirrAccountName ?? '',
          cbeBirrRecipient: saved.cbeBirrRecipient ?? '',
          cbeBankAccountName: saved.cbeBankAccountName ?? '',
          cbeBankAccountNumber: saved.cbeBankAccountNumber ?? '',
        })
      })
      .catch((reason: unknown) => {
        if (active) setSettingsError(reason instanceof Error ? reason.message : 'Could not load store settings.')
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    apiRequest<{ items: AdminOrder[] }>('/admin/orders')
      .then(({ items }) => { if (active) setOrders(items) })
      .catch((reason: unknown) => {
        if (active) setOrdersError(reason instanceof Error ? reason.message : 'Could not load orders.')
      })
      .finally(() => { if (active) setOrdersLoading(false) })
    return () => { active = false }
  }, [])

  const setField = <K extends keyof ProductForm>(key: K, value: ProductForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const setSetting = <K extends keyof StoreSettings>(key: K, value: StoreSettings[K]) => {
    setSettings((current) => ({ ...current, [key]: value }))
  }

  const uploadImage = async (file: File, target: 'product' | 'logo') => {
    const supportedTypes = ['image/jpeg', 'image/png', 'image/webp']
    if (!supportedTypes.includes(file.type)) {
      const message = 'Choose a JPEG, PNG, or WebP image.'
      if (target === 'product') setError(message)
      else setSettingsError(message)
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      const message = 'Image files must be 5 MB or smaller.'
      if (target === 'product') setError(message)
      else setSettingsError(message)
      return
    }

    if (target === 'product') {
      setError('')
      setNotice('')
    } else {
      setSettingsError('')
      setSettingsNotice('')
    }
    setUploadingImage(target)
    try {
      const result = await apiRequest<{ url: string }>('/admin/uploads', {
        method: 'POST',
        headers: { 'Content-Type': file.type },
        body: file,
      })
      if (target === 'product') {
        setField('imageUrl', result.url)
        setNotice('Product photo uploaded. Save the product to publish the image.')
      } else {
        setSetting('logoUrl', result.url)
        setSettingsNotice('Logo uploaded. Save store settings to publish it.')
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Could not upload this image.'
      if (target === 'product') setError(message)
      else setSettingsError(message)
    } finally {
      setUploadingImage(null)
    }
  }

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSettingsSaving(true)
    setSettingsError('')
    setSettingsNotice('')
    try {
      const response = await apiRequest<{ settings: StoreSettings }>('/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      })
      setSettings({
        ...response.settings,
        logoUrl: response.settings.logoUrl ?? '',
        heroEyebrowEn: response.settings.heroEyebrowEn ?? '',
        heroTitleEn: response.settings.heroTitleEn ?? '',
        heroAccentEn: response.settings.heroAccentEn ?? '',
        heroSubtitleEn: response.settings.heroSubtitleEn ?? '',
        heroCtaEn: response.settings.heroCtaEn ?? '',
        heroEyebrowAm: response.settings.heroEyebrowAm ?? '',
        heroTitleAm: response.settings.heroTitleAm ?? '',
        heroAccentAm: response.settings.heroAccentAm ?? '',
        heroSubtitleAm: response.settings.heroSubtitleAm ?? '',
        heroCtaAm: response.settings.heroCtaAm ?? '',
        heroImageUrl: response.settings.heroImageUrl ?? '',
        supportEmail: response.settings.supportEmail ?? '',
        supportPhone: response.settings.supportPhone ?? '',
        telebirrAccountName: response.settings.telebirrAccountName ?? '',
        telebirrRecipient: response.settings.telebirrRecipient ?? '',
        cbeBirrAccountName: response.settings.cbeBirrAccountName ?? '',
        cbeBirrRecipient: response.settings.cbeBirrRecipient ?? '',
        cbeBankAccountName: response.settings.cbeBankAccountName ?? '',
        cbeBankAccountNumber: response.settings.cbeBankAccountNumber ?? '',
      })
      onBrandUpdate({
        storeName: response.settings.storeName,
        logoUrl: response.settings.logoUrl ?? null,
      })
      setSettingsNotice('Homepage, store and payment settings saved.')
    } catch (reason) {
      setSettingsError(reason instanceof Error ? reason.message : 'Could not save store settings.')
    } finally {
      setSettingsSaving(false)
    }
  }

  const saveAdminName = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setProfileSaving(true)
    setProfileError('')
    setProfileNotice('')
    try {
      const response = await apiRequest<{ user: typeof adminUser }>('/admin/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: adminName }),
      })
      onAdminUserChange(response.user)
      setProfileNotice('Administrator display name updated.')
    } catch (reason) {
      setProfileError(reason instanceof Error ? reason.message : 'Could not update the administrator name.')
    } finally {
      setProfileSaving(false)
    }
  }

  const changeAdminPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setProfileError('')
    setProfileNotice('')
    if (newPassword !== confirmPassword) {
      setProfileError('The new passwords do not match.')
      return
    }
    setProfileSaving(true)
    try {
      await apiRequest<void>('/admin/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setProfileNotice('Password changed. Sign out and back in on other devices.')
    } catch (reason) {
      setProfileError(reason instanceof Error ? reason.message : 'Could not change the password.')
    } finally {
      setProfileSaving(false)
    }
  }

  const setReviewVisibility = async (review: AdminReview, isVisible: boolean) => {
    setReviewsError('')
    try {
      await apiRequest<{ review: { id: string; isVisible: boolean } }>(`/admin/reviews/${review.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isVisible }),
      })
      setReviews((current) => current.map((item) => item.id === review.id ? { ...item, isVisible } : item))
    } catch (reason) {
      setReviewsError(reason instanceof Error ? reason.message : 'Could not update review visibility.')
    }
  }

  const startEditing = (product: AdminProduct) => {
    setError('')
    setNotice('')
    setEditingId(product.id)
    setForm({
      sku: product.sku,
      name: product.name,
      brand: product.brand,
      category: product.category,
      description: product.description,
      price: product.price,
      originalPrice: product.originalPrice ?? '',
      size: product.size ?? '',
      genderUsage: product.genderUsage ?? '',
      stock: String(product.stock),
      lowStockThreshold: String(product.lowStockThreshold),
      status: product.status,
      sampleProduct: product.sampleProduct,
      samplePrice: product.samplePrice,
      sampleReviewStatus: product.sampleReviewStatus,
      sourceUrl: product.sourceUrl ?? '',
      sourceName: product.sourceName ?? '',
      imageUrl: product.images[0]?.url ?? '',
      stockReason: 'Verified stock count update',
    })
  }

  const submitProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    const payload = {
      sku: form.sku.trim(),
      name: form.name.trim(),
      brand: form.brand.trim(),
      category: form.category.trim(),
      description: form.description.trim(),
      price: Number(form.price),
      originalPrice: form.originalPrice.trim() ? Number(form.originalPrice) : null,
      size: form.size.trim() || null,
      genderUsage: form.genderUsage.trim() || null,
      stock: Number(form.stock),
      lowStockThreshold: Number(form.lowStockThreshold),
      status: form.status,
      sampleProduct: form.sampleProduct,
      samplePrice: form.samplePrice,
      sampleReviewStatus: form.sampleReviewStatus,
      sourceUrl: form.sourceUrl.trim(),
      sourceName: form.sourceName.trim(),
      imageUrl: form.imageUrl.trim(),
      stockReason: form.stockReason.trim(),
    }

    try {
      const path = editingId ? `/admin/products/${editingId}` : '/admin/products'
      const product = await apiRequest<{ product: AdminProduct }>(path, {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      })
      setProducts((current) => editingId
        ? current.map((item) => item.id === product.product.id ? product.product : item)
        : [product.product, ...current])
      setNotice(editingId ? 'Product details and inventory saved.' : 'Product created. Review its status before publishing.')
      setEditingId(null)
      setForm(emptyForm())
      try {
        await onCatalogRefresh()
      } catch (reason) {
        setError(`Product saved, but the storefront could not refresh: ${reason instanceof Error ? reason.message : 'try reloading the page.'}`)
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save product details.')
    } finally {
      setSaving(false)
    }
  }

  const lowStockCount = products.filter((product) => product.stock <= product.lowStockThreshold).length
  const pendingOrderCount = orders.filter((order) => order.status === 'PENDING').length
  const pendingReviewCount = reviews.filter((review) => !review.isVisible).length
  const paidOrders = orders.filter((order) => order.status === 'PAID' || order.payment?.status === 'VERIFIED')
  const paidRevenue = paidOrders.reduce((sum, order) => sum + Number(order.total || 0), 0)
  const orderStatusCounts = [
    { label: 'Paid', count: paidOrders.length, tone: 'paid' },
    { label: 'Awaiting payment', count: orders.filter((order) => order.status === 'PENDING').length, tone: 'pending' },
    { label: 'Other status', count: orders.filter((order) => order.status !== 'PAID' && order.status !== 'PENDING').length, tone: 'other' },
  ]
  const orderStatusTotal = Math.max(orders.length, 1)
  const topProducts = Object.entries(orders.reduce<Record<string, number>>((totals, order) => {
    order.items.forEach((item) => { totals[item.productName] = (totals[item.productName] ?? 0) + item.quantity })
    return totals
  }, {})).sort((a, b) => b[1] - a[1]).slice(0, 4)
  const recentOrders = orders.slice(0, 5)

  return (
    <div className="admin-overlay" role="presentation">
      <section className={activeTab === "dashboard" ? "admin-panel admin-panel-dashboard" : "admin-panel"} role="dialog" aria-modal="true" aria-labelledby="admin-title">
        <header className="admin-header">
          <div className="admin-heading-copy">
            <div className="eyebrow">{settings.storeName} · MANAGEMENT STUDIO</div>
            <h2 id="admin-title">{activeTab === 'dashboard' ? 'Dashboard overview' : activeTab === 'catalog' ? 'Products & inventory' : activeTab === 'orders' ? 'Orders & payments' : activeTab === 'customers' ? 'Customer accounts' : activeTab === 'feedback' ? 'Customer feedback' : activeTab === 'settings' ? 'Store settings' : 'Administrator profile'}</h2>
            <p>Manage your store, orders and customer experience in one place.</p>
          </div>
          <div className="admin-header-actions">
            <div className="admin-user-chip"><span className="admin-user-avatar">{adminUser.name.trim().charAt(0).toUpperCase()}</span><span><strong>{adminUser.name}</strong><small>Administrator</small></span></div>
            <button className="icon-button admin-close-button" onClick={onClose} aria-label="Close admin dashboard"><X size={19} /></button>
          </div>
        </header>

        <div className="admin-stats" aria-label="Store overview">
          <div><span>PRODUCTS</span><strong>{products.length}</strong></div>
          <div><span>CUSTOMERS</span><strong>{customers.length}</strong></div>
          <div><span>PENDING ORDERS</span><strong>{pendingOrderCount}</strong></div>
          <div><span>LOW STOCK</span><strong>{lowStockCount}</strong></div>
          <div><span>FEEDBACK REVIEW</span><strong>{pendingReviewCount}</strong></div>
        </div>

        <nav className="admin-tabs" aria-label="Admin sections">
          <div className="admin-nav-group">
            <span className="admin-nav-label">CORE NAVIGATION</span>
            <button className={activeTab === 'dashboard' ? 'is-active' : ''} aria-current={activeTab === 'dashboard' ? 'page' : undefined} onClick={() => setActiveTab('dashboard')}><LayoutDashboard size={17}/><span>Dashboard</span></button>
            <button className={activeTab === 'catalog' ? 'is-active' : ''} aria-current={activeTab === 'catalog' ? 'page' : undefined} onClick={() => setActiveTab('catalog')}><Package size={17}/><span>Products</span></button>
            <button className={activeTab === 'orders' ? 'is-active' : ''} aria-current={activeTab === 'orders' ? 'page' : undefined} onClick={() => setActiveTab('orders')}><ShoppingBag size={17}/><span>Orders</span>{pendingOrderCount > 0 ? <b className="admin-nav-count">{pendingOrderCount}</b> : null}</button>
            <button className={activeTab === 'customers' ? 'is-active' : ''} aria-current={activeTab === 'customers' ? 'page' : undefined} onClick={() => setActiveTab('customers')}><Users size={17}/><span>Customers</span></button>
          </div>
          <div className="admin-nav-group">
            <span className="admin-nav-label">CONTENT &amp; SETTINGS</span>
            <button className={activeTab === 'feedback' ? 'is-active' : ''} aria-current={activeTab === 'feedback' ? 'page' : undefined} onClick={() => setActiveTab('feedback')}><MessageSquare size={17}/><span>Reviews</span>{pendingReviewCount > 0 ? <b className="admin-nav-count">{pendingReviewCount}</b> : null}</button>
            <button className={activeTab === 'settings' ? 'is-active' : ''} aria-current={activeTab === 'settings' ? 'page' : undefined} onClick={() => setActiveTab('settings')}><Settings2 size={17}/><span>Store settings</span></button>
            <button className={activeTab === 'profile' ? 'is-active' : ''} aria-current={activeTab === 'profile' ? 'page' : undefined} onClick={() => setActiveTab('profile')}><ShieldCheck size={17}/><span>Admin profile</span></button>
          </div>
        </nav>

        <div className="admin-content">
          {activeTab === 'dashboard' && (
            <section className="admin-overview" aria-label="Dashboard overview">
              <div className="admin-welcome-row">
                <div><span className="eyebrow">YOUR STORE AT A GLANCE</span><h3>Welcome back, {adminUser.name.split(' ')[0]}.</h3><p>Here is what is happening at {settings.storeName} today.</p></div>
                <span className="admin-overview-date">LIVE STORE OVERVIEW</span>
              </div>
              <div className="admin-kpi-grid">
                <article className="admin-kpi-card admin-kpi-featured"><div className="admin-kpi-label"><TrendingUp size={16}/> <span>PAID REVENUE</span></div><strong>{formatPrice(String(paidRevenue))}</strong><small>From {paidOrders.length} paid {paidOrders.length === 1 ? 'order' : 'orders'}</small></article>
                <article className="admin-kpi-card"><div className="admin-kpi-label"><ShoppingBag size={16}/> <span>TOTAL ORDERS</span></div><strong>{orders.length}</strong><small>Orders received</small></article>
                <article className="admin-kpi-card"><div className="admin-kpi-label"><Users size={16}/> <span>CUSTOMERS</span></div><strong>{customers.length}</strong><small>Registered accounts</small></article>
                <article className="admin-kpi-card"><div className="admin-kpi-label"><Clock3 size={16}/> <span>AWAITING ACTION</span></div><strong>{pendingOrderCount + pendingReviewCount}</strong><small>{pendingOrderCount} orders · {pendingReviewCount} reviews</small></article>
              </div>
              <div className="admin-overview-grid">
                <article className="admin-overview-card admin-order-health">
                  <div className="admin-overview-card-heading"><div><span className="eyebrow">OPERATIONS</span><h4>Order activity</h4></div><span className="admin-overview-icon"><CreditCard size={17}/></span></div>
                  <div className="admin-order-health-total"><strong>{orders.length}</strong><span>orders in the system</span></div>
                  <div className="admin-status-bars">
                    {orderStatusCounts.map((item) => <div className="admin-status-bar-row" key={item.label}><div><span>{item.label}</span><strong>{item.count}</strong></div><div className="admin-status-track"><span className={item.tone} style={{ width: (item.count / orderStatusTotal * 100) + '%' }}/></div></div>)}
                  </div>
                  <div className="admin-order-health-foot"><span><CircleAlert size={14}/> {pendingOrderCount} need payment review</span><button onClick={() => setActiveTab('orders')}>View orders <ArrowUpRight size={14}/></button></div>
                </article>
                <article className="admin-overview-card admin-top-products">
                  <div className="admin-overview-card-heading"><div><span className="eyebrow">PRODUCT PERFORMANCE</span><h4>Top ordered products</h4></div><span className="admin-overview-icon"><Package size={17}/></span></div>
                  {topProducts.length ? <div className="admin-top-product-list">{topProducts.map(([name, quantity], index) => {
                    const product = products.find((item) => item.name === name)
                    return <div className="admin-top-product" key={name}><span className="admin-product-rank">{String(index + 1).padStart(2, '0')}</span><span className="admin-top-product-image">{product?.images[0]?.url ? <img src={product.images[0].url} alt=""/> : <Package size={17}/>}</span><span className="admin-top-product-name"><strong>{name}</strong><small>{quantity} {quantity === 1 ? 'unit' : 'units'} ordered</small></span><b>{quantity}</b></div>
                  })}</div> : <p className="admin-empty">Product rankings will appear when customers place orders.</p>}
                  <button className="admin-overview-link" onClick={() => setActiveTab('catalog')}>Manage products <ArrowUpRight size={14}/></button>
                </article>
              </div>
              <article className="admin-overview-card admin-recent-orders">
                <div className="admin-overview-card-heading"><div><span className="eyebrow">LATEST ACTIVITY</span><h4>Recent orders</h4></div><button className="admin-overview-link" onClick={() => setActiveTab('orders')}>View all orders <ArrowUpRight size={14}/></button></div>
                {ordersLoading ? <p className="admin-empty">Loading recent orders…</p> : recentOrders.length ? <div className="admin-recent-table-wrap"><table className="admin-recent-table"><thead><tr><th>ORDER</th><th>CUSTOMER</th><th>ITEMS</th><th>PAYMENT</th><th>STATUS</th><th className="align-right">TOTAL</th></tr></thead><tbody>{recentOrders.map((order) => <tr key={order.id}><td><strong>{order.orderNumber}</strong></td><td>{order.customer.name}</td><td>{order.items.reduce((sum, item) => sum + item.quantity, 0)}</td><td>{order.payment?.method.replaceAll('_', ' ') ?? 'Not selected'}</td><td><span className={'admin-order-pill ' + (order.status === 'PAID' ? 'is-paid' : order.status === 'PENDING' ? 'is-pending' : 'is-other')}>{order.status}</span></td><td className="align-right"><strong>{formatPrice(order.total)}</strong></td></tr>)}</tbody></table></div> : <p className="admin-empty">No orders have been placed yet.</p>}
              </article>
            </section>
          )}

          {activeTab === 'catalog' && <>
          <section className="admin-list-section" aria-labelledby="admin-list-title">
            <div className="admin-section-heading">
              <div><span className="eyebrow">CATALOG</span><h3 id="admin-list-title">All products</h3></div>
              <button className="button button-outline admin-new-button" onClick={() => {
                setEditingId(null)
                setForm(emptyForm())
                setError('')
                setNotice('')
              }}><PackagePlus size={15} /> NEW PRODUCT</button>
            </div>
            {loading ? <p className="admin-empty">Loading catalog…</p> : products.length === 0
              ? <p className="admin-empty">No products yet. Add verified product, price, and stock details to begin.</p>
              : <div className="admin-product-list">
                {products.map((product) => (
                  <article className="admin-product-row" key={product.id}>
                    <div className="admin-product-thumb">
                      {product.images[0]?.url
                        ? <img src={product.images[0].url} alt="" />
                        : <PackagePlus size={19} />}
                    </div>
                    <div className="admin-product-info">
                      <span className="product-brand">{product.brand} · {product.sku}</span>
                      <strong>{product.name}</strong>
                      <span>{formatPrice(product.price)} · {product.stock === 0 ? 'OUT OF STOCK' : `${product.stock} in stock`}</span>
                      {product.sampleProduct && <span className="admin-status">SAMPLE · REVIEW {product.sampleReviewStatus}</span>}
                      {product.sourceUrl && <a className="admin-product-source" href={product.sourceUrl} target="_blank" rel="noreferrer">SOURCE: {product.sourceName || 'REFERENCE'}</a>}
                    </div>
                    <div className="admin-product-state">
                      <span className={`admin-status ${product.status === 'ACTIVE' ? 'is-published' : ''}`}>
                        {product.status === 'ACTIVE' ? 'PUBLISHED' : 'UNPUBLISHED'}
                      </span>
                      <button className="admin-edit-button" onClick={() => startEditing(product)} aria-label={`Edit ${product.name}`}>
                        <Pencil size={15} /> EDIT
                      </button>
                    </div>
                  </article>
                ))}
              </div>}
          </section>

          <section className="admin-form-section" aria-labelledby="admin-form-title">
            <div className="admin-section-heading">
              <div><span className="eyebrow">{editingId ? 'UPDATE LISTING' : 'ADD TO CATALOG'}</span><h3 id="admin-form-title">{editingId ? 'Edit product' : 'New product'}</h3></div>
              {editingId && <button className="admin-cancel-button" onClick={() => {
                setEditingId(null)
                setForm(emptyForm())
                setError('')
                setNotice('')
              }}>CANCEL</button>}
            </div>
            <form className="admin-product-form" onSubmit={(event) => void submitProduct(event)}>
              <div className="admin-form-grid">
                <label>Product name<input value={form.name} onChange={(event) => setField('name', event.target.value)} required minLength={2} maxLength={160} /></label>
                <label>SKU<input value={form.sku} onChange={(event) => setField('sku', event.target.value)} required pattern="[A-Za-z0-9][A-Za-z0-9._-]*" maxLength={64} /></label>
                <label>Brand<input value={form.brand} onChange={(event) => setField('brand', event.target.value)} required maxLength={80} /></label>
                <label>Category<input value={form.category} onChange={(event) => setField('category', event.target.value)} required maxLength={80} placeholder="e.g. Women's perfume" /></label>
                <label>Price (ETB)<input type="number" value={form.price} onChange={(event) => setField('price', event.target.value)} required min="0.01" max="100000000" step="0.01" /></label>
                <label>Original price (ETB)<input type="number" value={form.originalPrice} onChange={(event) => setField('originalPrice', event.target.value)} min="0.01" max="100000000" step="0.01" /></label>
                <label>Size<input value={form.size} onChange={(event) => setField('size', event.target.value)} maxLength={80} placeholder="e.g. 50 ml" /></label>
                <label>Gender / usage<input value={form.genderUsage} onChange={(event) => setField('genderUsage', event.target.value)} maxLength={80} placeholder="e.g. Unisex" /></label>
                <label>Available stock<input type="number" value={form.stock} onChange={(event) => setField('stock', event.target.value)} required min="0" max="1000000" step="1" /></label>
                <label>Low-stock alert at<input type="number" value={form.lowStockThreshold} onChange={(event) => setField('lowStockThreshold', event.target.value)} required min="0" max="1000000" step="1" /></label>
              </div>
              <label>Description<textarea value={form.description} onChange={(event) => setField('description', event.target.value)} required minLength={8} maxLength={4000} rows={4} /></label>
              <label>Image URL or local path <span>(optional · HTTPS URL or local path)</span><input value={form.imageUrl} onChange={(event) => setField('imageUrl', event.target.value)} placeholder="/products/item.jpg or https://…" /></label>
              <label>Upload product photo <span>{uploadingImage === 'product' ? 'Uploading…' : 'JPEG, PNG, or WebP · up to 5 MB'}</span><input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingImage !== null} onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                if (file) void uploadImage(file, 'product')
              }} /></label>
              {form.imageUrl && <div className="admin-image-preview"><img src={form.imageUrl} alt={`${form.name || 'Product'} preview`} /><span>Product image preview</span></div>}
              <h4>Sample listing review</h4>
              <label className="admin-toggle"><input type="checkbox" checked={form.sampleProduct} onChange={(event) => setField('sampleProduct', event.target.checked)} /> Mark as a sample product</label>
              {form.sampleProduct && <>
                <label className="admin-toggle"><input type="checkbox" checked={form.samplePrice} onChange={(event) => setField('samplePrice', event.target.checked)} /> Label price as illustrative ETB sample price</label>
                <div className="admin-form-grid">
                  <label>Admin review status
                    <select value={form.sampleReviewStatus} onChange={(event) => setField('sampleReviewStatus', event.target.value as ProductForm['sampleReviewStatus'])}>
                      <option value="PENDING">Pending review</option>
                      <option value="APPROVED">Approved</option>
                      <option value="REJECTED">Rejected · archive product</option>
                    </select>
                  </label>
                  <label>Source name<input value={form.sourceName} onChange={(event) => setField('sourceName', event.target.value)} maxLength={120} /></label>
                </div>
                <label>Product source URL<input type="url" value={form.sourceUrl} onChange={(event) => setField('sourceUrl', event.target.value)} placeholder="https://brand-or-supplier.example/product" /></label>
                <p className="admin-form-note">Sample listings can be public only when published. Keep stock at zero until physically verified. Untick “sample product” to convert to a verified listing.</p>
              </>}
              <label>Reason for stock entry or adjustment<input value={form.stockReason} onChange={(event) => setField('stockReason', event.target.value)} required minLength={3} maxLength={200} /></label>
              <label>Storefront visibility
                <select value={form.status} onChange={(event) => setField('status', event.target.value === 'ACTIVE' ? 'ACTIVE' : 'ARCHIVED')}>
                  <option value="ARCHIVED">Unpublished · hidden from customers</option>
                  <option value="ACTIVE">Published · visible in storefront</option>
                </select>
              </label>
              {error && <p className="admin-message admin-error" role="alert">{error}</p>}
              {notice && <p className="admin-message admin-success" role="status"><Check size={14} /> {notice}</p>}
              <button className="button button-dark admin-save-button" type="submit" disabled={saving}>
                {saving ? 'SAVING…' : editingId ? 'SAVE PRODUCT' : 'CREATE PRODUCT'} <Archive size={14} />
              </button>
              <p className="admin-form-note">Stock adjustments are recorded with the reason above. New products stay unpublished unless you explicitly publish them.</p>
            </form>
          </section>
          </>}

          {activeTab === 'orders' && (
          <section className="admin-orders-section" aria-labelledby="admin-orders-title">
            <div className="admin-section-heading">
              <div><span className="eyebrow">PAYMENT REVIEW</span><h3 id="admin-orders-title">Manual transfer orders</h3></div>
              <span className="admin-form-note">Verify the deposit directly with the selected provider</span>
            </div>
            {ordersError && <p className="admin-message admin-error" role="alert">{ordersError}</p>}
            {ordersLoading ? <p className="admin-empty">Loading orders…</p> : orders.length === 0
              ? <p className="admin-empty">No orders to review.</p>
              : <div className="admin-order-list">
                {orders.map((order) => (
                  <AdminOrderRow
                    key={order.id}
                    order={order}
                    onUpdate={(updated) => setOrders((current) => current.map((item) => item.id === updated.id ? updated : item))}
                  />
                ))}
              </div>}
          </section>
          )}

          {activeTab === 'customers' && (
            <section className="admin-management-section" aria-labelledby="admin-customers-title">
              <div className="admin-section-heading">
                <div><span className="eyebrow">CUSTOMER DIRECTORY</span><h3 id="admin-customers-title">Registered customers</h3></div>
                <span className="admin-form-note">Showing latest {customers.length} accounts · accounts are read-only here</span>
              </div>
              {customersError && <p className="admin-message admin-error" role="alert">{customersError}</p>}
              {customers.length === 0 ? <p className="admin-empty">No customer accounts found.</p> : (
                <div className="admin-customer-list">
                  {customers.map((customer) => (
                    <article className="admin-customer-card" key={customer.id}>
                      <div><strong>{customer.name}</strong><span>{customer.email || 'No email'} · {customer.phone}</span></div>
                      <div><span>{customer.addresses[0] ? [customer.addresses[0].subCity, customer.addresses[0].city].filter(Boolean).join(', ') : 'No delivery location'}</span><span>{customer._count.orders} orders · {customer._count.reviews} reviews</span></div>
                      <span className={`admin-status ${customer.isActive ? 'is-published' : ''}`}>{customer.isActive ? 'ACTIVE' : 'INACTIVE'}</span>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeTab === 'feedback' && (
            <section className="admin-management-section" aria-labelledby="admin-feedback-title">
              <div className="admin-section-heading">
                <div><span className="eyebrow">MODERATION QUEUE</span><h3 id="admin-feedback-title">Product reviews</h3></div>
                <span className="admin-form-note">New reviews stay hidden until approved</span>
              </div>
              {reviewsError && <p className="admin-message admin-error" role="alert">{reviewsError}</p>}
              {reviews.length === 0 ? <p className="admin-empty">No customer reviews have been submitted.</p> : (
                <div className="admin-review-list">
                  {reviews.map((review) => (
                    <article className="admin-review-card" key={review.id}>
                      <div className="admin-review-top">
                        <div><span className="product-brand">{review.product.brand.name} · {review.product.name}</span><strong>{review.title || `${review.rating} / 5`}</strong></div>
                        <span className={`admin-status ${review.isVisible ? 'is-published' : ''}`}>{review.isVisible ? 'PUBLISHED' : 'PENDING REVIEW'}</span>
                      </div>
                      <p>{review.body}</p>
                      <span className="admin-review-author">{review.user.name} · {new Date(review.createdAt).toLocaleDateString()}</span>
                      <button className="button button-outline admin-review-toggle" onClick={() => void setReviewVisibility(review, !review.isVisible)}>
                        {review.isVisible ? 'HIDE REVIEW' : 'APPROVE & PUBLISH'}
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeTab === 'settings' && (
            <section className="admin-management-section" aria-labelledby="admin-settings-title">
              <div className="admin-section-heading">
                <div><span className="eyebrow">PUBLIC STOREFRONT</span><h3 id="admin-settings-title">Brand &amp; payment controls</h3></div>
              </div>
              <form className="admin-settings-form" onSubmit={(event) => void saveSettings(event)}>
                <h4>Store identity</h4>
                <div className="admin-form-grid">
                  <label>Website / store name<input value={settings.storeName} onChange={(event) => setSetting('storeName', event.target.value)} required minLength={2} maxLength={100} /></label>
                  <label>Logo image URL or local path<input value={settings.logoUrl} onChange={(event) => setSetting('logoUrl', event.target.value)} placeholder="https://… or /logo.png" /></label>
                  <label>Upload website logo <span>{uploadingImage === 'logo' ? 'Uploading…' : 'JPEG, PNG, or WebP · up to 5 MB'}</span><input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingImage !== null} onChange={(event) => {
                    const file = event.currentTarget.files?.[0]
                    event.currentTarget.value = ''
                    if (file) void uploadImage(file, 'logo')
                  }} /></label>
                  <label>Customer support email<input type="email" value={settings.supportEmail} onChange={(event) => setSetting('supportEmail', event.target.value)} /></label>
                  <label>Customer support phone<input value={settings.supportPhone} onChange={(event) => setSetting('supportPhone', event.target.value)} /></label>
                </div>
                {settings.logoUrl && <div className="admin-image-preview admin-logo-preview"><img src={settings.logoUrl} alt={`${settings.storeName} logo preview`} /><span>Logo preview · shown in storefront header and footer after saving</span></div>}
                <label>Announcement bar<input value={settings.announcement} onChange={(event) => setSetting('announcement', event.target.value)} required minLength={2} maxLength={180} /></label>

                <h4>Homepage hero · English</h4>
                <div className="admin-form-grid">
                  <label>Eyebrow<input value={settings.heroEyebrowEn} onChange={(event) => setSetting('heroEyebrowEn', event.target.value)} maxLength={100} placeholder="THE ART OF EVERYDAY RITUAL" /></label>
                  <label>Headline<input value={settings.heroTitleEn} onChange={(event) => setSetting('heroTitleEn', event.target.value)} maxLength={100} placeholder="Find your" /></label>
                  <label>Highlighted headline<input value={settings.heroAccentEn} onChange={(event) => setSetting('heroAccentEn', event.target.value)} maxLength={100} placeholder="signature." /></label>
                  <label>Button label<input value={settings.heroCtaEn} onChange={(event) => setSetting('heroCtaEn', event.target.value)} maxLength={80} placeholder="DISCOVER THE COLLECTION" /></label>
                </div>
                <label>Hero description<input value={settings.heroSubtitleEn} onChange={(event) => setSetting('heroSubtitleEn', event.target.value)} maxLength={300} placeholder="Considered fragrances and beauty…" /></label>

                <h4>Homepage hero · Amharic</h4>
                <div className="admin-form-grid">
                  <label>Eyebrow<input value={settings.heroEyebrowAm} onChange={(event) => setSetting('heroEyebrowAm', event.target.value)} maxLength={100} placeholder="የዕለት ውበት ሥነ ሥርዓት" /></label>
                  <label>Headline<input value={settings.heroTitleAm} onChange={(event) => setSetting('heroTitleAm', event.target.value)} maxLength={100} placeholder="የራስዎን" /></label>
                  <label>Highlighted headline<input value={settings.heroAccentAm} onChange={(event) => setSetting('heroAccentAm', event.target.value)} maxLength={100} placeholder="መዓዛ ያግኙ።" /></label>
                  <label>Button label<input value={settings.heroCtaAm} onChange={(event) => setSetting('heroCtaAm', event.target.value)} maxLength={80} placeholder="ምርቶቻችንን ይመልከቱ" /></label>
                </div>
                <label>Hero description<input value={settings.heroSubtitleAm} onChange={(event) => setSetting('heroSubtitleAm', event.target.value)} maxLength={300} placeholder="እያንዳንዱን ቀን ልዩ የሚያደርጉ…" /></label>
                <label>Homepage hero image URL or local path<input value={settings.heroImageUrl} onChange={(event) => setSetting('heroImageUrl', event.target.value)} maxLength={2048} placeholder="https://… or /images/home-hero.jpg" /></label>
                <p className="admin-form-note">Leave any hero text blank to restore its built-in language default. Image URLs must use HTTPS or a local path.</p>

                <h4>Telebirr manual payments</h4>
                <label className="admin-toggle"><input type="checkbox" checked={settings.telebirrEnabled} onChange={(event) => setSetting('telebirrEnabled', event.target.checked)} /> Allow customers to select Telebirr</label>
                <div className="admin-form-grid">
                  <label>Recipient / merchant name<input value={settings.telebirrAccountName} onChange={(event) => setSetting('telebirrAccountName', event.target.value)} maxLength={100} /></label>
                  <label>Phone or merchant ID<input value={settings.telebirrRecipient} onChange={(event) => setSetting('telebirrRecipient', event.target.value)} maxLength={80} /></label>
                </div>

                <h4>CBE Birr wallet manual payments</h4>
                <label className="admin-toggle"><input type="checkbox" checked={settings.cbeBirrEnabled} onChange={(event) => setSetting('cbeBirrEnabled', event.target.checked)} /> Allow customers to select CBE Birr</label>
                <div className="admin-form-grid">
                  <label>Wallet account name<input value={settings.cbeBirrAccountName} onChange={(event) => setSetting('cbeBirrAccountName', event.target.value)} maxLength={100} /></label>
                  <label>Wallet phone or merchant ID<input value={settings.cbeBirrRecipient} onChange={(event) => setSetting('cbeBirrRecipient', event.target.value)} maxLength={80} /></label>
                </div>

                <h4>CBE bank transfer manual payments</h4>
                <label className="admin-toggle"><input type="checkbox" checked={settings.bankTransferEnabled} onChange={(event) => setSetting('bankTransferEnabled', event.target.checked)} /> Allow customers to select CBE bank transfer</label>
                <div className="admin-form-grid">
                  <label>Account holder name<input value={settings.cbeBankAccountName} onChange={(event) => setSetting('cbeBankAccountName', event.target.value)} maxLength={100} /></label>
                  <label>Bank account number<input value={settings.cbeBankAccountNumber} onChange={(event) => setSetting('cbeBankAccountNumber', event.target.value)} inputMode="numeric" maxLength={20} /></label>
                </div>
                <p className="admin-form-note">Transfers are manual only. Customers see the configured recipient after ordering; a payment is marked paid only after you verify the deposit.</p>
                {settingsError && <p className="admin-message admin-error" role="alert">{settingsError}</p>}
                {settingsNotice && <p className="admin-message admin-success" role="status"><Check size={14} /> {settingsNotice}</p>}
                <button className="button button-dark admin-save-button" type="submit" disabled={settingsSaving}>{settingsSaving ? 'SAVING…' : 'SAVE STORE SETTINGS'} <Check size={14} /></button>
              </form>
            </section>
          )}

          {activeTab === 'profile' && (
            <section className="admin-management-section" aria-labelledby="admin-profile-title">
              <div className="admin-section-heading">
                <div><span className="eyebrow">SECURITY</span><h3 id="admin-profile-title">Administrator account</h3></div>
              </div>
              <div className="admin-profile-grid">
                <form className="admin-settings-form" onSubmit={(event) => void saveAdminName(event)}>
                  <h4>Account details</h4>
                  <label>Admin display name<input value={adminName} onChange={(event) => setAdminName(event.target.value)} required minLength={2} maxLength={100} /></label>
                  <label>Account phone<input value={adminUser.phone} readOnly /></label>
                  {adminUser.email && <label>Account email<input value={adminUser.email} readOnly /></label>}
                  <button className="button button-dark admin-save-button" type="submit" disabled={profileSaving}>UPDATE ADMIN NAME <Check size={14} /></button>
                </form>
                <form className="admin-settings-form" onSubmit={(event) => void changeAdminPassword(event)}>
                  <h4>Change password</h4>
                  <label>Current password<input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required /></label>
                  <label>New password <span>(12 characters minimum)</span><input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required minLength={12} maxLength={128} /></label>
                  <label>Confirm new password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={12} maxLength={128} /></label>
                  <button className="button button-dark admin-save-button" type="submit" disabled={profileSaving}>CHANGE PASSWORD <Check size={14} /></button>
                </form>
              </div>
              {profileError && <p className="admin-message admin-error" role="alert">{profileError}</p>}
              {profileNotice && <p className="admin-message admin-success" role="status"><Check size={14} /> {profileNotice}</p>}
              <p className="admin-form-note">Passwords are hashed before storage. Other signed-in devices should be signed out after changing your password.</p>
            </section>
          )}
        </div>
      </section>
    </div>
  )
}
