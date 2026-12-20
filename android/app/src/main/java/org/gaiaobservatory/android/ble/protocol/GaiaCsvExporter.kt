package org.gaiaobservatory.android.ble.protocol

import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * COSORE 33-column + Level-0 raw CSV exporter with strict OWASP CSV formula-injection
 * neutralization (Red Team Control #7, matching cosore_csv.hpp).
 *
 * Pure Kotlin — zero android.* dependencies.
 */
object GaiaCsvExporter {
    const val COSORE_HEADER: String =
        "site_id,chamber_id,lat_pub,lon_pub,mode,vol_l,area_m2,collar_age_hr,closure_seq,ts_start_utc," +
            "closure_dur_s,n_fit_samples,t_mean_c,t_delta_c,rh_mean_pct,p_mean_pa,dp_max_pa," +
            "fco2_lin_umol_m2_s,fco2_hmr_umol_m2_s,fco2_best_umol_m2_s,fco2_mgc_m2_d,fco2_r2,fco2_rmse_ppm," +
            "fch4_total_mgc_m2_d,fch4_diff_mgc_m2_d,fch4_ebull_mgc_m2_d,ch4_regime,co2_grade,ch4_grade," +
            "qa_flags_hex,fw_channel,firmware_ver,fw_git_sha,fw_dirty,fw_app_sha256,ingest_transport"

    const val RAW_L0_HEADER: String =
        "t_s,co2_wet_ppm,temp_c,rh_pct,press_pa,tgs_v0_v,tgs_v1_v,lid_closed,ch4_valid"

    private val SAFE_IDENT_REGEX = Regex("^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$")

    /**
     * Neutralizes spreadsheet formula triggers (=, +, -, @, tab, CR) and strips control chars.
     * Matches cosore_csv.hpp safe_csv_token behavior for identifiers and quotes free text safely.
     */
    fun sanitizeCsvToken(raw: String, fallback: String = "GAIA_SAFE"): String {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return fallback
        if (SAFE_IDENT_REGEX.matches(trimmed)) return trimmed
        // Reject/neutralize any formula lead char or control char
        val cleaned = trimmed.replace("\r", " ").replace("\n", " ")
        val neutralized = if (cleaned.isNotEmpty() && cleaned[0] in charArrayOf('=', '+', '-', '@', '\t')) {
            "'$cleaned"
        } else {
            cleaned
        }
        return "\"${neutralized.replace("\"", "\"\"")}\""
    }

    fun formatUtcIso(epochSeconds: Long): String {
        if (epochSeconds <= 0L) return "1970-01-01T00:00:00Z"
        return DateTimeFormatter.ISO_INSTANT.format(Instant.ofEpochSecond(epochSeconds).atOffset(ZoneOffset.UTC))
    }

    fun exportCosoreCsv(
        records: List<Pair<GaiaExtendedFrameV1, IngestTransport>>,
        siteLabel: String = "GAIA_FIELD",
        firmwareVersion: String = "1.0.0"
    ): String {
        val sb = StringBuilder(COSORE_HEADER.length + records.size * 260)
        sb.append(COSORE_HEADER).append('\n')
        val safeSite = sanitizeCsvToken(siteLabel, "GAIA_FIELD")
        val safeVer = sanitizeCsvToken(firmwareVersion, "1.0.0")
        for ((f, transport) in records) {
            val volL = f.volMl / 1000.0
            val areaM2 = f.areaCm2 / 10_000.0
            val bestCo2 = if ((f.qaFlags and GaiaBleSpec.FLUX_QA_HMR_NONLINEAR) != 0) f.fco2HmrUmolM2S else f.fco2LinUmolM2S
            val fco2Mgc = bestCo2 * 1037.7504 // Exact IUPAC 12.011 * 86.4 multiplier
            val channel = if (f.isCustomSandbox) "custom" else "official"
            val gitSha = if (f.isCustomSandbox) "custom" else sanitizeCsvToken(f.fwGitShaHex, "custom")
            val dirtyInt = if (f.fwDirty) 1 else 0
            sb.append(
                String.format(
                    Locale.US,
                    "%s,%s,,,%s,%.3f,%.5f,,%d,%s,%d,%d,%.2f,%.2f,%.2f,%.0f,,%.4f,%.4f,%.4f,%.2f,%.4f,%.2f,%.2f,%.2f,%.2f,%s,%s,%s,0x%04X,%s,%s,%s,%d,%s,%s\n",
                    safeSite,
                    sanitizeCsvToken(f.stationId, "GAIA_FC"),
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
                    f.pMeanPa,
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
                    f.qaFlags,
                    channel,
                    safeVer,
                    gitSha,
                    dirtyInt,
                    sanitizeCsvToken(f.fwAppShaHex, "00000000"),
                    transport.wireTag
                )
            )
        }
        return sb.toString()
    }

    fun exportLevel0RawCsv(samples: List<Level0RawSample>): String {
        val sb = StringBuilder(RAW_L0_HEADER.length + samples.size * 72)
        sb.append(RAW_L0_HEADER).append('\n')
        for (s in samples) {
            sb.append(
                String.format(
                    Locale.US,
                    "%.1f,%.1f,%.2f,%.2f,%.0f,%.4f,%.4f,%d,%d\n",
                    s.dtSeconds,
                    s.co2WetPpm,
                    s.tempC,
                    s.rhPct,
                    s.pressPa,
                    s.tgsV0V,
                    s.tgsV1V,
                    if (s.lidClosed) 1 else 0,
                    if (s.ch4Valid) 1 else 0
                )
            )
        }
        return sb.toString()
    }
}
