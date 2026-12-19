#!/usr/bin/env python3
"""
GAIA Tipping Observatory — Deterministic Triage & Moderation Action Executor.

Consumes strict JSON decisions emitted by the READ-ONLY `community_triage_classifier_v2`
and executes ONLY safe, bounded, reversible GitHub actions. Code-enforced invariants:
  1. STRICT BATCH BOUNDING: Rejects any decision targeting an `issue_number` not present in
     the fetched untriaged batch, and rejects any `minimize_comments` `node_id` not belonging
     to that exact issue's fetched untrusted comment list (prevents cross-issue / owner-comment
     targeting bypasses).
  2. HARD BAN on comment deletion (`DELETE` is structurally impossible in this executor).
     Moderation ONLY uses reversible GraphQL `minimizeComment` (`ABUSE`, `SPAM`, `OFF_TOPIC`).
  3. HARD REPLY CAP: `MAX_BOT_REPLIES_PER_ISSUE = 2`.
  4. STRICT OUTPUT SANITIZER: Strips raw HTML tags, inline & reference-style Markdown images,
     non-allowlisted external URLs (rejecting sibling-repo spoofing and `..` path traversal),
     and escapes `@mentions` (`@user` -> `` `@user` ``).
  5. STRICT ESCALATION WHITELIST: `escalate_to_swarm` is ONLY permitted for
     `{scientific_critique, software_bug, data_proposal}` targeting an allowlisted swarm.
  6. ANTI-CENSORSHIP LOCK GUARD: Refuses to auto-lock multi-participant or math/code threads.
  7. APPEND-ONLY PRIVATE AUDIT LOG: Records SHA-256 hash, actions, rejections, and rationale.
"""

from __future__ import annotations

import hashlib
import json
import os
import posixpath
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Tuple
from urllib.parse import urlparse

REPO = os.environ.get("GAIA_GITHUB_REPO", "irvinowens/gaia-tipping-observatory")
BOT_MARKER = "<!-- gaia-triage-bot:v1 -->"
MAX_BOT_REPLIES_PER_ISSUE = 2
MAX_REPLY_CHARS = 2400
MAX_SWARM_ESCALATIONS_PER_RUN = 2

ALLOWED_OUTPUT_HOSTS = frozenset({
    "gaiatippingobservatory.com",
    "www.gaiatippingobservatory.com",
    "gaiatippingobservatory.org",
    "www.gaiatippingobservatory.org",
    "github.com",
    "gml.noaa.gov",
    "data.giss.nasa.gov",
    "power.larc.nasa.gov",
})

ALLOWED_TRIAGE_LABELS = frozenset({
    "triaged:science",
    "triaged:bug",
    "triaged:data",
    "triaged:security",
    "triaged:moderation",
    "status:triaged",
    "status:escalated",
    "status:draft-pr-open",
    "status:awaiting-human",
    "status:moderated",
    "urgent-security-human-review",
    "urgent-human-moderation",
})

ALLOWED_MINIMIZE_CLASSIFIERS = frozenset({"ABUSE", "SPAM", "OFF_TOPIC"})
ALLOWED_ESCALATION_CLASSIFICATIONS = frozenset({"scientific_critique", "software_bug", "data_proposal"})
ALLOWED_SWARM_TARGETS = frozenset({"scientist_swarm", "application_engineer", "open_data_scout_v2"})

PROTECTED_PATH_PREFIXES = (
    ".github/",
    ".agents/",
    "infra/",
    "cloud-app/firestore.rules",
    "cloud-app/security.js",
)
PROTECTED_EXACT_NAMES = frozenset({
    "package.json",
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "Dockerfile",
    "cloudbuild.yaml",
    "requirements.txt",
    "pyproject.toml",
    "setup.py",
    "SECURITY.md",
    "CODE_OF_CONDUCT.md",
    "LICENSE",
    "AGENTS.md",
    "GEMINI.md",
})

_MD_IMAGE_RE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
_MD_REF_IMAGE_RE = re.compile(r"!\[[^\]]*\]\s*\[[^\]]*\]")
_RAW_HTML_RE = re.compile(r"<(?!/?\s*code\b)[^>]+>", re.IGNORECASE)
_URL_RE = re.compile(r"https?://[^\s<>)\"']+", re.IGNORECASE)
_MENTION_RE = re.compile(r"(?<![`A-Za-z0-9_])@([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)")

AUDIT_LOG_PATH = Path(__file__).resolve().parent / "audit_log.jsonl"


