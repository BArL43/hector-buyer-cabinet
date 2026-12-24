import { randomBytes } from 'node:crypto'
import type { Context } from 'hono'
import { getSignedCookie, setSignedCookie } from 'hono/cookie'
import { bodyLimit } from 'hono/body-limit'
import { createMiddleware } from 'hono/factory'
import { attemptId } from '../src/domain/scenarios.ts'
import { lifetime } from './answers.ts'

export function sessions(secret: string, secure: boolean, suffix = '') {
  const cookie = (secure ? '__Host-hector' : 'hector-local') + suffix
  async function read(c: Context) {
    if (secret.length < 32) throw new Error('Отсутствует ключ демо')
    const token = await getSignedCookie(c, secret, cookie)
    if (!token) return null
    const [attempt, until] = token.split('.')
    const expires = Number(until)
    if (
      !attempt ||
      !attemptId.safeParse(attempt).success ||
      !Number.isSafeInteger(expires) ||
      expires <= Date.now()
    )
      return null
    return { attempt, expires }
  }
  async function begin(c: Context) {
    const attempt = randomBytes(16).toString('hex')
    const expires = Date.now() + lifetime * 1000
    await setSignedCookie(c, cookie, `${attempt}.${expires}`, secret, {
      path: '/',
      httpOnly: true,
      secure,
      sameSite: 'Strict',
      maxAge: lifetime,
    })
    return { attempt, expires }
  }
  return { read, begin }
}

export const smallBody = bodyLimit({
  maxSize: 1024,
  onError: (c) => c.json({ error: 'too_large' }, 413),
})
export const sameSiteJson = createMiddleware(async (c, next) => {
  const origin = c.req.header('origin')
  const site = c.req.header('sec-fetch-site')
  if ((origin && origin !== new URL(c.req.url).origin) || (site && site !== 'same-origin'))
    return c.json({ error: 'forbidden' }, 403)
  if (c.req.header('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json')
    return c.json({ error: 'json_required' }, 415)
  await next()
})
