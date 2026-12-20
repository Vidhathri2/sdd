import { QuoteDraftPayload, SalesforceQuoteResult, SalesforceSession } from '../types'

const buildQuoteUrl = (session: SalesforceSession): string => {
  return `${session.instanceUrl}/services/data/v57.0/sobjects/Quote`
}

export async function createQuote(
  session: SalesforceSession,
  payload: QuoteDraftPayload
): Promise<SalesforceQuoteResult> {
  if (session.isMock) {
    throw new Error('Sign in to Salesforce (not Demo Mode) to create a real quote.')
  }

  if (!payload.opportunityId || payload.opportunityId === 'unknown') {
    throw new Error('A valid Salesforce opportunity is required to create a quote.')
  }

  const body: { OpportunityId: string; Name: string; ExpirationDate?: string } = {
    OpportunityId: payload.opportunityId,
    Name: payload.quoteName
  }
  if (payload.quoteExpirationDate) {
    body.ExpirationDate = payload.quoteExpirationDate
  }

  const response = await fetch(buildQuoteUrl(session), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  })

  const result: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const messages = Array.isArray(result)
      ? result.flatMap((item) => (
        typeof item === 'object' && item !== null && 'message' in item && typeof item.message === 'string'
          ? [item.message]
          : []
      ))
      : []
    throw new Error(messages.join('; ') || `Salesforce quote creation failed with status ${response.status}.`)
  }

  if (typeof result !== 'object' || result === null || !('id' in result) || typeof result.id !== 'string') {
    throw new Error('Salesforce did not return a quote record ID.')
  }

  return {
    quoteId: result.id,
    quoteName: payload.quoteName,
    salesforceUrl: `${session.instanceUrl}/lightning/r/Quote/${result.id}/view`
  }
}

