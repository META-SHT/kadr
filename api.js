import { supabase } from './config.js';

const { url, publishableKey } = supabase;
const sessionKey = 'kadr-session-' + new URL(url).hostname;
let session;
let pendingRefresh;
try { session = JSON.parse(localStorage.getItem(sessionKey)); } catch { session = null; }

function saveSession(data) {
  session = data?.access_token ? {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Number(data.expires_at) || Math.floor(Date.now() / 1000) + (Number(data.expires_in) || 3600),
    user: data.user ?? null,
  } : null;
  if (session) localStorage.setItem(sessionKey, JSON.stringify(session));
  else localStorage.removeItem(sessionKey);
}

class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = 'GET', body, token, headers = {} } = {}) {
  const isFile = body instanceof Blob;
  let response;
  try {
    response = await fetch(url + path, {
      method,
      headers: {
        apikey: publishableKey,
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(body !== undefined ? { 'Content-Type': isFile ? body.type : 'application/json' } : {}),
        ...headers,
      },
      body: body === undefined || isFile ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Не удалось связаться с Supabase. Проверь подключение к интернету и попробуй снова.', 0);
  }
  const payload = await response.text();
  let data;
  try { data = payload ? JSON.parse(payload) : null; } catch { data = payload; }
  if (!response.ok) {
    throw new ApiError(data?.message || data?.msg || data?.error_description || 'Ошибка Supabase', response.status, data?.code || data?.error_code || data?.error);
  }
  return data;
}

async function tokenForRequest() {
  if (!session) return null;
  if (session.expires_at > Date.now() / 1000 + 60) return session.access_token;
  if (!pendingRefresh) {
    const refreshToken = session.refresh_token;
    pendingRefresh = request('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', body: { refresh_token: refreshToken },
    }).then(data => {
      if (session?.refresh_token === refreshToken) saveSession(data);
    }).catch(error => {
      if (session?.refresh_token === refreshToken && [400, 401, 403].includes(error.status)) saveSession(null);
      else throw error;
    }).finally(() => { pendingRefresh = null; });
  }
  await pendingRefresh;
  return session?.access_token ?? null;
}

export async function restoreUser() {
  await tokenForRequest();
  return session?.user ?? null;
}

export async function signIn(email, password) {
  const data = await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
  saveSession(data);
  return data.user;
}

export async function signUp(email, password, displayName) {
  const settings = await request('/auth/v1/settings');
  if (settings.disable_signup === true) {
    throw new ApiError('Регистрация сейчас отключена в Supabase.', 503);
  }
  if (settings.mailer_autoconfirm !== true) {
    throw new ApiError('Регистрация без писем пока недоступна. Администратору нужно отключить Confirm Email в Supabase.', 503);
  }
  const data = await request('/auth/v1/signup', {
    method: 'POST', body: { email, password, data: { display_name: displayName } },
  });
  if (!data?.access_token || !data.user) {
    throw new ApiError('Не удалось завершить регистрацию. Проверь настройки Supabase или попробуй войти.', 502);
  }
  saveSession(data);
  return data.user;
}

export async function signOut() {
  const token = await tokenForRequest();
  if (token) await request('/auth/v1/logout?scope=local', { method: 'POST', token });
  saveSession(null);
}

async function dataRequest(path, options) {
  return request(path, { ...options, token: await tokenForRequest() });
}

export function rows(table, params) {
  return dataRequest('/rest/v1/' + table + '?' + new URLSearchParams(params));
}

export function insert(table, body) {
  return dataRequest('/rest/v1/' + table, { method: 'POST', body });
}

export function remove(table, params) {
  return dataRequest('/rest/v1/' + table + '?' + new URLSearchParams(params), { method: 'DELETE' });
}

export function rpc(name, body = {}) {
  return dataRequest('/rest/v1/rpc/' + name, { method: 'POST', body });
}

function storagePath(bucket, key) {
  return bucket + '/' + key.split('/').map(encodeURIComponent).join('/');
}

export async function signAsset(bucket, key) {
  const data = await dataRequest('/storage/v1/object/sign/' + storagePath(bucket, key), {
    method: 'POST', body: { expiresIn: bucket === 'vh-videos' ? 3600 : 900 },
  });
  const signed = data.signedURL || data.signedUrl;
  if (!signed) throw new ApiError('Хранилище не вернуло ссылку на файл', 500);
  return signed.startsWith('/storage/v1/') ? url + signed : new URL(signed.replace(/^\//, ''), url + '/storage/v1/').href;
}

export async function uploadAsset(bucket, key, file, contentType) {
  try {
    await dataRequest('/storage/v1/object/' + storagePath(bucket, key), {
      method: 'POST', body: file, headers: { 'Content-Type': contentType },
    });
  } catch (error) {
    // A previous attempt can finish on the server after the client loses its connection.
    if (error.status !== 409 && !/Duplicate|ResourceAlreadyExists/i.test(error.code ?? '')) throw error;
  }
}

export function messageFor(error) {
  if (error.code === 'invalid_credentials' || /invalid login credentials/i.test(error.message)) return 'Почта или пароль не подошли.';
  if (error.code === 'email_not_confirmed') return 'Этот аккаунт ещё не подтверждён. Попроси администратора проверить его.';
  if (error.status === 429) return 'Слишком много запросов. Попробуй чуть позже.';
  return error.message || 'Что-то пошло не так. Попробуй ещё раз.';
}
