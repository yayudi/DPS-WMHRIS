// frontend/src/stores/masterData.js
import { defineStore } from 'pinia'
import { userApi } from '@/modules/settings/infrastructure/user.api'
import { stockApi } from '@/modules/wms/infrastructure/stock.api'
import { analyticsApi } from '@/modules/analytics/infrastructure/analytics.api'
import { categoryApi } from '@/modules/master_data/infrastructure/category.api'

export interface MasterDataUser {
  id: number | string
  username?: string
  name?: string
  [key: string]: unknown
}

export interface MasterDataLocation {
  id: number
  code: string
  name?: string
  building?: string
  floor?: number | string | null
  purpose?: string
  [key: string]: unknown
}

export interface MasterDataCategory {
  id: number
  name: string
  [key: string]: unknown
}

interface MasterDataState {
  users: MasterDataUser[]
  locations: MasterDataLocation[]
  categories: MasterDataCategory[]
  reportFilters: Record<string, unknown> | null
  _usersPromise: Promise<MasterDataUser[]> | null
  _locationsPromise: Promise<MasterDataLocation[]> | null
  _categoriesPromise: Promise<MasterDataCategory[]> | null
  _filtersPromise: Promise<Record<string, unknown>> | null
}

function extractArrayResponse<T>(res: unknown, nestedKey?: string): T[] {
  if (Array.isArray(res)) return res as T[]
  if (res && typeof res === 'object') {
    const obj = res as Record<string, unknown>
    if (nestedKey && Array.isArray(obj[nestedKey])) return obj[nestedKey] as T[]
    if (obj.data && typeof obj.data === 'object') {
      if (Array.isArray(obj.data)) return obj.data as T[]
      const dataObj = obj.data as Record<string, unknown>
      if (nestedKey && Array.isArray(dataObj[nestedKey])) return dataObj[nestedKey] as T[]
    }
  }
  return []
}

export const useMasterDataStore = defineStore('masterData', {
  state: (): MasterDataState => ({
    users: [],
    locations: [],
    categories: [],
    reportFilters: null,
    _usersPromise: null,
    _locationsPromise: null,
    _categoriesPromise: null,
    _filtersPromise: null
  }),

  actions: {
    /**
     * Fetch users list with cache
     */
    getUsers(forceRefresh = false): Promise<MasterDataUser[]> {
      // Return cached data if available
      if (this.users.length > 0 && !forceRefresh) return Promise.resolve(this.users)

      // Return ongoing promise if already fetching (prevents race conditions)
      if (this._usersPromise && !forceRefresh) return this._usersPromise

      // Start new fetch and store the promise
      const request = userApi.fetchAllUsers()
        .then((res: unknown) => {
          const userList = extractArrayResponse<MasterDataUser>(res, 'users')
          this.users = userList
          this._usersPromise = null
          return userList
        })
        .catch((err: unknown) => {
          this._usersPromise = null
          throw err
        })

      this._usersPromise = request
      return request
    },

    /**
     * Fetch warehouse locations with cache
     */
    getLocations(forceRefresh = false): Promise<MasterDataLocation[]> {
      if (this.locations.length > 0 && !forceRefresh) return Promise.resolve(this.locations)
      if (this._locationsPromise && !forceRefresh) return this._locationsPromise

      const request = stockApi.fetchAllLocations()
        .then((res: unknown) => {
          const locList = extractArrayResponse<MasterDataLocation>(res)
          this.locations = locList
          this._locationsPromise = null
          return locList
        })
        .catch((err: unknown) => {
          this._locationsPromise = null
          throw err
        })

      this._locationsPromise = request
      return request
    },

    async getCategories(search = '', forceRefresh = false): Promise<MasterDataCategory[]> {
      if (this.categories.length > 0 && !forceRefresh) return Promise.resolve(this.categories)
      if (this._categoriesPromise && !forceRefresh) return this._categoriesPromise

      const request = categoryApi.fetchCategories(search)
        .then((res: unknown) => {
          const catList = extractArrayResponse<MasterDataCategory>(res)
          this.categories = catList
          this._categoriesPromise = null
          return catList
        })
        .catch((err: unknown) => {
          this._categoriesPromise = null
          throw err
        })

      this._categoriesPromise = request
      return request
    },

    /**
     * Fetch report filters (months/years) with cache
     */
    getReportFilters(forceRefresh = false): Promise<Record<string, unknown>> {
      if (this.reportFilters && !forceRefresh) return Promise.resolve(this.reportFilters)
      if (this._filtersPromise && !forceRefresh) return this._filtersPromise

      const request = analyticsApi.fetchReportFilters()
        .then((filters: unknown) => {
          const resolved = (filters && typeof filters === 'object' ? filters : {}) as Record<string, unknown>
          this.reportFilters = resolved
          this._filtersPromise = null
          return resolved
        })
        .catch((err: unknown) => {
          this._filtersPromise = null
          throw err
        })

      this._filtersPromise = request
      return request
    },

    /**
     * Clears all cached master data
     */
    clearCache() {
      this.users = []
      this.locations = []
      this.categories = []
      this.reportFilters = null
      this._usersPromise = null
      this._locationsPromise = null
      this._categoriesPromise = null
      this._filtersPromise = null
    }
  }
})