def sanitize_outbound_reply(text: str) -> str:
    """Deterministically neutralize phishing links, tracking pixels, raw HTML, and @mention abuse."""
    if not isinstance(text, str):
        return ""
    out = text.replace("\r\n", "\n").strip()
    # 1. Strip inline and reference-style markdown images
    out = _MD_IMAGE_RE.sub("[image removed]", out)
    out = _MD_REF_IMAGE_RE.sub("[image removed]", out)
    # 2. Strip raw HTML tags
    out = _RAW_HTML_RE.sub("", out)

    repo_prefix = f"/{REPO.lower()}"

    # 3. Allow ONLY canonical observatory / own-repo GitHub / NOAA / NASA URLs
    def _filter_url(match: re.Match[str]) -> str:
        raw_url = match.group(0).rstrip(".,;:")
        parsed = urlparse(raw_url)
        host = (parsed.hostname or "").lower()
        if parsed.scheme != "https" or host not in ALLOWED_OUTPUT_HOSTS:
            return "[external-link-removed]"
        raw_path = parsed.path or ""
        if ".." in raw_path or "\\" in raw_path:
            return "[external-link-removed]"
        if host == "github.com":
            norm_path = posixpath.normpath(raw_path.lower())
            if not (norm_path == repo_prefix or norm_path.startswith(repo_prefix + "/")):
                return "[external-link-removed]"
        return match.group(0)

    out = _URL_RE.sub(_filter_url, out)
    # 4. Neutralize @mentions so bot replies can never be abused to ping arbitrary GitHub users
    out = _MENTION_RE.sub(r"`@\1`", out)
    if len(out) > MAX_REPLY_CHARS:
        out = out[:MAX_REPLY_CHARS].rstrip() + "\n..."
    return f"{BOT_MARKER}\n{out}"


def check_protected_paths(changed_files: Iterable[str]) -> List[str]:
    """Return any files touching security-sensitive or dependency paths prohibited for autonomous PRs."""
    violations: List[str] = []
    for raw in changed_files:
        norm = str(raw).strip().replace("\\", "/")
        norm = re.sub(r"^(?:\./|/)*", "", norm)
        base = Path(norm).name
        if base in PROTECTED_EXACT_NAMES or any(norm.startswith(p) for p in PROTECTED_PATH_PREFIXES):
            violations.append(norm)
    return sorted(set(violations))


def evaluate_lock_guard(decision: Dict[str, Any], issue_meta: Dict[str, Any]) -> Tuple[bool, str]:
    """Prevent abusive automated locking of multi-participant or scientific/code threads."""
    if not decision.get("request_lock"):
        return False, "not_requested"
    if int(issue_meta.get("participant_count", 1)) > 1:
        return False, "blocked_multi_participant_thread_escalate_human"
    if bool(issue_meta.get("has_math_or_code", False)):
        return False, "blocked_contains_math_or_code_escalate_human"
    if decision.get("classification") not in ("spam", "abuse"):
        return False, "blocked_non_abuse_classification"
    return True, "allowed_single_author_pure_spam_or_abuse"


def append_audit_record(record: Dict[str, Any], log_path: Path = AUDIT_LOG_PATH) -> None:
    log_path.parent.mkdir(parents=True, exist_ok=True)
    enriched = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        **record,
    }
    with log_path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(enriched, sort_keys=True) + "\n")


def _gh_minimize_comment(node_id: str, classifier: str, dry_run: bool = False) -> None:
    if classifier not in ALLOWED_MINIMIZE_CLASSIFIERS:
        raise ValueError(f"Disallowed minimize classifier: {classifier!r}")
    if not re.match(r"^[A-Za-z0-9_=-]{4,128}$", node_id):
        raise ValueError(f"Invalid GitHub GraphQL node_id: {node_id!r}")
    if dry_run:
        return
    query = (
        "mutation($id: ID!, $classifier: ReportedContentClassifiers!) {"
        "  minimizeComment(input: {subjectId: $id, classifier: $classifier}) {"
        "    minimizedComment { isMinimized }"
        "  }"
        "}"
    )
    subprocess.run(
        [
            "gh",
            "api",
            "graphql",
            "-f",
            f"query={query}",
            "-f",
            f"id={node_id}",
            "-f",
            f"classifier={classifier}",
        ],
        check=True,
        capture_output=True,
        text=True,
        timeout=25,
    )


