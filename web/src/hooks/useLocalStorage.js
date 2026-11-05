import { useState, useEffect } from 'react'

/**
 * Custom hook for localStorage with JSON serialization
 * @param {string} key - Storage key
 * @param {*} initialValue - Initial value
 * @returns {[*, Function]} - State and setter
 */
export function useLocalStorage(key, initialValue) {
  const [storedValue, setStoredValue] = useState(() => {
    try {
      const item = window.localStorage.getItem(key)
      return item ? JSON.parse(item) : initialValue
    } catch (error) {
      console.error('Error reading from localStorage:', error)
      return initialValue
    }
  })

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(storedValue))
    } catch (error) {
      console.error('Error saving to localStorage:', error)
    }
  }, [key, storedValue])

  return [storedValue, setStoredValue]
}

/**
 * Custom hook for sessionStorage with JSON serialization
 * @param {string} key - Storage key
 * @param {*} initialValue - Initial value
 * @returns {[*, Function]} - State and setter
 */
export function useSessionStorage(key, initialValue) {
  const [storedValue, setStoredValue] = useState(() => {
    try {
      const item = window.sessionStorage.getItem(key)
      return item ? JSON.parse(item) : initialValue
    } catch (error) {
      console.error('Error reading from sessionStorage:', error)
      return initialValue
    }
  })

  useEffect(() => {
    try {
      window.sessionStorage.setItem(key, JSON.stringify(storedValue))
    } catch (error) {
      console.error('Error saving to sessionStorage:', error)
    }
  }, [key, storedValue])

  return [storedValue, setStoredValue]
}

/**
 * Clear all localStorage items
 */
export function clearLocalStorage() {
  window.localStorage.clear()
}

/**
 * Remove specific localStorage item
 * @param {string} key - Key to remove
 */
export function removeFromLocalStorage(key) {
  window.localStorage.removeItem(key)
}
