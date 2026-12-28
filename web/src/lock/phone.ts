import { UserError } from '../lib/useRemote'

const plugin = () => import('@aparajita/capacitor-biometric-auth')

/** fingerprint: a finger or face is set up. code: only the PIN, pattern or password of the phone. none: the phone itself has no lock. */
export type Ability = 'fingerprint' | 'code' | 'none'
export async function abilityOf(): Promise<Ability> {
  const { BiometricAuth } = await plugin()
  const { strongBiometryIsAvailable, deviceIsSecure } = await BiometricAuth.checkBiometry()
  return strongBiometryIsAvailable ? 'fingerprint' : deviceIsSecure ? 'code' : 'none'
}

/** The phone's own window can cover LIFEORA, which looks the same as leaving it. */
let asking = false
let proven = 0
export const isAsking = () => asking
export const lastProof = () => proven

const MESSAGES: Record<string, string> = {
  userCancel: 'That was cancelled. Try again when you are ready.',
  appCancel: 'That was cancelled. Try again when you are ready.',
  systemCancel: 'That was cancelled. Try again when you are ready.',
  biometryLockout: 'Too many attempts. Wait a little, or use the PIN, pattern or password of the phone.',
  noDeviceCredential: 'This phone has no screen lock any more. Set one up in the phone settings, or sign out and sign in with your password.',
  passcodeNotSet: 'This phone has no screen lock any more. Set one up in the phone settings, or sign out and sign in with your password.',
}

/** Opens the phone's own window. The PIN, pattern or password of the phone always works too, so a cut finger locks nobody out. */
export async function proveOwner(reason: string): Promise<void> {
  const { AndroidBiometryStrength, BiometricAuth } = await plugin()
  asking = true
  try {
    await BiometricAuth.authenticate({ reason, androidTitle: 'LIFEORA', allowDeviceCredential: true, androidBiometryStrength: AndroidBiometryStrength.strong })
    proven = Date.now()
  } catch (error) {
    throw new UserError(MESSAGES[(error as { code?: string }).code ?? ''] ?? 'That did not work. Try again.')
  } finally {
    asking = false
  }
}

interface Preview {
  hide: (options: { hidden: boolean }) => Promise<void>
}
let preview: { plugin: Preview } | undefined
/** Keeps the entries out of the small pictures in the list of recent apps. See PreviewPlugin.java in the Android app. */
export async function hidePreview(hidden: boolean) {
  const { registerPlugin } = await import('@capacitor/core')
  preview ??= { plugin: registerPlugin<Preview>('Preview') }
  await preview.plugin.hide({ hidden }).catch(() => undefined)
}
