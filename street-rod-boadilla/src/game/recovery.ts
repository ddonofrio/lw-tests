export const protectionSeconds = 1.5

const blinkStarts = [0.2, 0.6, 1, 1.4]
const blinkLength = 0.1

export function recoveryVisible(remaining: number) {
  const elapsed = protectionSeconds - remaining + 1e-9
  return remaining <= 0 || !blinkStarts.some(start => elapsed >= start && elapsed < start + blinkLength)
}
