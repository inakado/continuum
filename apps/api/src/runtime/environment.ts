export const resolvePublicOrigin = () => {
  const configured = process.env.BETTER_AUTH_URL?.trim();
  if (configured) {
    const url = new URL(configured);
    if (url.pathname !== '/' || url.search || url.hash) {
      throw new Error('BETTER_AUTH_URL must contain only the public origin without a path.');
    }
    return url.origin;
  }
  return `http://localhost:${Number(process.env.API_PORT || 3000)}`;
};

export const isProductionEnvironment = () => {
  const environment = process.env.NODE_ENV || process.env.APP_ENV || '';
  return environment.toLowerCase() === 'production';
};
