import { cookies } from 'next/headers'
import { NextRequest } from 'next/server'
import {
  authenticateOAuthCode,
  OAUTH_STATE_COOKIE,
  OAUTH_VERIFIER_COOKIE
} from '../../../../lib/salesforce/auth'

const clearOAuthCookies = () => {
  cookies().set(OAUTH_STATE_COOKIE, '', {
    path: '/api/auth/callback',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 0
  })
  cookies().set(OAUTH_VERIFIER_COOKIE, '', {
    path: '/api/auth/callback',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 0
  })
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl
  const code = searchParams.get('code')
  const returnedState = searchParams.get('state')
  const expectedState = cookies().get(OAUTH_STATE_COOKIE)?.value
  const codeVerifier = cookies().get(OAUTH_VERIFIER_COOKIE)?.value
  clearOAuthCookies()

  if (!code || !codeVerifier || !returnedState || !expectedState || returnedState !== expectedState) {
    return Response.redirect(new URL('/login?error=invalid_oauth_response', origin))
  }

  try {
    const session = await authenticateOAuthCode(code, codeVerifier)
    cookies().set('deal_studio_session', Buffer.from(JSON.stringify(session)).toString('base64'), {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 24
    })
    return Response.redirect(new URL('/opportunities', origin))
  } catch (error) {
    const message = (error as Error).message
    const loginUrl = new URL('/login', origin)
    loginUrl.searchParams.set('error', message)
    return Response.redirect(loginUrl)
  }
}
