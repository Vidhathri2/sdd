import { QuoteDraftPayload, SalesforceQuoteResult, SalesforceSession } from '../types'

const API_VERSION = 'v57.0'
const MAX_COMPOSITE_RECORDS = 200

type SalesforceField = {
  name: string
  createable: boolean
  nillable: boolean
  defaultedOnCreate: boolean
  autoNumber: boolean
  calculated: boolean
}

type PricebookEntry = {
  id: string
  productId: string
  pricebookId: string
  unitPrice: number
  isStandardPricebook: boolean
}

const buildApiUrl = (session: SalesforceSession, path: string): string =>
  `${session.instanceUrl.replace(/\/$/, '')}/services/data/${API_VERSION}/${path}`

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const readJson = async (response: Response): Promise<unknown> =>
  response.json().catch(() => null)

const getSalesforceErrorMessage = (data: unknown): string | null => {
  if (!Array.isArray(data)) return null

  const messages = data.flatMap((item) => {
    if (!isRecord(item)) return []
    const message = typeof item.message === 'string' ? item.message : ''
    const code = typeof item.errorCode === 'string' ? item.errorCode : ''
    return message || code ? [[code, message].filter(Boolean).join(': ')] : []
  })

  return messages.length > 0 ? messages.join('; ') : null
}

const assertSalesforceResponse = (response: Response, data: unknown, action: string) => {
  if (response.ok) return

  const details = getSalesforceErrorMessage(data)
  if (details) throw new Error(`${action}: ${details}`)
  if (response.status === 404) {
    throw new Error(`${action}: Salesforce returned 404. Check that the object is available to this user.`)
  }
  throw new Error(`${action} failed with status ${response.status}.`)
}

const getFields = async (
  session: SalesforceSession,
  headers: Record<string, string>,
  objectName: string
): Promise<SalesforceField[]> => {
  const response = await fetch(
    buildApiUrl(session, `sobjects/${encodeURIComponent(objectName)}/describe`),
    { headers }
  )
  const data = await readJson(response)
  assertSalesforceResponse(response, data, `Salesforce ${objectName} describe`)

  if (!isRecord(data) || !Array.isArray(data.fields)) {
    throw new Error(`Salesforce returned an invalid ${objectName} description.`)
  }

  return data.fields.filter((field): field is SalesforceField =>
    isRecord(field)
    && typeof field.name === 'string'
    && typeof field.createable === 'boolean'
    && typeof field.nillable === 'boolean'
    && typeof field.defaultedOnCreate === 'boolean'
    && typeof field.autoNumber === 'boolean'
    && typeof field.calculated === 'boolean'
  )
}

const getWritableField = (fields: SalesforceField[], ...names: string[]) =>
  names.find((name) => fields.some((field) => field.name === name && field.createable))

const getPricebookEntries = async (
  session: SalesforceSession,
  headers: Record<string, string>,
  productIds: string[]
): Promise<PricebookEntry[]> => {
  const ids = productIds.map((id) => `'${id}'`).join(', ')
  const query = [
    'SELECT Id, Product2Id, Pricebook2Id, UnitPrice, Pricebook2.IsStandard',
    'FROM PricebookEntry',
    `WHERE IsActive = true AND Pricebook2.IsActive = true AND Product2.IsActive = true AND Product2Id IN (${ids})`
  ].join(' ')
  const response = await fetch(buildApiUrl(session, `query?q=${encodeURIComponent(query)}`), { headers })
  const data = await readJson(response)
  assertSalesforceResponse(response, data, 'Salesforce product price lookup')

  if (!isRecord(data) || !Array.isArray(data.records)) {
    throw new Error('Salesforce returned an invalid product price response.')
  }

  return data.records.flatMap((record): PricebookEntry[] => {
    if (!isRecord(record)
      || typeof record.Id !== 'string'
      || typeof record.Product2Id !== 'string'
      || typeof record.Pricebook2Id !== 'string'
      || typeof record.UnitPrice !== 'number'
      || !isRecord(record.Pricebook2)
    ) return []

    return [{
      id: record.Id,
      productId: record.Product2Id,
      pricebookId: record.Pricebook2Id,
      unitPrice: record.UnitPrice,
      isStandardPricebook: record.Pricebook2.IsStandard === true
    }]
  })
}

