// Единая точка обращения к API: JSON, учётные данные и реакция на истёкший сеанс.
export function createApi(onUnauthorized: () => void) {
  return async function api<T = unknown>(
    path: string,
    method = "GET",
    data?: unknown,
  ): Promise<T> {
    const res = await fetch(`/api/${path}`, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const result = await res.json();
    if (!res.ok) {
      if (res.status === 401) onUnauthorized();
      throw new Error(result.error || "Ошибка запроса.");
    }
    return result as T;
  };
}

export type Api = ReturnType<typeof createApi>;
