import { cookies } from 'next/headers'
import {
  createOAuthAuthorizationUrl,
  createOAuthCodeVerifier,
  createOAuthState,
  getMockSession,
  OAUTH_STATE_COOKIE,
  OAUTH_VERIFIER_COOKIE
} from '../../../../lib/salesforce/auth'

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}))
    const { mode } = body

    if (mode === 'mock') {
      const session = getMockSession()
      cookies().set('deal_studio_session', Buffer.from(JSON.stringify(session)).toString('base64'), {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 60 * 60 * 24
      })
      return Response.json({ success: true, isMock: true, username: session.username })
    }

    const state = createOAuthState()
    const codeVerifier = createOAuthCodeVerifier()
    const authorizationUrl = createOAuthAuthorizationUrl(state, codeVerifier)
    const cookieOptions = {
      path: '/api/auth/callback',
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 10
    }
    cookies().set(OAUTH_STATE_COOKIE, state, cookieOptions)
    cookies().set(OAUTH_VERIFIER_COOKIE, codeVerifier, cookieOptions)
    return Response.json({ success: true, authorizationUrl })
  } catch (error) {
    return Response.json({ 
      success: false, 
      error: (error as Error).message || 'Salesforce authentication failed.'
    }, { status: 400 })
  }
}
