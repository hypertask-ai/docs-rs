export const docsParityUrl = (base: string, pagePath: string): string => {
  const baseUrl = new URL(base);
  const prefix = baseUrl.pathname.replaceAll(/\/+$/gu, "");

  return new URL(`${prefix}${pagePath}`, baseUrl.origin).href;
};
