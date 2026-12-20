'use client'

import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ProductDto, SalesforceQuoteResult } from '../../lib/types'

type Tab = 'details' | 'plans'
type Frequency = 'Yearly' | 'Quarterly' | 'Monthly' | 'Custom period'

type SubscriptionLine = {
  id: string
  name: string
  quantity: string
  region: string
  projectId: string
  instanceId: string
  discount: string
}

type SubscriptionPeriod = {
  id: string
  startDate: string
  endDate: string
  expanded: boolean
  platform: string
  discount: string
  lines: SubscriptionLine[]
}

const createSubscriptionLines = (productName: string, isLookerProduct: boolean): SubscriptionLine[] =>
  (isLookerProduct ? ['Standard User', 'Developer User', 'Viewer User', 'Non-prod'] : [productName]).map((name) => ({
    id: name,
    name,
    quantity: '0',
    region: '',
    projectId: '',
    instanceId: '',
    discount: '0'
  }))

const toUtcDate = (value: string) => new Date(`${value}T00:00:00.000Z`)

const formatDate = (value: string) => {
  if (!value) return ''
  const [year, month, day] = value.split('-')
  return `${day}-${month}-${year}`
}

const addDays = (value: string, days: number) => {
  const date = toUtcDate(value)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

const addMonths = (value: string, months: number) => {
  const date = toUtcDate(value)
  const day = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() + months)
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(day, lastDay))
  return date.toISOString().slice(0, 10)
}

const frequencyMonths = (frequency: Frequency) => {
  if (frequency === 'Yearly') return 12
  if (frequency === 'Quarterly') return 3
  if (frequency === 'Monthly') return 1
  return 0
}

function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1 block truncate text-[8px] font-semibold uppercase tracking-[0.04em] text-slate-400">
        {label}
      </span>
      {children}
    </label>
  )
}

function InputBox({
  value,
  onChange,
  type = 'text',
  placeholder = '',
  trailing
}: {
  value: string
  onChange: (value: string) => void
  type?: string
  placeholder?: string
  trailing?: ReactNode
}) {
  return (
    <span className="flex h-[31px] min-w-0 items-center rounded-md border border-slate-200 bg-white px-2 text-[10px] text-slate-700 shadow-[0_1px_1px_rgba(15,23,42,0.02)] focus-within:border-blue-400">
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-slate-400"
      />
      {trailing}
    </span>
  )
}

function SelectBox({
  value,
  onChange,
  options,
  placeholder
}: {
  value: string
  onChange: (value: string) => void
  options: string[]
  placeholder?: string
}) {
  return (
    <span className="flex h-[31px] min-w-0 items-center rounded-md border border-slate-200 bg-white px-2 text-[10px] text-slate-700 shadow-[0_1px_1px_rgba(15,23,42,0.02)] focus-within:border-blue-400">
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full min-w-0 bg-transparent outline-none"
      >
        {placeholder ? <option value="">{placeholder}</option> : null}
        {options.map((option) => <option key={option}>{option}</option>)}
      </select>
    </span>
  )
}

function SubscriptionPageContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const opportunityId = searchParams.get('opportunityId') ?? ''

  const [selectedProducts, setSelectedProducts] = useState<ProductDto[]>([])
  const [tab, setTab] = useState<Tab>('details')
  const [contact, setContact] = useState('Sarah Connor')
  const [salesChannel, setSalesChannel] = useState('Direct')
  const [operationType, setOperationType] = useState('New')
  const [billingFrequency, setBillingFrequency] = useState('Annual in Advance Anniversary')
  const [termStartsOn, setTermStartsOn] = useState('Fixed Start Date')
  const [subscriptionStartDate, setSubscriptionStartDate] = useState('2026-02-01')
  const [subscriptionEndDate, setSubscriptionEndDate] = useState('2029-01-31')
  const [quoteExpirationDate, setQuoteExpirationDate] = useState('2027-03-02')
  const [frequency, setFrequency] = useState<Frequency>('Yearly')
  const [periods, setPeriods] = useState<SubscriptionPeriod[]>([])
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  const [showMenu, setShowMenu] = useState(false)
  const [quoteCount, setQuoteCount] = useState(1)
  const [saving, setSaving] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [successResult, setSuccessResult] = useState<SalesforceQuoteResult | null>(null)

  useEffect(() => {
    const storedDraft = sessionStorage.getItem('dealStudioQuoteDraft')
    if (!storedDraft) return

    try {
      const draft = JSON.parse(storedDraft) as { selectedProducts?: ProductDto[] }
      if (Array.isArray(draft.selectedProducts)) {
        setSelectedProducts(draft.selectedProducts)
      }
    } catch {
      sessionStorage.removeItem('dealStudioQuoteDraft')
    }
  }, [])

  const productName = selectedProducts[0]?.name || searchParams.get('productName') || 'Looker Core'
  const isLookerProduct = /looker/i.test(productName)
  const platformOptions = selectedProducts[0]?.family
    ? [selectedProducts[0].family]
    : isLookerProduct ? ['Looker'] : ['Other']
  const quoteName = productName
  const canSubmit = periods.length > 0 && selectedProducts.length > 0 && !saving

  const createPeriod = (id: string, startDate: string, endDate: string, expanded: boolean): SubscriptionPeriod => ({
    id,
    startDate,
    endDate,
    expanded,
    platform: '',
    discount: '0',
    lines: createSubscriptionLines(productName, isLookerProduct)
  })

  const handleCreatePeriods = () => {
    if (!subscriptionStartDate || !subscriptionEndDate || subscriptionEndDate < subscriptionStartDate) {
      setErrorMessage('Enter a valid subscription date range before creating plans.')
      return
    }

    const interval = frequencyMonths(frequency)
    if (interval === 0) {
      setPeriods([createPeriod('period-1', subscriptionStartDate, subscriptionEndDate, true)])
      setShowCreateModal(false)
      setTab('plans')
      setErrorMessage('')
      return
    }

    const nextPeriods: SubscriptionPeriod[] = []
    let periodStart = subscriptionStartDate
    while (periodStart <= subscriptionEndDate && nextPeriods.length < 60) {
      const nextStart = addMonths(periodStart, interval)
      const calculatedEnd = addDays(nextStart, -1)
      const periodEnd = calculatedEnd > subscriptionEndDate ? subscriptionEndDate : calculatedEnd
      nextPeriods.push(createPeriod(`period-${nextPeriods.length + 1}`, periodStart, periodEnd, nextPeriods.length === 0))
      periodStart = addDays(periodEnd, 1)
    }

    setPeriods(nextPeriods)
    setShowCreateModal(false)
    setTab('plans')
    setErrorMessage('')
  }

  const updatePeriod = (id: string, field: 'platform' | 'discount' | 'startDate' | 'endDate', value: string) => {
    setPeriods((current) => current.map((period) => period.id === id ? { ...period, [field]: value } : period))
  }

  const updateLine = (periodId: string, lineId: string, field: keyof Omit<SubscriptionLine, 'id' | 'name'>, value: string) => {
    setPeriods((current) => current.map((period) => period.id === periodId
      ? {
          ...period,
          lines: period.lines.map((line) => line.id === lineId ? { ...line, [field]: value } : line)
        }
      : period))
  }

  const addPeriod = () => {
    const lastPeriod = periods[periods.length - 1]
    if (!lastPeriod) {
      setShowCreateModal(true)
      return
    }
    const nextStart = addDays(lastPeriod.endDate, 1)
    if (nextStart > subscriptionEndDate) return
    const interval = frequencyMonths(frequency) || 12
    const end = addDays(addMonths(nextStart, interval), -1)
    const nextEnd = end > subscriptionEndDate ? subscriptionEndDate : end
    setPeriods((current) => [
      ...current.map((period) => ({ ...period, expanded: false })),
      createPeriod(`period-${current.length + 1}`, nextStart, nextEnd, true)
    ])
  }

  const handleSave = () => {
    sessionStorage.setItem('dealStudioSubscriptionDraft', JSON.stringify({
      opportunityId,
      selectedProducts,
      subscriptionStartDate,
      subscriptionEndDate,
      quoteExpirationDate,
      billingFrequency,
      termStartsOn,
      periods
    }))
    setStatusMessage('Draft saved')
    setErrorMessage('')
  }

  const handleSubmit = async () => {
    setSaving(true)
    setErrorMessage('')
    setStatusMessage('')
    try {
      const response = await fetch('/api/salesforce/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opportunityId: opportunityId || 'unknown',
          quoteName,
          primaryContactId: contact,
          salesChannel,
          quoteExpirationDate,
          quoteStartDate: subscriptionStartDate,
          selectedProducts: selectedProducts.map((product) => ({
            productId: product.id,
            quantity: 1,
            unitPrice: product.unitPrice
          }))
        })
      })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(result.error || 'Unable to submit the subscription quote.')
      }
      setSuccessResult(result)
    } catch (error) {
      setErrorMessage((error as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const openSalesforce = () => {
    if (successResult?.salesforceUrl) {
      window.open(successResult.salesforceUrl, '_blank', 'noopener,noreferrer')
      return
    }
    setStatusMessage('Save the quote first to open its Salesforce record.')
  }

  return (
    <div className="min-h-screen bg-[#f1f3f5] p-3 text-slate-800 sm:p-5">
      <div className="flex min-h-[calc(100vh-24px)] flex-col overflow-hidden rounded-[10px] border border-slate-200 bg-white shadow-sm sm:min-h-[calc(100vh-40px)]">
        <header className="flex min-h-[58px] items-center justify-between border-b border-slate-100 px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-[27px] w-[27px] shrink-0 items-center justify-center rounded-lg bg-sky-100 text-[11px] font-bold text-blue-600">A</div>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-bold leading-4 text-slate-800">Account Name 1</p>
              <p className="text-[8px] leading-3 text-slate-400">accountname1.com</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[7px] font-semibold uppercase tracking-wide text-slate-400">Opportunity</p>
            <p className="text-[10px] font-semibold text-slate-700">Opportunity Name 1</p>
          </div>
        </header>

        <div className="flex min-h-[39px] items-center justify-between border-b border-slate-100 px-5">
          <div className="flex items-center gap-2">
            {Array.from({ length: quoteCount }, (_, index) => (
              <button
                key={index}
                type="button"
                className={`rounded-full border px-3 py-1 text-[9px] font-semibold ${index === quoteCount - 1 ? 'border-sky-100 bg-sky-50 text-sky-600' : 'border-slate-200 bg-white text-slate-500'}`}
              >
                Quote {index + 1}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setQuoteCount((count) => count + 1)}
              aria-label="Add quote"
              className="flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 text-[12px] leading-none text-slate-500 hover:border-blue-300 hover:text-blue-600"
            >
              +
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={openSalesforce} className="flex h-[26px] items-center gap-1 rounded-md border border-slate-200 px-2.5 text-[9px] text-slate-600 hover:bg-slate-50">
              <span aria-hidden="true">↗</span> View in Salesforce
            </button>
            <button type="button" onClick={() => setShowPreview(true)} className="flex h-[26px] items-center gap-1 rounded-md border border-slate-200 px-2.5 text-[9px] text-slate-600 hover:bg-slate-50">
              <span aria-hidden="true">♙</span> Preview approval
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('plans')
                if (!periods.length) setShowCreateModal(true)
              }}
              className="h-[26px] rounded-md bg-blue-600 px-2.5 text-[9px] font-semibold text-white hover:bg-blue-700"
            >
              ▣ &nbsp;Create contract
            </button>
          </div>
        </div>

        <section className="border-b border-slate-100 px-5 pt-2.5">
          <div className="flex items-start justify-between gap-6">
            <div className="min-w-0">
              <p className="text-[8px] text-slate-400">Q-9-516454</p>
              <h1 className="truncate text-[14px] font-bold leading-5 text-slate-800">{productName}</h1>
              <div className="mt-2 flex items-center gap-5">
                <button
                  type="button"
                  onClick={() => setTab('details')}
                  className={`border-b-2 pb-2 text-[9px] font-medium ${tab === 'details' ? 'border-blue-600 text-slate-700' : 'border-transparent text-blue-600 hover:text-blue-800'}`}
                >
                  Details
                </button>
                <button
                  type="button"
                  onClick={() => setTab('plans')}
                  className={`border-b-2 pb-2 text-[9px] font-medium ${tab === 'plans' ? 'border-blue-600 text-blue-600' : 'border-transparent text-blue-600 hover:text-blue-800'}`}
                >
                  Plans &amp; Discounts
                </button>
              </div>
            </div>

            <div className="flex shrink-0 items-start gap-5 pt-1.5 text-right">
              <Summary label="Contract Start Date" value="Upon provisioning" />
              <Summary label="Term" value="36 months" />
              <Summary label="Total Contract Value" value="$0.00" />
              <div className="relative">
                <button type="button" aria-label="More quote actions" onClick={() => setShowMenu((open) => !open)} className="px-1 text-[15px] leading-4 text-slate-400">⋮</button>
                {showMenu ? (
                  <div className="absolute right-0 top-6 z-10 w-32 rounded-md border border-slate-200 bg-white p-1 text-left shadow-lg">
                    <button type="button" onClick={() => { setShowMenu(false); setStatusMessage('Quote options opened.') }} className="w-full rounded px-2 py-1.5 text-left text-[10px] hover:bg-slate-50">Quote options</button>
                    <button type="button" onClick={() => { setShowMenu(false); setQuoteCount((count) => Math.max(1, count - 1)) }} className="w-full rounded px-2 py-1.5 text-left text-[10px] hover:bg-slate-50">Remove quote tab</button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        <main className="flex-1 px-5 pb-5 pt-3">
          {tab === 'details' ? (
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_205px]">
              <section className="min-w-0">
                <h2 className="mb-2 text-[10px] font-bold text-slate-700">Quote details</h2>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  <Field label="Primary Contact">
                    <SelectBox value={contact} onChange={setContact} options={['Sarah Connor', 'Casey Reed', 'Wendy Nash', 'James Ford']} />
                  </Field>
                  <Field label="Sales Channel">
                    <SelectBox value={salesChannel} onChange={setSalesChannel} options={['Direct', 'Partner', 'Indirect']} />
                  </Field>
                  <Field label="Operation Type">
                    <SelectBox value={operationType} onChange={setOperationType} options={['New', 'Renewal', 'Amendment']} />
                  </Field>
                  <Field label="Quote Expiration Date">
                    <InputBox type="date" value={quoteExpirationDate} onChange={setQuoteExpirationDate} />
                  </Field>
                </div>

                <h2 className="mb-2 mt-4 text-[10px] font-bold text-slate-700">Subscription details</h2>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  <Field label="Billing Frequency">
                    <SelectBox value={billingFrequency} onChange={setBillingFrequency} options={['Annual in Advance Anniversary', 'Monthly in Advance', 'Quarterly in Advance']} />
                  </Field>
                  <Field label="Term Starts On">
                    <SelectBox value={termStartsOn} onChange={setTermStartsOn} options={['Fixed Start Date', 'Upon Provisioning']} />
                  </Field>
                  <Field label="Term Start Date">
                    <InputBox type="date" value={subscriptionStartDate} onChange={setSubscriptionStartDate} />
                  </Field>
                  <Field label="Term End Date">
                    <InputBox type="date" value={subscriptionEndDate} onChange={setSubscriptionEndDate} />
                  </Field>
                </div>
              </section>

              <aside className="rounded-lg border border-slate-200 p-3">
                <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
                  <h2 className="text-[9px] font-bold uppercase tracking-wide text-slate-700">Payment Account</h2>
                  <button type="button" aria-label="Edit payment account" onClick={() => setStatusMessage('Payment account details are managed in Salesforce.')} className="text-[10px] text-slate-400">✎</button>
                </div>
                <div className="mb-2 inline-flex rounded bg-violet-50 px-1.5 py-0.5 text-[7px] font-bold text-violet-600">PRIMARY</div>
                <AccountDetail label="Account Name" value="XXX XXXXXX" />
                <AccountDetail label="Billing Account" value="XXXXXX-XXXXXX-XXXXXXX" />
                <AccountDetail label="Payment Account ID" value="XXXXXX-XXXXXX-XXXXXXX" />
                <AccountDetail label="Billing Address" value="5920 Niagara River Parkway, Niagara Falls ON L2E 6X8 CA" />
                <AccountDetail label="Billing Currency" value="CAD" />
              </aside>
            </div>
          ) : (
            <section>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[12px] font-bold text-slate-800">Subscription Periods</h2>
                <div className="flex items-center gap-2">
                  <Field label="Subscription Start Date" className="w-[132px]">
                    <InputBox type="date" value={subscriptionStartDate} onChange={setSubscriptionStartDate} />
                  </Field>
                  <Field label="Subscription End Date" className="w-[132px]">
                    <InputBox type="date" value={subscriptionEndDate} onChange={setSubscriptionEndDate} />
                  </Field>
                </div>
              </div>

              {periods.length === 0 ? (
                <div className="flex min-h-[214px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50/70 px-4 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <button type="button" onClick={() => setShowCreateModal(true)} className="rounded-md bg-blue-600 px-4 py-2 text-[9px] font-semibold text-white shadow-sm hover:bg-blue-700">
                    + &nbsp;Create subscription plans
                  </button>
                  <p className="mt-3 text-[9px] text-slate-400">You can choose to create yearly plans or for a custom period</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {periods.map((period, index) => (
                    <article key={period.id} className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                      <div className="flex min-h-[29px] items-center justify-between px-3">
                        <button
                          type="button"
                          onClick={() => setPeriods((current) => current.map((item) => item.id === period.id ? { ...item, expanded: !item.expanded } : item))}
                          className="flex flex-1 items-center justify-between gap-3 text-left"
                        >
                          <span className="text-[10px] font-semibold text-slate-700">Period {index + 1}</span>
                          {!period.expanded ? (
                            <span className="ml-auto text-[8px] text-slate-400">
                              Period {index + 1} Start date {formatDate(period.startDate)} &nbsp; Period {index + 1} End date {formatDate(period.endDate)}
                            </span>
                          ) : null}
                          <span className="text-[10px] text-slate-400">{period.expanded ? '⌃' : '⌄'}</span>
                        </button>
                        <button type="button" aria-label={`More actions for period ${index + 1}`} onClick={() => setPeriods((current) => current.filter((item) => item.id !== period.id))} className="ml-2 text-[14px] leading-4 text-slate-400">⋮</button>
                      </div>

                      {period.expanded ? (
                        <div className="border-t border-slate-100 p-2">
                          <div className="grid gap-2 border-b border-slate-100 pb-2 md:grid-cols-4">
                            <Field label="Platform">
                              <SelectBox value={period.platform} onChange={(value) => updatePeriod(period.id, 'platform', value)} placeholder="Select Platform" options={platformOptions} />
                            </Field>
                            <Field label={`Period ${index + 1} Start Date`}>
                              <InputBox type="date" value={period.startDate} onChange={(value) => updatePeriod(period.id, 'startDate', value)} />
                            </Field>
                            <Field label={`Period ${index + 1} End Date`}>
                              <InputBox type="date" value={period.endDate} onChange={(value) => updatePeriod(period.id, 'endDate', value)} />
                            </Field>
                            <Field label="Discount">
                              <InputBox value={period.discount} onChange={(value) => updatePeriod(period.id, 'discount', value)} trailing={<span className="text-[9px] text-slate-400">%</span>} />
                            </Field>
                          </div>

                          <div className="mt-2 overflow-x-auto rounded-lg border border-slate-100">
                            {period.lines.map((line) => (
                              <div key={line.id} className="grid min-w-[850px] grid-cols-[minmax(120px,1.05fr)_minmax(90px,0.7fr)_minmax(100px,0.8fr)_minmax(120px,1fr)_minmax(120px,1fr)_minmax(85px,0.7fr)] items-center gap-1.5 border-b border-slate-100 px-2 py-1 last:border-b-0">
                                <span className="pl-1 text-[9px] font-semibold text-slate-600">{line.name}</span>
                                <Field label="Quantity">
                                  <InputBox value={line.quantity} onChange={(value) => updateLine(period.id, line.id, 'quantity', value)} />
                                </Field>
                                <Field label="Region">
                                  <SelectBox value={line.region} onChange={(value) => updateLine(period.id, line.id, 'region', value)} placeholder="Select" options={['us-central1', 'us-east1', 'europe-west1', 'asia-southeast1']} />
                                </Field>
                                <Field label={isLookerProduct ? 'GCP Project ID' : 'Project ID'}>
                                  <InputBox value={line.projectId} onChange={(value) => updateLine(period.id, line.id, 'projectId', value)} placeholder="Enter" />
                                </Field>
                                <Field label={isLookerProduct ? 'Looker Instance ID' : 'Product Instance ID'}>
                                  <InputBox value={line.instanceId} onChange={(value) => updateLine(period.id, line.id, 'instanceId', value)} placeholder="Enter" />
                                </Field>
                                <Field label="Discount">
                                  <InputBox value={line.discount} onChange={(value) => updateLine(period.id, line.id, 'discount', value)} trailing={<span className="text-[9px] text-slate-400">%</span>} />
                                </Field>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </article>
                  ))}
                  <button type="button" onClick={addPeriod} className="rounded-md border border-blue-500 px-3 py-1.5 text-[9px] font-semibold text-blue-600 hover:bg-blue-50">
                    + Add Period
                  </button>
                </div>
              )}
            </section>
          )}

          {statusMessage ? <p role="status" className="mt-3 text-[10px] text-emerald-700">{statusMessage}</p> : null}
          {errorMessage ? <p role="alert" className="mt-3 text-[10px] text-red-600">{errorMessage}</p> : null}
          {successResult ? (
            <div role="status" className="mt-3 text-[10px] text-emerald-700">
              <p className="font-semibold">Quote created in Salesforce.</p>
              <p>Salesforce Quote ID: <code className="select-all">{successResult.quoteId}</code></p>
              <a href={successResult.salesforceUrl} target="_blank" rel="noopener noreferrer" className="underline">
                Open quote in Salesforce
              </a>
            </div>
          ) : null}
        </main>

        <footer className="flex min-h-[41px] items-center justify-end gap-2 border-t border-slate-100 px-5">
          <button type="button" onClick={() => router.push(`/products?opportunityId=${encodeURIComponent(opportunityId)}`)} className="h-[26px] rounded-md border border-slate-200 px-3 text-[9px] text-slate-600 hover:bg-slate-50">Cancel</button>
          <button type="button" onClick={() => setShowPreview(true)} className="h-[26px] rounded-md border border-slate-200 px-3 text-[9px] text-slate-600 hover:bg-slate-50">Preview</button>
          <button type="button" onClick={handleSave} className="h-[26px] rounded-md border border-slate-200 px-3 text-[9px] text-slate-600 hover:bg-slate-50">Save</button>
          <button type="button" disabled={!canSubmit} onClick={handleSubmit} className="h-[26px] rounded-md bg-blue-600 px-3 text-[9px] font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300">
            {saving ? 'Submitting…' : 'Submit'}
          </button>
        </footer>
      </div>

      {showCreateModal ? (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/40 px-4 backdrop-blur-[2px]" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="create-plans-title" className="w-full max-w-[302px] rounded-xl bg-white p-5 shadow-2xl">
            <h2 id="create-plans-title" className="text-[12px] font-bold text-slate-800">Create Subscription Periods</h2>
            <p className="mt-1 text-[9px] leading-4 text-slate-400">Choose the frequency at which you want to ramp up your subscription.</p>
            <Field label="Frequency" className="mt-4">
              <SelectBox value={frequency} onChange={(value) => setFrequency(value as Frequency)} options={['Yearly', 'Quarterly', 'Monthly', 'Custom period']} />
            </Field>
            <div className="mt-5 flex justify-end gap-4">
              <button type="button" onClick={() => setShowCreateModal(false)} className="text-[9px] font-semibold text-blue-600 hover:text-blue-800">Cancel</button>
              <button type="button" onClick={handleCreatePeriods} className="text-[9px] font-semibold text-blue-600 hover:text-blue-800">Create</button>
            </div>
          </section>
        </div>
      ) : null}

      {showPreview ? (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/40 px-4" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="preview-title" className="w-full max-w-sm rounded-xl bg-white p-5 shadow-2xl">
            <h2 id="preview-title" className="text-sm font-bold text-slate-800">Subscription Preview</h2>
            <p className="mt-2 text-xs text-slate-500">{productName} · {periods.length} subscription period(s)</p>
            <p className="mt-1 text-xs text-slate-500">{formatDate(subscriptionStartDate)} to {formatDate(subscriptionEndDate)}</p>
            <div className="mt-5 flex justify-end">
              <button type="button" onClick={() => setShowPreview(false)} className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700">Close</button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  )
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="whitespace-nowrap text-[7px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-0.5 whitespace-nowrap text-[9px] font-semibold text-slate-700">{value}</p>
    </div>
  )
}

function AccountDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="mb-2 last:mb-0">
      <p className="text-[7px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-0.5 break-words text-[8px] leading-3 text-slate-700">{value}</p>
    </div>
  )
}

export default function SubscriptionPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f1f3f5]" />}>
      <SubscriptionPageContent />
    </Suspense>
  )
}
