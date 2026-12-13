import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { createAccount, createGuestAccount } from '@/data/defaults'
import {
  loadAccountStore,
  saveAccountStore,
} from '@/lib/storage'
import type { AccountProfile, AccountStore, AIConfig, GradeLevel } from '@/types/study'

interface AppContextValue {
  activeAccount: AccountProfile
  accounts: AccountProfile[]
  setActiveAccount: (id: string) => void
  createNewAccount: (nickname: string, grade: GradeLevel) => void
  deleteAccount: (id: string) => void
  updateActiveAccount: (patch: Partial<AccountProfile>) => void
  updateActiveAIConfig: (aiConfig: AIConfig) => void
}

const AppContext = createContext<AppContextValue | null>(null)

function ensureGuest(store: AccountStore | null): AccountStore {
  const accounts = store?.accounts ?? []
  const hasGuest = accounts.some((a) => a.id === 'guest')
  const finalAccounts = hasGuest ? accounts : [createGuestAccount(), ...accounts]
  const activeId =
    store?.activeAccountId && finalAccounts.some((a) => a.id === store.activeAccountId)
      ? store.activeAccountId
      : 'guest'
  return { activeAccountId: activeId, accounts: finalAccounts }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<AccountStore>(() => ensureGuest(loadAccountStore()))

  useEffect(() => {
    saveAccountStore(store)
  }, [store])

  const activeAccount = useMemo(
    () => store.accounts.find((a) => a.id === store.activeAccountId) ?? store.accounts[0],
    [store],
  )

  const setActiveAccount = useCallback((id: string) => {
    setStore((prev) => ({ ...prev, activeAccountId: id }))
  }, [])

  const createNewAccount = useCallback((nickname: string, grade: GradeLevel) => {
    setStore((prev) => {
      const account = createAccount(nickname, grade)
      return {
        activeAccountId: account.id,
        accounts: [...prev.accounts, account],
      }
    })
  }, [])

  const deleteAccount = useCallback((id: string) => {
    if (id === 'guest') return
    setStore((prev) => {
      const accounts = prev.accounts.filter((a) => a.id !== id)
      const activeAccountId =
        prev.activeAccountId === id ? 'guest' : prev.activeAccountId
      return { activeAccountId, accounts }
    })
  }, [])

  const updateActiveAccount = useCallback((patch: Partial<AccountProfile>) => {
    setStore((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === prev.activeAccountId
          ? { ...a, ...patch, updatedAt: new Date().toISOString() }
          : a,
      ),
    }))
  }, [])

  const updateActiveAIConfig = useCallback((aiConfig: AIConfig) => {
    setStore((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === prev.activeAccountId
          ? { ...a, aiConfig, updatedAt: new Date().toISOString() }
          : a,
      ),
    }))
  }, [])

  const value = useMemo<AppContextValue>(
    () => ({
      activeAccount,
      accounts: store.accounts,
      setActiveAccount,
      createNewAccount,
      deleteAccount,
      updateActiveAccount,
      updateActiveAIConfig,
    }),
    [activeAccount, store.accounts, setActiveAccount, createNewAccount, deleteAccount, updateActiveAccount, updateActiveAIConfig],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp 必须在 AppProvider 内使用')
  return ctx
}
