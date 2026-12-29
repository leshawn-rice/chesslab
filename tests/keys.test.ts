import { expect, it, vi } from 'vitest'
import { Keys } from '../src/main/keys'

/** A stand-in for the system's encryption: it turns the text around. */
function open(platform = 'win32', backend = 'gnome_libsecret', works = true) {
  const kept = new Map<string, Buffer>(), turn = (s: string) => [...s].reverse().join('')
  const vault = {
    isAsyncEncryptionAvailable: async () => works, getSelectedStorageBackend: () => backend as never,
    encryptStringAsync: vi.fn(async (s: string) => Buffer.from(turn(s))),
    decryptStringAsync: vi.fn(async (b: Buffer) => ({ result: turn(b.toString()), shouldReEncrypt: false }))
  }
  return { kept, vault, keys: new Keys({ key: (o) => kept.get(o), setKey: (o, d) => void (d ? kept.set(o, d) : kept.delete(o)) }, vault, platform) }
}
const SITE = 'https://models.example'

it('keeps a key encrypted, and reads it back', async () => {
  const { kept, keys } = open()
  expect(await keys.read(SITE)).toBeUndefined()
  await keys.save(SITE, 'test-key')
  expect(kept.get(SITE)!.toString()).toBe('yek-tset')
  expect(await keys.read(SITE)).toBe('test-key')
})
it.each([['linux', 'basic_text', true, 'no password store'], ['linux', 'unknown', true, 'no password store'], ['win32', '', false, 'could not encrypt']])('saves nothing on %s with %s when the key would not be protected', async (platform, backend, works, says) => {
  const { kept, keys } = open(platform, backend, works)
  await expect(keys.save(SITE, 'test-key')).rejects.toThrow(says)
  expect(kept.size).toBe(0)
})
it('saves a key on Linux with a password store', async () => {
  const { kept, keys } = open('linux', 'kwallet6')
  await keys.save(SITE, 'test-key')
  expect(kept.size).toBe(1)
})
it('encrypts a key again when the system asks for it, and says when one cannot be read', async () => {
  const { vault, keys } = open()
  await keys.save(SITE, 'test-key')
  vault.decryptStringAsync.mockResolvedValueOnce({ result: 'test-key', shouldReEncrypt: true })
  expect(await keys.read(SITE)).toBe('test-key')
  expect(vault.encryptStringAsync).toHaveBeenCalledTimes(2)
  vault.decryptStringAsync.mockRejectedValueOnce(new Error('bad'))
  await expect(keys.read(SITE)).rejects.toThrow('Enter it again')
})
