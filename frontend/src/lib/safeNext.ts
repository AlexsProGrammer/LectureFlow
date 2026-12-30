/** Where to go after the login. Only paths on this site, never another one. */
export function safeNext(next: string | null): string {
  // `//host` and `/\host` are read by browsers as another website.
  return next && /^\/(?![/\\])/.test(next) ? next : '/admin'
}
