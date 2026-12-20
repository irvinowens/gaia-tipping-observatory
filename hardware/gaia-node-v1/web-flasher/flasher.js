// =============================================================================
// GAIA Open GHG Ground Node v1 — Zero-CDN Browser Verifier & USB Provisioner
// License: MIT
// Runs under strict CSP (`script-src 'self'`). Sanitizes all control chars
// (\r, \n, \t) prior to USB Web Serial transmission to prevent CLI injection.
// =============================================================================
(function () {
  "use strict";

  let selectedEnv = "adafruit_qtpy_esp32s3_nopsram";
  let selectedChip = "esp32s3";
  let serialPort = null;
  let serialWriter = null;
  let lastComputedHex = "";

  const HEX24_RE = /^[0-9a-fA-F]{24}$/;
  const CTRL_RE = /[\r\n\t\x00-\x1f\x7f]/;

  if (!("serial" in navigator)) {
    document.getElementById("browser-warn").style.display = "block";
    document.getElementById("btn-connect-serial").disabled = true;
  }

  function updateBoardCommands() {
    const binName = `gaia-node-${selectedEnv}-factory.bin`;
    document.getElementById("cli-verify-block").textContent =
`# 1. Verify Sigstore / GitHub SLSA Level 3 provenance:
gh attestation verify ${binName} \\
  --repo irvinowens/gaia-tipping-observatory \\
  --signer-workflow "irvinowens/gaia-tipping-observatory/.github/workflows/firmware-release.yml"

# 2. Independently rebuild from public source and prove 100% bit-for-bit match:
git clone https://github.com/irvinowens/gaia-tipping-observatory.git
cd gaia-tipping-observatory/hardware/gaia-node-v1/firmware
./verify_binary.sh /path/to/${binName} --sums /path/to/SHA256SUMS.txt --rebuild \\
  --env ${selectedEnv} --version 1.0.0 --sha <commit> --epoch <commit_ts>`;
    document.getElementById("esptool-cmd").textContent =
      `esptool.py --chip ${selectedChip.toLowerCase()} write_flash 0x0 ${binName}`;
  }

  document.querySelectorAll(".board-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".board-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      selectedEnv = btn.dataset.env;
      selectedChip = btn.dataset.chip;
      updateBoardCommands();
    });
  });
  updateBoardCommands();

  // Client-side SubtleCrypto SHA-256 verification
  function renderShaStatus() {
    const pill = document.getElementById("sha-pill");
    const exp = document.getElementById("expected-sha-input").value.trim().toLowerCase();
    if (!lastComputedHex) return;
    if (!exp) {
      pill.className = "pill warn";
      pill.textContent = "SHA-256 computed — paste SHA256SUMS.txt digest to compare";
      return;
    }
    if (exp === lastComputedHex) {
      pill.className = "pill";
      pill.textContent = "✓ SHA-256 Verified in Browser";
    } else {
      pill.className = "pill err";
      pill.textContent = "✕ Checksum Mismatch — DO NOT FLASH";
    }
  }

  document.getElementById("bin-file-input").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", buf);
    lastComputedHex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    document.getElementById("computed-sha-out").textContent =
      `Computed in-browser SHA-256 (${file.name}, ${file.size} B): ${lastComputedHex}`;
    renderShaStatus();
  });
  document.getElementById("expected-sha-input").addEventListener("input", renderShaStatus);

  document.getElementById("copy-verify-cmd").addEventListener("click", () => {
    navigator.clipboard.writeText(document.getElementById("cli-verify-block").textContent);
  });

  // Live latitude-normalized privacy preview (1-to-1 with Lean 4 & C++17 firmware)
  function updatePrivacyPreview() {
    const lat = parseFloat(document.getElementById("raw-lat").value);
    const lon = parseFloat(document.getElementById("raw-lon").value);
    const stepLat = parseFloat(document.getElementById("grid-step").value);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return;
    }
    const cosClamped = Math.max(Math.cos((lat * Math.PI) / 180), 0.25);
    const stepLon = stepLat / cosClamped;
    const snapLat = stepLat * Math.floor(lat / stepLat + 0.5);
    const snapLon = stepLon * Math.floor(lon / stepLon + 0.5);
    document.getElementById("privacy-preview").textContent =
      `Privacy cell center: ${snapLat.toFixed(4)}°, ${snapLon.toFixed(4)}° (grid ${stepLat.toFixed(2)}° lat × ${stepLon.toFixed(3)}° lon; + one-time TRNG cell jitter; elevation omitted).`;
  }
  ["raw-lat", "raw-lon", "grid-step"].forEach((id) =>
    document.getElementById(id).addEventListener("input", updatePrivacyPreview)
  );

  // USB Web Serial Provisioning
  const logEl = document.getElementById("serial-log");
  function appendLog(msg) {
    logEl.textContent += "\n" + msg;
    logEl.scrollTop = logEl.scrollHeight;
  }

  document.getElementById("btn-connect-serial").addEventListener("click", async () => {
    try {
      serialPort = await navigator.serial.requestPort();
      await serialPort.open({ baudRate: 115200 });
      serialWriter = serialPort.writable.getWriter();
      document.getElementById("serial-pill").className = "pill";
      document.getElementById("serial-pill").textContent = "USB Serial Connected";
      document.getElementById("btn-query-status").disabled = false;
      document.getElementById("btn-provision").disabled = false;
      appendLog("[Host] Connected @ 115200 baud.");
      const decoder = new TextDecoderStream();
      serialPort.readable.pipeTo(decoder.writable);
      const reader = decoder.readable.getReader();
      (async () => {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) appendLog(value.trimEnd());
        }
      })();
    } catch (err) {
      appendLog("[Host Error] " + err.message);
    }
  });

  async function sendLine(cmd) {
    if (!serialWriter) return;
    await serialWriter.write(new TextEncoder().encode(cmd + "\n"));
  }

  document.getElementById("btn-query-status").addEventListener("click", () => sendLine("STATUS"));

  document.getElementById("btn-provision").addEventListener("click", async () => {
    const ssid = document.getElementById("wifi-ssid").value.trim();
    const pass = document.getElementById("wifi-pass").value;
    const box = document.getElementById("osem-box").value.trim();
    const tok = document.getElementById("osem-tok").value.trim();
    const s1 = document.getElementById("sid-xco2").value.trim();
    const s2 = document.getElementById("sid-co2").value.trim();
    const s3 = document.getElementById("sid-temp").value.trim();
    const s4 = document.getElementById("sid-rh").value.trim();
    const s5 = document.getElementById("sid-pres").value.trim() || "-";
    const s6 = document.getElementById("sid-qa").value.trim();
    const s7 = document.getElementById("sid-ch4").value.trim();
    const lat = parseFloat(document.getElementById("raw-lat").value);
    const lon = parseFloat(document.getElementById("raw-lon").value);
    const step = parseFloat(document.getElementById("grid-step").value);
    const consent = document.getElementById("pddl-consent").checked;

    if (ssid) {
      if (CTRL_RE.test(ssid) || CTRL_RE.test(pass)) {
        appendLog("[Host Error] Wi-Fi SSID/password contains forbidden control characters.");
        return;
      }
      await sendLine(`SET_WIFI ${ssid}\t${pass}`);
      appendLog("[Host] Sent SET_WIFI (credentials redacted from console).");
    }

    if (box || tok) {
      const presOk = s5 === "-" || HEX24_RE.test(s5);
      const ch4Ok = s7 === "" || HEX24_RE.test(s7);
      if (
        !HEX24_RE.test(box) ||
        !tok ||
        CTRL_RE.test(tok) ||
        /\s/.test(tok) ||
        !HEX24_RE.test(s1) ||
        !HEX24_RE.test(s2) ||
        !HEX24_RE.test(s3) ||
        !HEX24_RE.test(s4) ||
        !presOk ||
        !HEX24_RE.test(s6) ||
        !ch4Ok
      ) {
        appendLog("[Host Error] Invalid openSenseMap Box ID, token, or 24-hex Sensor IDs.");
        return;
      }
      const cmd = s7
        ? `SET_OSEM ${box} ${tok} ${s1} ${s2} ${s3} ${s4} ${s5} ${s6} ${s7}`
        : `SET_OSEM ${box} ${tok} ${s1} ${s2} ${s3} ${s4} ${s5} ${s6}`;
      await sendLine(cmd);
      appendLog("[Host] Sent SET_OSEM (access token redacted from console).");
    }

    if (consent) {
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        appendLog("[Host Error] Enter valid latitude [-90, 90] and longitude [-180, 180] before enabling consent.");
        return;
      }
      await sendLine(`SET_CONSENT_OUTDOOR_PDDL ${lat.toFixed(4)} ${lon.toFixed(4)} ${step.toFixed(2)}`);
      appendLog("[Host] Sent outdoor PDDL-1.0 consent + latitude-normalized privacy grid parameters.");
    }
  });
})();
