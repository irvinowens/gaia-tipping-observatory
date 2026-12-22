import Foundation

/// COSORE 36-column + Level-0 raw CSV exporter with strict OWASP CSV formula-injection
/// neutralization, CR/LF stripping, RFC 4180 quoting, 5 hPa pressure quantization,
/// and automatic `fw_git_sha = "custom"` redaction on custom/dirty builds.
///
/// Pure Swift — zero UIKit / CoreBluetooth imports.
public enum GaiaCsvExporter: Sendable {
    public static let cosoreHeader: String =
        "site_id,chamber_id,lat_pub,lon_pub,mode,vol_l,area_m2,collar_age_hr,closure_seq,ts_start_utc," +
        "closure_dur_s,n_fit_samples,t_mean_c,t_delta_c,rh_mean_pct,p_mean_pa,dp_max_pa," +
        "fco2_lin_umol_m2_s,fco2_hmr_umol_m2_s,fco2_best_umol_m2_s,fco2_mgc_m2_d,fco2_r2,fco2_rmse_ppm," +
        "fch4_total_mgc_m2_d,fch4_diff_mgc_m2_d,fch4_ebull_mgc_m2_d,ch4_regime,co2_grade,ch4_grade," +
        "qa_flags_hex,fw_channel,firmware_ver,fw_git_sha,fw_dirty,fw_app_sha256,ingest_transport"

    public static let rawL0Header: String =
        "t_s,co2_wet_ppm,temp_c,rh_pct,press_pa,tgs_v0_v,tgs_v1_v,lid_closed,ch4_valid"

    private static let posixLocale = Locale(identifier: "en_US_POSIX")
    private static let formulaLeadScalars: Set<Unicode.Scalar> = ["=", "+", "-", "@", "\t", "\r"]

    private static func isSafeIdentifier(_ s: String) -> Bool {
        let utf8 = Array(s.utf8)
        guard !utf8.isEmpty, utf8.count <= 32 else { return false }
        let first = utf8[0]
        let isAlnum = { (b: UInt8) -> Bool in
            (b >= 0x30 && b <= 0x39) || (b >= 0x41 && b <= 0x5A) || (b >= 0x61 && b <= 0x7A)
        }
        guard isAlnum(first) else { return false }
        for b in utf8 {
            if !isAlnum(b) && b != 0x5F /* _ */ && b != 0x2E /* . */ && b != 0x2D /* - */ {
                return false
            }
        }
        return true
    }

    /// Neutralizes spreadsheet formula triggers (`=`, `+`, `-`, `@`, `\t`, `\r`) by prefixing `'`,
    /// strips CR/LF to prevent CSV record smuggling, and applies RFC 4180 quoting (`"` -> `""`).
    public static func sanitizeCsvToken(_ raw: String, fallback: String = "GAIA_SAFE") -> String {
        if isSafeIdentifier(raw) {
            return raw
        }

        // Preserve knowledge of leading \t or \r before stripping/trimming
        let rawFirstScalar = raw.unicodeScalars.first
        let hasFormulaRawLead = rawFirstScalar.map { formulaLeadScalars.contains($0) } ?? false

        // Strip CR and LF completely so multiline payloads cannot split CSV rows
        let noCrLf = raw
            .replacingOccurrences(of: "\r\n", with: " ")
            .replacingOccurrences(of: "\r", with: "")
            .replacingOccurrences(of: "\n", with: " ")

        let trimmed = noCrLf.trimmingCharacters(in: CharacterSet(charactersIn: " "))
        if trimmed.isEmpty && !hasFormulaRawLead {
            return fallback
        }

        if !hasFormulaRawLead && isSafeIdentifier(trimmed) {
            return trimmed
        }

        let trimmedFirstScalar = trimmed.unicodeScalars.first
        let needsPrefix = hasFormulaRawLead || (trimmedFirstScalar.map { formulaLeadScalars.contains($0) } ?? false)
        let body = trimmed.isEmpty ? noCrLf : trimmed
        let neutralized = needsPrefix ? "'\(body)" : body
        let escaped = neutralized.replacingOccurrences(of: "\"", with: "\"\"")
        return "\"\(escaped)\""
    }

    /// Quantizes barometric pressure to the nearest 5 hPa (500 Pa) to prevent altitude fingerprinting
    /// while preserving meteorological context.
    public static func quantizePressure5hPa(_ pressurePa: Double) -> Double {
        guard pressurePa.isFinite else { return 0.0 }
        return (pressurePa / 500.0).rounded(.toNearestOrAwayFromZero) * 500.0
    }

