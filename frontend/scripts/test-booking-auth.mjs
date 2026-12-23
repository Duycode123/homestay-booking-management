import test from 'node:test'
import assert from 'node:assert/strict'
import { POST } from '../app/api/auth/verify-email/route.ts'
import {
  saveQuickBookingDraft, readQuickBookingDraft, rememberRegistrationDraft, resumeBooking,
} from '../components/booking/quick-booking-draft.ts'

function storage() {
  const values = new Map()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  }
}

const draft = {
  selectedRoom: { id: '4' }, selectedDate: '2027-01-10', selectedEndDate: '2027-01-12',
  selectedStartTime: '14:00', selectedEndTime: '12:00', selectedDuration: 46,
  customerNote: 'Đến muộn & cần nôi', sourceRoute: '/rooms', currentStep: 'confirmation',
  staySearch: '?adults=3&children=1&token=ignored', timestamp: Date.now(),
}

test('registration: only matching email resumes across tabs; filters and note survive', async () => {
  globalThis.window = { sessionStorage: storage(), localStorage: storage() }
  saveQuickBookingDraft(draft)
  await rememberRegistrationDraft('Guest@example.org')
  assert.equal(await resumeBooking('different@example.org'), null)
  window.sessionStorage = storage()
  assert.equal(await resumeBooking('guest@example.org'),
    '/rooms?reopenQuickBooking=1&adults=3&children=1&checkIn=2027-01-10&checkOut=2027-01-12')
  assert.equal(readQuickBookingDraft().customerNote, draft.customerNote)
})

test('confirmation preserves extras; expired drafts do not redirect', async () => {
  saveQuickBookingDraft({ ...draft, resumeConfirmation: true, addonQuantities: { 7: 2 } })
  const url = new URL(await resumeBooking(), 'https://example.org')
  assert.equal(url.pathname, '/rooms/confirmation')
  assert.equal(url.searchParams.get('note'), draft.customerNote)
  assert.deepEqual(readQuickBookingDraft().addonQuantities, { 7: 2 })
  saveQuickBookingDraft({ ...draft, timestamp: Date.now() - 3600001 })
  assert.equal(await resumeBooking(), null)
})

test('email verification isolates cookies and rejects failures', async t => {
  const token = crypto.randomUUID()
  const request = value => new Request('https://example.org/api/auth/verify-email', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'access_token=private' },
    body: JSON.stringify({ token: value }),
  })
  let status = 200
  const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/csrf')) return Response.json({ token: 'masked', headerName: 'X-XSRF-TOKEN' },
      { headers: { 'Set-Cookie': 'HOMESTAY-XSRF-TOKEN=fresh; Path=/; Secure' } })
    assert.equal(options.headers.Cookie, 'HOMESTAY-XSRF-TOKEN=fresh')
    assert.equal(options.headers['X-XSRF-TOKEN'], 'masked')
    assert.deepEqual(JSON.parse(options.body), { token })
    return Response.json({ message: 'result' }, { status })
  })
  assert.equal((await POST(request('bad'))).status, 400)
  assert.equal(mock.mock.callCount(), 0)
  assert.deepEqual(await (await POST(request(token))).json(), { verified: true })
  status = 400
  assert.equal((await POST(request(token))).status, 400)
  status = 403
  assert.equal((await POST(request(token))).status, 503)
})
