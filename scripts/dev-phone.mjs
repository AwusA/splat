import { spawn } from "node:child_process";
import os from "node:os";

const PORT = 1420;

function getLanAddresses() {
  const ifaces = os.networkInterfaces();
  const preferred = [];
  const other = [];
  for (const [name, list] of Object.entries(ifaces)) {
    if (!list) continue;
    for (const entry of list) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      if (/wi-?fi|wlan|ethernet|en\d/i.test(name)) {
        preferred.push({ name, address: entry.address });
      } else {
        other.push({ name, address: entry.address });
      }
    }
  }
  return [...preferred, ...other];
}

const addrs = getLanAddresses();
console.log("");
console.log("Splat Web Preview (Browser-Safe Mode)");
console.log("=====================================");
if (addrs.length === 0) {
  console.log(`Local:   http://localhost:${PORT}`);
  console.log("No active LAN IPv4 address detected.");
} else {
  console.log("Open this URL on your phone (same Wi-Fi):");
  for (const a of addrs) {
    console.log(`  http://${a.address}:${PORT}   (${a.name})`);
  }
}
console.log("");
console.log("iPhone Add to Home Screen:");
console.log("  1. Open the URL in Safari");
console.log("  2. Tap Share -> Add to Home Screen -> Add");
console.log("  3. Launch Splat from your Home Screen");
console.log("");
console.log("If your phone cannot connect, allow TCP port 1420 in Windows Firewall.");
console.log("");

const isWin = process.platform === "win32";
const child = spawn(
  isWin ? "npx.cmd" : "npx",
  ["vite", "--host", "0.0.0.0", "--port", String(PORT)],
  { stdio: "inherit", shell: isWin }
);

child.on("exit", (code) => process.exit(code ?? 0));