const selectPricebook = (
  productIds: string[],
  entries: PricebookEntry[],
  opportunityPricebookId?: string
): { id: string; entries: Map<string, PricebookEntry> } => {
  const pricebooks = opportunityPricebookId
    ? [opportunityPricebookId]
    : Array.from(new Set(entries.map((entry) => entry.pricebookId)))

  const completePricebooks = pricebooks.filter((pricebookId) =>
    productIds.every((productId) =>
      entries.some((entry) => entry.pricebookId === pricebookId && entry.productId === productId)
    )
  )

  let selectedPricebookId: string | undefined
  if (opportunityPricebookId) {
    selectedPricebookId = completePricebooks[0]
  } else {
    const standardEntry = entries.find((entry) =>
      entry.isStandardPricebook && completePricebooks.includes(entry.pricebookId)
    )
    selectedPricebookId = standardEntry?.pricebookId
      ?? (completePricebooks.length === 1 ? completePricebooks[0] : undefined)
  }

  if (!selectedPricebookId) {
    if (opportunityPricebookId) {
      throw new Error('One or more selected products do not have an active price in the opportunity price book.')
    }
    throw new Error('Set a price book on the opportunity, or ensure all selected products share one active price book.')
  }

  const selectedEntries = new Map<string, PricebookEntry>()
  for (const productId of productIds) {
    const entry = entries.find((candidate) =>
      candidate.productId === productId && candidate.pricebookId === selectedPricebookId
    )
    if (!entry) {
      throw new Error(`No active price book entry was found for Salesforce product ${productId}.`)
    }
    selectedEntries.set(productId, entry)
  }

  return { id: selectedPricebookId, entries: selectedEntries }
}

const validatePayload = (payload: QuoteDraftPayload) => {
  if (!payload.opportunityId || payload.opportunityId === 'unknown') {
    throw new Error('A valid Salesforce opportunity is required to create a quote.')
  }
  if (!Array.isArray(payload.selectedProducts) || payload.selectedProducts.length === 0) {
    throw new Error('Select at least one Salesforce product before submitting the quote.')
  }
  if (!Array.isArray(payload.periods) || payload.periods.length === 0) {
    throw new Error('Create at least one subscription period before submitting the quote.')
  }

  for (const product of payload.selectedProducts) {
    if (!/^[a-zA-Z0-9]{15,18}$/.test(product.productId)) {
      throw new Error(`Selected product ID "${product.productId}" is not a Salesforce Product ID. Choose a product loaded from Salesforce.`)
    }
    if (!Number.isFinite(product.quantity) || product.quantity <= 0) {
      throw new Error(`Product ${product.productId} must have a quantity greater than zero.`)
    }
  }

  for (let index = 0; index < payload.periods.length; index += 1) {
    const period = payload.periods[index]
    if (!/^\d{4}-\d{2}-\d{2}$/.test(period.startDate)
      || !/^\d{4}-\d{2}-\d{2}$/.test(period.endDate)
      || period.endDate < period.startDate
    ) {
      throw new Error(`Subscription period ${index + 1} must have valid start and end dates.`)
    }
    if (!Number.isFinite(period.discount) || period.discount < 0 || period.discount > 100) {
      throw new Error(`Discount for subscription period ${index + 1} must be between 0 and 100%.`)
    }
  }

  const lineItemCount = payload.selectedProducts.length * payload.periods.length
  if (lineItemCount > MAX_COMPOSITE_RECORDS) {
    throw new Error(`A quote can contain at most ${MAX_COMPOSITE_RECORDS} product-period lines per submission.`)
  }
}

