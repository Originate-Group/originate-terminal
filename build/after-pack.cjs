// electron-builder afterPack hook.
// macOS builds load node-pty from its per-arch prebuilds (so one machine can
// package both arm64 and x64), but the prebuilt spawn-helper ships without its
// executable bit. Without it every terminal fails with "posix_spawnp failed".
const { chmodSync, existsSync } = require('fs')
const { join } = require('path')

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return
  const appName = `${context.packager.appInfo.productFilename}.app`
  const prebuilds = join(
    context.appOutDir,
    appName,
    'Contents/Resources/app.asar.unpacked/node_modules/node-pty/prebuilds'
  )
  for (const dir of ['darwin-arm64', 'darwin-x64']) {
    const helper = join(prebuilds, dir, 'spawn-helper')
    if (existsSync(helper)) chmodSync(helper, 0o755)
  }
}