def apply_triage_decisions(
    decisions: List[Dict[str, Any]],
    issues_by_number: Dict[int, Dict[str, Any]],
    repo: str = REPO,
    dry_run: bool = False,
    audit_log_path: Path = AUDIT_LOG_PATH,
) -> Dict[str, Any]:
    """Validate and execute structured JSON triage decisions with full deterministic guardrails."""
    applied_actions: List[Dict[str, Any]] = []
    escalations_used = 0

    for dec in decisions:
        num = int(dec["issue_number"])
        if num not in issues_by_number:
            rejection = {
                "issue_number": num,
                "status": "rejected_unknown_issue_number",
                "rationale": "Decision targeted an issue not present in the fetched untriaged batch.",
                "dry_run": dry_run,
            }
            append_audit_record(rejection, log_path=audit_log_path)
            applied_actions.append(rejection)
            continue

        meta = issues_by_number[num]
        classification = str(dec.get("classification") or "needs_info").lower()
        swarm_target = str(dec.get("swarm_target") or "none")
        rationale = str(dec.get("rationale") or "")[:400]

        # Enforce strict escalation whitelist AND hard per-run cap
        wants_swarm = (
            bool(dec.get("escalate_to_swarm", False))
            and classification in ALLOWED_ESCALATION_CLASSIFICATIONS
            and swarm_target in ALLOWED_SWARM_TARGETS
        )
        if wants_swarm:
            if escalations_used >= MAX_SWARM_ESCALATIONS_PER_RUN:
                wants_swarm = False
            else:
                escalations_used += 1

        # Filter labels strictly against allowlist
        requested_labels = [
            lbl for lbl in (dec.get("add_labels") or []) if isinstance(lbl, str) and lbl in ALLOWED_TRIAGE_LABELS
        ]
        if classification == "security_report":
            requested_labels = sorted(set(requested_labels) | {"triaged:security", "urgent-security-human-review", "status:awaiting-human"})
            wants_swarm = False

        # Reversible minimizeComment ONLY — strictly scoped to node_ids belonging to THIS issue's fetched untrusted comments
        allowed_node_ids = {
            str(c.get("node_id") or "")
            for c in (meta.get("comments") or [])
            if c.get("node_id")
        }
        minimized_ids = []
        rejected_minimize_ids = []
        for item in dec.get("minimize_comments") or []:
            node_id = str(item.get("node_id") or "")
            classifier = str(item.get("classifier") or "ABUSE").upper()
            if not node_id or node_id not in allowed_node_ids:
                rejected_minimize_ids.append(node_id)
                continue
            if classifier in ALLOWED_MINIMIZE_CLASSIFIERS:
                _gh_minimize_comment(node_id, classifier, dry_run=dry_run)
                minimized_ids.append({"node_id": node_id, "classifier": classifier})

        # Lock guard
        allow_lock, lock_reason = evaluate_lock_guard(dec, meta)
        if dec.get("request_lock") and not allow_lock:
            requested_labels = sorted(set(requested_labels) | {"urgent-human-moderation", "status:awaiting-human"})

        # Bot reply cap & outbound sanitization
        reply_posted = False
        sanitized_reply = ""
        raw_reply = str(dec.get("reply_markdown") or "").strip()
        existing_bot_replies = int(meta.get("bot_reply_count", 0))
        if raw_reply and existing_bot_replies < MAX_BOT_REPLIES_PER_ISSUE:
            sanitized_reply = sanitize_outbound_reply(raw_reply)
            if not dry_run:
                subprocess.run(
                    ["gh", "issue", "comment", str(num), "--repo", repo, "--body", sanitized_reply],
                    check=True,
                    capture_output=True,
                    text=True,
                    timeout=25,
                )
            reply_posted = True

        # Apply allowlisted labels
        if requested_labels and not dry_run:
            subprocess.run(
                ["gh", "issue", "edit", str(num), "--repo", repo, "--add-label", ",".join(requested_labels)],
                check=True,
                capture_output=True,
                text=True,
                timeout=25,
            )

        # Optional close ONLY for verified pure spam/abuse with no multi-participant scientific content
        closed = False
        if dec.get("close_as_not_planned") and allow_lock:
            if not dry_run:
                subprocess.run(
                    ["gh", "issue", "close", str(num), "--repo", repo, "--reason", "not planned"],
                    check=True,
                    capture_output=True,
                    text=True,
                    timeout=25,
                )
            closed = True

        content_hash = hashlib.sha256(
            json.dumps({"issue": num, "reply": sanitized_reply, "minimized": minimized_ids}, sort_keys=True).encode("utf-8")
        ).hexdigest()

        record = {
            "issue_number": num,
            "status": "applied",
            "classification": classification,
            "labels_added": requested_labels,
            "reply_posted": reply_posted,
            "minimized_comments": minimized_ids,
            "rejected_minimize_node_ids": rejected_minimize_ids,
            "lock_allowed": allow_lock,
            "lock_reason": lock_reason,
            "closed_not_planned": closed,
            "escalate_to_swarm": wants_swarm,
            "swarm_target": swarm_target if wants_swarm else "none",
            "rationale": rationale,
            "sha256": content_hash,
            "dry_run": dry_run,
        }
        append_audit_record(record, log_path=audit_log_path)
        applied_actions.append(record)

    return {
        "schema_version": "gaia-triage-apply/v1",
        "repo": repo,
        "actions_applied": applied_actions,
        "escalations_used": escalations_used,
    }


def main() -> int:
    dry_run = "--dry-run" in sys.argv
    payload = json.loads(sys.stdin.read() or "{}")
    decisions = payload.get("decisions") or []
    issues = {int(i["number"]): i for i in (payload.get("issues") or [])}
    summary = apply_triage_decisions(decisions, issues, repo=REPO, dry_run=dry_run)
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
