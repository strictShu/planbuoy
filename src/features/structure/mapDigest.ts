import { sha256 } from '@noble/hashes/sha2.js'

// Same UTF-8 digest prefix as route24 and the sidebar's evidence comparison.
export function mapDigest(text: string) {
  const digest = sha256(new TextEncoder().encode(text))
  return Array.from(digest.subarray(0, 12), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
