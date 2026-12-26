# Security Policy

Thank you for helping keep **LinkID** and its users safe. This document explains how to report potential security vulnerabilities responsibly.

## Supported Versions

Security updates are applied to the latest state of the `main` branch (which powers the live deployment).

| Version / Branch | Supported |
|---|---|
| `main` (latest) | Yes |
| Older commits / unmaintained forks | No |

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, pull requests, or public community channels.**

Instead, report vulnerabilities privately through GitHub Security Advisories:

1. Go to the repository's **Security** tab on GitHub: [`https://github.com/vishnukothakapu/linkid/security/advisories/new`](https://github.com/vishnukothakapu/linkid/security/advisories/new)
2. Click **Report a vulnerability** and fill in the private advisory form.

If GitHub private vulnerability reporting is unavailable, please reach out to the repository maintainer privately before sharing any exploit details publicly.

## Information to Include

To help maintainers reproduce and resolve the issue quickly, please include as much of the following as possible:

- **Summary:** A clear description of the vulnerability and its potential impact.
- **Affected area:** The route, API endpoint, component, or file path involved.
- **Steps to reproduce:** Minimal, step-by-step instructions or a proof-of-concept request/payload.
- **Environment details:** Browser, OS, Node.js version, or deployment context if relevant.
- **Suggested mitigation:** Any ideas for fixing or mitigating the issue (optional).

## Responsible Disclosure Guidelines

- Give maintainers a reasonable opportunity to investigate and remediate the issue before disclosing it publicly.
- Only test against your own local setup or accounts you own — do not access, modify, or exfiltrate other users' data.
- Avoid automated scanning, brute-forcing, or denial-of-service testing against the live deployment.
- Do not include sensitive credentials, secrets, or personal user data in public issues or pull requests.
