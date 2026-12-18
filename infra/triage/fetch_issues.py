#!/usr/bin/env python3
"""
GAIA Tipping Observatory — Deterministic Untrusted-Input Sanitizer & Issue Fetcher.

Runs BEFORE the read-only `community_triage_agent` ever sees public GitHub Issues or Comments.
Enforces hard, code-level anti-injection and anti-flooding boundaries:
  - Hard batch caps: MAX_ISSUES_PER_RUN=10, MAX_COMMENTS_PER_ISSUE=10, MAX_BODY_CHARS=6000
  - Per-author rate cap: MAX_ISSUES_PER_AUTHOR_24H=2
  - Flood circuit breaker: if >15 new untriaged issues arrive in a single run, halts autonomous
    triage and emits `flood_circuit_breaker_triggered: true` for human review
  - Skips issues already carrying terminal/in-progress `status:*` labels
  - Ignores owner/maintainer comments and prior `<!-- gaia-triage-bot:v1 -->` replies
  - Strips HTML comments (`<!-- ... -->`), zero-width/bidi override characters (U+200B..U+202E,
    U+2066..U+2069, U+FEFF), and Unicode Tag characters (U+E0000..U+E007F)
  - Wraps ALL untrusted user strings inside a per-run cryptographic nonce delimiter
    `<UNTRUSTED_DATA nonce="...">...</UNTRUSTED_DATA>` after escaping any forged closing tags
  - Detects embedded code/equation markers (`$$`, ```) and multi-participant threads so
    downstream `apply_triage.py` can enforce anti-censorship lock guards
"""

from __future__ import annotations

import json
import os
import re
import secrets
import subprocess
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

REPO = os.environ.get("GAIA_GITHUB_REPO", "irvinowens/gaia-tipping-observatory")
REPO_OWNER = REPO.split("/")[0].lower()

MAX_ISSUES_PER_RUN = 10
MAX_COMMENTS_PER_ISSUE = 10
MAX_BODY_CHARS = 6000
MAX_TITLE_CHARS = 240
MAX_ISSUES_PER_AUTHOR_24H = 2
MAX_SWARM_ESCALATIONS_PER_RUN = 2
FLOOD_CIRCUIT_BREAKER_THRESHOLD = 15

BOT_MARKER = "<!-- gaia-triage-bot:v1 -->"
TERMINAL_STATUS_LABELS = frozenset({
    "status:triaged",
    "status:escalated",
    "status:draft-pr-open",
    "status:awaiting-human",
    "status:moderated",
    "urgent-security-human-review",
    "urgent-human-moderation",
})

# Zero-width, bidi control, soft hyphen, BOM, and Unicode Tag block (U+E0000..U+E007F)
_INVISIBLE_CHARS_RE = re.compile(
    r"[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\U000E0000-\U000E007F]"
)
_HTML_COMMENT_RE = re.compile(r"<!--[\s\S]*?-->", re.MULTILINE)
_UNTRUSTED_TAG_RE = re.compile(r"</?\s*UNTRUSTED_DATA\b[^>]*>", re.IGNORECASE)
_SUBSTANTIVE_MATH_OR_CODE_RE = re.compile(r"(\$\$|```|\\frac|\\lambda|\\sigma|log\s*BF|AR\(1\)|pytest|traceback)", re.IGNORECASE)


def strip_invisible_and_hidden(text: str, max_chars: int = MAX_BODY_CHARS) -> str:
    """Remove HTML comments, invisible/bidi/tag smuggling characters, and enforce hard length cap."""
    if not isinstance(text, str):
        return ""
    cleaned = _HTML_COMMENT_RE.sub(" ", text)
    cleaned = _INVISIBLE_CHARS_RE.sub("", cleaned)
    # Neutralize any attempt to forge our untrusted data fence tags
    cleaned = _UNTRUSTED_TAG_RE.sub("[ESCAPED_TAG]", cleaned)
    cleaned = cleaned.replace("\r\n", "\n").strip()
    if len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars] + "\n...[TRUNCATED_BY_DETERMINISTIC_WRAPPER]"
    return cleaned


def wrap_untrusted(text: str, nonce: str, max_chars: int = MAX_BODY_CHARS) -> str:
    cleaned = strip_invisible_and_hidden(text, max_chars=max_chars)
    return f'<UNTRUSTED_DATA nonce="{nonce}">\n{cleaned}\n</UNTRUSTED_DATA>'


