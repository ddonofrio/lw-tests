const chars = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const field = (value, limit) => typeof value === 'string' && value.trim() && [...chars.segment(value)].length <= limit
export const token = value => typeof value === 'string' && /^\d{1,10}(-\d{1,10}){3}$/.test(value)

export function validProfile(profile) {
  return token(profile?.id) && field(profile.nickname, 16) && field(profile.plate, 10)
}

export function gameOrigin(headers) {
  const site = headers['sec-fetch-site']
  if (site) return site === 'same-origin'
  // On a LAN over HTTP, browsers can send Origin without Fetch Metadata.
  if (!headers.origin) return true
  const origin = URL.parse(headers.origin)
  return origin && ['http:', 'https:'].includes(origin.protocol) && origin.host === headers.host
}
