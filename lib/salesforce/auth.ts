import { createHash, randomBytes } from 'crypto'
import { cookies } from 'next/headers'
import { SalesforceSession } from '../types'
import { parseSessionCookie } from '../session'

export const OAUTH_STATE_COOKIE = 'deal_studio_oauth_state'
export const OAUTH_VERIFIER_COOKIE = 'deal_studio_oauth_verifier'

const getOAuthConfig = () => {
  const consumerKey = process.env.SF_CONSUMER_KEY
  const consumerSecret = process.env.SF_CONSUMER_SECRET
  const instanceUrl = process.env.SF_INSTANCE_URL
  const redirectUri = process.env.SF_REDIRECT_URI

  if (!consumerKey || !consumerSecret || !instanceUrl || !redirectUri) {
    throw new Error('Missing Salesforce OAuth configuration. Set SF_CONSUMER_KEY, SF_CONSUMER_SECRET, SF_INSTANCE_URL, and SF_REDIRECT_URI.')
  }

  return {
    consumerKey,
    consumerSecret,
    instanceUrl: instanceUrl.replace(/\/$/, ''),
    redirectUri
  }
}

export function createOAuthCodeVerifier(): string {
  return randomBytes(32).toString('base64url')
}

export function createOAuthAuthorizationUrl(state: string, codeVerifier: string): string {
  const { consumerKey, instanceUrl, redirectUri } = getOAuthConfig()
  const authorizationUrl = new URL(`${instanceUrl}/services/oauth2/authorize`)
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url')
  const parameters = new URLSearchParams({
    response_type: 'code',
    client_id: consumerKey,
    redirect_uri: redirectUri,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256'
  })
  if (process.env.SF_USERNAME) {
    parameters.set('login_hint', process.env.SF_USERNAME)
  }
  authorizationUrl.search = parameters.toString()

  return authorizationUrl.toString()
}

export function createOAuthState(): string {
  return randomBytes(32).toString('hex')
}

export async function authenticateOAuthCode(code: string, codeVerifier: string): Promise<SalesforceSession> {
  const { consumerKey, consumerSecret, instanceUrl, redirectUri } = getOAuthConfig()
  const response = await fetch(`${instanceUrl}/services/oauth2/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: codeVerifier,
      client_id: consumerKey,
      client_secret: consumerSecret,
      redirect_uri: redirectUri
    }).toString()
  })

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}))
    throw new Error(errorData.error_description || `Salesforce authentication failed with status ${response.status}`)
  }

  const data = await response.json()
  if (!data.access_token || !data.instance_url) {
    throw new Error('Salesforce authentication returned an invalid response')
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    instanceUrl: data.instance_url,
    userId: data.id ?? 'unknown',
    issuedAt: `${Date.now()}`,
    isMock: false,
    username: process.env.SF_USERNAME
  }
}

export async function getSalesforceSession(): Promise<SalesforceSession> {
  const session = parseSessionCookie(cookies().toString())
  if (!session) {
    throw new Error('Salesforce session is missing. Please log in again.')
  }

  return session
}

export function getMockSession(): SalesforceSession {
  return {
    accessToken: 'mock-access-token',
    instanceUrl: process.env.SF_INSTANCE_URL || 'https://example.my.salesforce.com',
    userId: 'mock-user-id',
    issuedAt: `${Date.now()}`,
    isMock: true,
    username: process.env.SF_USERNAME || 'Demo user'
  }
}
