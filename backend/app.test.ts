import { describe, expect, it } from 'vitest'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import { app } from './app.js'

describe('AUREL API', () => {
  it('reports the API health without requiring a database query', async () => {
    const response = await request(app).get('/api/health')

    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      status: 'ok',
      service: 'aurel-api',
      databaseConfigured: Boolean(process.env.DATABASE_URL),
    })
  })

  it('returns JSON for unknown API routes rather than a frontend page', async () => {
    const response = await request(app).get('/api/not-a-route')

    expect(response.status).toBe(404)
    expect(response.body.error).toBe('API route not found.')
    expect(response.headers['content-type']).toContain('application/json')
  })

  it('does not report unconfigured payment methods as enabled', async () => {
    const configKeys = [
      'CBE_BANK_ACCOUNT_NAME',
      'CBE_BANK_ACCOUNT_NUMBER',
      'TELEBIRR_ACCOUNT_NAME',
      'TELEBIRR_RECIPIENT',
      'CBE_BIRR_ACCOUNT_NAME',
      'CBE_BIRR_RECIPIENT',
    ] as const
    const previousValues = new Map(configKeys.map((key) => [key, process.env[key]]))
    for (const key of configKeys) delete process.env[key]
    const previousDatabaseUrl = process.env.DATABASE_URL
    delete process.env.DATABASE_URL
    let responseStatus = 0
    let enabled: boolean[] = []
    try {
      const response = await request(app).get('/api/payments/methods')
      responseStatus = response.status
      enabled = response.body.map((method: { enabled: boolean }) => method.enabled)
    } finally {
      for (const key of configKeys) {
        const previousValue = previousValues.get(key)
        if (previousValue === undefined) delete process.env[key]
        else process.env[key] = previousValue
      }
      if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL
      else process.env.DATABASE_URL = previousDatabaseUrl
    }

    expect(responseStatus).toBe(200)
    expect(enabled).toEqual([false, false, false])
  })

  it('requires authentication before accepting bank-transfer orders', async () => {
    const response = await request(app).post('/api/orders').send({})

    expect(response.status).toBe(401)
  })

  it('requires authentication before accepting customer feedback', async () => {
    const response = await request(app).post('/api/reviews').send({
      productId: '00000000-0000-4000-8000-000000000001',
      rating: 5,
      body: 'A review that should require a verified account.',
    })

    expect(response.status).toBe(401)
  })

  it('protects image uploads and rejects files that do not match an allowed image format', async () => {
    const anonymous = await request(app)
      .post('/api/admin/uploads')
      .set('Content-Type', 'image/png')
      .send(Buffer.from('not an image'))
    expect(anonymous.status).toBe(401)

    const secret = 'test-secret-that-is-at-least-thirty-two-characters'
    const token = jwt.sign({ role: 'ADMIN' }, secret, {
      subject: 'test-admin',
      issuer: 'aurel-api',
      expiresIn: '1h',
    })
    const previousSecret = process.env.JWT_SECRET
    const previousUrl = process.env.DATABASE_URL
    process.env.JWT_SECRET = secret
    process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test'
    let responseStatus = 0
    try {
      const response = await request(app)
        .post('/api/admin/uploads')
        .set('Cookie', `aurel_session=${token}`)
        .set('Content-Type', 'image/png')
        .send(Buffer.from('not a PNG'))
      responseStatus = response.status
    } finally {
      if (previousSecret === undefined) delete process.env.JWT_SECRET
      else process.env.JWT_SECRET = previousSecret
      if (previousUrl === undefined) delete process.env.DATABASE_URL
      else process.env.DATABASE_URL = previousUrl
    }

    expect(responseStatus).toBe(400)
  })

  it('does not fake payment initialization', async () => {
    const secret = 'test-secret-that-is-at-least-thirty-two-characters'
    process.env.JWT_SECRET = secret
    const token = jwt.sign({ role: 'CUSTOMER' }, secret, {
      subject: 'test-customer',
      issuer: 'aurel-api',
      expiresIn: '1h',
    })
    const response = await request(app)
      .post('/api/payments/telebirr/initialize')
      .set('Cookie', `aurel_session=${token}`)

    expect(response.status).toBe(503)
    expect(response.body.code).toBe('PAYMENT_PROVIDER_NOT_CONFIGURED')
  })

  it('requires an authenticated administrator for management APIs', async () => {
    const anonymous = await request(app).get('/api/admin/products')
    const anonymousSettings = await request(app).get('/api/admin/settings')
    expect(anonymous.status).toBe(401)
    expect(anonymousSettings.status).toBe(401)

    const secret = 'test-secret-that-is-at-least-thirty-two-characters'
    process.env.JWT_SECRET = secret
    const token = jwt.sign({ role: 'CUSTOMER' }, secret, {
      subject: 'test-customer',
      issuer: 'aurel-api',
      expiresIn: '1h',
    })
    const customer = await request(app)
      .get('/api/admin/products')
      .set('Cookie', `aurel_session=${token}`)
    const customerWrite = await request(app)
      .post('/api/admin/products')
      .set('Cookie', `aurel_session=${token}`)
      .send({})
    const customerSettings = await request(app)
      .put('/api/admin/settings')
      .set('Cookie', `aurel_session=${token}`)
      .send({})
    const customerReviews = await request(app)
      .get('/api/admin/reviews')
      .set('Cookie', `aurel_session=${token}`)
    const customerUpload = await request(app)
      .post('/api/admin/uploads')
      .set('Cookie', `aurel_session=${token}`)
      .set('Content-Type', 'image/png')
      .send(Buffer.from('not an image'))

    expect(customer.status).toBe(403)
    expect(customer.body.error).toBe('Administrator access required.')
    expect(customerWrite.status).toBe(403)
    expect(customerSettings.status).toBe(403)
    expect(customerReviews.status).toBe(403)
    expect(customerUpload.status).toBe(403)
  })

  it('does not allow admin product writes when PostgreSQL is unavailable', async () => {
    const secret = 'test-secret-that-is-at-least-thirty-two-characters'
    const token = jwt.sign({ role: 'ADMIN' }, secret, {
      subject: 'test-admin',
      issuer: 'aurel-api',
      expiresIn: '1h',
    })
    const previousSecret = process.env.JWT_SECRET
    const previousUrl = process.env.DATABASE_URL
    process.env.JWT_SECRET = secret
    delete process.env.DATABASE_URL
    let responseStatus = 0
    let responseCode = ''
    try {
      const response = await request(app)
        .get('/api/admin/products')
        .set('Cookie', `aurel_session=${token}`)
      responseStatus = response.status
      responseCode = response.body.code
    } finally {
      if (previousSecret === undefined) delete process.env.JWT_SECRET
      else process.env.JWT_SECRET = previousSecret
      if (previousUrl === undefined) delete process.env.DATABASE_URL
      else process.env.DATABASE_URL = previousUrl
    }

    expect(responseStatus).toBe(503)
    expect(responseCode).toBe('DATABASE_NOT_CONFIGURED')
  })

  it('rejects invalid registration input before database access', async () => {
    const response = await request(app).post('/api/auth/register').send({ name: 'x' })

    expect(response.status).toBe(400)
    expect(response.body.error).toBe('Check the registration details.')
  })

  it('fails registration explicitly when PostgreSQL is not configured', async () => {
    const previousUrl = process.env.DATABASE_URL
    delete process.env.DATABASE_URL
    let responseStatus = 0
    let responseCode = ''
    try {
      const response = await request(app).post('/api/auth/register').send({
        name: 'Test Customer',
        email: 'customer@example.test',
        phone: '+251911123456',
        password: 'a-long-test-password',
        address: { city: 'Addis Ababa', street: 'Bole' },
      })
      responseStatus = response.status
      responseCode = response.body.code
    } finally {
      if (previousUrl === undefined) delete process.env.DATABASE_URL
      else process.env.DATABASE_URL = previousUrl
    }

    expect(responseStatus).toBe(503)
    expect(responseCode).toBe('DATABASE_NOT_CONFIGURED')
  })
})
