export type ProductionAuthConfigurationCategory =
  | 'nextauth_url_missing'
  | 'nextauth_url_invalid'
  | 'nextauth_secret_missing'
  | 'nextauth_secret_too_short';

export class ProductionAuthConfigurationError extends Error {
  constructor(readonly category: ProductionAuthConfigurationCategory) {
    super('Production authentication configuration is invalid.');
    this.name = 'ProductionAuthConfigurationError';
  }
}

export function productionAuthOrigin() {
  if (process.env.NODE_ENV !== 'production') return undefined;

  const configuredUrl = process.env.NEXTAUTH_URL;
  if (!configuredUrl?.trim()) {
    throw new ProductionAuthConfigurationError('nextauth_url_missing');
  }

  let url: URL;
  try {
    url = new URL(configuredUrl);
  } catch {
    throw new ProductionAuthConfigurationError('nextauth_url_invalid');
  }

  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new ProductionAuthConfigurationError('nextauth_url_invalid');
  }

  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret?.trim()) {
    throw new ProductionAuthConfigurationError('nextauth_secret_missing');
  }
  if (secret.trim().length < 32) {
    throw new ProductionAuthConfigurationError('nextauth_secret_too_short');
  }

  return url.origin;
}
