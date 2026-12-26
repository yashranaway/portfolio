/** The key for cloud agents. It can't be turned back into yours, and changes when yours does. */
export async function cloudKey(key) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${key} cloud`))
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('')
}
