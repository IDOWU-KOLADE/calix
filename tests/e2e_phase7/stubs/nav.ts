export const useSearchParams = () => ({ get: (k: string) => new URLSearchParams(location.search).get(k) });
