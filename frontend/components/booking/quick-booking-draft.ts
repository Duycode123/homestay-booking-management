import type { BookingRoom } from '@/components/booking/booking-data'

export const QUICK_BOOKING_DRAFT_KEY = 'homestay.homepage.quickBookingDraft'
export const QUICK_BOOKING_REOPEN_PARAM = 'reopenQuickBooking'
export const LEGACY_QUICK_BOOKING_RESTORE_PARAM = 'quickBooking'
export const LEGACY_QUICK_BOOKING_RESTORE_VALUE = 'restore'
const QUICK_BOOKING_DRAFT_MAX_AGE_MS = 60 * 60 * 1000

export type QuickBookingSourceRoute = '/' | '/rooms'

export type QuickBookingDraft = {
  sourceRoute: QuickBookingSourceRoute
  selectedRoom: BookingRoom
  room?: BookingRoom
  selectedDate?: string
  selectedEndDate?: string
  selectedSlot?: {
    startTime: string
    endTime: string
  }
  selectedTimeRange?: {
    startTime: string
    endTime: string
  }
  selectedSlots?: string[]
  selectedStartTime?: string
  selectedEndTime?: string
  selectedDuration?: number
  customerNote?: string
  totalPrice?: number
  currentStep?: string
  addonQuantities?: Record<number, number>
  resumeConfirmation?: boolean
  registrationOwner?: string
  staySearch?: string
  timestamp: number
  initialDate?: string
  initialEndDate?: string
  initialStartTime?: string
  initialDuration?: number
  initialNote?: string
  returnPath?: string
}

export function getQuickBookingRestoreHref(sourceRoute: QuickBookingSourceRoute = '/') {
  return `${sourceRoute}?${QUICK_BOOKING_REOPEN_PARAM}=1`
}

export function saveQuickBookingDraft(draft: QuickBookingDraft) {
  window.sessionStorage.setItem(QUICK_BOOKING_DRAFT_KEY, JSON.stringify(draft))
}

// Only bridge tabs after registration, and only for the same customer.
const registrationKey = QUICK_BOOKING_DRAFT_KEY + '.registration'

async function emailKey(email: string) {
  const bytes = new TextEncoder().encode(email.trim().toLowerCase())
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).join('-')
}

export async function rememberRegistrationDraft(email: string) {
  try {
    const draft = readQuickBookingDraft()
    if (!draft) return
    const key = await emailKey(email)
    draft.registrationOwner = key
    saveQuickBookingDraft(draft)
    window.localStorage.setItem(registrationKey, JSON.stringify({ key, draft }))
  } catch { /* The original tab can still resume without shared storage. */ }
}

export async function resumeBooking(email?: string) {
  try {
    let draft = readQuickBookingDraft()
    const owner = email ? await emailKey(email) : null
    if (draft?.registrationOwner && draft.registrationOwner !== owner) {
      window.sessionStorage.removeItem(QUICK_BOOKING_DRAFT_KEY)
      draft = null
    }
    const shared = window.localStorage.getItem(registrationKey)
    if (shared) {
      const saved = JSON.parse(shared)
      if (!saved?.draft || !isValidQuickBookingDraft(saved.draft)) {
        window.localStorage.removeItem(registrationKey)
      } else if (owner && saved.key === owner && saved.draft.registrationOwner === owner) {
        draft ??= saved.draft as QuickBookingDraft
        saveQuickBookingDraft(draft)
        window.localStorage.removeItem(registrationKey)
      }
    }
    if (!draft) return null
    if (!draft.resumeConfirmation) {
      const href = getQuickBookingRestoreHref(draft.sourceRoute === '/rooms' ? '/rooms' : '/')
      const stay = new URLSearchParams(draft.staySearch)
      const filters = new URLSearchParams()
      for (const key of ['search', 'adults', 'children']) {
        if (stay.has(key)) filters.set(key, stay.get(key)!)
      }
      if (draft.sourceRoute !== '/rooms' || !draft.selectedEndDate) return href
      filters.set('checkIn', draft.selectedDate!)
      filters.set('checkOut', draft.selectedEndDate)
      return href + '&' + filters.toString()
    }
    const params = new URLSearchParams({
      roomId: draft.selectedRoom.id, date: draft.selectedDate!, endDate: draft.selectedEndDate!,
      startTime: draft.selectedStartTime!, endTime: draft.selectedEndTime!,
      duration: String(draft.selectedDuration), note: draft.customerNote ?? '',
      resume: String(draft.timestamp),
    })
    return '/rooms/confirmation?' + params.toString()
  } catch {
    return null
  }
}

export function clearQuickBookingDraft() {
  window.sessionStorage.removeItem(QUICK_BOOKING_DRAFT_KEY)
  window.localStorage.removeItem(registrationKey)
}

export function readQuickBookingDraft(): QuickBookingDraft | null {
  const rawDraft = window.sessionStorage.getItem(QUICK_BOOKING_DRAFT_KEY)
  if (!rawDraft) return null

  try {
    const draft = JSON.parse(rawDraft) as QuickBookingDraft
    if (!isValidQuickBookingDraft(draft)) {
      clearQuickBookingDraft()
      return null
    }

    return draft
  } catch {
    clearQuickBookingDraft()
    return null
  }
}

export function shouldReopenQuickBooking(search: string) {
  const searchParams = new URLSearchParams(search)

  return (
    searchParams.get(QUICK_BOOKING_REOPEN_PARAM) === '1' ||
    searchParams.get(LEGACY_QUICK_BOOKING_RESTORE_PARAM) === LEGACY_QUICK_BOOKING_RESTORE_VALUE
  )
}

function isValidQuickBookingDraft(draft: QuickBookingDraft) {
  const room = draft.selectedRoom ?? draft.room
  const startTime = draft.selectedStartTime ?? draft.selectedSlot?.startTime ?? draft.selectedTimeRange?.startTime
  const endTime = draft.selectedEndTime ?? draft.selectedSlot?.endTime ?? draft.selectedTimeRange?.endTime
  const duration = draft.selectedDuration ?? draft.initialDuration
  const age = Date.now() - draft.timestamp
  const isFresh = typeof draft.timestamp === 'number' && age >= 0 && age <= QUICK_BOOKING_DRAFT_MAX_AGE_MS

  return Boolean(
    room &&
      draft.selectedDate &&
      startTime &&
      endTime &&
      duration &&
      duration > 0 &&
      draft.currentStep === 'confirmation' &&
      isFresh,
  )
}
