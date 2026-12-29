// API keys, encrypted by the system for the person's account.
import type { SafeStorage } from 'electron'

type Vault = Pick<SafeStorage, 'isAsyncEncryptionAvailable' | 'encryptStringAsync' | 'decryptStringAsync' | 'getSelectedStorageBackend'>
interface KeyStore { key(origin: string): Uint8Array | undefined; setKey(origin: string, data: Buffer | null): void }

export class Keys {
  constructor(private readonly store: KeyStore, private readonly vault: Vault, private readonly platform: string = process.platform) {}

  async save(origin: string, key: string): Promise<void> {
    // Without a password store, Electron on Linux encrypts with a password that everyone knows.
    if (this.platform === 'linux' && ['basic_text', 'unknown'].includes(this.vault.getSelectedStorageBackend())) throw new Error('ChessLab found no password store on this computer, so the key would not be protected and was not saved. GNOME Keyring and KWallet both work.')
    if (!(await this.vault.isAsyncEncryptionAvailable())) throw new Error('Your system could not encrypt the key, so it was not saved.')
    this.store.setKey(origin, await this.vault.encryptStringAsync(key))
  }

  async read(origin: string): Promise<string | undefined> {
    const kept = this.store.key(origin)
    if (!kept) return undefined
    const { result, shouldReEncrypt } = await this.vault.decryptStringAsync(Buffer.from(kept)).catch(() => { throw new Error('The saved API key could not be decrypted. Enter it again in Settings.') })
    // The system changed its own key. If this fails, the old copy still works.
    if (shouldReEncrypt) await this.save(origin, result).catch(() => {})
    return result
  }
}
