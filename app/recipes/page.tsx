"use client"

import { useEffect, useState, useMemo } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ArrowUpDown, Download, LayoutGrid, List, Plus, Search, Edit, Trash2, Eye, ChefHat, GripHorizontal, GripVertical, Copy } from "lucide-react"
import { RecipeForm } from "@/components/recipe-form"
import { RecipeDetails } from "@/components/recipe-details"
import { DeleteConfirmDialog } from "@/components/delete-confirm-dialog"
import { fetchRecipes, createRecipe, updateRecipe, deleteRecipe, fetchRecipeById, Recipe, RecipePayload, updateRecipeOrderNo, RecipeTypeCode, QueryRecipe } from "@/lib/recipe-api"
import { fetchSettings, Settings } from "@/lib/setting-api"
import { formatDate, calculateDeliveryMetrics } from "@/lib/utils"
import { ProductCard, ProductCardActions } from "@/components/product-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ReactSortable } from "react-sortablejs"
import { useTranslation } from "@/hooks/use-translation";

const RECIPE_TYPES: { code: RecipeTypeCode; name: string }[] = [
  { code: "FOOD", name: "Food" },
  { code: "DESSERT", name: "Dessert" },
  { code: "DRINK", name: "Drink" },
  { code: "SNACK", name: "Snack" },
  { code: "INGREDIENT", name: "Ingredient" },
]

