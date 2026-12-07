export interface Budget {
  id: string;
  category: string;
  limit_cents: number;
  spent_cents: number;
  month: string;
  description: string | null;
  created_at: string;
  updated_at: string;
}

export interface BudgetInput {
  category: string;
  limit_cents: number;
  spent_cents: number;
  month: string;
  description: string | null;
}

export interface BudgetFilters {
  page?: number;
  per_page?: number;
  q?: string;
  category?: string;
  month?: string;
  sort_by?: string;
  sort_order?: "asc" | "desc";
}

export interface BudgetListResponse {
  data: Budget[];
  pagination: {
    page: number;
    per_page: number;
    total_items: number;
    total_pages: number;
  };
  total_limit_cents: number;
  total_spent_cents: number;
}

export const BUDGET_CATEGORIES = [
  "Housing",
  "Food",
  "Transport",
  "Utilities",
  "Entertainment",
  "Healthcare",
  "Savings",
  "Other",
] as const;

async function handleResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const body = await response.json();
      if (body && typeof body.error === "string") {
        message = body.error;
      }
    } catch {
      // ignore JSON parse errors on error responses
    }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

export async function listBudgets(
  filters: BudgetFilters = {}
): Promise<BudgetListResponse> {
  const params = new URLSearchParams();
  if (filters.page) params.set("page", String(filters.page));
  if (filters.per_page) params.set("per_page", String(filters.per_page));
  if (filters.q) params.set("q", filters.q);
  if (filters.category) params.set("category", filters.category);
  if (filters.month) params.set("month", filters.month);
  if (filters.sort_by) params.set("sort_by", filters.sort_by);
  if (filters.sort_order) params.set("sort_order", filters.sort_order);

  const queryString = params.toString();
  const url = queryString ? `/api/budgets?${queryString}` : "/api/budgets";
  const response = await fetch(url);
  return handleResponse<BudgetListResponse>(response);
}

export async function createBudget(input: BudgetInput): Promise<Budget> {
  const response = await fetch("/api/budgets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return handleResponse<Budget>(response);
}

export async function updateBudget(
  id: string,
  input: BudgetInput
): Promise<Budget> {
  const response = await fetch(`/api/budgets/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return handleResponse<Budget>(response);
}

export async function deleteBudget(id: string): Promise<void> {
  const response = await fetch(`/api/budgets/${id}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    let message = `Delete failed with status ${response.status}`;
    try {
      const body = await response.json();
      if (body && typeof body.error === "string") {
        message = body.error;
      }
    } catch {
      // ignore
    }
    throw new Error(message);
  }
}