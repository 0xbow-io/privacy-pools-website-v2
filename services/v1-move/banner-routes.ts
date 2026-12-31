const PAGES = ['/portfolio', '/explore', '/ecosystem', '/chains', '/transactions', '/payroll'];

/** The app's own pages. Not the move itself, and not a link someone was sent (pay, receive, a note). */
export function showsMoveBanner(pathname: string): boolean {
  return pathname === '/' || PAGES.some((page) => pathname === page || pathname.startsWith(`${page}/`));
}