export default function RecipesPage() {
  const { t } = useTranslation()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [settings, setSettings] = useState<Settings | null>(null)

  useEffect(() => {
    fetchSettings().then(setSettings).catch(console.error)
  }, [])
  const [showForm, setShowForm] = useState(false)
  const [showDetails, setShowDetails] = useState<string | null>(null)
  const [editingRecipe, setEditingRecipe] = useState<Recipe | null>(null)
  const [deletingRecipe, setDeletingRecipe] = useState<Recipe | null>(null)
  const [loading, setLoading] = useState(false)
  const [detailRecipe, setDetailRecipe] = useState<Recipe | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [isOrdering, setIsOrdering] = useState(false)
  const [orderRecipes, setOrderRecipes] = useState<Recipe[]>([])
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
  })
  const [recipeTypeCode, setRecipeTypeCode] = useState<RecipeTypeCode>(
    (searchParams.get("recipeTypeCode") as RecipeTypeCode) || "FOOD"
  )
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('table')
  const [sortField, setSortField] = useState<'orderNo' | 'costWithOther' | 'price' | 'profit' | null>(null)
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc')

  // Update URL when recipeTypeCode changes
  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString())
    params.set("recipeTypeCode", recipeTypeCode)
    router.replace(`?${params.toString()}`, { scroll: false })
  }, [recipeTypeCode, router])

  const refreshRecipes = async (page = pagination.page, isCancelled?: () => boolean) => {
    const response = await fetchRecipes({
      page,
      limit: pagination.limit,
      search: searchTerm.trim() || undefined,
      recipeTypeCode,
    })
    if (isCancelled?.()) return
    setRecipes(response.items)
    setPagination((prev) => ({
      ...prev,
      total: response.meta?.total ?? 0,
    }))
  }

  // Fetch recipes when pagination, searchTerm, or recipeTypeCode changes
  useEffect(() => {
    let cancelled = false
    const loadRecipes = async () => {
      setLoading(true)
      try {
        await refreshRecipes(pagination.page, () => cancelled)
      } catch (e) {
        if (!cancelled) console.error(e)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    loadRecipes()
    return () => {
      cancelled = true
    }
  }, [pagination.page, pagination.limit, searchTerm, recipeTypeCode])

  const startOrdering = () => {
    setOrderRecipes([...recipes])
    setIsOrdering(true)
  }
  const cancelOrdering = () => {
    setIsOrdering(false)
    setOrderRecipes([])
  }
  const saveOrdering = async () => {
    setLoading(true)
    try {
      const startOrderNo = (pagination.page - 1) * pagination.limit
      const orderList = orderRecipes.map((r, idx) => ({ id: r.id, orderNo: startOrderNo + idx + 1 }))
      await updateRecipeOrderNo(orderList)
      await refreshRecipes()
      setIsOrdering(false)
      setOrderRecipes([])
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  const processedRecipes = useMemo(() => {
    return recipes.map((r, idx) => {
      const cost = r.cost ?? 0
      const otherPercent = 10 // From requirements
      const costWithOther = cost * (1 + otherPercent / 100)
      const price = typeof r.price === 'number' ? r.price : 0
      const profit = price - costWithOther
      
      const lineman = calculateDeliveryMetrics(price, costWithOther, settings?.linemanGP, r.linemanPrice);
      const grab = calculateDeliveryMetrics(price, costWithOther, settings?.grabGP, r.grabPrice);

      return {
        recipe: r,
        orderNo: r.orderNo ?? ((pagination.page - 1) * pagination.limit + idx + 1),
        costWithOther,
        price,
        profit,
        suggestedLinemanPrice: lineman.suggestedPrice,
        suggestedGrabPrice: grab.suggestedPrice,
        linemanPrice: lineman.price,
        linemanProfit: lineman.profit,
        grabPrice: grab.price,
        grabProfit: grab.profit
      }
    }).sort((a, b) => {
      if (!sortField) return 0
      const multiplier = sortOrder === 'asc' ? 1 : -1
      return (a[sortField] - b[sortField]) * multiplier
    })
  }, [recipes, sortField, sortOrder, settings, pagination.page, pagination.limit])

  const handleSort = (field: 'orderNo' | 'costWithOther' | 'price' | 'profit') => {
    if (sortField === field) {
      if (sortOrder === 'asc') setSortOrder('desc')
      else {
        setSortField(null)
        setSortOrder('asc')
      }
    } else {
      setSortField(field)
      setSortOrder('asc')
    }
  }

  const exportCSV = () => {
    const headers = ['ลำดับ', 'ชื่อเมนู', 'ต้นทุน(รวม 10%)', 'ราคาขาย', 'กำไร', 'ราคา Lineman', 'กำไร Lineman', 'ราคา Grab', 'กำไร Grab']
    const rows = processedRecipes.map((item) => {
      return [
        item.orderNo,
        `"${item.recipe.name.replace(/"/g, '""')}"`,
        item.costWithOther.toFixed(2),
        item.price.toFixed(2),
        item.profit.toFixed(2),
        item.linemanPrice.toFixed(2),
        item.linemanProfit.toFixed(2),
        item.grabPrice.toFixed(2),
        item.grabProfit.toFixed(2)
      ].join(',')
    })

    const csvContent = headers.join(',') + "\n" + rows.join('\n')
    const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)
    link.setAttribute("href", url)
    link.setAttribute("download", `recipes_${recipeTypeCode}.csv`)
    link.style.visibility = 'hidden'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const handleSave = async (data: RecipePayload) => {
    setLoading(true)
    try {
      if (editingRecipe && editingRecipe.id) {
        await updateRecipe(editingRecipe.id, data)
      } else {
        await createRecipe(data)
      }
      // Always refresh the recipes list after create/update
      await refreshRecipes()
    } catch (e) {
      console.error(e)
    } finally {
      setShowForm(false)
      setEditingRecipe(null)
      setLoading(false)
    }
  }

  const handleDelete = async (recipe: Recipe) => {
    setLoading(true)
    try {
      await deleteRecipe(recipe.id)
      const targetPage = recipes.length === 1 && pagination.page > 1 ? pagination.page - 1 : pagination.page
      if (targetPage !== pagination.page) {
        setPagination((prev) => ({ ...prev, page: targetPage }))
      } else {
        await refreshRecipes()
      }
    } catch (e) {
      console.error(e)
    } finally {
      setDeletingRecipe(null)
      setLoading(false)
    }
  }

  const handlePageChange = (newPage: number) => {
    setPagination((prev) => ({ ...prev, page: newPage }))
  }

  const totalPages = Math.ceil(pagination.total / pagination.limit)

  const handleEdit = (recipe: Recipe) => {
    setLoading(true)
    fetchRecipeById(recipe.id)
      .then((fullRecipe) => setEditingRecipe(fullRecipe))
      .catch((e) => {
        setEditingRecipe(recipe)
        console.error(e)
      })
      .finally(() => setLoading(false))
  }

  const handleShowDetails = async (id: string) => {
    setDetailLoading(true)
    setShowDetails(id)
    try {
      const recipe = await fetchRecipeById(id)
      setDetailRecipe(recipe)
    } catch (e) {
      setDetailRecipe(null)
    } finally {
      setDetailLoading(false)
    }
  }

  // Add a handler for duplicating a recipe
  const handleDuplicate = async (recipe: Recipe) => {
    setLoading(true)
    try {
      const fullRecipe = await fetchRecipeById(recipe.id)
      const payload: RecipePayload = {
        name: fullRecipe.name + " (Copy)",
        ingredients: fullRecipe.ingredients
          .filter(ing => ing.inventory && ing.inventory.id)
          .map(ing => ({
            inventoryID: ing.inventory.id,
            quantity: ing.quantity,
            unit: {
              code: typeof ing.unit === 'string'
                ? ing.unit
                : (ing.unit && typeof ing.unit === 'object' && 'code' in ing.unit ? (ing.unit as any).code : '')
            },
          })),
        costPercentage: fullRecipe.costPercentage,
        price: fullRecipe.price,
        otherPercentage: fullRecipe.otherPercentage,
        recipeType: fullRecipe.recipeType?.code ? { code: fullRecipe.recipeType.code } : { code: "FOOD" },
      }
      const newRecipe = new Recipe({
        ...fullRecipe,
        id: '',
        name: payload.name,
        createdAt: '',
        updatedAt: '',
        recipeType: fullRecipe.recipeType,
      })
      setEditingRecipe(newRecipe)
      setShowForm(true)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Recipe Management</h1>
            <p className="text-gray-600 mt-2">Create and manage your recipes with ingredient tracking</p>
          </div>
          <Button onClick={() => setShowForm(true)} className="bg-yellow-500 hover:bg-yellow-600 text-white">
            <Plus className="h-4 w-4 mr-2" />
            Add Recipe
          </Button>
        </div>

        <Card className="border-yellow-200">
          <CardHeader>
            <div className="flex items-center">
              <ChefHat className="h-5 w-5 mr-2 text-yellow-600" />
              <h1 className="text-3xl font-bold text-gray-900">Recipes</h1>
              <span className="ml-2 text-sm text-gray-500 self-end mb-1">
                ({pagination.total} {t("common.list")})
              </span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                <Input
                  placeholder="Search recipes..."
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value)
                    setPagination((prev) => ({ ...prev, page: 1 }))
                  }}
                  className="pl-10 border-yellow-200 focus:border-yellow-500"
                  disabled={isOrdering}
                />
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={recipeTypeCode}
                  onChange={(e) => {
                    setRecipeTypeCode(e.target.value as RecipeTypeCode)
                    setPagination((prev) => ({ ...prev, page: 1 }))
                  }}
                  className="px-4 py-2 border border-yellow-200 rounded-md focus:outline-none focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 bg-white text-gray-700"
                  disabled={isOrdering}
                >
                  {RECIPE_TYPES.map((type) => (
                    <option key={type.code} value={type.code}>
                      {type.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex-1" />
              <div className="flex items-center bg-gray-100 rounded-md p-1 mr-2">
                <Button
                  variant={viewMode === 'table' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('table')}
                  className={viewMode === 'table' ? 'bg-white text-yellow-600 shadow-sm' : 'text-gray-500'}
                  disabled={isOrdering}
                >
                  <List className="h-4 w-4" />
                </Button>
                <Button
                  variant={viewMode === 'grid' ? 'default' : 'ghost'}
                  size="sm"
                  onClick={() => setViewMode('grid')}
                  className={viewMode === 'grid' ? 'bg-white text-yellow-600 shadow-sm' : 'text-gray-500'}
                  disabled={isOrdering}
                >
                  <LayoutGrid className="h-4 w-4" />
                </Button>
              </div>
              <Button onClick={exportCSV} variant="outline" className="border-gray-200 text-gray-700 hover:bg-gray-50 mr-2" disabled={isOrdering}>
                <Download className="mr-2 h-4 w-4" />
                Export CSV
              </Button>
              {!isOrdering && (
                <Button
                  variant="outline"
                  onClick={() => {
                    if (viewMode !== 'grid') setViewMode('grid');
                    startOrdering();
                  }}
                  className="ml-2 border-yellow-500 text-yellow-700 hover:bg-yellow-50 font-semibold rounded-lg transition-colors duration-200 px-6 py-2"
                  style={{ minWidth: 120, borderWidth: 2 }}
                >
                  <GripVertical className="inline-block mr-2 text-yellow-500" />
                  Reorder
                </Button>
              )}
              {isOrdering && (
                <>
                  <Button variant="outline" onClick={saveOrdering} disabled={loading} className="ml-2 bg-yellow-500 text-white">
                    {loading ? "Saving..." : "Save Order"}
                  </Button>
                  <Button variant="outline" onClick={cancelOrdering} className="ml-2">
                    Cancel
                  </Button>
                </>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {recipes.length === 0 ? (
              <div className="text-center py-8">
                <ChefHat className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <p className="text-gray-600">No recipes found</p>
                <p className="text-sm text-gray-500">Create your first recipe to get started</p>
              </div>
            ) : viewMode === 'grid' ? (
              <ReactSortable
                list={isOrdering ? orderRecipes : recipes}
                setList={isOrdering ? setOrderRecipes : () => { }}
                animation={200}
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
                disabled={!isOrdering}
              >
                {(isOrdering ? orderRecipes : recipes).map((recipe) => (
                  <div key={recipe.id} className={isOrdering ? "cursor-move opacity-90 relative" : "relative"}>
                    {isOrdering && (
                      <div className="absolute left-1/2 -translate-x-1/2 z-10 p-1">
                        <GripHorizontal className="text-gray-400 w-6 h-6" />
                      </div>
                    )}
                    <ProductCard
                      title={
                        <span className="flex items-center gap-2">
                          {recipe.name}
                          {recipe.recipeType && (
                            <Badge variant="secondary" className="bg-amber-100 text-amber-800 border border-amber-200">
                              {recipe.recipeType.name || "-"}
                            </Badge>
                          )}
                        </span>
                      }
                      badge={
                        <Badge variant="secondary" className="bg-yellow-100 text-yellow-800">
                          {recipe.ingredients.length} ingredients
                        </Badge>
                      }
                      price={typeof recipe.price === 'number' ? recipe.price : 0}
                      actions={
                        !isOrdering && (
                          <ProductCardActions>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleShowDetails(recipe.id)}
                              className="hover:bg-yellow-50"
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEdit(recipe)}
                              className="hover:bg-yellow-50"
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDuplicate(recipe)}
                              className="hover:bg-yellow-50"
                            >
                              <Copy className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setDeletingRecipe(recipe)}
                              className="hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </ProductCardActions>
                        )
                      }
                      className=""
                    >
                      <div className="flex items-center justify-between pt-2">
                        <span className="text-xs text-gray-500">Updated: {formatDate(recipe.updatedAt)}</span>
                        {typeof recipe.orderNo === 'number' && (
                          <span className="text-xs text-gray-400">Order: {recipe.orderNo}</span>
                        )}
                      </div>
                    </ProductCard>
                  </div>
                ))}
              </ReactSortable>
            ) : (
              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-gray-50 hover:bg-gray-50">
                      <TableHead className="cursor-pointer font-semibold whitespace-nowrap w-24 align-middle" onClick={() => handleSort('orderNo')}>
                        <div className="flex items-center text-gray-700">
                          ลำดับ {sortField === 'orderNo' && <ArrowUpDown className="ml-2 h-4 w-4" />}
                        </div>
                      </TableHead>
                      <TableHead className="font-semibold whitespace-nowrap align-middle text-gray-700">ชื่อเมนู</TableHead>
                      <TableHead className="cursor-pointer font-semibold whitespace-nowrap text-right align-middle" onClick={() => handleSort('costWithOther')}>
                        <div className="flex items-center justify-end text-gray-700">
                          ต้นทุน(รวม 10%) {sortField === 'costWithOther' && <ArrowUpDown className="ml-2 h-4 w-4" />}
                        </div>
                      </TableHead>
                      <TableHead className="cursor-pointer font-semibold whitespace-nowrap text-right align-middle" onClick={() => handleSort('price')}>
                        <div className="flex items-center justify-end text-gray-700">
                          ราคาขาย {sortField === 'price' && <ArrowUpDown className="ml-2 h-4 w-4" />}
                        </div>
                      </TableHead>
                      <TableHead className="cursor-pointer font-semibold whitespace-nowrap text-right align-middle" onClick={() => handleSort('profit')}>
                        <div className="flex items-center justify-end text-gray-700">
                          กำไร {sortField === 'profit' && <ArrowUpDown className="ml-2 h-4 w-4" />}
                        </div>
                      </TableHead>
                      <TableHead className="font-semibold whitespace-nowrap text-right align-middle text-gray-700">ราคา Lineman</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap text-right align-middle text-gray-700">กำไร Lineman</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap text-right align-middle text-gray-700">ราคา Grab</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap text-right align-middle text-gray-700">กำไร Grab</TableHead>
                      <TableHead className="font-semibold whitespace-nowrap text-center align-middle text-gray-700">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {processedRecipes.map((item) => (
                      <TableRow key={item.recipe.id}>
                        <TableCell className="font-medium align-middle">{item.orderNo}</TableCell>
                        <TableCell className="align-middle">
                          <div className="font-medium">{item.recipe.name}</div>
                          {item.recipe.recipeType && (
                            <Badge variant="secondary" className="bg-amber-100 text-amber-800 border-amber-200 mt-1">
                              {item.recipe.recipeType.name}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right align-middle">฿{item.costWithOther.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                        <TableCell className="text-right align-middle">฿{item.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                        <TableCell className={`text-right align-middle ${item.profit > 0 ? 'text-green-600 font-medium' : item.profit < 0 ? 'text-red-600 font-medium' : 'text-gray-600'}`}>
                          ฿{item.profit.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell className="text-right align-middle">
                          <div className="text-purple-600 font-medium">฿{item.linemanPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                          <div className="text-xs text-gray-400 mt-0.5">{t("common.minimum")}: ฿{item.suggestedLinemanPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                        </TableCell>
                        <TableCell className={`text-right align-middle ${item.linemanProfit > 0 ? 'text-green-600 font-medium' : item.linemanProfit < 0 ? 'text-red-600 font-medium' : 'text-gray-600'}`}>
                          ฿{item.linemanProfit.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell className="text-right align-middle">
                          <div className="text-green-600 font-medium">฿{item.grabPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                          <div className="text-xs text-gray-400 mt-0.5">{t("common.minimum")}: ฿{item.suggestedGrabPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                        </TableCell>
                        <TableCell className={`text-right align-middle ${item.grabProfit > 0 ? 'text-green-600 font-medium' : item.grabProfit < 0 ? 'text-red-600 font-medium' : 'text-gray-600'}`}>
                          ฿{item.grabProfit.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell className="text-center p-2 align-middle">
                          <div className="flex items-center justify-center">
                            <Button variant="ghost" size="sm" onClick={() => handleShowDetails(item.recipe.id)} className="hover:bg-yellow-50 px-2 text-gray-600"><Eye className="h-4 w-4" /></Button>
                            <Button variant="ghost" size="sm" onClick={() => handleEdit(item.recipe)} className="hover:bg-yellow-50 px-2 text-gray-600"><Edit className="h-4 w-4" /></Button>
                            <Button variant="ghost" size="sm" onClick={() => handleDuplicate(item.recipe)} className="hover:bg-yellow-50 px-2 text-gray-600"><Copy className="h-4 w-4" /></Button>
                            <Button variant="ghost" size="sm" onClick={() => setDeletingRecipe(item.recipe)} className="hover:bg-red-50 hover:text-red-600 px-2 text-red-500"><Trash2 className="h-4 w-4" /></Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 mt-4">
                <div className="text-sm text-gray-700">
                  Showing {((pagination.page - 1) * pagination.limit) + 1} to{" "}
                  {Math.min(pagination.page * pagination.limit, pagination.total)} of{" "}
                  {pagination.total} results
                </div>
                <div className="flex space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handlePageChange(pagination.page - 1)}
                    disabled={pagination.page === 1 || isOrdering || loading}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handlePageChange(pagination.page + 1)}
                    disabled={pagination.page >= totalPages || isOrdering || loading}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {(showForm || editingRecipe) && (
        <RecipeForm
          recipe={editingRecipe}
          settings={settings}
          onSave={handleSave}
          onCancel={() => {
            setShowForm(false)
            setEditingRecipe(null)
          }}
        />
      )}

      {showDetails && (
        detailLoading ? (
          <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 z-50">
            <div className="bg-white p-8 rounded shadow text-gray-700">Loading...</div>
          </div>
        ) : detailRecipe && !editingRecipe && (
          <RecipeDetails
            recipe={detailRecipe}
            settings={settings}
            onClose={() => {
              setShowDetails(null)
              setDetailRecipe(null)
            }}
            onEdit={(recipe) => {
              setEditingRecipe(recipe)
              setShowDetails(null)
              setDetailRecipe(null)
            }}
          />
        )
      )}

      {deletingRecipe && (
        <DeleteConfirmDialog
          title="Delete Recipe"
          description={`Are you sure you want to delete "${deletingRecipe.name}"? This action cannot be undone.`}
          onConfirm={() => handleDelete(deletingRecipe)}
          onCancel={() => setDeletingRecipe(null)}
        />
      )}
    </>
  )
}