const createQuoteLines = async (
  session: SalesforceSession,
  headers: Record<string, string>,
  quoteId: string,
  lineObjectName: string,
  quoteObjectName: string,
  fields: SalesforceField[],
  payload: QuoteDraftPayload,
  pricebookEntries: Map<string, PricebookEntry>
) => {
  const isCpq = quoteObjectName === 'SBQQ__Quote__c'
  const quoteField = getWritableField(fields, isCpq ? 'SBQQ__Quote__c' : 'QuoteId')
  const productField = isCpq ? getWritableField(fields, 'SBQQ__Product__c') : undefined
  const pricebookEntryField = getWritableField(fields, isCpq ? 'SBQQ__PricebookEntryId__c' : 'PricebookEntryId')
  const quantityField = getWritableField(fields, isCpq ? 'SBQQ__Quantity__c' : 'Quantity')
  const priceField = getWritableField(fields, isCpq ? 'SBQQ__ListPrice__c' : 'UnitPrice')
  const discountField = getWritableField(fields, isCpq ? 'SBQQ__Discount__c' : 'Discount')
  const startDateField = getWritableField(fields, isCpq ? 'SBQQ__StartDate__c' : 'ServiceDate')
  const endDateField = getWritableField(fields, isCpq ? 'SBQQ__EndDate__c' : 'EndDate')

  if (!quoteField || (!productField && !pricebookEntryField) || !quantityField
    || !priceField || !discountField || !startDateField || !endDateField
  ) {
    throw new Error(
      `Salesforce ${lineObjectName} is missing writable quote, product/price book, quantity, price, discount, or subscription date fields.`
    )
  }

  const records = payload.selectedProducts.flatMap((product) =>
    payload.periods.map((period) => {
      const entry = pricebookEntries.get(product.productId)
      if (!entry) {
        throw new Error(`No active price book entry was found for Salesforce product ${product.productId}.`)
      }

      const fieldsForLine: Record<string, string | number> = {
        [quoteField]: quoteId,
        [quantityField]: product.quantity,
        [priceField]: entry.unitPrice,
        [discountField]: period.discount,
        [startDateField]: period.startDate,
        [endDateField]: period.endDate
      }
      if (productField) fieldsForLine[productField] = product.productId
      if (pricebookEntryField) fieldsForLine[pricebookEntryField] = entry.id

      const missingRequiredFields = fields
        .filter((field) =>
          field.createable
          && !field.nillable
          && !field.defaultedOnCreate
          && !field.autoNumber
          && !field.calculated
          && !(field.name in fieldsForLine)
        )
        .map((field) => field.name)
      if (missingRequiredFields.length > 0) {
        throw new Error(`Required fields for Salesforce ${lineObjectName} are missing: ${missingRequiredFields.join(', ')}.`)
      }

      return {
        attributes: { type: lineObjectName },
        ...fieldsForLine
      }
    })
  )

  const response = await fetch(buildApiUrl(session, 'composite/sobjects'), {
    method: 'POST',
    headers,
    body: JSON.stringify({ allOrNone: true, records })
  })
  const result = await readJson(response)
  assertSalesforceResponse(response, result, 'Salesforce quote line creation')

  const results = Array.isArray(result)
    ? result
    : isRecord(result) && Array.isArray(result.results)
      ? result.results
      : null
  if (!results || results.length !== records.length) {
    throw new Error('Salesforce did not confirm creation of all quote lines.')
  }

  const failures = results.filter((item) => !isRecord(item) || item.success !== true)
  if (failures.length > 0) {
    const messages = failures.flatMap((item) => {
      if (!isRecord(item) || !Array.isArray(item.errors)) return []
      return item.errors.map((error) =>
        isRecord(error) && typeof error.message === 'string' ? error.message : ''
      ).filter(Boolean)
    })
    throw new Error(messages.join('; ') || 'Salesforce rejected one or more quote lines.')
  }
}

