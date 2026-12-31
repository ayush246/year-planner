/** Things that only the desktop app can do. Its code is loaded only there. */

export const inDesktopApp = '__TAURI_INTERNALS__' in globalThis;

export async function desktopNotify(title: string, body: string): Promise<void> {
  const { isPermissionGranted, requestPermission, sendNotification } =
    await import('@tauri-apps/plugin-notification');
  if ((await isPermissionGranted()) || (await requestPermission()) === 'granted') {
    sendNotification({ title, body });
  }
}

export async function opensAtSignIn(): Promise<boolean> {
  const { isEnabled } = await import('@tauri-apps/plugin-autostart');
  return isEnabled();
}

export async function setOpensAtSignIn(on: boolean): Promise<void> {
  const { enable, disable } = await import('@tauri-apps/plugin-autostart');
  await (on ? enable() : disable());
}
