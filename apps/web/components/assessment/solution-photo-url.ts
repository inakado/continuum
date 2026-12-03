const base = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000';
export function solutionPhotoUrl(url: string) {
  return url.startsWith('blob:') ? url : `${base}${url}`;
}
