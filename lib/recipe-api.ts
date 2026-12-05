import type { Inventory } from '@/types/inventory'
import { calculateActualPrice, calculateCostPerUnit } from "@/lib/utils"
import { ApiResponse } from './utils'
import { authorizedFetch } from "@/lib/api-client"

export interface RecipeIngredient {
  inventory: Inventory
  quantity: number
  unit: string
}

// Recipe Type definitions
export type RecipeTypeCode = "FOOD" | "DESSERT" | "DRINK" | "SNACK" | "INGREDIENT"

export interface RecipeTypePayload {
  code: RecipeTypeCode
}

export interface RecipeTypeResponse {
  code: RecipeTypeCode
  name: string
}

export class Recipe {
  constructor(data: any) {
    this.id = data.id
    this.name = data.name
    this.ingredients = data.ingredients
    this.createdAt = data.createdAt
    this.updatedAt = data.updatedAt
    this.costPercentage = data.costPercentage
    this.price = data.price
    this.otherPercentage = data.otherPercentage
    this.orderNo = data.orderNo
    this.recipeType = data.recipeType
    this.cost = data.cost
    this.linemanPrice = data.linemanPrice
    this.grabPrice = data.grabPrice
  }

  id: string
  name: string
  ingredients: RecipeIngredient[]
  createdAt: string
  updatedAt: string
  costPercentage?: number
  price?: number  
  otherPercentage?: number
  orderNo?: number
  recipeType?: RecipeTypeResponse
  cost?: number
  linemanPrice?: number
  grabPrice?: number

  totalCost(): number {
    let total = 0
    for (const ingredient of this.ingredients) {
      if (
        ingredient.inventory &&
        ingredient.inventory.purchasePrice &&
        ingredient.inventory.purchaseQuantity &&
        ingredient.inventory.yieldPercentage !== undefined
      ) {
        const actualPrice = calculateActualPrice(
          ingredient.inventory.purchasePrice,
          ingredient.inventory.yieldPercentage
        )
        const costPerUnit = calculateCostPerUnit(actualPrice, ingredient.inventory.purchaseQuantity)
        total += costPerUnit * ingredient.quantity
      }
    }
    return total
  }
}

export interface RecipeIngredientPayload {
  inventoryID: string
  quantity: number
  unit: { code: string }
}

export interface RecipePayload {
  name: string
  ingredients: RecipeIngredientPayload[]
  costPercentage?: number
  price?: number
  otherPercentage?: number
  recipeType: RecipeTypePayload
  linemanPrice?: number
  grabPrice?: number
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"

export interface QueryRecipe {
  page?: number
  limit?: number
  search?: string
  sort?: string
  order?: "asc" | "desc"
  recipeTypeCode?: RecipeTypeCode
}

export const fetchRecipes = async (params?: QueryRecipe): Promise<ApiResponse<Recipe>> => {
  const { page, limit, search, sort = "order_no", order = "asc", recipeTypeCode } = params || {}

  const searchParams = new URLSearchParams()
  searchParams.set("sort", sort)
  searchParams.set("order", order)
  if (page !== undefined) searchParams.set("page", page.toString())
  if (limit !== undefined) searchParams.set("limit", limit.toString())
  if (search) searchParams.set("search", search)
  if (recipeTypeCode) searchParams.set("recipeTypeCode", recipeTypeCode)

  const response = await authorizedFetch(`${API_BASE}/recipes?${searchParams.toString()}`)
  if (!response.ok) {
    throw new Error('Failed to fetch recipes')
  }

  const data = await response.json()
  return {
    items: (data.items || []).map((r: any) => new Recipe(r)),
    meta: data.meta || { total: 0, page: 1, limit: 10, totalPages: 1 }
  }
}

export async function createRecipe(recipe: RecipePayload) {
  const res = await authorizedFetch(`${API_BASE}/recipes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(recipe),
  })
  if (!res.ok) throw new Error("Failed to create recipe")
  return res.json()
}

export async function updateRecipe(id: string, recipe: RecipePayload) {
  const res = await authorizedFetch(`${API_BASE}/recipes/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(recipe),
  })
  if (!res.ok) throw new Error("Failed to update recipe")
  return res.json()
}

export async function deleteRecipe(id: string) {
  const res = await authorizedFetch(`${API_BASE}/recipes/${id}`, { method: "DELETE" })
  if (!res.ok) throw new Error("Failed to delete recipe")
  return res.json()
}

export async function fetchRecipeById(id: string): Promise<Recipe> {
  const res = await authorizedFetch(`${API_BASE}/recipes/${id}`)
  if (!res.ok) throw new Error("Failed to fetch recipe by id")
  const data = await res.json()
  return data.item || data
}

export async function updateRecipeOrderNo(orderList: { id: string; orderNo: number }[]) {
  const res = await authorizedFetch(`${API_BASE}/recipes/order-no`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(orderList),
  })
  if (!res.ok) throw new Error("Failed to update recipe order numbers")
  return res.json()
}