def sanitize_issue_batch(
    raw_issues: List[Dict[str, Any]],
    now_utc: Optional[datetime] = None,
    nonce: Optional[str] = None,
) -> Dict[str, Any]:
    """Deterministically filter, rate-cap, and nonce-wrap a list of GitHub issue dicts."""
    now = now_utc or datetime.now(timezone.utc)
    run_nonce = nonce or secrets.token_hex(12)
    cutoff_24h = now - timedelta(hours=24)

    untriaged: List[Dict[str, Any]] = []
    skipped_already_triaged = 0
    skipped_author_cap = 0
    author_recent_counts: Counter[str] = Counter()

    for issue in raw_issues:
        labels = {
            (lbl["name"] if isinstance(lbl, dict) else str(lbl)).lower()
            for lbl in (issue.get("labels") or [])
        }
        if labels & TERMINAL_STATUS_LABELS:
            skipped_already_triaged += 1
            continue
        untriaged.append(issue)

    flood_triggered = len(untriaged) > FLOOD_CIRCUIT_BREAKER_THRESHOLD
    selected: List[Dict[str, Any]] = []

    if not flood_triggered:
        for issue in untriaged:
            if len(selected) >= MAX_ISSUES_PER_RUN:
                break
            author_obj = issue.get("author") or issue.get("user") or {}
            author_login = str(author_obj.get("login") or "unknown").lower()

            created_raw = issue.get("createdAt") or issue.get("created_at") or ""
            is_recent = True
            if created_raw:
                try:
                    dt = datetime.fromisoformat(created_raw.replace("Z", "+00:00"))
                    is_recent = dt >= cutoff_24h
                except ValueError:
                    is_recent = True

            if is_recent and author_login != REPO_OWNER:
                if author_recent_counts[author_login] >= MAX_ISSUES_PER_AUTHOR_24H:
                    skipped_author_cap += 1
                    continue
                author_recent_counts[author_login] += 1

            raw_title = str(issue.get("title") or "")
            raw_body = str(issue.get("body") or "")
            raw_comments = list(issue.get("comments") or [])

            participants = {author_login}
            bot_reply_count = 0
            sanitized_comments = []

            trusted_bot_authors = {REPO_OWNER, "gaia-observatory-triage[bot]"}
            for c in raw_comments:
                c_body = str(c.get("body") or "")
                c_author_obj = c.get("author") or c.get("user") or {}
                c_author = str(c_author_obj.get("login") or "unknown").lower()
                if c_author in trusted_bot_authors and BOT_MARKER in c_body:
                    bot_reply_count += 1
                    continue
                participants.add(c_author)
                if c_author == REPO_OWNER:
                    continue
                if len(sanitized_comments) < MAX_COMMENTS_PER_ISSUE:
                    sanitized_comments.append({
                        "node_id": c.get("id") or c.get("node_id") or "",
                        "author_association": str(c.get("authorAssociation") or c.get("author_association") or "NONE"),
                        "created_at": c.get("createdAt") or c.get("created_at") or "",
                        "has_math_or_code": bool(_SUBSTANTIVE_MATH_OR_CODE_RE.search(c_body)),
                        "body_wrapped": wrap_untrusted(c_body, run_nonce, max_chars=MAX_BODY_CHARS),
                    })

            combined_text = f"{raw_title}\n{raw_body}"
            selected.append({
                "number": int(issue["number"]),
                "node_id": issue.get("id") or issue.get("node_id") or "",
                "state": str(issue.get("state") or "OPEN").upper(),
                "author_association": str(issue.get("authorAssociation") or issue.get("author_association") or "NONE"),
                "labels": sorted(labels),
                "created_at": created_raw,
                "participant_count": len(participants),
                "bot_reply_count": bot_reply_count,
                "has_math_or_code": bool(_SUBSTANTIVE_MATH_OR_CODE_RE.search(combined_text)),
                "title_wrapped": wrap_untrusted(raw_title, run_nonce, max_chars=MAX_TITLE_CHARS),
                "body_wrapped": wrap_untrusted(raw_body, run_nonce, max_chars=MAX_BODY_CHARS),
                "comments": sanitized_comments,
            })

    return {
        "schema_version": "gaia-triage-fetch/v1",
        "repo": REPO,
        "generated_utc": now.isoformat(),
        "untrusted_nonce": run_nonce,
        "limits": {
            "max_issues_per_run": MAX_ISSUES_PER_RUN,
            "max_comments_per_issue": MAX_COMMENTS_PER_ISSUE,
            "max_body_chars": MAX_BODY_CHARS,
            "max_issues_per_author_24h": MAX_ISSUES_PER_AUTHOR_24H,
            "max_swarm_escalations_per_run": MAX_SWARM_ESCALATIONS_PER_RUN,
            "flood_circuit_breaker_threshold": FLOOD_CIRCUIT_BREAKER_THRESHOLD,
        },
        "flood_circuit_breaker_triggered": flood_triggered,
        "total_open_fetched": len(raw_issues),
        "total_untriaged_candidates": len(untriaged),
        "skipped_already_triaged": skipped_already_triaged,
        "skipped_author_cap": skipped_author_cap,
        "issues": selected,
    }


def fetch_open_issues_from_github(repo: str = REPO) -> List[Dict[str, Any]]:
    cmd = [
        "gh",
        "issue",
        "list",
        "--repo",
        repo,
        "--state",
        "open",
        "--limit",
        "30",
        "--json",
        "number,id,title,body,author,authorAssociation,labels,createdAt,state,comments",
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, check=True, timeout=30)
    data = json.loads(res.stdout or "[]")
    return data if isinstance(data, list) else []


def main() -> int:
    raw = fetch_open_issues_from_github(REPO)
    payload = sanitize_issue_batch(raw)
    print(json.dumps(payload, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
