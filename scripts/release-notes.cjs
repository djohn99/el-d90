const version=require('../package.json').version;
if(!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)||process.env.VERSION!==version)throw Error('Release notes version mismatch');
const fs=require('node:fs'),path=require('node:path');
const highlightsFile=path.join(__dirname,'../docs/releases',version+'.md');
const highlights=fs.existsSync(highlightsFile)?fs.readFileSync(highlightsFile,'utf8').trim()+'\n\n':'';
console.log(`Created and maintained by **[David John (@djohn99)](https://github.com/djohn99)**.

${highlights}## What you can do with EL-D90

Connect through kubeconfig or AWS SSO for EKS. Select multiple namespaces, save a filtered Pods view, and return to its sort order after inspecting a Deployment. Follow pod logs and change the history depth from 300 to 10,000 lines per container in the same tab. For Helm releases, preview chart changes and inspect revision history before a rollback.

[Product overview and platform comparison](https://el-d90.github.io/#features) · [Screenshots and feature guide](https://github.com/djohn99/el-d90#screenshots)

## Install on Apple Silicon

1. Download **el-d90-${version}-mac-arm64.dmg** below.
2. Open it and drag **el-d90** into **Applications**.
3. Eject the disk image and open el-d90 from Applications.

Requires **Apple Silicon and macOS 13+**. Install kubectl and configure your own kubeconfig/authentication plugins. Helm is needed for Helm operations; EKS access needs your AWS CLI and sign-in. No credentials are bundled.

### If macOS says “el-d90” Not Opened

Until Apple Developer ID signing and notarization are available, macOS may say it could not verify that el-d90 is free of malware. This build is **ad-hoc signed**, not Developer ID signed or Apple notarized.

Only use this exception if you downloaded el-d90 from [this repository’s official releases](https://github.com/djohn99/el-d90/releases) and trust the download. You can verify the DMG with the checksum instructions below.

1. In the warning, click **Done** rather than **Move to Trash**.
2. Open **Apple menu → System Settings → Privacy & Security**.
3. Scroll to **Security** and find the message that el-d90 was blocked.
4. Click **Open Anyway**, authenticate with your Mac password or Touch ID if prompted, then confirm **Open**.
5. You should then be able to launch el-d90 normally from **Applications**.

If the blocked-app message is missing, try opening el-d90 from Applications again, then return to Privacy & Security. Managed Macs may require your administrator’s approval.

This grants an exception for el-d90; you do not need to disable Gatekeeper or other system protections. See [Apple’s instructions for opening a blocked app](https://support.apple.com/guide/mac-help/mh40617/mac).

## Install on Windows x64

1. Download **el-d90-${version}-windows-x64.zip** below. No GitHub sign-in is required.
2. Extract the entire ZIP into a folder you own, then open **el-d90.exe**. Do not run it inside the ZIP.
3. Install kubectl.exe, and AWS CLI v2 / Helm as needed, on PATH. Restart el-d90 after changing PATH.

Requires Windows 10 1809+ or Windows 11 on Intel/AMD x64. This portable build is not Authenticode signed; managed PCs may require administrator approval.

Verify the ZIP using PowerShell \`Get-FileHash .\\el-d90-${version}-windows-x64.zip -Algorithm SHA256\` and compare with the matching .sha256 file.

## Verify the download

Download the matching checksum file beside the DMG, then run:

\`\`\`sh
shasum -a 256 -c el-d90-${version}-mac-arm64.dmg.sha256
\`\`\`

Automated builds include GitHub build provenance identifying the repository and workflow. With GitHub CLI:

\`\`\`sh
gh attestation verify el-d90-${version}-mac-arm64.dmg --repo djohn99/el-d90
\`\`\`

Build provenance verifies the GitHub build origin; it does not provide Apple notarization. Source, license and build history are available in this repository.
`);
