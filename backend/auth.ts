import type { CookieOptions, RequestHandler } from 'express'
import jwt, { type JwtPayload } from 'jsonwebtoken'

export type AuthClaims = {
  userId: string
  role: string
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthClaims
  }
}

const cookieName = 'aurel_session'

function secret() {
  const value = process.env.JWT_SECRET
  if (!value || value.length < 32) {
    throw new Error('JWT_SECRET must be set to at least 32 characters.')
  }
  return value
}

const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
  maxAge: 1000 * 60 * 60 * 8,
}

export function setSessionCookie(res: Parameters<RequestHandler>[1], claims: AuthClaims) {
  const token = jwt.sign(
    { role: claims.role },
    secret(),
    { subject: claims.userId, expiresIn: '8h', issuer: 'aurel-api' },
  )
  res.cookie(cookieName, token, cookieOptions)
}

export function clearSessionCookie(res: Parameters<RequestHandler>[1]) {
  res.clearCookie(cookieName, { ...cookieOptions, maxAge: undefined })
}

export const authenticate: RequestHandler = (req, res, next) => {
  const cookieToken = req.cookies?.[cookieName]
  const authorization = req.header('authorization')
  const bearerToken = authorization?.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : undefined
  const token = cookieToken ?? bearerToken

  if (!token) {
    res.status(401).json({ error: 'Authentication required.' })
    return
  }

  try {
    const payload = jwt.verify(token, secret(), { issuer: 'aurel-api' }) as JwtPayload
    if (typeof payload.sub !== 'string' || typeof payload.role !== 'string') {
      res.status(401).json({ error: 'Invalid session.' })
      return
    }
    req.auth = { userId: payload.sub, role: payload.role }
    next()
  } catch {
    res.status(401).json({ error: 'Session is invalid or expired.' })
  }
}

export const optionalAuthenticate: RequestHandler = (req, res, next) => {
  const token = req.cookies?.[cookieName]
  if (!token) {
    next()
    return
  }
  try {
    const payload = jwt.verify(token, secret(), { issuer: 'aurel-api' }) as JwtPayload
    if (typeof payload.sub === 'string' && typeof payload.role === 'string') {
      req.auth = { userId: payload.sub, role: payload.role }
    }
    next()
  } catch {
    res.status(401).json({ error: 'Session is invalid or expired.' })
  }
}

export const requireAdmin: RequestHandler = (req, res, next) => {
  if (!req.auth || req.auth.role !== 'ADMIN') {
    res.status(403).json({ error: 'Administrator access required.' })
    return
  }
  next()
}
