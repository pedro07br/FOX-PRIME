const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3333/api';

const TOKEN_KEY = 'fox_prime_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  isFormData?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const token = getToken();

  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!options.isFormData && options.body) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${API_URL}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.isFormData
      ? (options.body as FormData)
      : options.body
        ? JSON.stringify(options.body)
        : undefined,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    const message = isJson && data?.erro ? data.erro : 'Erro ao comunicar com o servidor.';

    // Sessão expirou ou token inválido: limpa e manda pra tela de login em
    // vez de deixar a aplicação num estado inconsistente (dados sumindo
    // silenciosamente, ações que nunca completam).
    if (response.status === 401 && token && window.location.pathname !== '/login') {
      clearToken();
      window.location.href = '/login';
    }

    throw new ApiError(message, response.status, isJson ? data?.detalhes : undefined);
  }

  return data as T;
}

/**
 * Download autenticado. Como o token vive no localStorage (não em cookie de
 * sessão), uma tag <a href="..."> comum não consegue mandar o header
 * Authorization — a API responderia 401 antes mesmo de começar o download.
 * Por isso todo download (documento de cliente, relatório exportado) busca
 * o arquivo via fetch (com o header certo) e só então dispara o "Salvar
 * como" do navegador manualmente, a partir de um blob.
 */
async function download(path: string, nomeArquivoPadrao: string): Promise<void> {
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API_URL}${path}`, { headers });

  if (!response.ok) {
    const isJson = response.headers.get('content-type')?.includes('application/json');
    const data = isJson ? await response.json().catch(() => null) : null;

    if (response.status === 401 && token && window.location.pathname !== '/login') {
      clearToken();
      window.location.href = '/login';
    }

    throw new ApiError(data?.erro || 'Não foi possível baixar o arquivo.', response.status, data?.detalhes);
  }

  const disposicao = response.headers.get('content-disposition');
  const nomeArquivo = disposicao?.match(/filename="?([^"]+)"?/)?.[1] ?? nomeArquivoPadrao;

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  get: <T>(path: string) => request<T>(path, { method: 'GET' }),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  upload: <T>(path: string, formData: FormData) =>
    request<T>(path, { method: 'POST', body: formData, isFormData: true }),
  fileUrl: (path: string) => `${API_URL}${path}`,
  download,
};