export async function createQuote(
  session: SalesforceSession,
  payload: QuoteDraftPayload
): Promise<SalesforceQuoteResult> {
  if (session.isMock) {
    throw new Error('Sign in to Salesforce (not Demo Mode) to create a real quote.')
  }
  validatePayload(payload)

  const headers = {
    Authorization: `Bearer ${session.accessToken}`,
    'Content-Type': 'application/json'
  }

  const describeResponse = await fetch(buildApiUrl(session, 'sobjects/'), { headers })
  const globalDescribe = await readJson(describeResponse)
  assertSalesforceResponse(describeResponse, globalDescribe, 'Salesforce object discovery')

  const sobjects = isRecord(globalDescribe) && Array.isArray(globalDescribe.sobjects)
    ? globalDescribe.sobjects.filter(isRecord)
    : []
  const createableObjects = sobjects.filter((object) => object.createable === true && typeof object.name === 'string')
  const quoteObject = createableObjects.find((object) => object.name === 'SBQQ__Quote__c')
    ?? createableObjects.find((object) => object.name === 'Quote')
  if (!quoteObject || typeof quoteObject.name !== 'string') {
    throw new Error('No writable Salesforce CPQ Quote or standard Quote object is available to this user.')
  }

  const quoteObjectName = quoteObject.name
  const lineObjectName = quoteObjectName === 'SBQQ__Quote__c' ? 'SBQQ__QuoteLine__c' : 'QuoteLineItem'
  const lineObject = createableObjects.find((object) => object.name === lineObjectName)
  if (!lineObject) {
    throw new Error(`Salesforce ${lineObjectName} is not available for creating quote lines.`)
  }

  const [quoteFields, lineFields] = await Promise.all([
    getFields(session, headers, quoteObjectName),
    getFields(session, headers, lineObjectName)
  ])
  const opportunityField = getWritableField(
    quoteFields,
    'SBQQ__Opportunity2__c',
    'SBQQ__Opportunity__c',
    'OpportunityId'
  )
  if (!opportunityField) {
    throw new Error(`The Salesforce ${quoteObjectName} object has no writable Opportunity field.`)
  }

  const opportunityResponse = await fetch(
    buildApiUrl(session, `sobjects/Opportunity/${encodeURIComponent(payload.opportunityId)}?fields=Id,AccountId,Pricebook2Id`),
    { headers }
  )
  const opportunity = await readJson(opportunityResponse)
  assertSalesforceResponse(opportunityResponse, opportunity, 'Salesforce opportunity lookup')
  if (!isRecord(opportunity)) {
    throw new Error('Salesforce returned an invalid opportunity response.')
  }

  const productIds = Array.from(new Set(payload.selectedProducts.map((product) => product.productId)))
  const entries = await getPricebookEntries(session, headers, productIds)
  const pricebook = selectPricebook(
    productIds,
    entries,
    typeof opportunity.Pricebook2Id === 'string' ? opportunity.Pricebook2Id : undefined
  )

  const quoteBody: Record<string, string | number> = {
    [opportunityField]: payload.opportunityId
  }
  const nameField = quoteFields.find((field) => field.name === 'Name' && field.createable && !field.autoNumber)
  if (nameField) quoteBody[nameField.name] = payload.quoteName

  const accountField = getWritableField(quoteFields, 'SBQQ__Account__c', 'AccountId')
  if (accountField && typeof opportunity.AccountId === 'string') {
    quoteBody[accountField] = opportunity.AccountId
  }

  const quotePricebookField = getWritableField(
    quoteFields,
    'SBQQ__PriceBook__c',
    'SBQQ__PricebookId__c',
    'Pricebook2Id'
  )
  if (quotePricebookField) {
    quoteBody[quotePricebookField] = pricebook.id
  } else if (opportunity.Pricebook2Id !== pricebook.id) {
    throw new Error(`Salesforce ${quoteObjectName} has no writable price book field for the selected products.`)
  }

  const startDateField = getWritableField(quoteFields, 'SBQQ__StartDate__c', 'StartDate')
  if (startDateField && payload.quoteStartDate) quoteBody[startDateField] = payload.quoteStartDate

  const expirationDateField = getWritableField(quoteFields, 'SBQQ__ExpirationDate__c', 'ExpirationDate')
  if (expirationDateField && payload.quoteExpirationDate) {
    quoteBody[expirationDateField] = payload.quoteExpirationDate
  }

  const missingQuoteFields = quoteFields
    .filter((field) =>
      field.createable
      && !field.nillable
      && !field.defaultedOnCreate
      && !field.autoNumber
      && !field.calculated
      && !(field.name in quoteBody)
    )
    .map((field) => field.name)
  if (missingQuoteFields.length > 0) {
    throw new Error(`Required fields for Salesforce ${quoteObjectName} are missing: ${missingQuoteFields.join(', ')}.`)
  }

  const quoteResponse = await fetch(buildApiUrl(session, `sobjects/${encodeURIComponent(quoteObjectName)}/`), {
    method: 'POST',
    headers,
    body: JSON.stringify(quoteBody)
  })
  const quoteResult = await readJson(quoteResponse)
  assertSalesforceResponse(quoteResponse, quoteResult, `Salesforce ${quoteObjectName} creation`)
  if (!isRecord(quoteResult) || typeof quoteResult.id !== 'string') {
    throw new Error(`Salesforce did not return a ${quoteObjectName} record ID.`)
  }

  try {
    await createQuoteLines(
      session,
      headers,
      quoteResult.id,
      lineObjectName,
      quoteObjectName,
      lineFields,
      payload,
      pricebook.entries
    )
  } catch (error) {
    const lineError = (error as Error).message
    const cleanupResponse = await fetch(
      buildApiUrl(session, `sobjects/${encodeURIComponent(quoteObjectName)}/${encodeURIComponent(quoteResult.id)}`),
      { method: 'DELETE', headers }
    )
    if (!cleanupResponse.ok) {
      const cleanupResult = await readJson(cleanupResponse)
      const cleanupError = getSalesforceErrorMessage(cleanupResult) || `HTTP ${cleanupResponse.status}`
      throw new Error(
        `${lineError} Quote ${quoteResult.id} remains without confirmed lines because cleanup failed: ${cleanupError}.`
      )
    }
    throw new Error(`${lineError} The incomplete quote was removed from Salesforce.`)
  }

  return {
    quoteId: quoteResult.id,
    quoteName: payload.quoteName,
    salesforceUrl: `${session.instanceUrl.replace(/\/$/, '')}/lightning/r/${encodeURIComponent(quoteObjectName)}/${quoteResult.id}/view`,
    lineItemCount: payload.selectedProducts.length * payload.periods.length
  }
}
