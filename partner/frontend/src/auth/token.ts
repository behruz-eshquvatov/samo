import { useSyncExternalStore } from 'react'

// The partner token lives for the browser tab only, so closing the tab signs out.
const KEY = 'samo-partner-token'
const listeners = new Set<() => void>()

function read(): string | null {
  try {
    return sessionStorage.getItem(KEY)
  } catch {
    return null
  }
}

let current = read()

function emit() {
  for (const listener of listeners) listener()
}

export function getToken(): string | null {
  return current
}

export function setToken(token: string) {
  current = token
  try {
    sessionStorage.setItem(KEY, token)
  } catch {
    // Storage can be blocked; the token then lasts until the page reloads.
  }
  emit()
}

export function clearToken() {
  current = null
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // Nothing stored.
  }
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useToken(): string | null {
  return useSyncExternalStore(subscribe, getToken)
}
