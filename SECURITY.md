# Security policy

## Reporting a vulnerability in Tattletale

Please use GitHub's private vulnerability reporting: **Security tab → Report a vulnerability**. Do not open a public issue for anything exploitable. If you cannot use GitHub, email hello@ethoic.com.

Of particular interest:

- forging or replaying trap tokens so a hit is accepted that shouldn't be;
- anything that makes the public endpoints (`/tw/ledger`, `/tw/results`) reveal IPs, hashes, user agents, session ids, which trap fired, or the deployment's private detection rules;
- injection through stored reports, run labels or `AUTOMATION_RULES`;
- a trap that could cause harm to a visitor or an agent's user, or that a screen reader announces;
- bypassing the admin token on `/tw/admin/*`.

## Out of scope

Ways for an agent to avoid being detected are not vulnerabilities in this project, and we won't publish them. If you've found a gap in detection, email hello@ethoic.com rather than opening an issue.

## Supported versions

Only the latest commit on `main` receives fixes.
