export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000)
}
export function dataUrlToBlob(u: string): Blob {
  const [h, b] = u.split(',')
  const mime = /:(.*?);/.exec(h)![1]
  const bin = atob(b)
  const arr = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
  return new Blob([arr], { type: mime })
}
export const safe = (s: string) => (s || 'x').replace(/[^A-Za-z0-9_.-]+/g, '_').slice(0, 40)