    /// Formats UTC epoch seconds as strict ISO-8601 `YYYY-MM-DDTHH:MM:SSZ`.
    public static func formatUtcIso(_ epochSeconds: Int64) -> String {
        guard epochSeconds > 0 else { return "1970-01-01T00:00:00Z" }
        let date = Date(timeIntervalSince1970: TimeInterval(epochSeconds))
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .iso8601)
        formatter.locale = posixLocale
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "yyyy-MM-dd'T'HH:mm:ss'Z'"
        return formatter.string(from: date)
    }

    /// Exports closure records to COSORE CSV with OWASP neutralization, 5 hPa pressure quantization,
    /// and automatic `fw_git_sha = "custom"` redaction on custom/dirty builds.
    public static func exportCosoreCsv(
        records: [GaiaClosureRecord],
        siteLabel: String = "GAIA_FIELD",
        firmwareVersion: String = "1.0.0",
        quantizePressure: Bool = true
    ) -> String {
        exportCosoreCsv(
            frames: records.map { ($0.frame, $0.transport) },
            siteLabel: siteLabel,
            firmwareVersion: firmwareVersion,
            quantizePressure: quantizePressure
        )
    }

    /// Exports `(GaiaExtendedFrameV1, IngestTransport)` pairs to COSORE CSV.
    public static func exportCosoreCsv(
        frames: [(GaiaExtendedFrameV1, IngestTransport)],
        siteLabel: String = "GAIA_FIELD",
        firmwareVersion: String = "1.0.0",
        quantizePressure: Bool = true
    ) -> String {
        var lines: [String] = []
        lines.reserveCapacity(frames.count + 1)
        lines.append(cosoreHeader)

        let safeSite = sanitizeCsvToken(siteLabel, fallback: "GAIA_FIELD")
        let safeVer = sanitizeCsvToken(firmwareVersion, fallback: "1.0.0")

        for (f, transport) in frames {
            let volL = Double(f.volMl) / 1000.0
            let areaM2 = Double(f.areaCm2) / 10_000.0
            let bestCo2 = (f.qaFlags & GaiaBleSpec.fluxQaHmrNonlinear) != 0 ? f.fco2HmrUmolM2S : f.fco2LinUmolM2S
            let fco2Mgc = bestCo2 * 1037.7504  // Exact IUPAC 12.011 * 86.4 multiplier
            let channel = f.isCustomSandbox ? "custom" : "official"
            let gitSha = f.isCustomSandbox ? "custom" : sanitizeCsvToken(f.fwGitShaHex, fallback: "custom")
            let appSha = f.isCustomSandbox ? "00000000" : sanitizeCsvToken(f.fwAppShaHex, fallback: "00000000")
            let dirtyInt = f.fwDirty ? 1 : 0
            let qaFlags: UInt16 = f.isCustomSandbox ? (f.qaFlags | GaiaBleSpec.fluxQaCustomFirmware) : f.qaFlags
            let exportedPressurePa = quantizePressure ? quantizePressure5hPa(f.pMeanPa) : f.pMeanPa

            let row = String(
                format: "%@,%@,,,%@,%.3f,%.5f,,%u,%@,%d,%d,%.2f,%.2f,%.2f,%.0f,,%.4f,%.4f,%.4f,%.2f,%.4f,%.2f,%.2f,%.2f,%.2f,%@,%@,%@,0x%04X,%@,%@,%@,%d,%@,%@",
                locale: posixLocale,
                safeSite,
                sanitizeCsvToken(f.stationId, fallback: "GAIA_FC"),
                f.chamberModeLabel,
                volL,
                areaM2,
                f.latestCycleSeq,
                formatUtcIso(f.tsStartUtc),
                f.closureDurS,
                f.nFitSamples,
                f.tMeanC,
                f.tDeltaC,
                f.rhMeanPct,
                exportedPressurePa,
                f.fco2LinUmolM2S,
                f.fco2HmrUmolM2S,
                bestCo2,
                fco2Mgc,
                f.fco2R2,
                f.fco2RmsePpm,
                f.fch4TotalMgcM2D,
                f.fch4DiffMgcM2D,
                f.fch4EbullMgcM2D,
                f.ch4Regime.label,
                f.co2Grade.label,
                f.ch4Grade.label,
                qaFlags,
                channel,
                safeVer,
                gitSha,
                dirtyInt,
                appSha,
                transport.wireTag
            )
            lines.append(row)
        }
        return lines.joined(separator: "\n") + "\n"
    }

    /// Exports Level-0 raw 5 s measurand samples to CSV (with optional 5 hPa pressure quantization).
    public static func exportLevel0RawCsv(
        samples: [Level0RawSample],
        quantizePressure: Bool = false
    ) -> String {
        var lines: [String] = []
        lines.reserveCapacity(samples.count + 1)
        lines.append(rawL0Header)
        for s in samples {
            let p = quantizePressure ? quantizePressure5hPa(s.pressPa) : s.pressPa
            let row = String(
                format: "%.1f,%.1f,%.2f,%.2f,%.0f,%.4f,%.4f,%d,%d",
                locale: posixLocale,
                s.dtSeconds,
                s.co2WetPpm,
                s.tempC,
                s.rhPct,
                p,
                s.tgsV0V,
                s.tgsV1V,
                s.lidClosed ? 1 : 0,
                s.ch4Valid ? 1 : 0
            )
            lines.append(row)
        }
        return lines.joined(separator: "\n") + "\n"
    }
}
